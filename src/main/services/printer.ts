import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, open, readFile, rename, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import sharp from 'sharp';

import type { AppConfig, Order } from '../../shared/domain';
import {
  buildTicketText,
  classifyPaperFormat,
  encodeCP437,
  encodeRasterGsV0,
  PAPER_PARAMETERS,
  resolveIntegrationSettings,
  wrapText,
  type PaperFormat,
  type PrinterInfo,
  type PrinterListResult,
  type PrintResult,
  type PrintTicketOptions,
  type RasterBitmap,
} from '../../shared/integrations';

const DEFAULT_TIMEOUT_MS = 20_000;
const MAX_SCRIPT_OUTPUT = 4 * 1024 * 1024;
const ESC_INITIALIZE = Uint8Array.from([0x1b, 0x40, 0x1b, 0x74, 0x00]); // ESC @ + ESC t 0 (CP437)
const ESC_ALIGN_CENTER = Uint8Array.from([0x1b, 0x61, 0x01]);
const ESC_ALIGN_LEFT = Uint8Array.from([0x1b, 0x61, 0x00]);
const GS_CUT = Uint8Array.from([0x1d, 0x56, 0x42, 0x00]);

export interface PowerShellExecutionResult {
  stdout: string;
  stderr: string;
}

export type PowerShellRunner = (
  scriptPath: string,
  args: readonly string[],
  timeoutMs: number,
) => Promise<PowerShellExecutionResult>;

export interface PrinterServiceOptions {
  /** Carpeta data donde se conserva printer-selection.json. */
  dataDir?: string;
  scriptsDir?: string;
  logoBaseDir?: string;
  powershellExecutable?: string;
  timeoutMs?: number;
  /** Inyección para pruebas; no ejecuta procesos ni imprime por sí misma. */
  runner?: PowerShellRunner;
}

export interface EscPosBuildOptions {
  format?: PaperFormat;
  logoBaseDir?: string;
  cutPaper?: boolean;
}

export interface EscPosBuildResult {
  bytes: Uint8Array;
  format: PaperFormat;
  logoIncluded: boolean;
}

interface StoredPrinterSelection {
  printerName: string;
  updatedAt: string;
}

class PowerShellExecutionError extends Error {
  constructor(
    message: string,
    readonly stdout: string,
    readonly stderr: string,
    readonly exitCode: number | null,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'PowerShellExecutionError';
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function stringField(source: Record<string, unknown>, ...keys: readonly string[]): string {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'string') return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return '';
}

function numberField(source: Record<string, unknown>, ...keys: readonly string[]): number {
  const value = stringField(source, ...keys);
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function booleanField(source: Record<string, unknown>, ...keys: readonly string[]): boolean {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value !== 0;
    if (typeof value === 'string') return ['true', '1', 'yes', 'si', 'sí'].includes(value.toLowerCase());
  }
  return false;
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function parseJsonOutput(stdout: string): unknown {
  const clean = stdout.replace(/^\uFEFF/u, '').trim();
  if (!clean) throw new Error('PowerShell no devolvió una respuesta JSON.');
  try {
    return JSON.parse(clean) as unknown;
  } catch (error) {
    throw new Error(`Respuesta JSON inválida de PowerShell: ${clean.slice(0, 500)}`, { cause: error });
  }
}

async function executePowerShell(
  executable: string,
  scriptPath: string,
  args: readonly string[],
  timeoutMs: number,
): Promise<PowerShellExecutionResult> {
  return new Promise<PowerShellExecutionResult>((resolve, reject) => {
    const child = spawn(executable, [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy', 'Bypass',
      '-File', scriptPath,
      ...args,
    ], {
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let outputExceeded = false;
    let settled = false;

    const finish = (callback: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      callback();
    };

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, Math.max(1, timeoutMs));

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk;
      if (stdout.length + stderr.length > MAX_SCRIPT_OUTPUT) {
        outputExceeded = true;
        child.kill();
      }
    });
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
      if (stdout.length + stderr.length > MAX_SCRIPT_OUTPUT) {
        outputExceeded = true;
        child.kill();
      }
    });
    child.on('error', (error) => {
      finish(() => reject(new PowerShellExecutionError(
        `No se pudo iniciar PowerShell: ${error.message}`,
        stdout,
        stderr,
        null,
        { cause: error },
      )));
    });
    child.on('close', (code) => {
      if (timedOut) {
        finish(() => reject(new PowerShellExecutionError(
          `PowerShell superó el tiempo máximo de ${timeoutMs} ms.`,
          stdout,
          stderr,
          code,
        )));
        return;
      }
      if (outputExceeded) {
        finish(() => reject(new PowerShellExecutionError(
          'PowerShell produjo más salida de la permitida.',
          stdout,
          stderr,
          code,
        )));
        return;
      }
      if (code !== 0) {
        const detail = stderr.trim() || stdout.trim() || `código ${code ?? 'desconocido'}`;
        finish(() => reject(new PowerShellExecutionError(
          `PowerShell terminó con error: ${detail}`,
          stdout,
          stderr,
          code,
        )));
        return;
      }
      finish(() => resolve({ stdout, stderr }));
    });
  });
}

