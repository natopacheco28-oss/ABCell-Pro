import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdir, open, rename, rm, stat } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import {
  esPngValido, parsearDispositivos, validarSerialAdb,
  type CodigoErrorAdb, type ResultadoCapturaAdb, type ResultadoListaDispositivos,
  type ResultadoOperacionAdb, type ResultadoRutaAdb
} from '../../shared/adb'
const MAX_BUFFER = 32 * 1024 * 1024
const NO_ADB = "No se encontró ADB. Selecciona adb.exe o instala Android Platform Tools."
const TIMEOUT_ERROR = 'Tiempo de espera agotado al comunicarse con el equipo Android.'
interface ResultadoProceso {
  codigo: number | null
  stdout: Buffer
  stderr: Buffer
  fallo: Error | null
  agotado: boolean
  excedido: boolean
}
interface ErrorNormalizado {
  error: string
  codigo: CodigoErrorAdb
}
interface PreparacionComando {
  comando: string[]
  error: string
  codigo: CodigoErrorAdb | null
}
function textoError(causa: unknown): string {
  return causa instanceof Error ? causa.message : String(causa ?? '')
}
export function normalizarErrorAdb(texto: string, causa: unknown): ErrorNormalizado {
  const detalle = texto.trim()
  const normalizado = `${detalle}\n${textoError(causa)}`.toLowerCase()
  const errno = (causa as NodeJS.ErrnoException | undefined)?.code
  if (errno === 'ENOENT' || /\badb(?:\.exe)?\b.*(?:not found|no such file)/.test(normalizado)) {
    return { error: NO_ADB, codigo: 'adb-not-found' }
  }
  if (errno === 'ETIMEDOUT' || /timed\s*out|timeout/.test(normalizado)) {
    return { error: TIMEOUT_ERROR, codigo: 'timeout' }
  }
  if (/unauthorized|not authorized|authorization/i.test(normalizado)) {
    return {
      error: "Equipo no autorizado. Desbloquéalo y acepta 'Permitir depuración USB'.",
      codigo: 'unauthorized'
    }
  }
  if (/\boffline\b|device offline/.test(normalizado)) {
    return { error: 'El equipo está offline. Reconecta el cable USB y vuelve a intentarlo.', codigo: 'offline' }
  }
  if (/device ['"].*['"] not found|device not found|no devices(?:\/emulators)? found/.test(normalizado)) {
    return { error: 'No se encontró el equipo Android seleccionado.', codigo: 'not-found' }
  }
  if (errno === 'EACCES' || errno === 'EPERM' || /permission denied|no permissions/.test(normalizado)) {
    return { error: detalle || 'Windows no permitió ejecutar ADB.', codigo: 'permission-denied' }
  }
  return {
    error: detalle || (textoError(causa) ? `Error al ejecutar ADB: ${textoError(causa)}` : 'Error al ejecutar ADB.'),
    codigo: 'command-failed'
  }
}
function lanzarProceso(
  ejecutable: string,
  args: readonly string[],
  timeoutMs: number,
  maxBuffer = MAX_BUFFER
): Promise<ResultadoProceso> {
  return new Promise((terminar) => {
    let proceso
    try {
      proceso = spawn(ejecutable, [...args], {
        shell: false,
        windowsHide: true, // CREATE_NO_WINDOW en Windows; nunca muestra una consola auxiliar.
        stdio: ['ignore', 'pipe', 'pipe']
      })
    } catch (error) {
      const fallo = error instanceof Error ? error : new Error(String(error))
      terminar({ codigo: null, stdout: Buffer.alloc(0), stderr: Buffer.alloc(0), fallo, agotado: false, excedido: false })
      return
    }
    const stdout: Buffer[] = []
    const stderr: Buffer[] = []
    let recibidos = 0
    let fallo: Error | null = null
    let agotado = false
    let excedido = false
    let finalizado = false
    const finalizar = (codigo: number | null): void => {
      if (finalizado) return
      finalizado = true
      clearTimeout(temporizador)
      terminar({ codigo, stdout: Buffer.concat(stdout), stderr: Buffer.concat(stderr), fallo, agotado, excedido })
    }
    const detener = (): void => {
      try {
        proceso.kill()
      } catch {
        // El cierre o el evento error del proceso sigue siendo suficiente para finalizar.
      }
    }
    const recibir = (destino: Buffer[], chunk: Buffer): void => {
      if (finalizado) return
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      destino.push(bytes)
      recibidos += bytes.length
      if (recibidos > maxBuffer) {
        excedido = true
        detener()
        finalizar(null)
      }
    }
    const temporizador = setTimeout(() => {
      agotado = true
      detener()
      finalizar(null)
    }, timeoutMs)
    proceso.stdout.on('data', (chunk: Buffer) => recibir(stdout, chunk))
    proceso.stderr.on('data', (chunk: Buffer) => recibir(stderr, chunk))
    proceso.once('error', (error) => {
      fallo = error
      finalizar(null)
    })
    proceso.once('close', finalizar)
  })
}
function prepararComando(serial: string, args: readonly string[], timeoutMs: number): PreparacionComando {
  const limpio = serial.trim()
  if (limpio && !validarSerialAdb(limpio)) {
    return { comando: [], error: 'El serial ADB no es válido.', codigo: 'invalid-serial' }
  }
  if (
    !Number.isFinite(timeoutMs) ||
    timeoutMs <= 0 ||
    args.length === 0 ||
    args.some((arg) => typeof arg !== 'string' || arg.includes('\0'))
  ) {
    return { comando: [], error: 'Los argumentos o el tiempo de espera de ADB no son válidos.', codigo: 'invalid-argument' }
  }
  return {
    comando: [...(limpio ? ['-s', limpio] : []), ...args],
    error: '',
    codigo: null
  }
}
function operacionOk(mensaje: string): ResultadoOperacionAdb {
  return { ok: true, parcial: false, advertencias: [], mensaje }
}
function operacionFallida(
  mensaje: string,
  codigo: CodigoErrorAdb,
  detalle = ''
): ResultadoOperacionAdb {
  return {
    ok: false,
    parcial: false,
    advertencias: [],
    mensaje,
    error: mensaje,
    codigo_error: codigo,
    ...(detalle && detalle !== mensaje ? { detalle_error: detalle } : {})
  }
}
async function primerArchivo(candidatos: readonly string[]): Promise<string> {
  const vistos = new Set<string>()
  for (const candidato of candidatos) {
    if (!candidato) continue
    const ruta = resolve(candidato)
    const clave = process.platform === 'win32' ? ruta.toLowerCase() : ruta
    if (vistos.has(clave)) continue
    vistos.add(clave)
    try {
      if ((await stat(ruta)).isFile()) return ruta
    } catch {
      // Una ruta inaccesible no impide probar las siguientes ubicaciones.
    }
  }
  return ''
}
function dentroDe(directorio: string, ruta: string): boolean {
  const relativa = relative(directorio, ruta)
  return relativa !== '' && relativa !== '..' && !relativa.startsWith(`..${sep}`) && !isAbsolute(relativa)
}
async function escribirAtomico(destino: string, bytes: Uint8Array): Promise<void> {
  await mkdir(dirname(destino), { recursive: true })
  const temporal = `${destino}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`
  let archivo: Awaited<ReturnType<typeof open>> | undefined
  try {
    archivo = await open(temporal, 'wx')
    await archivo.writeFile(bytes)
    await archivo.sync()
    await archivo.close()
    archivo = undefined
    await rename(temporal, destino)
  } finally {
    if (archivo) await archivo.close().catch(() => undefined)
    await rm(temporal, { force: true }).catch(() => undefined)
  }
}
export class AdbRuntime {
  private readonly dataDirectory: string
  private readonly customAdbPath: string
  constructor(dataDirectory: string, customAdbPath = '') {
    this.dataDirectory = resolve(dataDirectory || process.cwd())
    this.customAdbPath = customAdbPath.trim()
  }
  async resolverRutaAdb(): Promise<ResultadoRutaAdb> {
    const ejecutable = process.platform === 'win32' ? 'adb.exe' : 'adb'
    const candidatos: string[] = []
    if (this.customAdbPath) candidatos.push(this.customAdbPath)
    // Empaquetado/desarrollo: herramientas incluidas en resources/tools (extraResources)
    const recursos = (process as NodeJS.Process & { resourcesPath: string }).resourcesPath
    if (recursos) {
      candidatos.push(
        join(recursos, 'tools', 'adb', ejecutable),
        join(recursos, 'tools', 'adb', 'platform-tools', ejecutable),
        join(recursos, 'tools', ejecutable),
        join(recursos, 'platform-tools', ejecutable),
        join(recursos, 'platform_tools', ejecutable)
      )
    }
    // Desarrollo (carpeta resources del proyecto)
    candidatos.push(
      join(process.cwd(), 'resources', 'tools', 'adb', ejecutable),
      join(process.cwd(), 'resources', 'tools', 'adb', 'platform-tools', ejecutable),
      join(process.cwd(), 'resources', 'tools', ejecutable)
    )
    candidatos.push(join(this.dataDirectory, 'platform-tools', ejecutable))
    const juntoExe = dirname(process.execPath)
    candidatos.push(join(juntoExe, 'platform-tools', ejecutable), join(juntoExe, ejecutable))
    const directa = await primerArchivo(candidatos)
    if (directa) return { ok: true, adb_ok: true, ruta_adb: directa, mensaje: 'ADB encontrado correctamente.' }
    const buscador = process.platform === 'win32' ? 'where' : 'which'
    const busqueda = await lanzarProceso(buscador, ['adb'], 2500, 64 * 1024)
    if (busqueda.codigo === 0 && !busqueda.fallo && !busqueda.agotado && !busqueda.excedido) {
      const rutas = busqueda.stdout.toString('utf8').split(/\r?\n/).map((ruta) => ruta.trim().replace(/^"|"$/g, ''))
      const enPath = await primerArchivo(rutas)
      if (enPath) return { ok: true, adb_ok: true, ruta_adb: enPath, mensaje: 'ADB encontrado en PATH.' }
    }
    const sdk: string[] = []
    for (const raiz of [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT]) {
      if (raiz) sdk.push(join(raiz, 'platform-tools', ejecutable))
    }
    if (process.platform === 'win32') {
      if (process.env.LOCALAPPDATA) {
        sdk.push(join(process.env.LOCALAPPDATA, 'Android', 'Sdk', 'platform-tools', 'adb.exe'))
      }
      sdk.push('C:\\platform-tools\\adb.exe', 'C:\\adb\\adb.exe', 'C:\\Android\\platform-tools\\adb.exe')
    } else if (process.env.HOME) {
      sdk.push(
        join(process.env.HOME, 'Android', 'Sdk', 'platform-tools', ejecutable),
        join(process.env.HOME, 'Library', 'Android', 'sdk', 'platform-tools', ejecutable)
      )
    }
    const enSdk = await primerArchivo(sdk)
    if (enSdk) return { ok: true, adb_ok: true, ruta_adb: enSdk, mensaje: 'ADB encontrado correctamente.' }
    return { ok: false, adb_ok: false, ruta_adb: '', mensaje: NO_ADB }
  }
  private async ejecutarResuelto(
    ruta: string,
    comando: readonly string[],
    timeoutMs: number
  ): Promise<{ ok: boolean; salida: string; error: string; codigo?: CodigoErrorAdb }> {
    const resultado = await lanzarProceso(ruta, comando, Math.max(1, Math.floor(timeoutMs)))
    const salida = resultado.stdout.toString('utf8').trim()
    const stderr = resultado.stderr.toString('utf8').trim()
    if (resultado.agotado) return { ok: false, salida, error: TIMEOUT_ERROR, codigo: 'timeout' }
    if (resultado.excedido) {
      return { ok: false, salida: '', error: 'La salida de ADB excedió el límite permitido.', codigo: 'invalid-output' }
    }
    if (resultado.fallo || resultado.codigo !== 0) {
      const error = normalizarErrorAdb(`${stderr}\n${salida}`, resultado.fallo)
      return { ok: false, salida, ...error }
    }
    return { ok: true, salida, error: stderr }
  }
  async ejecutar(
    serial: string,
    args: readonly string[],
    timeoutMs = 12000
  ): Promise<{ ok: boolean; salida: string; error: string; codigo?: CodigoErrorAdb }> {
    const preparado = prepararComando(serial, args, timeoutMs)
    if (preparado.codigo) return { ok: false, salida: '', error: preparado.error, codigo: preparado.codigo }
    const ruta = await this.resolverRutaAdb()
    if (!ruta.ok) return { ok: false, salida: '', error: ruta.mensaje, codigo: 'adb-not-found' }
    return this.ejecutarResuelto(ruta.ruta_adb, preparado.comando, timeoutMs)
  }

  async ejecutarHost(
    args: readonly string[],
    timeoutMs = 12000
  ): Promise<{ ok: boolean; salida: string; error: string; codigo?: CodigoErrorAdb; ruta_adb: string }> {
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || args.length === 0 || args.some((arg) => typeof arg !== 'string' || arg.includes('\0'))) {
      return { ok: false, salida: '', error: 'Los argumentos o el tiempo de espera de ADB no son válidos.', codigo: 'invalid-argument', ruta_adb: '' }
    }
    const ruta = await this.resolverRutaAdb()
    if (!ruta.ok) return { ok: false, salida: '', error: ruta.mensaje, codigo: 'adb-not-found', ruta_adb: '' }
    const result = await this.ejecutarResuelto(ruta.ruta_adb, [...args], timeoutMs)
    return { ...result, ruta_adb: ruta.ruta_adb }
  }

  async rutaAdbResuelta(): Promise<string> {
    const ruta = await this.resolverRutaAdb()
    return ruta.ok ? ruta.ruta_adb : ''
  }
  async ejecutarBytes(
    serial: string,
    args: readonly string[],
    timeoutMs = 15000
  ): Promise<{ ok: boolean; bytes: Uint8Array; error: string; codigo?: CodigoErrorAdb }> {
    const preparado = prepararComando(serial, args, timeoutMs)
    if (preparado.codigo) return { ok: false, bytes: new Uint8Array(), error: preparado.error, codigo: preparado.codigo }
    const ruta = await this.resolverRutaAdb()
    if (!ruta.ok) return { ok: false, bytes: new Uint8Array(), error: ruta.mensaje, codigo: 'adb-not-found' }
    const resultado = await lanzarProceso(ruta.ruta_adb, preparado.comando, Math.max(1, Math.floor(timeoutMs)))
    const stderr = resultado.stderr.toString('utf8').trim()
    if (resultado.agotado) return { ok: false, bytes: new Uint8Array(), error: TIMEOUT_ERROR, codigo: 'timeout' }
    if (resultado.excedido) {
      return { ok: false, bytes: new Uint8Array(), error: 'La captura ADB excedió el límite permitido.', codigo: 'invalid-output' }
    }
    if (resultado.fallo || resultado.codigo !== 0) {
      const salidaError = resultado.stdout.toString('utf8').trim()
      const error = normalizarErrorAdb(`${stderr}\n${salidaError}`, resultado.fallo)
      return { ok: false, bytes: new Uint8Array(), ...error }
    }
    return { ok: true, bytes: new Uint8Array(resultado.stdout), error: stderr }
  }
  async listarDispositivos(): Promise<ResultadoListaDispositivos> {
    const ruta = await this.resolverRutaAdb()
    if (!ruta.ok) {
      return {
        ...operacionFallida(ruta.mensaje, 'adb-not-found'),
        adb_ok: false,
        ruta_adb: '',
        dispositivos: []
      }
    }
    const resultado = await this.ejecutarResuelto(ruta.ruta_adb, ['devices', '-l'], 10000)
    if (!resultado.ok) {
      return {
        ...operacionFallida(resultado.error, resultado.codigo || 'command-failed', resultado.salida),
        adb_ok: true,
        ruta_adb: ruta.ruta_adb,
        dispositivos: []
      }
    }
    const { dispositivos, advertencias } = parsearDispositivos(resultado.salida)
    const listos = dispositivos.filter((equipo) => equipo.estado === 'device').length
    const noAutorizados = dispositivos.filter((equipo) => equipo.estado === 'unauthorized').length
    let mensaje = `Se detectaron ${dispositivos.length} equipo(s) en estado especial.`
    if (dispositivos.length === 0) {
      mensaje = "No se detectó ningún equipo Android. Activa 'Depuración por USB' y verifica el cable."
    } else if (listos > 0) {
      mensaje = `${listos} equipo(s) conectado(s) y listo(s) para trabajar.`
    } else if (noAutorizados > 0) {
      mensaje = 'Equipo detectado pero NO AUTORIZADO. Acepta la depuración USB en el celular.'
    }
    return {
      ok: true,
      parcial: advertencias.length > 0,
      advertencias,
      adb_ok: true,
      ruta_adb: ruta.ruta_adb,
      dispositivos,
      mensaje
    }
  }
  async reiniciarServidor(): Promise<ResultadoOperacionAdb> {
    const ruta = await this.resolverRutaAdb()
    if (!ruta.ok) return operacionFallida(ruta.mensaje, 'adb-not-found')
    await this.ejecutarResuelto(ruta.ruta_adb, ['kill-server'], 8000)
    const resultado = await this.ejecutarResuelto(ruta.ruta_adb, ['start-server'], 12000)
    if (resultado.ok) return operacionOk('Servidor ADB reiniciado correctamente.')
    return operacionFallida(
      resultado.error || resultado.salida || 'No se pudo reiniciar el servidor ADB.',
      resultado.codigo || 'command-failed',
      resultado.salida
    )
  }
  async capturarPantalla(serial: string, destinationPath: string): Promise<ResultadoCapturaAdb> {
    const limpio = serial.trim()
    if (!limpio || !validarSerialAdb(limpio)) {
      return { ...operacionFallida('Selecciona un equipo con un serial ADB válido.', 'invalid-serial'), ruta: '' }
    }
    const carpeta = resolve(this.dataDirectory, 'capturas_adb')
    const nombre = `captura_${new Date().toISOString().replaceAll(/[:.]/g, '-')}.png`
    const solicitado = destinationPath.trim()
    const destino = solicitado
      ? resolve(isAbsolute(solicitado) ? solicitado : join(carpeta, solicitado))
      : join(carpeta, nombre)
    if (!dentroDe(carpeta, destino)) {
      return {
        ...operacionFallida('La captura solo puede guardarse dentro de la carpeta capturas_adb.', 'permission-denied'),
        ruta: ''
      }
    }
    const captura = await this.ejecutarBytes(limpio, ['exec-out', 'screencap', '-p'], 15000)
    if (!captura.ok) return { ...operacionFallida(captura.error, captura.codigo || 'command-failed'), ruta: '' }
    if (!esPngValido(captura.bytes)) {
      const mensaje = 'ADB no devolvió una imagen PNG válida; no se guardó ninguna captura.'
      return { ...operacionFallida(mensaje, 'invalid-output', captura.error), ruta: '' }
    }
    try {
      await escribirAtomico(destino, captura.bytes)
      return { ...operacionOk('Captura de pantalla guardada correctamente.'), ruta: destino }
    } catch (error) {
      const mensaje = `No se pudo guardar la captura: ${textoError(error)}`
      return { ...operacionFallida(mensaje, 'io-error'), ruta: '' }
    }
  }
  async reiniciarEquipo(serial: string, modo: '' | 'recovery' | 'bootloader' | 'download'): Promise<ResultadoOperacionAdb> {
    const limpio = serial.trim()
    if (!limpio || !validarSerialAdb(limpio)) {
      return operacionFallida('Selecciona un equipo con un serial ADB válido.', 'invalid-serial')
    }
    if (!['', 'recovery', 'bootloader', 'download'].includes(modo)) {
      return operacionFallida('El modo de reinicio no es válido.', 'invalid-argument')
    }
    const resultado = await this.ejecutar(limpio, ['reboot', ...(modo ? [modo] : [])], 10000)
    if (!resultado.ok) {
      return operacionFallida(
        resultado.error || resultado.salida || 'No se pudo reiniciar el equipo.',
        resultado.codigo || 'command-failed',
        resultado.salida
      )
    }
    const etiqueta = modo ? `${modo.charAt(0).toUpperCase()}${modo.slice(1)}` : 'Normal'
    return operacionOk(`Se envió la orden de reinicio (${etiqueta}) al equipo.`)
  }
}

