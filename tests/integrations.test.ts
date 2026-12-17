import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import Database from 'better-sqlite3';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { buildEscPosTicket } from '../src/main/services/printer';
import { buildTicketSvg, TicketService } from '../src/main/services/ticket';
import { WhatsAppService } from '../src/main/services/whatsapp';
import type { AppConfig, Order } from '../src/shared/domain';
import {
  applyWhatsAppTemplate,
  buildTicketText,
  buildWhatsAppMessage,
  buildWhatsAppUrl,
  classifyPaperFormat,
  encodeCP437,
  encodeRasterGsV0,
  normalizePhone,
} from '../src/shared/integrations';

const baseOrder: Order = {
  folio: 42,
  cliente_nombre: 'María Pérez',
  cliente_tel: '986 110 7921',
  categoria: 'Celulares',
  marca: 'Samsung',
  modelo: 'Galaxy A54',
  color: 'Negro',
  imei: '351234567890123',
  pin_pass: '1234',
  patron: '1-2-3',
  estado_fisico: 'Rayones laterales',
  falla: 'No enciende',
  servicio_nombre: 'Diagnóstico y reparación',
  ubicacion: 'Estante A-1',
  estatus: 'En reparación',
  costo_repuesto: 300,
  costo_total: 950,
  anticipo: 200,
  saldo: 750,
  metodo_pago: 'Efectivo',
  notas_internas: 'Urgente',
  fecha_ingreso: '2026-12-10 14:35:22',
  fecha_actualizacion: '2026-12-10 15:00:00',
  dias_espera: 0,
};

const baseConfig: AppConfig = {
  identidad: {
    nombre_establecimiento: 'ABCell Tizimin',
    linea_1_ticket: 'ABCell',
    linea_2_ticket: 'Tizimin',
    logo_personalizado: '',
  },
  contacto: { telefono: '986 000 0000', direccion: 'Calle 42, Centro' },
  regional: { simbolo_moneda: '$', formato_fecha: '%d/%m/%Y', formato_hora: '%H:%M' },
  notas: {
    nombre_comercial: 'ABCell Tizimin',
    direccion: 'Calle 42, Centro',
    telefono: '986 000 0000',
    datos_contacto_extra: 'Horario: Lun-Sáb 9:00-18:00',
    encabezado_extra: 'Taller autorizado',
    politicas_garantia: 'Garantía de 30 días en la reparación realizada.',
    texto_agradecimiento: '¡Gracias por su preferencia!',
    pie_pagina_extra: 'Conserva esta nota para recoger tu equipo.',
    ancho_ticket_chars: 32,
    ancho_px: 384,
    tam_logo_px: 128,
    mostrar_logo: false,
    cortar_papel: true,
  },
  whatsapp: {
    codigo_pais: '52',
    plantilla_recibido: 'Hola {cliente}, en {negocio} recibimos tu {equipo} (Folio {folio}) por: {falla}. Total: {total}, Anticipo: {anticipo}, Saldo: {saldo}.',
    plantilla_listo: 'Hola {cliente}, tu {equipo} (Folio {folio}) en {negocio} ya está listo. Saldo: {saldo}.',
    plantilla_recordatorio: 'Hola {cliente}, recuerda tu {equipo} (Folio {folio}) en {negocio}. Saldo: {saldo}.',
    plantilla_custom: 'Hola {cliente}, te escribimos de {negocio} por tu {equipo} (Folio {folio}).',
  },
  apariencia: { tema: 'Lima Pro' },
  seguridad: { salt: '', hash: '' },
  android: { ruta_adb: '' },
};

function configWithLogo(logoPath: string): AppConfig {
  return {
    ...baseConfig,
    identidad: { ...baseConfig.identidad, logo_personalizado: logoPath },
    notas: { ...baseConfig.notas, mostrar_logo: true },
  };
}

let temporaryDir = '';

