import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { dirname, isAbsolute, resolve } from 'node:path'
import { createHash, pbkdf2Sync, randomBytes, timingSafeEqual } from 'node:crypto'
import sharp from 'sharp'
import {
  COLOR_MODES,
  LEGACY_THEMES,
  type AppConfig,
  type AppConfigPatch,
  type AppTheme,
  type ColorMode,
  type WhatsAppNotificationType,
  type WorkshopConfigDTO
} from '../../shared/domain'

type ConfigRecord = Record<string, unknown>

export const MASTER_CODE_ITERATIONS = 120_000

export const DEFAULT_CONFIG: AppConfig = {
  identidad: {
    nombre_establecimiento: 'ABCell Tizimin',
    linea_1_ticket: 'ABCell',
    linea_2_ticket: 'TIZIMIN',
    logo_personalizado: ''
  },
  contacto: {
    telefono: '',
    direccion: ''
  },
  regional: {
    simbolo_moneda: '$',
    formato_fecha: '%d/%m/%Y',
    formato_hora: '%H:%M'
  },
  notas: {
    nombre_comercial: 'ABCell Tizimin',
    direccion: '',
    telefono: '',
    datos_contacto_extra: '',
    encabezado_extra: '',
    politicas_garantia: '',
    texto_agradecimiento: '¡Gracias por su preferencia!',
    pie_pagina_extra: '',
    ancho_ticket_chars: 32,
    ancho_px: 384,
    tam_logo_px: 128,
    mostrar_logo: true,
    cortar_papel: true
  },
  whatsapp: {
    codigo_pais: '52',
    plantilla_recibido:
      'Hola {cliente}, en {negocio} recibimos tu {equipo} (Folio {folio}) por: {falla}. Total: {total}, Anticipo: {anticipo}, Saldo: {saldo}.',
    plantilla_listo:
      'Hola {cliente}, tu {equipo} (Folio {folio}) en {negocio} ya esta listo para entrega. Saldo pendiente: {saldo}.',
    plantilla_recordatorio:
      'Hola {cliente}, te recordamos que tu {equipo} (Folio {folio}) esta listo en {negocio}. Saldo pendiente: {saldo}.',
    plantilla_custom:
      'Hola {cliente}, te escribimos de {negocio} respecto a tu {equipo} (Folio {folio}).'
  },
  apariencia: {
    tema: 'Lima Pro'
  },
  seguridad: {
    salt: '',
    hash: ''
  },
  android: {
    ruta_adb: ''
  }
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor'])

function isPlainObject(value: unknown): value is ConfigRecord {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value) as object | null
  return prototype === Object.prototype || prototype === null
}

function cloneJsonValue<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((entry) => cloneJsonValue(entry)) as unknown as T
  }
  if (isPlainObject(value)) {
    const copy: ConfigRecord = Object.create(null) as ConfigRecord
    for (const [key, entry] of Object.entries(value)) {
      if (!FORBIDDEN_KEYS.has(key)) copy[key] = cloneJsonValue(entry)
    }
    return copy as unknown as T
  }
  return value
}

function createDefaultConfig(): AppConfig {
  return cloneJsonValue(DEFAULT_CONFIG)
}

/** Merge que conserva claves futuras sin romper los tipos conocidos ni prototipos. */
function secureMerge(target: ConfigRecord, source: ConfigRecord): void {
  for (const [key, incoming] of Object.entries(source)) {
    if (FORBIDDEN_KEYS.has(key)) continue
    const current = target[key]
    if (isPlainObject(current)) {
      if (isPlainObject(incoming)) secureMerge(current, incoming)
      continue
    }
    if (isPlainObject(incoming)) {
      // Secciones desconocidas sí se conservan; una sección conocida nunca
      // llega aquí porque su valor por defecto ya es un objeto.
      target[key] = cloneJsonValue(incoming)
      continue
    }
    if (current !== undefined && typeof current !== typeof incoming) continue
    if (
      typeof current === 'number' &&
      (typeof incoming !== 'number' || !Number.isFinite(incoming))
    ) {
      continue
    }
    target[key] = cloneJsonValue(incoming)
  }
}

function atomicWrite(path: string, content: string | Buffer): void {
  mkdirSync(dirname(path), { recursive: true })
  const temporary = `${path}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`
  let descriptor: number | undefined
  try {
    descriptor = openSync(temporary, 'wx')
    if (typeof content === 'string') writeFileSync(descriptor, content, 'utf8')
    else writeFileSync(descriptor, content)
    fsyncSync(descriptor)
    closeSync(descriptor)
    descriptor = undefined
    renameSync(temporary, path)
  } finally {
    if (descriptor !== undefined) closeSync(descriptor)
    if (existsSync(temporary)) rmSync(temporary, { force: true })
  }
}