function defaultScriptsDir(): string {
  const resourcesPath = (process as NodeJS.Process & { resourcesPath: string }).resourcesPath;
  if (resourcesPath) {
    const candidate = path.join(resourcesPath, 'scripts');
    if (existsSync(candidate)) return candidate;
  }
  return path.resolve(process.cwd(), 'resources', 'scripts');
}

function concatenate(parts: readonly Uint8Array[]): Uint8Array {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const result = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

/** Convierte el logo RGBA a escala de grises de alto contraste y lo centra en el ancho del papel. */
export async function createPrinterLogoRaster(
  logoPath: string,
  baseDir: string,
  format: PaperFormat,
): Promise<RasterBitmap> {
  const resolved = path.isAbsolute(logoPath) ? logoPath : path.resolve(baseDir, logoPath);
  const parameters = PAPER_PARAMETERS[format];
  try {
    const { data, info } = await sharp(resolved, { failOn: 'error' })
      .rotate()
      .ensureAlpha()
      .flatten({ background: { r: 255, g: 255, b: 255, alpha: 1 } })
      .resize({
        width: parameters.logoPx,
        height: parameters.logoPx,
        fit: 'inside',
        withoutEnlargement: false,
      })
      .greyscale()
      .normalise()
      .threshold(190)
      .raw()
      .toBuffer({ resolveWithObject: true });

    if (info.channels !== 1 || data.length < info.width * info.height) {
      throw new Error(`sharp devolvió ${info.channels} canales; se esperaba uno en escala de grises.`);
    }
    const marginY = 4;
    const canvas = new Uint8Array(parameters.widthPx * (info.height + marginY * 2));
    canvas.fill(255);
    const offsetX = Math.max(0, Math.floor((parameters.widthPx - info.width) / 2));
    for (let row = 0; row < info.height; row += 1) {
      const sourceStart = row * info.width;
      const targetStart = (row + marginY) * parameters.widthPx + offsetX;
      canvas.set(data.subarray(sourceStart, sourceStart + info.width), targetStart);
    }
    return { width: parameters.widthPx, height: info.height + marginY * 2, pixels: canvas };
  } catch (error) {
    throw new Error(`No se pudo preparar el logo para ESC/POS: ${resolved}: ${errorMessage(error)}`, { cause: error });
  }
}

async function assembleEscPos(
  text: string,
  config: AppConfig,
  options: EscPosBuildOptions,
): Promise<EscPosBuildResult> {
  const settings = resolveIntegrationSettings(config);
  const format = options.format ?? '58mm';
  const parts: Uint8Array[] = [ESC_INITIALIZE];
  let logoIncluded = false;

  if (settings.showLogo && settings.logoPath) {
    const raster = await createPrinterLogoRaster(
      settings.logoPath,
      options.logoBaseDir || process.cwd(),
      format,
    );
    parts.push(ESC_ALIGN_CENTER, encodeRasterGsV0(raster), ESC_ALIGN_LEFT, Uint8Array.from([0x0a]));
    logoIncluded = true;
  }

  parts.push(encodeCP437(text));
  if (options.cutPaper ?? settings.cutPaper) parts.push(GS_CUT);
  return { bytes: concatenate(parts), format, logoIncluded };
}

/** Construye todo el trabajo ESC/POS sin abrir impresoras ni ejecutar procesos. */
export async function buildEscPosTicket(
  order: Order,
  config: AppConfig,
  options: EscPosBuildOptions,
): Promise<EscPosBuildResult> {
  const format = options.format ?? '58mm';
  const width = PAPER_PARAMETERS[format].widthChars;
  // El nombre permanece en texto: el raster contiene únicamente el logo del taller.
  const text = buildTicketText(order, config, {
    paperFormat: format,
    includeBusinessName: true,
  });
  return assembleEscPos(text, config, options);
}

/** Construye una nota de prueba; únicamente printTest la envía al spooler. */
export async function buildEscPosPrinterTest(
  config: AppConfig,
  options: EscPosBuildOptions,
): Promise<EscPosBuildResult> {
  const settings = resolveIntegrationSettings(config);
  const format = options.format ?? '58mm';
  const width = PAPER_PARAMETERS[format].widthChars;
  const centered = (text: string): string[] => wrapText(text, width).map((line) => {
    const left = Math.max(0, Math.floor((width - Array.from(line).length) / 2));
    return `${' '.repeat(left)}${line}`;
  });
  const lines = [
    ...centered(settings.businessName.toUpperCase()),
    ...wrapText(settings.address, width),
    ...wrapText(settings.phone, width),
    ...centered('PRUEBA DE IMPRESION'),
    '='.repeat(width),
    ...centered(`Formato detectado: ${format}`),
    ...centered('Si ves esta nota, la impresora responde bien.'),
    '='.repeat(width),
  ];
  return assembleEscPos(`${lines.join('\n')}\n\n\n`, config, options);
}

export class PrinterService {
  private readonly dataDir: string;
  private readonly scriptsDir: string;
  private readonly logoBaseDir: string;
  private readonly timeoutMs: number;
  private readonly runner: PowerShellRunner;

  constructor(options: PrinterServiceOptions | string) {
    const normalized: PrinterServiceOptions = typeof options === 'string' ? { dataDir: options } : options;
    this.dataDir = path.resolve(normalized.dataDir || process.cwd());
    this.scriptsDir = path.resolve(normalized.scriptsDir || defaultScriptsDir());
    this.logoBaseDir = path.resolve(normalized.logoBaseDir || normalized.dataDir || process.cwd());
    this.timeoutMs = Math.max(1, Math.trunc(normalized.timeoutMs || DEFAULT_TIMEOUT_MS));
    const executable = normalized.powershellExecutable || 'powershell.exe';
    this.runner = normalized.runner || ((scriptPath, args, timeoutMs) => (
      executePowerShell(executable, scriptPath, args, timeoutMs)
    ));
  }

  private get selectionPath(): string {
    return path.join(this.dataDir, 'printer-selection.json');
  }

  async getSelectedPrinter(): Promise<string> {
    try {
      const source = await readFile(this.selectionPath, 'utf8');
      const parsed = asRecord(JSON.parse(source) as unknown);
      return stringField(parsed, 'printerName');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return '';
      throw new Error(`No se pudo leer la selección de impresora: ${errorMessage(error)}`, { cause: error });
    }
  }

  /** Guarda una impresora específica; una cadena vacía restablece el uso de la predeterminada. */
  async selectPrinter(printerName: string): Promise<string> {
    const normalized = printerName.trim();
    if (normalized) {
      const inventory = await this.listPrinters();
      if (!this.findPrinter(inventory.printers, normalized)) {
        throw new Error(`La impresora seleccionada no está disponible: ${normalized}`);
      }
    }

    await mkdir(this.dataDir, { recursive: true });
    const temporaryPath = `${this.selectionPath}.${process.pid}.${Date.now()}.tmp`;
    const content: StoredPrinterSelection = { printerName: normalized, updatedAt: new Date().toISOString() };
    try {
      const handle = await open(temporaryPath, 'wx');
      try {
        await handle.writeFile(JSON.stringify(content, null, 2), 'utf8');
        await handle.sync();
      } finally {
        await handle.close();
      }
      await rename(temporaryPath, this.selectionPath);
    } finally {
      await rm(temporaryPath, { force: true });
    }
    return normalized;
  }

  async clearSelectedPrinter(): Promise<string> {
    return this.selectPrinter('');
  }

  private findPrinter(printers: readonly PrinterInfo[], name: string): PrinterInfo | undefined {
    const normalized = name.trim().toLocaleLowerCase('es');
    return printers.find((printer) => printer.name.toLocaleLowerCase('es') === normalized);
  }

  /** Enumera mediante CIM. No envía trabajos ni modifica la impresora predeterminada. */
  async listPrinters(): Promise<PrinterListResult> {
    const execution = await this.runner(path.join(this.scriptsDir, 'Get-Printers.ps1'), [], this.timeoutMs);
    const root = asRecord(parseJsonOutput(execution.stdout));
    const rawPrinters = Array.isArray(root.printers) ? root.printers : [];
    const defaultPrinter = stringField(root, 'defaultPrinter');

    const printers = rawPrinters.map((raw): PrinterInfo => {
      const source = asRecord(raw);
      const name = stringField(source, 'name', 'Name');
      const driverName = stringField(source, 'driverName', 'DriverName');
      const paperName = stringField(source, 'paperName', 'formName', 'FormName');
      const paperWidthTenthsMm = numberField(source, 'paperWidthTenthsMm', 'paperWidth', 'PaperWidth');
      return {
        name,
        driverName,
        portName: stringField(source, 'portName', 'PortName'),
        paperName,
        paperWidthTenthsMm,
        format: classifyPaperFormat(name, driverName, paperName, paperWidthTenthsMm),
        isDefault: booleanField(source, 'isDefault', 'Default')
          || (!!defaultPrinter && name.toLocaleLowerCase('es') === defaultPrinter.toLocaleLowerCase('es')),
        isOffline: booleanField(source, 'isOffline', 'WorkOffline'),
        status: stringField(source, 'status', 'Status'),
      };
    }).filter((printer) => printer.name).sort((left, right) => left.name.localeCompare(right.name, 'es'));

    const detectedDefault = defaultPrinter || printers.find((printer) => printer.isDefault)?.name || '';
    const selectedPrinter = await this.getSelectedPrinter();
    const selectedAvailable = selectedPrinter && this.findPrinter(printers, selectedPrinter);
    const activePrinter = selectedAvailable ? selectedPrinter : detectedDefault;
    let message = printers.length > 0
      ? `${printers.length} impresora(s) detectada(s).`
      : 'No se detectaron impresoras en Windows.';
    if (selectedPrinter && !selectedAvailable) {
      message += ` La selección guardada no está disponible: ${selectedPrinter}.`;
    }
    return { printers, defaultPrinter: detectedDefault, selectedPrinter, activePrinter, message };
  }

  private resolveJobPrinter(
    inventory: PrinterListResult,
    explicitName: string,
  ): PrinterInfo {
    const requested = explicitName.trim() || inventory.selectedPrinter || inventory.defaultPrinter;
    if (!requested) throw new Error('No hay una impresora seleccionada ni predeterminada en Windows.');
    const printer = this.findPrinter(inventory.printers, requested);
    if (!printer) {
      throw new Error(`La impresora solicitada no está disponible: ${requested}. No se usó otra impresora como sustituto.`);
    }
    return printer;
  }

  private async sendRaw(
    printerName: string,
    payload: Uint8Array,
    documentName: string,
    timeoutMs: number,
  ): Promise<number> {
    if (payload.length === 0) throw new Error('El trabajo RAW está vacío; no se envió nada.');
    const temporaryDir = await mkdtemp(path.join(os.tmpdir(), 'abcell-raw-'));
    const dataPath = path.join(temporaryDir, 'job.raw');
    try {
      await writeFile(dataPath, payload, { flag: 'wx' });
      const execution = await this.runner(path.join(this.scriptsDir, 'Write-RawPrinter.ps1'), [
        '-PrinterName', printerName,
        '-DataPath', dataPath,
        '-DocumentName', documentName,
        '-ExpectedBytes', String(payload.length),
      ], timeoutMs);
      const result = asRecord(parseJsonOutput(execution.stdout));
      const bytesWritten = numberField(result, 'bytesWritten');
      if (!booleanField(result, 'ok') || bytesWritten !== payload.length) {
        throw new Error(
          `WritePrinter no confirmó el trabajo completo: ${bytesWritten} de ${payload.length} bytes. `
          + stringField(result, 'error'),
        );
      }
      return bytesWritten;
    } catch (error) {
      if (error instanceof PowerShellExecutionError) {
        throw new Error(
          `No se pudo confirmar el envío RAW completo a ${printerName}: ${error.message}. `
          + 'Revisa la cola de impresión antes de reintentar para evitar duplicados.',
          { cause: error },
        );
      }
      throw error;
    } finally {
      await rm(temporaryDir, { recursive: true, force: true });
    }
  }

  /** Acción explícita: debe llamarse solo desde el manejador IPC correspondiente. */
  async printTicket(
    order: Order,
    config: AppConfig,
    options: PrintTicketOptions = {},
  ): Promise<PrintResult> {
    let printerName = (options.printerName ?? '').trim();
    let format: PaperFormat | undefined;
    try {
      const inventory = await this.listPrinters();
      const printer = this.resolveJobPrinter(inventory, options.printerName ?? '');
      printerName = printer.name;
      format = printer.format;
      const job = await buildEscPosTicket(order, config, {
        format: printer.format,
        logoBaseDir: this.logoBaseDir,
        ...(options.cutPaper !== undefined ? { cutPaper: options.cutPaper } : {}),
      });
      const bytesWritten = await this.sendRaw(
        printer.name,
        job.bytes,
        'Ticket ABCell',
        Math.max(1, Math.trunc(options.timeoutMs || this.timeoutMs)),
      );
      return {
        ok: true,
        status: 'enviado',
        printerName: printer.name,
        format: printer.format,
        bytesWritten,
        message: `Ticket enviado a ${printer.name} (${printer.format}); WritePrinter confirmó ${bytesWritten} bytes. `
          + 'Esto no garantiza que el papel se haya impreso físicamente.',
      };
    } catch (error) {
      return {
        ok: false,
        status: 'error',
        printerName,
        bytesWritten: 0,
        ...(format ? { format } : {}),
        message: `No se pudo confirmar el envío del ticket: ${errorMessage(error)}`,
      };
    }
  }

  /** Acción explícita: no se ejecuta al construir el servicio ni al enumerar impresoras. */
  async printTest(config: AppConfig, options: PrintTicketOptions = {}): Promise<PrintResult> {
    let printerName = (options.printerName ?? '').trim();
    let format: PaperFormat | undefined;
    try {
      const inventory = await this.listPrinters();
      const printer = this.resolveJobPrinter(inventory, options.printerName ?? '');
      printerName = printer.name;
      format = printer.format;
      const job = await buildEscPosPrinterTest(config, {
        format: printer.format,
        logoBaseDir: this.logoBaseDir,
        ...(options.cutPaper !== undefined ? { cutPaper: options.cutPaper } : {}),
      });
      const bytesWritten = await this.sendRaw(
        printer.name,
        job.bytes,
        'Prueba ABCell',
        Math.max(1, Math.trunc(options.timeoutMs || this.timeoutMs)),
      );
      return {
        ok: true,
        status: 'enviado',
        printerName: printer.name,
        format: printer.format,
        bytesWritten,
        message: `Prueba enviada a ${printer.name} (${printer.format}); WritePrinter confirmó ${bytesWritten} bytes. `
          + 'Esto no garantiza que el papel se haya impreso físicamente.',
      };
    } catch (error) {
      return {
        ok: false,
        status: 'error',
        printerName,
        bytesWritten: 0,
        ...(format ? { format } : {}),
        message: `No se pudo confirmar el envío de la prueba: ${errorMessage(error)}`,
      };
    }
  }
}
