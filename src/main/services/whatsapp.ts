import type Database from 'better-sqlite3';
import { execFileSync } from 'node:child_process';

import type { AppConfig, Order } from '../../shared/domain';
import {
  buildWhatsAppMessage,
  buildWhatsAppUrl,
  normalizePhone,
  orderFolio,
  orderText,
  resolveIntegrationSettings,
  type NewWhatsAppNotification,
  type WhatsAppMessageType,
  type WhatsAppNotification,
  type WhatsAppOpenResult,
} from '../../shared/integrations';

export type ExternalUrlOpener = (url: string) => Promise<void>;

export interface WhatsAppServiceOptions {
  /** Inyección para pruebas; la implementación real usa Electron shell.openExternal. */
  openExternal?: ExternalUrlOpener;
  now?: () => Date;
  /** Inyección para pruebas; la implementación real detecta WhatsApp en Windows. */
  isWhatsAppInstalled?: () => boolean;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function detectWhatsAppInstalled(): boolean {
  if (process.platform !== 'win32') return false;
  for (const key of ['HKCU\\Software\\Classes\\whatsapp', 'HKCR\\whatsapp']) {
    try {
      execFileSync('reg', ['query', key], { stdio: 'ignore', windowsHide: true });
      return true;
    } catch {
      // Probar la siguiente ubicación del registro.
    }
  }
  return false;
}

function buildWhatsAppDeepLink(phone: string, message: string): string {
  const query = phone
    ? `phone=${encodeURIComponent(phone)}&text=${encodeURIComponent(message)}`
    : `text=${encodeURIComponent(message)}`;
  return `whatsapp://send?${query}`;
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value : (value === undefined || value === null ? '' : String(value));
}

function numberValue(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function localDateTime(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} `
    + `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export class WhatsAppService {
  private readonly openExternal: ExternalUrlOpener;
  private readonly now: () => Date;
  private readonly isWhatsAppInstalled: () => boolean;

  constructor(
    private readonly db: Database.Database,
    options: WhatsAppServiceOptions = {},
  ) {
    this.openExternal = options.openExternal ?? (async (url: string): Promise<void> => {
      const { shell } = await import('electron');
      await shell.openExternal(url);
    });
    this.now = options.now ?? (() => new Date());
    this.isWhatsAppInstalled = options.isWhatsAppInstalled ?? detectWhatsAppInstalled;
    this.ensureSchema();
  }

  private ensureSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS notificaciones_wa (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        folio INTEGER DEFAULT 0,
        cliente_nombre TEXT DEFAULT '',
        telefono TEXT DEFAULT '',
        tipo TEXT DEFAULT '',
        mensaje TEXT DEFAULT '',
        estado TEXT DEFAULT 'Pendiente',
        fecha TEXT NOT NULL
      )
    `);
    const columns = this.db.prepare('PRAGMA table_info(notificaciones_wa)').all() as Array<Record<string, unknown>>;
    if (!columns.some((column) => column.name === 'estado')) {
      this.db.exec("ALTER TABLE notificaciones_wa ADD COLUMN estado TEXT DEFAULT 'Pendiente'");
    }
  }

  buildMessage(type: WhatsAppMessageType, order: Order, config: AppConfig): string {
    return buildWhatsAppMessage(type, order, config);
  }

  buildUrl(phone: unknown, message: string, config: AppConfig): string {
    return buildWhatsAppUrl(phone, message, resolveIntegrationSettings(config).countryCode);
  }

  /** Inserta usando la conexión recibida; no la cierra ni abre otra conexión. */
  registrarNotificacion(notification: NewWhatsAppNotification): number {
    const result = this.db.prepare(`
      INSERT INTO notificaciones_wa
        (folio, cliente_nombre, telefono, tipo, mensaje, fecha, estado)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      Math.max(0, Math.trunc(numberValue(notification.folio))),
      notification.clienteNombre,
      notification.telefono,
      notification.tipo,
      notification.mensaje,
      notification.fecha || localDateTime(this.now()),
      notification.estado,
    );
    return numberValue(result.lastInsertRowid);
  }

  listarNotificaciones(busqueda = ''): WhatsAppNotification[] {
    const like = `%${busqueda.trim()}%`;
    const rows = this.db.prepare(`
      SELECT id, folio, cliente_nombre, telefono, tipo, mensaje, fecha, estado
      FROM notificaciones_wa
      WHERE CAST(folio AS TEXT) LIKE ? 
         OR cliente_nombre LIKE ? 
         OR telefono LIKE ? 
         OR tipo LIKE ? 
         OR mensaje LIKE ? 
         OR estado LIKE ? 
      ORDER BY id DESC
    `).all(like, like, like, like, like, like) as unknown[];

    return rows.map((row): WhatsAppNotification => {
      const value = asRecord(row);
      return {
        id: numberValue(value.id),
        folio: numberValue(value.folio),
        cliente_nombre: stringValue(value.cliente_nombre),
        telefono: stringValue(value.telefono),
        tipo: stringValue(value.tipo),
        mensaje: stringValue(value.mensaje),
        estado: stringValue(value.estado),
        fecha: stringValue(value.fecha),
      };
    });
  }

  private persistOpenResult(
    order: Order,
    type: WhatsAppMessageType,
    phone: string,
    message: string,
    estado: NewWhatsAppNotification['estado'],
  ): { id?: number; error?: string } {
    try {
      return {
        id: this.registrarNotificacion({
          folio: orderFolio(order),
          clienteNombre: orderText(order, 'cliente_nombre', 'clienteNombre'),
          telefono: phone,
          tipo: type,
          mensaje: message,
          estado,
        }),
      };
    } catch (error) {
      return { error: errorMessage(error) };
    }
  }

  /**
   * Abre wa.me y registra el resultado. No envía mensajes, no copia imágenes y no afirma entrega.
   * La copia del PNG al portapapeles pertenece a la orquestación IPC posterior.
   */
  async openWhatsApp(
    type: WhatsAppMessageType,
    order: Order,
    config: AppConfig,
    phone = '',
  ): Promise<WhatsAppOpenResult> {
    const settings = resolveIntegrationSettings(config);
    const recipient = normalizePhone(
      phone || orderText(order, 'cliente_tel', 'clienteTel', 'telefono'),
      settings.countryCode,
    );
    const message = this.buildMessage(type, order, config);
    const url = this.isWhatsAppInstalled()
      ? buildWhatsAppDeepLink(recipient, message)
      : buildWhatsAppUrl(recipient, message, settings.countryCode);

    try {
      await this.openExternal(url);
    } catch (error) {
      const persisted = this.persistOpenResult(order, type, recipient, message, 'Error al abrir WA');
      return {
        ok: false,
        url,
        estado: 'Error al abrir WA',
        mensaje: `Windows no aceptó la apertura de WhatsApp: ${errorMessage(error)}. No se envió ningún mensaje.`,
        ...(persisted.id !== undefined ? { notificationId: persisted.id } : {}),
        ...(persisted.error !== undefined ? { persistenceError: persisted.error } : {}),
      };
    }

    const persisted = this.persistOpenResult(order, type, recipient, message, 'Abierto en WA');
    return {
      ok: true,
      url,
      estado: 'Abierto en WA',
      mensaje: 'Windows aceptó abrir WhatsApp. Esto no confirma que el mensaje se haya enviado ni entregado.',
      ...(persisted.id !== undefined ? { notificationId: persisted.id } : {}),
      ...(persisted.error !== undefined ? { persistenceError: persisted.error } : {}),
    };
  }
}
