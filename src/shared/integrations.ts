import type { AppConfig, Order } from './domain';

export type PaperFormat = '58mm' | '80mm';
export type WhatsAppMessageType = 'recibido' | 'listo' | 'recordatorio' | 'custom';
export type WhatsAppNotificationStatus = 'Abierto en WA' | 'Error al abrir WA' | 'Pendiente';

export interface PrinterInfo {
  name: string;
  driverName: string;
  portName: string;
  paperName: string;
  paperWidthTenthsMm: number;
  format: PaperFormat;
  isDefault: boolean;
  isOffline: boolean;
  status: string;
}

export interface PrinterListResult {
  printers: PrinterInfo[];
  defaultPrinter: string;
  selectedPrinter: string;
  activePrinter: string;
  message: string;
}

export interface PrintTicketOptions {
  printerName?: string;
  cutPaper?: boolean;
  timeoutMs?: number;
}

export interface PrintResult {
  ok: boolean;
  status: 'enviado' | 'error';
  printerName: string;
  bytesWritten: number;
  message: string;
  format?: PaperFormat;
}

export interface RasterBitmap {
  width: number;
  height: number;
  /** Un byte por píxel, en escala de grises y ordenados por filas. */
  pixels: Uint8Array;
}

export interface TicketTextOptions {
  paperFormat?: PaperFormat;
  widthChars?: number;
  includeBusinessName?: boolean;
}

export interface TicketImageResult {
  filePath: string;
  dataUrl: string;
  bytes: Uint8Array;
  width: number;
  height: number;
}

export interface WhatsAppNotification {
  id: number;
  folio: number;
  cliente_nombre: string;
  telefono: string;
  tipo: string;
  mensaje: string;
  estado: string;
  fecha: string;
}

export interface NewWhatsAppNotification {
  folio: number;
  clienteNombre: string;
  telefono: string;
  tipo: WhatsAppMessageType | string;
  mensaje: string;
  estado: WhatsAppNotificationStatus;
  fecha?: string;
}

export interface WhatsAppOpenResult {
  ok: boolean;
  url: string;
  estado: WhatsAppNotificationStatus;
  mensaje: string;
  notificationId?: number;
  persistenceError?: string;
}

export interface IntegrationSettings {
  businessName: string;
  address: string;
  phone: string;
  extraContact: string;
  extraHeader: string;
  warranty: string;
  thanks: string;
  extraFooter: string;
  currencySymbol: string;
  logoPath: string;
  showLogo: boolean;
  cutPaper: boolean;
  countryCode: string;
  templates: Record<WhatsAppMessageType, string>;
}

export const PAPER_PARAMETERS: Readonly<Record<PaperFormat, {
  widthChars: number;
  widthPx: number;
  logoPx: number;
}>> = {
  '58mm': { widthChars: 32, widthPx: 384, logoPx: 128 },
  '80mm': { widthChars: 44, widthPx: 512, logoPx: 148 },
};

export const DEFAULT_WHATSAPP_TEMPLATES: Readonly<Record<WhatsAppMessageType, string>> = {
  recibido: 'Hola {cliente}, en {negocio} recibimos tu {equipo} (Folio {folio}) por: {falla}. Total: {total}, Anticipo: {anticipo}, Saldo: {saldo}.',
  listo: 'Hola {cliente}, tu {equipo} (Folio {folio}) en {negocio} ya está listo para entrega. Saldo pendiente: {saldo}.',
  recordatorio: 'Hola {cliente}, te recordamos que tu {equipo} (Folio {folio}) está listo en {negocio}. Saldo pendiente: {saldo}.',
  custom: 'Hola {cliente}, te escribimos de {negocio} respecto a tu {equipo} (Folio {folio}).',
};

const RE_80MM = /(^|[^0-9])(80\s*mm|pos[-\s_]*80|xp[-\s_]*80|rp[-\s_]*80|tp[-\s_]*80|ec[-\s_]*pm[-\s_]*80|atp[-\s_]*80|tm[-\s_]*t88|tm[-\s_]*t82|tm[-\s_]*m30|srp[-\s_]*3[35]0|tsp\s*1[04]|ct[-\s_]*s310|72\s*mm|80c\b)/iu;
const RE_58MM = /(^|[^0-9])(58\s*mm|pos[-\s_]*58|xp[-\s_]*58|rp[-\s_]*58|tp[-\s_]*58|ec[-\s_]*pm[-\s_]*58|pt[-\s_]*210|tm[-\s_]*t20|mtp[-\s_]*(ii|2|3)|goojprt|48\s*mm|58c\b)/iu;

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord {
  return (typeof value === 'object' && value !== null) ? value as UnknownRecord : {};
}

