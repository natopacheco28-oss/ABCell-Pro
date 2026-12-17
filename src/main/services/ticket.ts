import { randomUUID } from 'node:crypto';
import { mkdir, open, rename, rm } from 'node:fs/promises';
import path from 'node:path';

import sharp from 'sharp';

import type { AppConfig, Order } from '../../shared/domain';
import {
  formatFolio,
  formatMoney,
  formatTicketDate,
  orderFolio,
  orderNumber,
  orderText,
  resolveIntegrationSettings,
  type TicketImageResult,
} from '../../shared/integrations';

const DEFAULT_WIDTH = 800;
const MIN_WIDTH = 640;
const MARGIN = 42;
const BLUE = '#0284C7';
const DARK = '#0F172A';
const GRAY = '#64748B';
const LINE = '#E2E8F0';
const BOX = '#E0F2FE';
const FONT_FAMILY = 'Arial, Segoe UI, DejaVu Sans, sans-serif';

export interface TicketServiceOptions {
  /** Carpeta data; los archivos se crean dentro de data/tickets. */
  dataDir?: string;
  /** Base para resolver identidad.logo_personalizado cuando sea relativo. */
  logoBaseDir?: string;
  width?: number;
}

export interface TicketSvgOptions {
  width?: number;
  logoDataUri?: string;
}

export interface TicketSvgResult {
  svg: string;
  width: number;
  height: number;
}

interface TextStyle {
  size?: number;
  color?: string;
  weight?: number;
  anchor?: 'start' | 'middle' | 'end';
  spacing?: number;
}

function escapeXml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;')
    .replace(/'/gu, '&apos;');
}