function hashCode(code: string, saltHex: string): string {
  const salt = Buffer.from(saltHex, 'hex')
  if (salt.length !== 16 || salt.toString('hex') !== saltHex.toLowerCase()) {
    throw new Error('La sal del código maestro no es válida.')
  }
  return pbkdf2Sync(code, salt, MASTER_CODE_ITERATIONS, 32, 'sha256').toString('hex')
}

export class ConfigService {
  readonly configPath: string
  data: AppConfig

  constructor(configPath = 'config.json') {
    this.configPath = resolve(configPath)
    this.data = createDefaultConfig()
    this.load()
  }

  get config_path(): string {
    return this.configPath
  }

  load(): AppConfig {
    const merged = createDefaultConfig()
    if (existsSync(this.configPath)) {
      try {
        const loaded: unknown = JSON.parse(readFileSync(this.configPath, 'utf8'))
        if (isPlainObject(loaded)) secureMerge(merged as ConfigRecord, loaded)
      } catch {
        // Igual que Python: una configuración dañada no impide abrir el taller.
        // No se sobrescribe el archivo hasta que el usuario guarde explícitamente.
      }
    }
    this.data = merged
    return this.data
  }

  save(): void {
    atomicWrite(this.configPath, `${JSON.stringify(this.data, null, 2)}\n`)
  }

  snapshot(): AppConfig {
    return cloneJsonValue(this.data)
  }

  update(patch: AppConfigPatch, persist = true): AppConfig {
    if (!isPlainObject(patch)) throw new Error('La configuración debe ser un objeto.')
    const previous = this.snapshot()
    try {
      secureMerge(this.data as ConfigRecord, patch as ConfigRecord)
      if (persist) this.save()
      return this.data
    } catch (error) {
      this.data = previous
      throw error
    }
  }

  get<T = unknown>(section: string, key: string, fallback: T): T {
    if (FORBIDDEN_KEYS.has(section) || FORBIDDEN_KEYS.has(key)) return fallback as T
    const values = (this.data as ConfigRecord)[section]
    if (isPlainObject(values) && Object.hasOwn(values, key)) return values[key] as T
    return fallback as T
  }

  set(section: string, key: string, value: unknown): void {
    if (FORBIDDEN_KEYS.has(section) || FORBIDDEN_KEYS.has(key)) {
      throw new Error('Nombre de configuración no permitido.')
    }
    const root = this.data as ConfigRecord
    const current = root[section]
    const values = isPlainObject(current) ? current : (Object.create(null) as ConfigRecord)
    const defaultSection = (DEFAULT_CONFIG as ConfigRecord)[section]
    if (isPlainObject(defaultSection) && Object.hasOwn(defaultSection, key)) {
      const defaultValue = defaultSection[key]
      if (typeof value !== typeof defaultValue) {
        throw new Error(`Tipo inválido para ${section}.${key}.`)
      }
      if (
        typeof defaultValue === 'number' &&
        (typeof value !== 'number' || !Number.isFinite(value))
      ) {
        throw new Error(`Número inválido para ${section}.${key}.`)
      }
    }
    values[key] = cloneJsonValue(value)
    root[section] = values
  }

  getCustomLogoPath(): string {
    const configured = this.get<string>('identidad', 'logo_personalizado', '').trim()
    if (!configured) return ''
    return isAbsolute(configured)
      ? resolve(configured)
      : resolve(dirname(this.configPath), configured)
  }

  rutaLogoPersonalizado(): string {
    return this.getCustomLogoPath()
  }

  ruta_logo_personalizado(): string {
    return this.getCustomLogoPath()
  }