function valueAtPath(source: unknown, path: string): unknown {
  let current: unknown = source;
  for (const part of path.split('.')) {
    if (typeof current !== 'object' || current === null) return undefined;
    current = (current as UnknownRecord)[part];
  }
  return current;
}

function textValue(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return undefined;
}

function configText(config: AppConfig, paths: readonly string[]): string | undefined {
  for (const path of paths) {
    const text = textValue(valueAtPath(config, path));
    if (text !== undefined) return text;
  }
  return undefined;
}

function firstConfigText(config: AppConfig, paths: readonly string[], fallback = ''): string {
  for (const path of paths) {
    const text = configText(config, [path]);
    if (text) return text;
  }
  return fallback;
}

function booleanValue(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (['false', '0', 'no', 'off'].includes(normalized)) return false;
    if (['true', '1', 'si', 'sí', 'on'].includes(normalized)) return true;
  }
  return fallback;
}

function numericValue(value: unknown, fallback = 0): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value.replace(',', '.'));
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

export function orderText(order: Order, ...keys: readonly string[]): string {
  const source = asRecord(order);
  for (const key of keys) {
    const text = textValue(source[key]);
    if (text !== undefined && text !== '') return text;
  }
  return '';
}

export function orderNumber(order: Order, ...keys: readonly string[]): number {
  const source = asRecord(order);
  for (const key of keys) {
    if (source[key] !== undefined && source[key] !== null && source[key] !== '') {
      return numericValue(source[key]);
    }
  }
  return 0;
}

export function orderFolio(order: Order): number {
  return Math.max(0, Math.trunc(orderNumber(order, 'folio', 'id')));
}

export function formatFolio(folio: unknown): string {
  const normalized = Math.max(0, Math.trunc(numericValue(folio)));
  return String(normalized).padStart(4, '0');
}

export function formatMoney(value: unknown, currencySymbol = '$'): string {
  const amount = numericValue(value);
  return `${currencySymbol}${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    useGrouping: true,
  })}`;
}