/** Estimación conservadora para Arial/Segoe UI; evita desbordes sin depender de canvas. */
function estimateTextWidth(text: string, fontSize: number, weight = 400): number {
  let units = 0;
  for (const character of text) {
    if (/\s/u.test(character)) units += 0.32;
    else if (/[iljI.,'’!:;|()[\]{}]/u.test(character)) units += 0.34;
    else if (/[mwMW@#%&]/u.test(character)) units += 0.86;
    else if (/[A-ZÁÉÍÓÚÜÑ0-9]/u.test(character)) units += 0.62;
    else units += 0.55;
  }
  return units * fontSize * (weight >= 600 ? 1.04 : 1);
}

function splitLongWord(word: string, maxWidth: number, fontSize: number, weight: number): string[] {
  const parts: string[] = [];
  let current = '';
  for (const character of word) {
    const candidate = `${current}${character}`;
    if (current && estimateTextWidth(candidate, fontSize, weight) > maxWidth) {
      parts.push(current);
      current = character;
    } else {
      current = candidate;
    }
  }
  if (current) parts.push(current);
  return parts;
}

export function wrapSvgText(
  text: unknown,
  maxWidth: number,
  fontSize: number,
  weight = 400,
): string[] {
  const lines: string[] = [];
  const source = String(text ?? '').replace(/\r\n/gu, '\n');
  for (const paragraph of source.split('\n')) {
    const words = paragraph.trim() ? paragraph.trim().split(/\s+/u) : [];
    if (words.length === 0) {
      lines.push('');
      continue;
    }

    let current = '';
    for (const originalWord of words) {
      const wordParts = estimateTextWidth(originalWord, fontSize, weight) > maxWidth
        ? splitLongWord(originalWord, maxWidth, fontSize, weight)
        : [originalWord];
      for (const word of wordParts) {
        const candidate = current ? `${current} ${word}` : word;
        if (estimateTextWidth(candidate, fontSize, weight) <= maxWidth) {
          current = candidate;
        } else {
          if (current) lines.push(current);
          current = word;
        }
      }
    }
    if (current) lines.push(current);
  }
  return lines.length > 0 ? lines : [''];
}

class SvgTicketBuilder {
  readonly operations: string[] = [];
  y = MARGIN;
  readonly contentWidth: number;

  constructor(readonly width: number) {
    this.contentWidth = width - MARGIN * 2;
  }

  text(text: string, x: number, y: number, style: TextStyle): void {
    const weight = style.weight ?? 400;
    const anchor = style.anchor || 'start';
    this.operations.push(
      `<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" fill="${style.color || DARK}" `
      + `font-family="${FONT_FAMILY}" font-size="${style.size ?? 22}" font-weight="${weight}" `
      + `text-anchor="${anchor}" dominant-baseline="hanging">${escapeXml(text)}</text>`,
    );
  }

  paragraph(text: unknown, style: TextStyle, centered = false): void {
    const weight = style.weight ?? 400;
    const lineHeight = Math.ceil((style.size ?? 22) * 1.28);
    for (const line of wrapSvgText(text, this.contentWidth, style.size ?? 22, weight)) {
      const anchor = centered ? 'middle' : style.anchor || 'start';
      const x = centered ? this.width / 2 : MARGIN;
      this.text(line, x, this.y, { ...style, anchor });
      this.y += lineHeight + (style.spacing ?? 3);
    }
  }

  centered(text: unknown, size: number, color = DARK, weight = 400, spacing = 3): void {
    this.paragraph(text, { size, color, weight, spacing }, true);
  }

  field(label: string, value: unknown): void {
    const text = String(value ?? '').trim();
    if (!text) return;
    this.paragraph(label, { size: 16, color: GRAY, weight: 700, spacing: 0 });
    this.y += 2;
    this.paragraph(text, { size: 22, color: DARK, weight: 600, spacing: 3 });
    this.y += 9;
  }

  separator(spacing = 14): void {
    this.y += spacing;
    this.operations.push(
      `<line x1="${MARGIN}" y1="${this.y}" x2="${this.width - MARGIN}" y2="${this.y}" `
      + `stroke="${LINE}" stroke-width="2"/>`,
    );
    this.y += spacing;
  }

  logo(dataUri: string): void {
    const size = 128;
    this.operations.push(
      `<image href="${escapeXml(dataUri)}" x="${(this.width - size) / 2}" y="${this.y}" `
      + `width="${size}" height="${size}" preserveAspectRatio="xMidYMid meet"/>`,
    );
    this.y += size + 16;
  }

  amounts(entries: ReadonlyArray<{ label: string; value: string; emphasized?: boolean }>): void {
    const innerWidth = this.contentWidth - 40;
    const prepared = entries.map((entry) => {
      const size = entry.emphasized ? 28 : 23;
      const lines = wrapSvgText(entry.value, innerWidth, size, 700);
      const height = 24 + lines.length * Math.ceil(size * 1.24) + 14;
      return { ...entry, size, lines, height };
    });
    const totalHeight = prepared.reduce((sum, entry) => sum + entry.height, 18) + 8;
    const startY = this.y;
    this.operations.push(
      `<rect x="${MARGIN}" y="${startY}" width="${this.contentWidth}" height="${totalHeight}" `
      + `rx="18" fill="${BOX}"/>`,
    );
    this.y += 16;

    for (const entry of prepared) {
      this.text(entry.label, MARGIN + 20, this.y, { size: 16, color: GRAY, weight: 700 });
      this.y += 22;
      for (const line of entry.lines) {
        this.text(line, this.width - MARGIN - 20, this.y, {
          size: entry.size,
          color: DARK,
          weight: 700,
          anchor: 'end',
        });
        this.y += Math.ceil(entry.size * 1.24);
      }
      this.y += 14;
    }
    this.y = startY + totalHeight;
  }
}

/**
 * Construye un SVG vectorial de altura dinámica. Se exporta para validar el texto sin OCR.
 * Ningún campo se recorta a una altura prefijada.
 */
export function buildTicketSvg(
  order: Order,
  config: AppConfig,
  options: TicketSvgOptions = {},
): TicketSvgResult {
  const width = Math.max(MIN_WIDTH, Math.trunc(options.width || DEFAULT_WIDTH));
  const settings = resolveIntegrationSettings(config);
  const builder = new SvgTicketBuilder(width);

  if (options.logoDataUri) builder.logo(options.logoDataUri);
  builder.centered(settings.businessName.toUpperCase(), 32, DARK, 700, 4);
  builder.centered('NOTA DE TALLER', 21, BLUE, 700, 3);
  if (settings.extraHeader) builder.centered(settings.extraHeader, 17, GRAY, 400, 3);
  builder.separator();

  builder.centered(`FOLIO #${formatFolio(orderFolio(order))}`, 40, BLUE, 700, 4);
  const date = formatTicketDate(orderText(order, 'fecha_ingreso', 'fecha', 'fechaIngreso'));
  if (date) builder.centered(`Fecha: ${date}`, 19, GRAY, 400, 2);
  builder.centered(
    `Estatus: ${(orderText(order, 'estatus', 'status') || 'Recibido').toUpperCase()}`,
    21,
    DARK,
    700,
    2,
  );
  builder.separator();

  builder.field('CLIENTE', orderText(order, 'cliente_nombre', 'clienteNombre'));
  builder.field('TELÉFONO', orderText(order, 'cliente_tel', 'clienteTel', 'telefono'));
  builder.separator();

  const device = `${orderText(order, 'marca')} ${orderText(order, 'modelo')}`.trim() || 'Equipo';
  builder.field('EQUIPO', device);
  builder.field('SERVICIO', orderText(order, 'servicio_nombre', 'servicioNombre'));
  const color = orderText(order, 'color');
  if (color && color.toUpperCase() !== 'N/A') builder.field('COLOR', color);
  builder.field('IMEI / SERIE', orderText(order, 'imei', 'serie'));
  builder.field('PIN / CONTRASEÑA', orderText(order, 'pin_pass', 'pinPass'));
  const pattern = orderText(order, 'patron', 'patrón');
  if (pattern && pattern !== 'Sin patrón') builder.field('PATRÓN', pattern);
  builder.field('UBICACIÓN', orderText(order, 'ubicacion', 'ubicación'));
  builder.field('ESTADO FÍSICO', orderText(order, 'estado_fisico', 'estadoFisico'));
  builder.field('FALLA / SERVICIO', orderText(order, 'falla', 'descripcion_falla'));
  builder.separator();

  builder.amounts([
    {
      label: 'TOTAL',
      value: formatMoney(orderNumber(order, 'costo_total', 'costoTotal'), settings.currencySymbol),
    },
    {
      label: 'ANTICIPO',
      value: formatMoney(orderNumber(order, 'anticipo'), settings.currencySymbol),
    },
    {
      label: 'SALDO PENDIENTE',
      value: formatMoney(orderNumber(order, 'saldo'), settings.currencySymbol),
      emphasized: true,
    },
  ]);
  builder.separator();

  if (settings.address) builder.centered(settings.address, 19, GRAY, 400, 4);
  if (settings.phone) builder.centered(`Tel / WhatsApp: ${settings.phone}`, 19, GRAY, 400, 4);
  if (settings.extraContact) builder.centered(settings.extraContact, 18, GRAY, 400, 4);
  if (settings.warranty) {
    builder.y += 8;
    builder.centered('GARANTÍA Y CONDICIONES', 19, DARK, 700, 4);
    builder.centered(settings.warranty, 17, GRAY, 400, 4);
  }
  if (settings.thanks) {
    builder.y += 8;
    builder.centered(settings.thanks, 21, BLUE, 700, 4);
  }
  if (settings.extraFooter) builder.centered(settings.extraFooter, 17, GRAY, 400, 4);

  builder.y += 12;
  builder.centered(
    `Folio #${formatFolio(orderFolio(order))} · ${settings.businessName}`,
    15,
    GRAY,
    400,
    2,
  );

  const height = Math.ceil(builder.y + MARGIN);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" `
    + `width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`
    + `<rect width="100%" height="100%" fill="#FFFFFF"/>`
    + `${builder.operations.join('')}</svg>`;
  return { svg, width, height };
}

async function loadLogoDataUri(logoPath: string, baseDir: string, showLogo: boolean): Promise<string | undefined> {
  if (!showLogo || !logoPath) return undefined;
  const resolved = path.isAbsolute(logoPath) ? logoPath : path.resolve(baseDir, logoPath);
  try {
    const bytes = await sharp(resolved, { failOn: 'error' })
      .rotate()
      .ensureAlpha()
      .resize({ width: 256, height: 256, fit: 'inside' })
      .png()
      .toBuffer();
    return `data:image/png;base64,${bytes.toString('base64')}`;
  } catch (error) {
    throw new Error(`No se pudo leer el logo configurado para el ticket: ${resolved}`, { cause: error });
  }
}

export class TicketService {
  private readonly dataDir: string;
  private readonly logoBaseDir: string;
  private readonly width: number;

  constructor(options: TicketServiceOptions | string) {
    const normalized: TicketServiceOptions = typeof options === 'string' ? { dataDir: options } : options;
    this.dataDir = path.resolve(normalized.dataDir || process.cwd());
    this.logoBaseDir = path.resolve(normalized.logoBaseDir || normalized.dataDir || process.cwd());
    this.width = Math.max(MIN_WIDTH, Math.trunc(normalized.width || DEFAULT_WIDTH));
  }

  get ticketsDir(): string {
    return path.join(this.dataDir, 'tickets');
  }

  /** Genera data/tickets/ticket_XXXX.png y devuelve bytes y data URL para vista previa IPC. */
  async generateTicket(order: Order, config: AppConfig): Promise<TicketImageResult> {
    const settings = resolveIntegrationSettings(config);
    const logoDataUri = await loadLogoDataUri(settings.logoPath, this.logoBaseDir, settings.showLogo);
    const layout = buildTicketSvg(order, config, {
      width: this.width,
      ...(logoDataUri ? { logoDataUri } : {}),
    });

    const { data, info } = await sharp(Buffer.from(layout.svg, 'utf8'), { failOn: 'error' })
      .png({ compressionLevel: 9, adaptiveFiltering: true })
      .toBuffer({ resolveWithObject: true });

    await mkdir(this.ticketsDir, { recursive: true });
    const filePath = path.join(this.ticketsDir, `ticket_${formatFolio(orderFolio(order))}.png`);
    const temporaryPath = path.join(
      this.ticketsDir,
      `.ticket_${formatFolio(orderFolio(order))}.${process.pid}.${randomUUID()}.tmp`,
    );

    try {
      const handle = await open(temporaryPath, 'wx');
      try {
        await handle.writeFile(data);
        await handle.sync();
      } finally {
        await handle.close();
      }
      await rename(temporaryPath, filePath);
    } finally {
      await rm(temporaryPath, { force: true });
    }

    return {
      filePath,
      dataUrl: `data:image/png;base64,${data.toString('base64')}`,
      bytes: data,
      width: info.width,
      height: info.height,
    };
  }
}