  async saveWorkshop(input: WorkshopConfigDTO): Promise<void> {
    const name = input.nombre.trim()
    if (!name) throw new Error('Escribe el nombre del taller.')

    let savedLogo = ''
    const rawLogo = (input.logo ?? '').trim()
    if (rawLogo) {
      const logo = rawLogo
      const source = isAbsolute(logo) ? resolve(logo) : resolve(dirname(this.configPath), logo)
      let content: Buffer
      try {
        content = await sharp(source, { failOn: 'error' })
          .rotate()
          .resize({ width: 2048, height: 2048, fit: 'inside', withoutEnlargement: true })
          .ensureAlpha()
          .png()
          .toBuffer()
      } catch (error) {
        throw new Error('No se pudo leer el logo. Elige una imagen válida y accesible.', {
          cause: error
        })
      }
      const filename = `logo-${createHash('sha256').update(content).digest('hex')}.png`
      const logosDirectory = resolve(dirname(this.configPath), 'logos')
      const destination = resolve(logosDirectory, filename)
      if (!existsSync(destination)) atomicWrite(destination, content)
      savedLogo = `logos/${filename}`
    }

    const previous = this.snapshot()
    try {
      this.data.identidad.nombre_establecimiento = name
      this.data.notas.nombre_comercial = name
      const firstWhitespace = name.search(/\s/)
      this.data.identidad.linea_1_ticket =
        firstWhitespace < 0 ? name : name.slice(0, firstWhitespace)
      this.data.identidad.linea_2_ticket =
        firstWhitespace < 0 ? '' : name.slice(firstWhitespace).trim()
      this.data.contacto.telefono = input.telefono.trim()
      this.data.contacto.direccion = input.direccion.trim()
      this.data.notas.telefono = input.telefono.trim()
      this.data.notas.direccion = input.direccion.trim()
      this.data.identidad.logo_personalizado = savedLogo
      this.data.notas.mostrar_logo = Boolean(savedLogo)
      this.data.notas.politicas_garantia = input.garantia.trim()
      this.save()
    } catch (error) {
      this.data = previous
      throw error
    }
  }

  async guardarDatosTaller(
    nombre: string,
    telefono: string,
    direccion: string,
    logo: string,
    garantia: string
  ): Promise<void> {
    return this.saveWorkshop({ nombre, telefono, direccion, logo, garantia })
  }

  async guardar_datos_taller(
    nombre: string,
    telefono: string,
    direccion: string,
    logo: string,
    garantia: string
  ): Promise<void> {
    return this.guardarDatosTaller(nombre, telefono, direccion, logo, garantia)
  }

  hasMasterCode(): boolean {
    return Boolean(this.data.seguridad.hash && this.data.seguridad.salt)
  }

  tieneCodigoMaestro(): boolean {
    return this.hasMasterCode()
  }

  tiene_codigo_maestro(): boolean {
    return this.hasMasterCode()
  }

  setMasterCode(code: string, persist = true): void {
    const normalized = code.trim()
    if (normalized.length < 4) throw new Error('Usa al menos 4 caracteres.')
    const previous = this.snapshot()
    try {
      const salt = randomBytes(16).toString('hex')
      this.data.seguridad.salt = salt
      this.data.seguridad.hash = hashCode(normalized, salt)
      if (persist) this.save()
    } catch (error) {
      this.data = previous
      throw error
    }
  }

  definirCodigoMaestro(code: string): void {
    this.setMasterCode(code)
  }

  definir_codigo_maestro(code: string): void {
    this.setMasterCode(code)
  }

  verifyMasterCode(code: string): boolean {
    if (!this.hasMasterCode()) return false
    try {
      const actual = Buffer.from(hashCode(code, this.data.seguridad.salt), 'hex')
      const expected = Buffer.from(this.data.seguridad.hash, 'hex')
      return actual.length === expected.length && actual.length > 0 && timingSafeEqual(actual, expected)
    } catch {
      return false
    }
  }

  verificarCodigoMaestro(code: string): boolean {
    return this.verifyMasterCode(code)
  }

  verificar_codigo_maestro(code: string): boolean {
    return this.verifyMasterCode(code)
  }

  getTheme(): string {
    return this.data.apariencia.tema
  }

  setTheme(theme: AppTheme, persist = true): void {
    const allowed: readonly string[] = [...COLOR_MODES, ...LEGACY_THEMES, 'Claro', 'Oscuro', 'light', 'dark']
    if (!allowed.includes(theme)) throw new Error('Tema no reconocido.')
    this.update({ apariencia: { tema: theme } }, persist)
  }

  getColorMode(): ColorMode {
    const theme = this.getTheme().trim().toLowerCase()
    return ['claro', 'light', 'mostrador limpio', 'laboratorio minimal', 'arena suave'].includes(theme)
      ? 'claro'
      : 'oscuro'
  }

  setColorMode(mode: ColorMode, persist = true): void {
    if (!COLOR_MODES.includes(mode)) throw new Error('El tema debe ser claro u oscuro.')
    this.update({ apariencia: { tema: mode } }, persist)
  }

  getWhatsAppTemplate(type: WhatsAppNotificationType | string): string {
    const key =
      type === 'recibido'
        ? 'plantilla_recibido'
        : type === 'listo'
          ? 'plantilla_listo'
          : type === 'recordatorio'
            ? 'plantilla_recordatorio'
            : 'plantilla_custom'
    return this.data.whatsapp[key]
  }
}

export { ConfigService as ConfigManager, createDefaultConfig }