beforeEach(async () => {
  const root = path.join(os.tmpdir(), 'opencode');
  temporaryDir = await mkdtemp(path.join(root, 'abcell-integrations-'));
});

afterEach(async () => {
  if (temporaryDir) await rm(temporaryDir, { recursive: true, force: true });
});

describe('texto y bytes ESC/POS', () => {
  it('construye todos los campos sin superar 32/44 caracteres', () => {
    for (const format of ['58mm', '80mm'] as const) {
      const width = format === '58mm' ? 32 : 44;
      const text = buildTicketText(baseOrder, baseConfig, { paperFormat: format });
      for (const line of text.split('\n')) {
        expect(Array.from(line).length).toBeLessThanOrEqual(width);
      }
      expect(text).toContain(`FOLIO: #0042`);
      expect(text).toContain('10/12/2026 14:35');
      expect(text).toContain('Estante A-1');
      expect(text.replace(/\s+/gu, ' ')).toContain('Diagnóstico y reparación');
      expect(text).toContain('Garantía de 30 días');
      expect(text).toContain('Horario: Lun-Sáb');
      expect(text).toContain('='.repeat(width));
    }
  });

  it('clasifica impresoras y codifica CP437 con reemplazo explícito', () => {
    expect(classifyPaperFormat('Generic POS80')).toBe('80mm');
    expect(classifyPaperFormat('GOOJPRT PT-210')).toBe('58mm');
    expect(classifyPaperFormat('Custom', '', '', 800)).toBe('80mm');
    expect(Array.from(encodeCP437('AáÑ¿¡😀'))).toEqual([65, 160, 165, 168, 173, 63]);
  });

  it('genera GS v 0 en bloques de 128 filas y empaqueta negro como bit 1', () => {
    const pixels = new Uint8Array(8 * 129);
    pixels.fill(255);
    pixels[0] = 0;
    const encoded = encodeRasterGsV0({ width: 8, height: 129, pixels });
    expect(encoded.length).toBe(145);
    expect(Array.from(encoded.slice(0, 8))).toEqual([0x1d, 0x76, 0x30, 0, 1, 0, 128, 0]);
    expect(encoded[8]).toBe(0x80);
    expect(Array.from(encoded.slice(136, 144))).toEqual([0x1d, 0x76, 0x30, 0, 1, 0, 1, 0]);
  });

  it('prepara logo y ticket ESC/POS sin ejecutar una impresión', async () => {
    const logoPath = path.join(temporaryDir, 'logo.png');
    await sharp({
      create: { width: 32, height: 32, channels: 4, background: { r: 20, g: 120, b: 220, alpha: 0.7 } },
    }).png().toFile(logoPath);
    const result = await buildEscPosTicket(baseOrder, configWithLogo(logoPath), {
      format: '58mm',
      logoBaseDir: temporaryDir,
    });
    expect(result.logoIncluded).toBe(true);
    expect(Array.from(result.bytes.slice(0, 5))).toEqual([0x1b, 0x40, 0x1b, 0x74, 0]);
    expect(Array.from(result.bytes.slice(5, 9))).toEqual([0x1b, 0x61, 1, 0x1d]);
    expect(Array.from(result.bytes.slice(-4))).toEqual([0x1d, 0x56, 0x42, 0]);
  });
});

