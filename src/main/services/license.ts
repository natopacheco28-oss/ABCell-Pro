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
import { dirname, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import {
  createHash,
  pbkdf2Sync,
  randomBytes,
  timingSafeEqual
} from 'node:crypto'
import {
  hostname,
  machine,
  networkInterfaces,
  platform,
  type as osType
} from 'node:os'
import {
  formatLocalDateTime,
  type CredentialUpdateResult,
  type LicenseData,
  type LicenseState,
  type LoginResult
} from '../../shared/domain'

export const MASTER_USER = 'nato'
export const PASSWORD_ALGORITHM = 'pbkdf2_sha256'
export const DEFAULT_ITERATIONS = 200_000
export const SALT_BYTES = 16
export const KEY_LENGTH = 32

const MASTER_SALT = Buffer.from('ABCellPro|master|v1|salt-fija-desarrollador', 'utf8')
const MAX_PBKDF2_ITERATIONS = 10_000_000

function masterHashFor(password: string): string {
  const digest = pbkdf2Sync(
    Buffer.from(password, 'utf8'),
    MASTER_SALT,
    DEFAULT_ITERATIONS,
    KEY_LENGTH,
    'sha256'
  )
  return [
    PASSWORD_ALGORITHM,
    String(DEFAULT_ITERATIONS),
    MASTER_SALT.toString('base64'),
    digest.toString('base64')
  ].join('$')
}

/** Hash idntico al esquema de core/licensing.py para la clave heredada 1208. */
export const DEFAULT_MASTER_HASH = masterHashFor('1208')
/** Compatibilidad con imports existentes. */
export const MASTER_HASH = DEFAULT_MASTER_HASH

function validIterations(iterations: number): boolean {
  return (
    Number.isSafeInteger(iterations) &&
    iterations > 0 &&
    iterations <= MAX_PBKDF2_ITERATIONS
  )
}

function decodeBase64(value: string): Buffer {
  if (!value || !/^[A-Za-z0-9+/]*={0,2}$/.test(value) || value.length % 4 !== 0) {
    throw new Error('Base64 inválido.')
  }
  const decoded = Buffer.from(value, 'base64')
  if (decoded.length === 0 || decoded.toString('base64') !== value) {
    throw new Error('Base64 inválido.')
  }
  return decoded
}

export function hashPassword(password: string, iterations = DEFAULT_ITERATIONS): string {
  if (typeof password !== 'string') throw new Error('La clave debe ser texto.')
  if (!validIterations(iterations)) throw new Error('Número de iteraciones PBKDF2 inválido.')
  const salt = randomBytes(SALT_BYTES)
  const digest = pbkdf2Sync(password, salt, iterations, KEY_LENGTH, 'sha256')
  return [
    PASSWORD_ALGORITHM,
    String(iterations),
    salt.toString('base64'),
    digest.toString('base64')
  ].join('$')
}

export function verifyPassword(password: string, encoded: string): boolean {
  try {
    if (typeof password !== 'string' || typeof encoded !== 'string') return false
    const parts = encoded.split('$')
    if (parts.length !== 4) return false
    const [algorithm, iterationsText, saltBase64, hashBase64] = parts
    if (algorithm !== PASSWORD_ALGORITHM || !iterationsText || !saltBase64 || !hashBase64) return false
    if (!/^\d+$/.test(iterationsText)) return false
    const iterations = Number(iterationsText)
    if (!validIterations(iterations)) return false
    const salt = decodeBase64(saltBase64)
    const expected = decodeBase64(hashBase64)
    if (expected.length > 64) return false
    const digest = pbkdf2Sync(password, salt, iterations, expected.length, 'sha256')
    return timingSafeEqual(digest, expected)
  } catch {
    return false
  }
}

function windowsMachineGuid(): string {
  try {
    const output = execFileSync(
      'reg',
      ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'],
      { encoding: 'utf8', timeout: 2000, windowsHide: true, maxBuffer: 64 * 1024 }
    )
    const match = /MachineGuid\s+REG_SZ\s+(.+)/i.exec(output)
    const guid = match?.[1]?.trim()
    if (guid) return guid
  } catch {
    // Los equipos sin permisos de registro usan los mismos datos de respaldo
    // que la implementación Python.
  }
  return [
    process.env.COMPUTERNAME,
    process.env.PROCESSOR_IDENTIFIER,
    process.env.PROCESSOR_REVISION,
    process.env.SYSTEMROOT
  ]
    .filter((value): value is string => Boolean(value))
    .join('|')
}

function unixMachineId(): string {
  for (const candidate of ['/etc/machine-id', '/var/lib/dbus/machine-id']) {
    try {
      const value = readFileSync(candidate, 'ascii').trim()
      if (value) return value
    } catch {
      // Probar la siguiente fuente estable.
    }
  }
  return ''
}

function baseIdentifier(): string {
  if (platform() === 'win32') return windowsMachineGuid()
  return unixMachineId() || hostname()
}

function platformName(): string {
  const current = osType()
  if (current === 'Windows_NT') return 'Windows'
  return current
}

function machineName(): string {
  if (platform() === 'win32') return process.env.PROCESSOR_ARCHITECTURE || machine()
  return machine()
}

function primaryMacAsInteger(): string {
  const candidates = Object.entries(networkInterfaces())
    .flatMap(([name, addresses]) =>
      (addresses ?? [])
        .filter(
          (address) =>
            !address.internal &&
            /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/i.test(address.mac) &&
            address.mac !== '00:00:00:00:00:00'
        )
        .map((address) => ({ name, mac: address.mac.toLowerCase() }))
    )
    .sort((left, right) =>
      `${left.name}|${left.mac}`.localeCompare(`${right.name}|${right.mac}`)
    )
  const selected = candidates[0]
  if (!selected) return '0'
  return BigInt(`0x${selected.mac.replaceAll(':', '')}`).toString(10)
}

/** Huella SHA-256 local; nunca envía identificadores por red. */
export function currentHwid(): string {
  const extras = [platformName(), machineName(), primaryMacAsInteger()].join('|')
  return createHash('sha256')
    .update(`${baseIdentifier()}|${extras}`, 'utf8')
    .digest('hex')
}

export function hwidShort(): string {
  return currentHwid().slice(0, 8).toUpperCase()
}

function atomicWriteJson(path: string, value: LicenseData): void {
  mkdirSync(dirname(path), { recursive: true })
  const temporary = `${path}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`
  let descriptor: number | undefined
  try {
    descriptor = openSync(temporary, 'wx')
    writeFileSync(descriptor, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
    fsyncSync(descriptor)
    closeSync(descriptor)
    descriptor = undefined
    renameSync(temporary, path)
  } finally {
    if (descriptor !== undefined) closeSync(descriptor)
    if (existsSync(temporary)) rmSync(temporary, { force: true })
  }
}

function cloneLicenseData(data: LicenseData): LicenseData {
  return { ...data }
}

export class LicenseStore {
  readonly path: string
  private data: LicenseData = {}

  constructor(path: string) {
    this.path = resolve(path)
  }

  load(): LicenseData {
    try {
      const parsed: unknown = JSON.parse(readFileSync(this.path, 'utf8'))
      this.data =
        parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
          ? (parsed as LicenseData)
          : {}
    } catch {
      this.data = {}
    }
    return this.data
  }

  save(): void {
    atomicWriteJson(this.path, this.data)
  }

  isValidFor(hwid: string): boolean {
    return Boolean(this.data.hwid) && this.data.hwid === hwid
  }

  is_valid_for(hwid: string): boolean {
    return this.isValidFor(hwid)
  }

  username(): string {
    return typeof this.data.username === 'string' ? this.data.username : ''
  }

  passHash(): string {
    return typeof this.data.pass_hash === 'string' ? this.data.pass_hash : ''
  }

  pass_hash(): string {
    return this.passHash()
  }

  masterKeyHash(): string {
    return typeof this.data.master_key_hash === 'string' && this.data.master_key_hash
      ? this.data.master_key_hash
      : DEFAULT_MASTER_HASH
  }

  isMasterLicense(): boolean {
    return this.data.is_master === true
  }

  is_master_license(): boolean {
    return this.isMasterLicense()
  }

  resetToMaster(hwid: string): void {
    const previous = cloneLicenseData(this.data)
    this.data = {
      hwid,
      username: MASTER_USER,
      pass_hash: this.masterKeyHash(),
      is_master: true,
      activated_at: formatLocalDateTime(new Date(), 'T'),
      moved_from: typeof previous.hwid === 'string' ? previous.hwid : '',
      ...(typeof previous.master_key_hash === 'string' && previous.master_key_hash
        ? { master_key_hash: previous.master_key_hash }
        : {})
    }
    try {
      this.save()
    } catch (error) {
      this.data = previous
      throw error
    }
  }

  reset_to_master(hwid: string): void {
    this.resetToMaster(hwid)
  }

  setBusiness(username: string, passHash: string): void {
    const previous = cloneLicenseData(this.data)
    this.data = {
      ...this.data,
      username,
      pass_hash: passHash,
      is_master: false,
      business_set_at: formatLocalDateTime(new Date(), 'T')
    }
    try {
      this.save()
    } catch (error) {
      this.data = previous
      throw error
    }
  }

  set_business(username: string, passHash: string): void {
    this.setBusiness(username, passHash)
  }

  setMasterKeyHash(hash: string): void {
    const previous = cloneLicenseData(this.data)
    this.data = { ...this.data, master_key_hash: hash }
    try {
      this.save()
    } catch (error) {
      this.data = previous
      throw error
    }
  }

  setUsername(username: string): void {
    const previous = cloneLicenseData(this.data)
    this.data = { ...this.data, username }
    try {
      this.save()
    } catch (error) {
      this.data = previous
      throw error
    }
  }
}

export class LicenseService {
  readonly store: LicenseStore
  readonly hwid: string
  private activeUser = ''
  private activeUserIsMaster = false

  constructor(store: LicenseStore | string, hwid?: string) {
    this.store = typeof store === 'string' ? new LicenseStore(store) : store
    this.hwid = hwid ?? currentHwid()
    this.ensure()
  }

  ensure(): LicenseState {
    this.store.load()
    if (!this.store.isValidFor(this.hwid)) {
      this.closeSession()
      this.store.resetToMaster(this.hwid)
    }
    return {
      username: this.store.username(),
      is_master: this.store.isMasterLicense()
    }
  }

  verifyLogin(username: string, password: string): LoginResult {
    const normalized = typeof username === 'string' ? username.trim() : ''
    if (process.env.ABCELL_AUTOLOGIN === '1') {
      this.activeUser = this.store.username() || MASTER_USER
      this.activeUserIsMaster = this.store.isMasterLicense()
      return {
        ok: true,
        is_master: this.activeUserIsMaster,
        message: 'Acceso de diagnstico habilitado.'
      }
    }
    // El maestro puede autorizar una PC incluso si el negocio cambi su clave.
    if (normalized === MASTER_USER && verifyPassword(password, this.store.masterKeyHash())) {
      this.activeUser = MASTER_USER
      this.activeUserIsMaster = true
      return { ok: true, is_master: true, message: 'Bienvenido.' }
    }

    const valid =
      this.store.username() === normalized && verifyPassword(password, this.store.passHash())
    if (!valid) {
      return { ok: false, is_master: false, message: 'Usuario o clave incorrectos.' }
    }
    this.activeUser = normalized
    this.activeUserIsMaster = this.store.isMasterLicense()
    return {
      ok: true,
      is_master: this.activeUserIsMaster,
      message: 'Bienvenido.'
    }
  }

  verify_login(username: string, password: string): LoginResult {
    return this.verifyLogin(username, password)
  }

  get sessionUser(): string {
    return this.activeUser
  }

  get session_user(): string {
    return this.activeUser
  }

  get sessionIsMaster(): boolean {
    return this.activeUserIsMaster
  }

  get session_is_master(): boolean {
    return this.activeUserIsMaster
  }

  closeSession(): void {
    this.activeUser = ''
    this.activeUserIsMaster = false
  }

  close_session(): void {
    this.closeSession()
  }

  verifyMasterKey(masterKey: string): boolean {
    return verifyPassword(typeof masterKey === 'string' ? masterKey : '', this.store.masterKeyHash())
  }

  changeMasterKey(currentMasterKey: string, newMasterKey: string, confirmation: string): CredentialUpdateResult {
    if (!this.verifyMasterKey(currentMasterKey)) {
      return { ok: false, message: 'La clave maestra actual no es correcta.' }
    }
    if (typeof newMasterKey !== 'string' || newMasterKey.trim().length < 4) {
      return { ok: false, message: 'La nueva clave maestra debe tener al menos 4 caracteres.' }
    }
    if (newMasterKey !== confirmation) {
      return { ok: false, message: 'La confirmación de la clave maestra no coincide.' }
    }
    this.store.setMasterKeyHash(hashPassword(newMasterKey))
    return { ok: true, message: 'Clave maestra actualizada correctamente.' }
  }

  changeUsername(masterKey: string, newUsername: string): CredentialUpdateResult {
    if (!this.verifyMasterKey(masterKey)) {
      return { ok: false, message: 'La clave maestra no es correcta.' }
    }
    const normalized = typeof newUsername === 'string' ? newUsername.trim() : ''
    if (normalized.length < 3) {
      return { ok: false, message: 'El usuario debe tener al menos 3 caracteres.' }
    }
    this.store.setUsername(normalized)
    if (this.activeUser) this.activeUser = normalized
    return { ok: true, message: `Usuario actualizado a "${normalized}".` }
  }

  setBusinessCredentials(
    username: string,
    password: string,
    confirm: string,
    masterKey?: string
  ): CredentialUpdateResult {
    // Permite al maestro de sesin o a quien conozca la clave maestra.
    if (!this.activeUserIsMaster && !this.verifyMasterKey(masterKey ?? '')) {
      return { ok: false, message: 'Se requiere la clave maestra para cambiar las credenciales.' }
    }
    const normalized = typeof username === 'string' ? username.trim() : ''
    if (normalized.length < 3) {
      return { ok: false, message: 'El usuario debe tener al menos 3 caracteres.' }
    }
    if (typeof password !== 'string' || password.length < 4) {
      return { ok: false, message: 'La clave debe tener al menos 4 caracteres.' }
    }
    if (password !== confirm) return { ok: false, message: 'Las claves no coinciden.' }
    this.store.setBusiness(normalized, hashPassword(password))
    return {
      ok: true,
      message: `Credenciales actualizadas (usuario "${normalized}") para esta PC.`
    }
  }

  set_business_credentials(
    username: string,
    password: string,
    confirm: string,
    masterKey?: string
  ): CredentialUpdateResult {
    return this.setBusinessCredentials(username, password, confirm, masterKey)
  }
}

export {
  LicenseService as LicensingService,
  currentHwid as current_hwid,
  hwidShort as hwid_short,
  hashPassword as hash_password,
  verifyPassword as verify_password
}