export function formatTicketDate(value: unknown): string {
  const text = textValue(value) ?? '';
  if (!text) return '';

  const isoLike = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+))?)/.exec(text);
  if (isoLike) {
    const [, year, month, day, hour, minute] = isoLike;
    const date = `${day}/${month}/${year}`;
    return (hour !== undefined && minute !== undefined) ? `${date} ${hour}:${minute}` : date;
  }

  const localLike = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(text);
  if (localLike) {
    const [, day, month, year, hour, minute] = localLike;
    const date = `${(day ?? '').padStart(2, '0')}/${(month ?? '').padStart(2, '0')}/${year}`;
    return (hour !== undefined && minute !== undefined) ? `${date} ${hour.padStart(2, '0')}:${minute}` : date;
  }

  const parsed = new Date(text);
  if (!Number.isNaN(parsed.getTime())) {
    const pad = (part: number): string => String(part).padStart(2, '0');
    return `${pad(parsed.getDate())}/${pad(parsed.getMonth() + 1)}/${parsed.getFullYear()} ${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
  }
  return text.slice(0, 16);
}

export function resolveIntegrationSettings(config: AppConfig): IntegrationSettings {
  const template = (type: WhatsAppMessageType, ...aliases: readonly string[]): string => {
    const paths = [`whatsapp.plantilla_${type}`, `whatsapp.${type}`, ...aliases];
    return configText(config, paths) ?? DEFAULT_WHATSAPP_TEMPLATES[type];
  };

  return {
    businessName: firstConfigText(config, [
      'notas.nombre_comercial',
      'identidad.nombre_establecimiento',
      'businessName',
      'nombreComercial',
    ], 'ABCell Tizimin'),
    address: firstConfigText(config, [
      'notas.direccion',
      'contacto.direccion',
      'address',
      'direccion',
    ]),
    phone: firstConfigText(config, [
      'notas.telefono',
      'contacto.telefono',
      'phone',
      'telefono',
    ]),
    extraContact: firstConfigText(config, ['notas.datos_contacto_extra', 'datosContactoExtra']),
    extraHeader: firstConfigText(config, ['notas.encabezado_extra', 'encabezadoExtra']),
    warranty: firstConfigText(config, ['notas.politicas_garantia', 'politicasGarantia', 'warranty']),
    thanks: firstConfigText(config, ['notas.texto_agradecimiento', 'textoAgradecimiento'], '¡Gracias por su preferencia!'),
    extraFooter: firstConfigText(config, ['notas.pie_pagina_extra', 'piePaginaExtra']),
    currencySymbol: firstConfigText(config, ['regional.simbolo_moneda', 'currencySymbol', 'simboloMoneda'], '$'),
    logoPath: firstConfigText(config, [
      'identidad.logo_personalizado',
      'identidad.logoPath',
      'logoPath',
      'logoPersonalizado',
    ]),
    showLogo: booleanValue(
      valueAtPath(config, 'notas.mostrar_logo') ?? valueAtPath(config, 'showLogo'),
      true,
    ),
    cutPaper: booleanValue(
      valueAtPath(config, 'notas.cortar_papel') ?? valueAtPath(config, 'cutPaper'),
      true,
    ),
    countryCode: firstConfigText(config, ['whatsapp.codigo_pais', 'countryCode', 'codigoPais'], '52'),
    templates: {
      recibido: template('recibido', 'plantillaRecibido'),
      listo: template('listo', 'plantillaListo'),
      recordatorio: template('recordatorio', 'plantillaRecordatorio'),
      custom: template('custom', 'plantillaCustom', 'whatsapp.plantilla_custom'),
    },
  };
}

export function classifyPaperFormat(
  printerName = '',
  driverName = '',
  paperName = '',
  paperWidthTenthsMm = 0,
): PaperFormat {
  const text = `${printerName} ${driverName} ${paperName}`.trim();
  if (RE_80MM.test(text)) return '80mm';
  if (RE_58MM.test(text)) return '58mm';

  const width = Math.trunc(numericValue(paperWidthTenthsMm));
  if (width >= 650 && width <= 950) return '80mm';
  if (width >= 380 && width < 650) return '58mm';
  return '58mm';
}

/** Envuelve sin truncar, incluso cuando una palabra supera el ancho disponible. */
export function wrapText(text: unknown, width: number): string[] {
  const normalizedWidth = Math.max(1, Math.trunc(numericValue(width, 1)));
  const source = String(valueAtPath({ value: text }, 'value') ?? '');
  const output: string[] = [];

  for (const paragraph of source.replace(/\r\n/gu, '\n').split('\n')) {
    const words = paragraph.trim() ? paragraph.trim().split(/\s+/u) : [];
    if (words.length === 0) {
      output.push('');
      continue;
    }

    let current = '';
    for (const originalWord of words) {
      let word = originalWord;
      while (Array.from(word).length > normalizedWidth) {
        if (current) {
          output.push(current);
          current = '';
        }
        const characters = Array.from(word);
        output.push(characters.slice(0, normalizedWidth).join(''));
        word = characters.slice(normalizedWidth).join('');
      }

      const candidate = current ? `${current} ${word}` : word;
      if (Array.from(candidate).length <= normalizedWidth) {
        current = candidate;
      } else {
        if (current) output.push(current);
        current = word;
      }
    }
    if (current) output.push(current);
  }
  return output.length > 0 ? output : [''];
}

function centerLine(line: string, width: number): string {
  const length = Array.from(line).length;
  const left = Math.max(0, Math.floor((width - length) / 2));
  const right = Math.max(0, width - length - left);
  return `${' '.repeat(left)}${line}${' '.repeat(right)}`;
}

function appendWrapped(lines: string[], text: unknown, width: number): void {
  lines.push(...wrapText(textValue(text) ?? '', width));
}

function appendCentered(lines: string[], text: unknown, width: number): void {
  for (const line of wrapText(textValue(text) ?? '', width)) {
    lines.push(centerLine(line, width));
  }
}

function appendAmount(lines: string[], label: string, amount: number, symbol: string, width: number): void {
  const value = formatMoney(amount, symbol);
  const spaces = width - Array.from(label).length - Array.from(value).length;
  if (spaces >= 1) {
    lines.push(`${label}${' '.repeat(spaces)}${value}`);
    return;
  }
  appendWrapped(lines, label, width);
  for (const line of wrapText(value, width)) {
    lines.push(line.padStart(width, ' '));
  }
}

export function buildTicketText(
  order: Order,
  config: AppConfig,
  options: TicketTextOptions = {},
): string {
  const settings = resolveIntegrationSettings(config);
  const width = Math.max(8, Math.trunc(options.widthChars ?? PAPER_PARAMETERS[options.paperFormat ?? '58mm'].widthChars));
  const separator = '-'.repeat(width);
  const doubleSeparator = '='.repeat(width);
  const lines: string[] = [];

  if (options.includeBusinessName ?? true) appendCentered(lines, settings.businessName.toUpperCase(), width);
  if (settings.address) appendCentered(lines, settings.address, width);
  if (settings.phone) appendCentered(lines, `Tel/WA: ${settings.phone}`, width);
  if (settings.extraContact) appendCentered(lines, settings.extraContact, width);
  if (settings.extraHeader) appendCentered(lines, settings.extraHeader, width);

  lines.push(doubleSeparator);
  lines.push(`FOLIO: #${formatFolio(orderFolio(order))}`);
  const date = formatTicketDate(orderText(order, 'fecha', 'fecha_ingreso', 'fechaIngreso'));
  if (date) appendWrapped(lines, `FECHA: ${date}`, width);
  appendWrapped(lines, `ESTATUS: ${orderText(order, 'estatus', 'status') || 'Recibido'}`, width);
  lines.push(separator);

  appendWrapped(lines, `CLIENTE: ${orderText(order, 'cliente_nombre', 'clienteNombre')}`, width);
  const customerPhone = orderText(order, 'cliente_tel', 'clienteTel', 'telefono');
  if (customerPhone) appendWrapped(lines, `TEL: ${customerPhone}`, width);
  lines.push(separator);

  const device = `${orderText(order, 'marca')} ${orderText(order, 'modelo')}`.trim();
  appendWrapped(lines, `EQUIPO: ${device}`, width);
  const service = orderText(order, 'servicio_nombre', 'servicioNombre');
  if (service) appendWrapped(lines, `SERVICIO: ${service}`, width);
  const color = orderText(order, 'color');
  if (color && color.toUpperCase() !== 'N/A') appendWrapped(lines, `COLOR: ${color}`, width);
  const serial = orderText(order, 'imei', 'serie');
  if (serial) appendWrapped(lines, `IMEI/SERIE: ${serial}`, width);
  const pin = orderText(order, 'pin_pass', 'pinPass');
  if (pin) appendWrapped(lines, `PIN/PASS: ${pin}`, width);
  const pattern = orderText(order, 'patron', 'patron');
  if (pattern && pattern !== 'Sin patron') appendWrapped(lines, `PATRON: ${pattern}`, width);
  const location = orderText(order, 'ubicacion', 'ubicacion');
  if (location) appendWrapped(lines, `UBICACION: ${location}`, width);
  const physicalState = orderText(order, 'estado_fisico', 'estadoFisico');
  if (physicalState) {
    lines.push('ESTADO FISICO:');
    appendWrapped(lines, physicalState, width);
  }
  lines.push('FALLA / SERVICIO:');
  appendWrapped(lines, orderText(order, 'falla', 'descripcion_falla'), width);
  lines.push(separator);

  appendAmount(lines, 'TOTAL:', orderNumber(order, 'costo_total', 'costoTotal'), settings.currencySymbol, width);
  appendAmount(lines, 'ANTICIPO:', orderNumber(order, 'anticipo'), settings.currencySymbol, width);
  appendAmount(lines, 'SALDO:', orderNumber(order, 'saldo'), settings.currencySymbol, width);
  lines.push(doubleSeparator);

  if (settings.warranty) {
    appendCentered(lines, 'GARANTIA Y CONDICIONES', width);
    appendWrapped(lines, settings.warranty, width);
    lines.push(separator);
  }
  if (settings.thanks) appendCentered(lines, settings.thanks, width);
  if (settings.extraFooter) appendCentered(lines, settings.extraFooter, width);
  return `${lines.join('\n')}\n\n\n`;
}