describe('PNG dinámico del ticket', () => {
  it('no trunca contenido largo y guarda ticket_XXXX.png con sus bytes reales', async () => {
    const logoPath = path.join(temporaryDir, 'logo.png');
    await sharp({
      create: { width: 48, height: 48, channels: 4, background: { r: 2, g: 132, b: 199, alpha: 1 } },
    }).png().toFile(logoPath);
    const longOrder: Order = {
      ...baseOrder,
      falla: `${'Falla extensa con descripción completa. '.repeat(180)}FIN_DE_FALLA`,
    };
    const config = configWithLogo(logoPath);
    const svg = buildTicketSvg(longOrder, config, { width: 800 });
    expect(svg.height).toBeGreaterThan(2600);
    expect(svg.svg).toContain('Estante A-1');
    expect(svg.svg).toContain('Horario: Lun-Sáb 9:00-18:00');
    expect(svg.svg).toContain('Conserva esta nota');
    expect(svg.svg).toContain('FIN_DE_FALLA');

    const service = new TicketService({ dataDir: temporaryDir, width: 800 });
    const result = await service.generateTicket(longOrder, config);
    expect(result.filePath).toBe(path.join(temporaryDir, 'tickets', 'ticket_0042.png'));
    expect(result.width).toBe(800);
    expect(result.height).toBeGreaterThan(2600);
    expect(result.dataUrl.startsWith('data:image/png;base64,')).toBe(true);
    const metadata = await sharp(result.bytes).metadata();
    expect(metadata.width).toBe(result.width);
    expect(metadata.height).toBe(result.height);
    const saved = await readFile(result.filePath);
    expect(saved.equals(Buffer.from(result.bytes))).toBe(true);
  });
});

describe('WhatsApp', () => {
  it('normaliza teléfonos, sustituye placeholders y crea wa.me codificado', () => {
    expect(normalizePhone('986 110 7921', '52')).toBe('529861107921');
    expect(normalizePhone('5219861107921', '52')).toBe('529861107921');
    expect(normalizePhone('+1 202 555 0199', '52')).toBe('12025550199');
    for (const type of ['recibido', 'listo', 'recordatorio', 'custom'] as const) {
      const message = buildWhatsAppMessage(type, baseOrder, baseConfig);
      expect(message).toContain('#0042');
      expect(message).toContain('ABCell Tizimin');
      expect(message).not.toMatch(/\{(cliente|negocio|equipo|folio|falla|total|anticipo|saldo)\}/u);
    }
    expect(applyWhatsAppTemplate('Hola {cliente} {desconocido}', { cliente: 'Ana' }))
      .toBe('Hola Ana {desconocido}');
    const url = buildWhatsAppUrl('986 110 7921', 'Hola ¿listo?', '52');
    expect(url).toBe('https://wa.me/529861107921?text=Hola%20%C2%BFlisto%3F');
    expect(buildWhatsAppUrl('', 'Hola', '52')).toBe('https://wa.me/?text=Hola');
  });

  it('persiste estados honestos y conserva abierta la conexión compartida', async () => {
    const db = new Database(':memory:');
    const opened: string[] = [];
    try {
      const service = new WhatsAppService(db, {
        openExternal: async (url) => { opened.push(url); },
        now: () => new Date(2026, 11, 10, 16, 45),
      });
      const openedResult = await service.openWhatsApp('listo', baseOrder, baseConfig);
      expect(openedResult.ok).toBe(true);
      expect(openedResult.estado).toBe('Abierto en WA');
      expect(openedResult.mensaje).toContain('no confirma');
      expect(opened).toHaveLength(1);
      expect(service.listarNotificaciones('0042')[0]?.estado).toBe('Abierto en WA');
      expect(service.listarNotificaciones()[0]?.fecha).toBe('10/12/2026 16:45');
      expect(db.open).toBe(true);
      expect(db.prepare('SELECT 1 AS ok').get()).toEqual({ ok: 1 });

      const rejected = new WhatsAppService(db, {
        openExternal: async () => { throw new Error('Sin aplicación registrada'); },
      });
      const failedResult = await rejected.openWhatsApp('custom', baseOrder, baseConfig);
      expect(failedResult.ok).toBe(false);
      expect(failedResult.estado).toBe('Error al abrir WA');
      expect(failedResult.mensaje).toContain('No se envió');
      expect(db.open).toBe(true);
      expect(service.listarNotificaciones('Error al abrir')).toHaveLength(1);
    } finally {
      db.close();
    }
  });
});