// Tabla estándar CP437 para 0x80-0xFF. ASCII (0x00-0x7F) se conserva directamente.
const CP437_HIGH = [
  'Ç','ü','é','â','ä','à','å','ç','ê','ë','è','ï','î','ì','Ä','Å',
  'É','æ','Æ','ô','ö','ò','û','ù','ÿ','Ö','Ü','ø','£','Ø','×','ƒ',
  'á','í','ó','ú','ñ','Ñ','ª','º','¿','⌐','¬','½','¼','¡','«','»',
  '░','▒','▓','│','┤','╡','╢','╖','╕','╣','║','╗','╝','╜','╛','┐',
  '└','┴','┬','├','─','┼','╞','╟','╚','╔','╩','╦','╠','═','╬','╧',
  '╨','╤','╥','╙','╘','╒','╓','╫','╪','┘','┌','█','▄','▌','▐','▀',
  'α','ß','Γ','π','Σ','σ','µ','τ','Φ','Θ','Ω','δ','∞','φ','ε','∩',
  '≡','±','≥','≤','⌠','⌡','÷','≈','°','∙','·','√','ⁿ','²','■','\u00a0',
]

// Mapa inverso para codificación rápida
const CP437_REVERSE = new Map<string, number>()
for (let i = 0; i < CP437_HIGH.length; i++) {
  CP437_REVERSE.set(CP437_HIGH[i] ?? ' ', 0x80 + i)
}

/** Codifica texto a CP437 (byte array) para impresión ESC/POS. */
export function encodeCP437(text: string): Uint8Array {
  const bytes: number[] = []
  for (const character of text) {
    const codePoint = character.codePointAt(0) ?? 0
    if (codePoint <= 0x7f) {
      bytes.push(codePoint)
    } else {
      bytes.push(CP437_REVERSE.get(character) ?? 0x3f)
    }
  }
  return Uint8Array.from(bytes)
}

/** Codifica GS v 0 (raster) en bloques de hasta 128 filas, con bit 1 = negro. */
export function encodeRasterGsV0(bitmap: RasterBitmap): Uint8Array {
  const width = Math.trunc(bitmap.width);
  const height = Math.trunc(bitmap.height);
  if (width <= 0 || height <= 0 || bitmap.pixels.length < width * height) {
    throw new Error('El mapa de bits para ESC/POS no tiene dimensiones o píxeles válidos.');
  }

  const widthBytes = Math.ceil(width / 8);
  const output: number[] = [];
  for (let firstRow = 0; firstRow < height; firstRow += 128) {
    const rows = Math.min(128, height - firstRow);
    output.push(0x1d, 0x76, 0x30, 0x00,
      widthBytes & 0xff, (widthBytes >> 8) & 0xff,
      rows & 0xff, (rows >> 8) & 0xff);

    for (let row = 0; row < rows; row += 1) {
      const sourceRow = firstRow + row;
      for (let byteColumn = 0; byteColumn < widthBytes; byteColumn += 1) {
        let packed = 0;
        for (let bit = 0; bit < 8; bit += 1) {
          const x = byteColumn * 8 + bit;
          if (x >= width) continue;
          const pixel = bitmap.pixels[sourceRow * width + x] ?? 255;
          if (pixel < 128) packed |= 0x80 >> bit;
        }
        output.push(packed);
      }
    }
  }
  return Uint8Array.from(output);
}

export function normalizePhone(phone: unknown, countryCode = '52'): string {
  const digits = String(phone ?? '').replace(/\D/gu, '');
  if (!digits) return '';
  const country = String(countryCode ?? '52').replace(/\D/gu, '') || '52';
  if (digits.length === 10) return `${country}${digits}`;
  // Formato movil mexicano heredado: 52 + 1 + 10 dígitos (13 en total).
  if ((digits.length === 13 || digits.length === 12) && digits.startsWith('521')) {
    return `52${digits.slice(3)}`;
  }
  return digits;
}

export function applyWhatsAppTemplate(
  template: string,
  values: Readonly<Record<string, string>>,
): string {
  return template.replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/gu, (placeholder, key: string) => (
    Object.hasOwn(values, key) ? (values[key] ?? '') : placeholder
  ));
}

export function buildWhatsAppMessage(
  type: WhatsAppMessageType,
  order: Order,
  config: AppConfig,
): string {
  const settings = resolveIntegrationSettings(config);
  const device = `${orderText(order, 'marca')} ${orderText(order, 'modelo')}`.trim();
  const template = settings.templates[type];
  return applyWhatsAppTemplate(template, {
    cliente: orderText(order, 'cliente_nombre', 'clienteNombre') || 'Cliente',
    negocio: firstConfigText(config, [
      'identidad.nombre_establecimiento',
      'notas.nombre_comercial',
      'businessName',
    ], settings.businessName),
    equipo: device,
    folio: `#${formatFolio(orderFolio(order))}`,
    falla: orderText(order, 'falla', 'descripcion_falla'),
    total: formatMoney(orderNumber(order, 'costo_total', 'costoTotal'), settings.currencySymbol),
    anticipo: formatMoney(orderNumber(order, 'anticipo'), settings.currencySymbol),
    saldo: formatMoney(orderNumber(order, 'saldo'), settings.currencySymbol),
    fecha: formatTicketDate(orderText(order, 'fecha_ingreso', 'fecha', 'fechaIngreso')),
    estatus: orderText(order, 'estatus', 'status'),
    ubicacion: orderText(order, 'ubicacion', 'ubicacion'),
  });
}

export function buildWhatsAppUrl(phone: unknown, message: string, countryCode = '52'): string {
  const normalized = normalizePhone(phone, countryCode);
  const recipient = normalized ? `/${normalized}` : '/';
  return `https://wa.me${recipient}?text=${encodeURIComponent(message)}`;
}
