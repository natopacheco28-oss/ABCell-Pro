import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { basename, extname, join, resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { AdbRuntime } from './adb-runtime'
import { resolveBundledTool } from './tool-paths'
import {
  ADVERTENCIA_BORRADO_NAVEGADOR,
  NAVEGADORES_PERMITIDOS,
  esPaqueteProtegido,
  evaluarRiesgoPaquete,
  extraerImeiParcel,
  extraerPaqueteEnPantalla,
  extraerPaquetesAppops,
  formatearDensidadPantalla,
  formatearResolucionPantalla,
  formatearUptime,
  normalizarHostnameDns,
  parsearAlmacenamiento,
  parsearBateria,
  parsearGetprop,
  parsearListaPaquetesSimple,
  parsearPaquetesInstalados,
  parsearRam,
  validarPaqueteAndroid,
  validarSerialAdb,
  type AppAnalizadaAdb,
  type CodigoErrorAdb,
  type DiagnosticoAdbExito,
  type EstadoDnsAdb,
  type ResultadoAppPantallaAdb,
  type ResultadoDiagnosticoAdb,
  type ResultadoEscaneoAppsAdb,
  type ResultadoOperacionAdb,
  type ResultadoRutaAdb,
  type ResultadoListaDispositivos,
  type ResultadoCapturaAdb
} from '../../shared/adb'

function ok(mensaje: string, parcial = false, advertencias: string[] = []): ResultadoOperacionAdb {
  return { ok: true, parcial, advertencias, mensaje }
}

function fail(mensaje: string, codigo: CodigoErrorAdb = 'command-failed', parcial = false): ResultadoOperacionAdb {
  return { ok: false, parcial, advertencias: [], mensaje, error: mensaje, codigo_error: codigo }
}

function safeName(value: string): string {
  return value.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80) || 'archivo'
}

function dnsFailure(mensaje: string, codigo: CodigoErrorAdb = 'command-failed'): EstadoDnsAdb {
  return {
    ok: false,
    parcial: false,
    advertencias: [],
    error: mensaje,
    codigo_error: codigo,
    modo: '',
    servidor: '',
    descripcion_corta: mensaje
  }
}

function property(props: Record<string, string>, ...keys: string[]): string {
  for (const key of keys) {
    const value = (props[key] ?? '').trim()
    if (value) return value
  }
  return 'No disponible'
}

interface ProcesoControlado {
  child: ReturnType<typeof spawn>
  salida: string[]
  error: string[]
}

export class AdbService {
  private readonly runtime: AdbRuntime
  private readonly dataDirectory: string
  private readonly resourcesDirectory: string
  private scrcpyProcess: ProcesoControlado | null = null
  private recordings = new Map<string, { process: ReturnType<typeof spawn>; remotePath: string; localPath: string; serial: string }>()

  constructor(dataDirectory: string, customAdbPath = '', resourcesDirectory = '') {
    this.dataDirectory = resolve(dataDirectory)
    this.resourcesDirectory = resourcesDirectory
    this.runtime = new AdbRuntime(dataDirectory, customAdbPath)
  }

  resolverRutaAdb(): Promise<ResultadoRutaAdb> {
    return this.runtime.resolverRutaAdb()
  }

  listarDispositivos(): Promise<ResultadoListaDispositivos> {
    return this.runtime.listarDispositivos()
  }

  reiniciarServidor(): Promise<ResultadoOperacionAdb> {
    return this.runtime.reiniciarServidor()
  }

  capturarPantalla(serial: string, destinationPath = ''): Promise<ResultadoCapturaAdb> {
    return this.runtime.capturarPantalla(serial, destinationPath)
  }

  reiniciarEquipo(serial: string, modo: '' | 'recovery' | 'bootloader' | 'download' = ''): Promise<ResultadoOperacionAdb> {
    return this.runtime.reiniciarEquipo(serial, modo)
  }

  private async execute(serial: string, args: readonly string[], timeout = 12000) {
    if (!serial.trim() || !validarSerialAdb(serial.trim())) {
      return { ok: false, salida: '', error: 'Selecciona un equipo con un serial ADB válido.', codigo: 'invalid-serial' as const }
    }
    return this.runtime.ejecutar(serial.trim(), args, timeout)
  }

  async diagnosticarEquipo(serial: string): Promise<ResultadoDiagnosticoAdb> {
    const advertencias: string[] = []
    const propResult = await this.execute(serial, ['shell', 'getprop'], 12000)
    if (!propResult.ok) {
      return {
        ok: false,
        parcial: false,
        advertencias,
        error: propResult.error || 'No se pudo leer la información del equipo.',
        codigo_error: propResult.codigo || 'command-failed'
      }
    }
    const props = parsearGetprop(propResult.salida)
    const read = async (args: readonly string[], timeout: number, label: string) => {
      const result = await this.execute(serial, args, timeout)
      if (!result.ok) advertencias.push(`${label}: ${result.error || 'no disponible'}`)
      return result.ok ? result.salida : ''
    }

    const batteryText = await read(['shell', 'dumpsys', 'battery'], 10000, 'Batería')
    const storageText = await read(['shell', 'df', '-k', '/data'], 8000, 'Almacenamiento')
    const memoryText = await read(['shell', 'cat', '/proc/meminfo'], 8000, 'Memoria RAM')
    const sizeText = await read(['shell', 'wm', 'size'], 6000, 'Resolución')
    const densityText = await read(['shell', 'wm', 'density'], 6000, 'Densidad')
    const uptimeText = await read(['shell', 'cat', '/proc/uptime'], 6000, 'Tiempo encendido')
    const imeiText = await read(
      ['shell', 'service', 'call', 'iphonesubinfo', '1', 's16', 'com.android.shell'],
      6000,
      'IMEI'
    )
    const dns = await this.obtenerEstadoDns(serial)
    if (!dns.ok) advertencias.push(`DNS: ${dns.error || 'no disponible'}`)

    const bateria = parsearBateria(batteryText)
    const almacenamiento = parsearAlmacenamiento(storageText)
    const ram = parsearRam(memoryText)
    const pantalla = formatearResolucionPantalla(sizeText)
    const densidad = formatearDensidadPantalla(densityText)
    const imei = extraerImeiParcel(imeiText) || 'Protegido por Android (*#06#)'
    const serieReal = property(props, 'ro.serialno', 'ro.boot.serialno')
    const marca = property(props, 'ro.product.brand', 'ro.product.manufacturer')
    const modelo = property(props, 'ro.product.model', 'ro.product.name')
    const android = property(props, 'ro.build.version.release')
    const sdk = property(props, 'ro.build.version.sdk')
    const parche = property(props, 'ro.build.version.security_patch')
    const textoReporte = [
      'REPORTE DE DIAGNÓSTICO ABCELL PRO',
      `Serial ADB: ${serial.trim()}`,
      `Serie del equipo: ${serieReal}`,
      `IMEI: ${imei}`,
      `Equipo: ${marca} ${modelo}`,
      `Fabricante: ${property(props, 'ro.product.manufacturer')}`,
      `Android: ${android} · API ${sdk}`,
      `Parche de seguridad: ${parche}`,
      `Procesador: ${property(props, 'ro.board.platform', 'ro.hardware')}`,
      `Compilación: ${property(props, 'ro.build.display.id')}`,
      `ABI: ${property(props, 'ro.product.cpu.abi')}`,
      `Operador: ${property(props, 'gsm.operator.alpha')}`,
      `Bootloader: ${property(props, 'ro.bootloader')}`,
      `Tiempo encendido: ${formatearUptime(uptimeText)}`,
      `Batería: ${bateria.nivel >= 0 ? `${bateria.nivel}%` : 'No disponible'} · ${bateria.salud} · ${bateria.estado}`,
      `Temperatura: ${bateria.temperatura_c > 0 ? `${bateria.temperatura_c} °C` : 'No disponible'}${bateria.alerta_temperatura ? ' · ALERTA DE TEMPERATURA' : ''}`,
      `Voltaje: ${bateria.voltaje_mv > 0 ? `${bateria.voltaje_mv} mV` : 'No disponible'} · Fuente: ${bateria.fuente} · Tecnología: ${bateria.tecnologia}`,
      `Almacenamiento: ${almacenamiento.resumen}`,
      `RAM: ${ram.resumen}`,
      `Pantalla: ${pantalla} · Densidad: ${densidad}`,
      `DNS Privado: ${dns.descripcion_corta}`,
      ...(advertencias.length ? ['', 'DATOS NO DISPONIBLES / RESULTADO PARCIAL:', ...advertencias] : [])
    ].join('\n')

    const result: DiagnosticoAdbExito = {
      ok: true,
      parcial: advertencias.length > 0,
      advertencias,
      serial: serial.trim(),
      serie_real: serieReal,
      marca,
      fabricante: property(props, 'ro.product.manufacturer'),
      modelo,
      nombre_codigo: property(props, 'ro.product.device', 'ro.product.name'),
      imei,
      android_version: android,
      sdk_int: sdk,
      parche_seguridad: parche,
      procesador: property(props, 'ro.board.platform', 'ro.hardware'),
      compilacion: property(props, 'ro.build.display.id'),
      abi: property(props, 'ro.product.cpu.abi'),
      operador: property(props, 'gsm.operator.alpha'),
      bootloader: property(props, 'ro.bootloader'),
      tiempo_encendido: formatearUptime(uptimeText),
      bateria,
      almacenamiento,
      ram,
      pantalla: `${pantalla} · ${densidad}`,
      densidad_pantalla: densidad,
      dns,
      texto_reporte: textoReporte
    }
    return result
  }

  async escanearMalware(serial: string): Promise<ResultadoEscaneoAppsAdb> {
    const advertencias: string[] = []
    let packagesResult = await this.execute(serial, ['shell', 'pm', 'list', 'packages', '-3', '-f'], 15000)
    let usedFallback = false
    if (!packagesResult.ok) {
      usedFallback = true
      advertencias.push(`Rutas APK: ${packagesResult.error || 'no disponibles'}`)
      packagesResult = await this.execute(serial, ['shell', 'pm', 'list', 'packages', '-3'], 15000)
    }
    if (!packagesResult.ok) {
      return {
        ok: false,
        parcial: false,
        advertencias,
        error: packagesResult.error || 'No se pudieron enumerar las aplicaciones.',
        codigo_error: packagesResult.codigo || 'command-failed',
        apps: [],
        total: 0,
        sospechosas: 0,
        alto_riesgo: 0,
        datos_permisos_completos: false,
        datos_estado_completo: false
      }
    }

    const parsed = parsearPaquetesInstalados(packagesResult.salida)
    advertencias.push(...parsed.advertencias)
    const installed = usedFallback
       ? [...parsearListaPaquetesSimple(packagesResult.salida)].map((pkg) => ({ package: pkg, ruta_apk: '' }))
      : parsed.paquetes
    const disabledResult = await this.execute(serial, ['shell', 'pm', 'list', 'packages', '-d', '-3'], 10000)
    if (!disabledResult.ok) advertencias.push(`Apps desactivadas: ${disabledResult.error || 'no disponible'}`)
    const disabled = disabledResult.ok ? parsearListaPaquetesSimple(disabledResult.salida) : new Set<string>()
    const overlayResult = await this.execute(serial, ['shell', 'appops', 'query-op', 'SYSTEM_ALERT_WINDOW', 'allow'], 10000)
    const installResult = await this.execute(serial, ['shell', 'appops', 'query-op', 'REQUEST_INSTALL_PACKAGES', 'allow'], 10000)
    if (!overlayResult.ok) advertencias.push(`Superposición: ${overlayResult.error || 'no disponible'}`)
    if (!installResult.ok) advertencias.push(`Instalación APK: ${installResult.error || 'no disponible'}`)
    const overlays = overlayResult.ok ? extraerPaquetesAppops(overlayResult.salida) : new Set<string>()
    const installers = installResult.ok ? extraerPaquetesAppops(installResult.salida) : new Set<string>()

    const apps: AppAnalizadaAdb[] = installed.map((app) => {
      const overlay = overlays.has(app.package)
      const installer = installers.has(app.package)
      const risk = evaluarRiesgoPaquete(app.package, app.ruta_apk, overlay, installer)
      return {
        package: app.package,
        ruta_apk: app.ruta_apk,
        prioridad: risk.prioridad,
        riesgo: risk.riesgo,
        estado: disabled.has(app.package) ? 'Desactivada' as const : 'Activa' as const,
        tiene_overlay: overlay,
        instala_apks: installer,
        motivos: risk.motivos.join(' · ')
      }
    }).sort((left, right) => right.prioridad - left.prioridad || left.package.localeCompare(right.package))

    return {
      ok: true,
      parcial: advertencias.length > 0,
      advertencias,
      apps,
      total: apps.length,
      sospechosas: apps.filter((app) => app.prioridad >= 1).length,
      alto_riesgo: apps.filter((app) => app.prioridad === 2).length,
      datos_permisos_completos: overlayResult.ok && installResult.ok,
      datos_estado_completo: disabledResult.ok
    }
  }

  async detectarAppEnPantalla(serial: string): Promise<ResultadoAppPantallaAdb> {
    const window = await this.execute(serial, ['shell', 'dumpsys', 'window', 'windows'], 8000)
    const activity = await this.execute(serial, ['shell', 'dumpsys', 'activity', 'activities'], 8000)
    const packageName = extraerPaqueteEnPantalla(`${window.salida}\n${activity.salida}`)
    if (!packageName) {
      return {
        ok: false,
        parcial: false,
        advertencias: [],
        error: window.error || activity.error || 'No se pudo identificar la aplicación en primer plano.',
        codigo_error: window.codigo ?? activity.codigo ?? 'invalid-output',
        package: '',
        es_usuario: false,
        es_protegido: true,
        usuario_verificado: false
      }
    }
    const userResult = await this.execute(serial, ['shell', 'pm', 'list', 'packages', '-3'], 8000)
    const userPackages = userResult.ok ? parsearListaPaquetesSimple(userResult.salida) : new Set<string>()
    const user = userPackages.has(packageName)
    return {
      ok: true,
      parcial: !window.ok || !activity.ok || !userResult.ok,
      advertencias: !userResult.ok ? ['No se pudo verificar si la app pertenece al usuario.'] : [],
      package: packageName,
      es_usuario: user,
      es_protegido: esPaqueteProtegido(packageName) || !user,
      usuario_verificado: userResult.ok
    }
  }

  private packageError(serial: string, packageName: string): ResultadoOperacionAdb | null {
    if (!serial.trim() || !validarSerialAdb(serial.trim())) return fail('Selecciona un equipo con un serial ADB válido.', 'invalid-serial')
    if (!validarPaqueteAndroid(packageName)) return fail('El nombre del paquete Android no es válido.', 'invalid-package')
    if (esPaqueteProtegido(packageName)) return fail(`El paquete crítico ${packageName} está protegido.`, 'protected-package')
    return null
  }

  async desinstalarPaquete(serial: string, packageName: string): Promise<ResultadoOperacionAdb> {
    const invalid = this.packageError(serial, packageName)
    if (invalid) return invalid
    await this.execute(serial, ['shell', 'am', 'force-stop', packageName], 6000)
    const first = await this.execute(serial, ['shell', 'pm', 'uninstall', packageName], 15000)
    if (first.ok) return ok(`${packageName} desinstalado correctamente.`)
    const fallback = await this.execute(serial, ['shell', 'pm', 'uninstall', '--user', '0', packageName], 15000)
    return fallback.ok
       ? ok(`${packageName} desinstalado para el usuario actual.`)
      : fail(fallback.error || first.error || `No se pudo desinstalar ${packageName}.`, fallback.codigo || 'command-failed')
  }

  async desactivarPaquete(serial: string, packageName: string): Promise<ResultadoOperacionAdb> {
    const invalid = this.packageError(serial, packageName)
    if (invalid) return invalid
    await this.execute(serial, ['shell', 'am', 'force-stop', packageName], 6000)
    const result = await this.execute(serial, ['shell', 'pm', 'disable-user', '--user', '0', packageName], 10000)
    return result.ok ? ok(`${packageName} desactivado para el usuario actual.`) : fail(result.error || `No se pudo desactivar ${packageName}.`, result.codigo || 'command-failed')
  }

  async revocarSuperposicion(serial: string, packageName: string): Promise<ResultadoOperacionAdb> {
    const invalid = this.packageError(serial, packageName)
    if (invalid) return invalid
    await this.execute(serial, ['shell', 'am', 'force-stop', packageName], 6000)
    const overlay = await this.execute(serial, ['shell', 'appops', 'set', packageName, 'SYSTEM_ALERT_WINDOW', 'ignore'], 8000)
    const install = await this.execute(serial, ['shell', 'appops', 'set', packageName, 'REQUEST_INSTALL_PACKAGES', 'ignore'], 8000)
    if (overlay.ok && install.ok) return ok(`Permisos de superposición e instalación bloqueados para ${packageName}.`)
    if (overlay.ok || install.ok) return ok(`Se bloqueó solo uno de los dos permisos de ${packageName}.`, true, [overlay.error || install.error])
    return fail(`No se pudieron revocar los permisos de ${packageName}: ${overlay.error || install.error}`, overlay.codigo || 'command-failed')
  }

  async limpiarSpamNavegador(serial: string, packageName = 'com.android.chrome', confirmado = false): Promise<ResultadoOperacionAdb> {
    const invalid = this.packageError(serial, packageName)
    if (invalid) return invalid
    if (!NAVEGADORES_PERMITIDOS.has(packageName)) return fail('La limpieza total solo está permitida para navegadores conocidos.', 'invalid-package')
    if (!confirmado) return { ...fail(ADVERTENCIA_BORRADO_NAVEGADOR, 'confirmation-required'), requiere_confirmacion: true }
    const result = await this.execute(serial, ['shell', 'pm', 'clear', packageName], 12000)
    return result.ok
       ? ok(`Se borraron TODOS los datos locales de ${packageName}. No fue una limpieza selectiva de spam.`)
      : fail(result.error || `No se pudieron borrar los datos de ${packageName}.`, result.codigo || 'command-failed')
  }

  async obtenerEstadoDns(serial: string): Promise<EstadoDnsAdb> {
    const mode = await this.execute(serial, ['shell', 'settings', 'get', 'global', 'private_dns_mode'], 8000)
    if (!mode.ok) return { ...dnsFailure(mode.error || 'No se pudo leer DNS Privado.', mode.codigo || 'command-failed'), servidor: '' }
    const server = await this.execute(serial, ['shell', 'settings', 'get', 'global', 'private_dns_specifier'], 8000)
    const modeValue = mode.salida.trim() || 'null'
    const serverValue = server.ok ? (server.salida.trim() === 'null' ? '' : server.salida.trim()) : ''
    const advertencias = server.ok ? [] : [server.error || 'No se pudo leer el servidor DNS.']
    const description = modeValue === 'hostname'
      ? `DNS fijo: ${serverValue || 'servidor no disponible'}`
      : modeValue === 'off'
        ? 'DNS Privado desactivado'
        : 'DNS Privado automático / oportunista'
    return {
      ok: true,
      parcial: !server.ok,
      advertencias,
      modo: modeValue,
      servidor: serverValue,
      descripcion_corta: description
    }
  }

  async anclarDns(serial: string, hostname: string): Promise<ResultadoOperacionAdb> {
    const normalized = normalizarHostnameDns(hostname)
    if (!normalized.es_valido) return fail(normalized.mensaje_aviso, 'invalid-argument')
    const sdk = await this.execute(serial, ['shell', 'getprop', 'ro.build.version.sdk'], 6000)
    if (!sdk.ok) return fail(sdk.error || 'No se pudo comprobar la versión de Android.', sdk.codigo || 'command-failed')
    const sdkNumber = Number.parseInt(sdk.salida.trim(), 10)
    if (!Number.isFinite(sdkNumber) || sdkNumber < 28) return fail('DNS Privado con hostname requiere Android 9 (API 28) o superior.', 'invalid-argument')
    const specifier = await this.execute(serial, ['shell', 'settings', 'put', 'global', 'private_dns_specifier', normalized.hostname], 8000)
    if (!specifier.ok) return fail(specifier.error || 'No se pudo guardar el servidor DNS.', specifier.codigo || 'command-failed')
    const mode = await this.execute(serial, ['shell', 'settings', 'put', 'global', 'private_dns_mode', 'hostname'], 8000)
    if (!mode.ok) return fail(`El servidor quedó guardado, pero no se pudo activar DNS Privado: ${mode.error}`, mode.codigo || 'command-failed', true)
    const verified = await this.obtenerEstadoDns(serial)
    if (!verified.ok || verified.modo !== 'hostname' || verified.servidor.toLowerCase() !== normalized.hostname.toLowerCase()) {
      return fail('Android no confirmó el servidor y modo DNS solicitados. Revisa la configuración antes de continuar.', 'invalid-output', true)
    }
    return ok(`DNS Privado anclado y verificado: ${normalized.hostname}.${normalized.mensaje_aviso ? ` ${normalized.mensaje_aviso}` : ''}`)
  }

  async restaurarDnsAutomatico(serial: string): Promise<ResultadoOperacionAdb> {
    const mode = await this.execute(serial, ['shell', 'settings', 'put', 'global', 'private_dns_mode', 'opportunistic'], 8000)
    if (!mode.ok) return fail(mode.error || 'No se pudo restaurar DNS automático.', mode.codigo || 'command-failed')
    const removed = await this.execute(serial, ['shell', 'settings', 'delete', 'global', 'private_dns_specifier'], 6000)
    if (!removed.ok) return fail(`Se activó el modo automático, pero el servidor fijo no pudo eliminarse: ${removed.error}`, removed.codigo || 'command-failed', true)
    const verified = await this.obtenerEstadoDns(serial)
    if (!verified.ok || verified.modo === 'hostname') return fail('Android no confirmó el modo DNS automático.', 'invalid-output', true)
    return ok('DNS Privado restaurado a automático y servidor fijo eliminado.')
  }

  async desactivarDnsPrivado(serial: string): Promise<ResultadoOperacionAdb> {
    const result = await this.execute(serial, ['shell', 'settings', 'put', 'global', 'private_dns_mode', 'off'], 8000)
    if (!result.ok) return fail(result.error || 'No se pudo desactivar DNS Privado.', result.codigo || 'command-failed')
    const verified = await this.obtenerEstadoDns(serial)
    if (!verified.ok || verified.modo !== 'off') return fail('Android no confirmó la desactivación de DNS Privado.', 'invalid-output', true)
    return ok('DNS Privado desactivado y verificado. El servidor guardado se conserva.')
  }

  async probarConectividadDns(serial: string): Promise<ResultadoOperacionAdb> {
    const result = await this.execute(serial, ['shell', 'ping', '-c', '2', '-W', '3', 'google.com'], 10000)
    if (!result.ok) {
      return fail(`La prueba general de Internet falló: ${result.error || result.salida}. Esto no demuestra por sí solo que el DNS TLS esté mal configurado.`, result.codigo || 'command-failed')
    }
    return ok('El equipo respondió a una prueba general de Internet. Esto no certifica el funcionamiento TLS del proveedor DNS elegido.')
  }
  async listarPaquetes(serial: string, incluirSistema = false): Promise<{ ok: boolean; error: string; packages: Array<{ package: string; label: string; ruta_apk: string; estado: 'Activa' | 'Desactivada'; tipo: 'usuario' | 'sistema'; versionName?: string; iconDataUrl?: string }>; total: number; advertencias: string[] }> {
    const advertencias: string[] = []
    const args = incluirSistema ? ['shell', 'pm', 'list', 'packages', '-f'] : ['shell', 'pm', 'list', 'packages', '-3', '-f']
    let listed = await this.execute(serial, args, 15000)
    let fallback = false
    if (!listed.ok) {
      fallback = true
      advertencias.push(listed.error || 'No se pudo leer rutas APK.')
      listed = await this.execute(serial, incluirSistema ? ['shell', 'pm', 'list', 'packages'] : ['shell', 'pm', 'list', 'packages', '-3'], 15000)
    }
    if (!listed.ok) return { ok: false, error: listed.error || 'No se pudieron listar paquetes.', packages: [], total: 0, advertencias }
    const parsed = fallback
      ? [...parsearListaPaquetesSimple(listed.salida)].map((pkg) => ({ package: pkg, ruta_apk: '' }))
      : parsearPaquetesInstalados(listed.salida).paquetes
    advertencias.push(...(fallback ? [] : parsearPaquetesInstalados(listed.salida).advertencias))
    const disabled = await this.execute(serial, incluirSistema ? ['shell', 'pm', 'list', 'packages', '-d'] : ['shell', 'pm', 'list', 'packages', '-d', '-3'], 10000)
    const disabledSet = disabled.ok ? parsearListaPaquetesSimple(disabled.salida) : new Set<string>()
    if (!disabled.ok) advertencias.push(disabled.error || 'No se pudo leer estado desactivado.')
    const packages = parsed.map((item) => ({
      package: item.package,
      label: item.package.split('.').pop() || item.package,
      ruta_apk: item.ruta_apk,
      estado: (disabledSet.has(item.package) ? 'Desactivada' : 'Activa') as 'Activa' | 'Desactivada',
      tipo: (item.ruta_apk.startsWith('/data/app') || item.ruta_apk.includes('/data/app/') ? 'usuario' : 'sistema') as 'usuario' | 'sistema'
    })).sort((a, b) => a.package.localeCompare(b.package))
    return { ok: true, error: '', packages, total: packages.length, advertencias }
  }

  async obtenerIconoPaquete(serial: string, packageName: string): Promise<{ ok: boolean; message: string; data: string }> {
    const invalid = this.packageError(serial, packageName)
    if (invalid) return { ok: false, message: invalid.mensaje, data: '' }
    // Best-effort: extraer icono real del APK requiere aapt2/apkanalyzer externos; se expone canal seguro y la UI usa fallback visual.
    return { ok: false, message: 'Ícono no disponible sin herramientas externas de extracción de APK; se muestra identificador del paquete.', data: '' }
  }

  async ejecutarAccionApp(serial: string, packageName: string, action: 'uninstall' | 'disable' | 'enable' | 'force-stop' | 'clear-data' | 'revoke-overlay' | 'extract-apk'): Promise<ResultadoOperacionAdb> {
    const invalid = this.packageError(serial, packageName)
    if (invalid) return invalid
    if (action === 'uninstall') return this.desinstalarPaquete(serial, packageName)
    if (action === 'disable') return this.desactivarPaquete(serial, packageName)
    if (action === 'revoke-overlay') return this.revocarSuperposicion(serial, packageName)
    if (action === 'enable') {
      const result = await this.execute(serial, ['shell', 'pm', 'enable', packageName], 10000)
      return result.ok ? ok(`${packageName} activado.`) : fail(result.error || `No se pudo activar ${packageName}.`, result.codigo || 'command-failed')
    }
    if (action === 'force-stop') {
      const result = await this.execute(serial, ['shell', 'am', 'force-stop', packageName], 8000)
      return result.ok ? ok(`${packageName} fue detenido.`) : fail(result.error || `No se pudo detener ${packageName}.`, result.codigo || 'command-failed')
    }
    if (action === 'extract-apk') {
      const r = await this.extraerApk(serial, packageName)
      return r.ok ? ok(r.message) : fail(r.message, 'command-failed')
    }
    const result = await this.execute(serial, ['shell', 'pm', 'clear', packageName], 12000)
    return result.ok ? ok(`Datos de ${packageName} borrados.`) : fail(result.error || `No se pudieron borrar datos de ${packageName}.`, result.codigo || 'command-failed')
  }

  async instalarApk(serial: string, filePath: string): Promise<ResultadoOperacionAdb> {
    if (!serial.trim() || !validarSerialAdb(serial.trim())) return fail('Selecciona un equipo con un serial ADB válido.', 'invalid-serial')
    const source = resolve(filePath)
    if (!existsSync(source) || !statSync(source).isFile()) return fail('El archivo APK/XAPK/APKS/ZIP no existe.', 'invalid-argument')
    const ext = extname(source).toLowerCase()
    const ruta = await this.runtime.rutaAdbResuelta()
    if (!ruta) return fail('No se encontró ADB.', 'adb-not-found')

    const runAdb = (args: string[], timeoutMs = 120000) => new Promise<{ ok: boolean; out: string; err: string }>((resolvePromise) => {
      const child = spawn(ruta, args, { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
      let out = ''; let err = ''
      const timer = setTimeout(() => { try { child.kill() } catch {}; resolvePromise({ ok: false, out, err: err || 'Tiempo de espera agotado.' }) }, timeoutMs)
      child.stdout.on('data', (d: Buffer) => { out += d.toString('utf8'); if (out.length > 20000) out = out.slice(-20000) })
      child.stderr.on('data', (d: Buffer) => { err += d.toString('utf8'); if (err.length > 20000) err = err.slice(-20000) })
      child.once('error', (error) => { clearTimeout(timer); resolvePromise({ ok: false, out, err: String(error) }) })
      child.once('close', (code) => { clearTimeout(timer); resolvePromise({ ok: code === 0, out, err }) })
    })

    if (ext === '.apk') {
      const result = await runAdb(['-s', serial.trim(), 'install', '-r', '-d', source], 180000)
      return result.ok ? ok(`APK instalado: ${basename(source)}`) : fail(result.err || result.out || 'No se pudo instalar el APK.', 'command-failed')
    }

    if (ext === '.xapk' || ext === '.apks' || ext === '.zip') {
      const tempDir = join(this.dataDirectory, 'tmp_install', `${Date.now()}_${safeName(basename(source, ext))}`)
      mkdirSync(tempDir, { recursive: true })
      try {
        const extracted = await runAdbHostExtract(tempDir, source)
        if (!extracted.ok) return fail(extracted.message, 'command-failed')
        const apks = listFilesRecursive(tempDir).filter((file) => file.toLowerCase().endsWith('.apk'))
        if (apks.length === 0) return fail('No se encontraron archivos APK dentro del paquete.', 'invalid-argument')
        const result = await runAdb(['-s', serial.trim(), 'install-multiple', '-r', '-d', ...apks], 300000)
        return result.ok ? ok(`Paquete instalado (${apks.length} APK): ${basename(source)}`) : fail(result.err || result.out || 'No se pudo instalar el paquete.', 'command-failed')
      } finally {
        try { rmSync(tempDir, { recursive: true, force: true }) } catch {}
      }
    }

    return fail('Formato no soportado. Usa .apk, .xapk, .apks o .zip.', 'invalid-argument')
  }

  async iniciarGrabacion(serial: string): Promise<{ ok: boolean; message: string; id: string; path: string }> {
    if (!serial.trim() || !validarSerialAdb(serial.trim())) return { ok: false, message: 'Selecciona un equipo con un serial ADB válido.', id: '', path: '' }
    const ruta = await this.runtime.rutaAdbResuelta()
    if (!ruta) return { ok: false, message: 'No se encontró ADB.', id: '', path: '' }
    const captures = join(this.dataDirectory, 'capturas_adb')
    mkdirSync(captures, { recursive: true })
    const id = `${Date.now()}_${Math.random().toString(16).slice(2, 8)}`
    const remotePath = `/sdcard/abcell_record_${id}.mp4`
    const localPath = join(captures, `grabacion_${new Date().toISOString().replaceAll(/[:.]/g, '-')}.mp4`)
    const child = spawn(ruta, ['-s', serial.trim(), 'shell', 'screenrecord', '--time-limit=180', remotePath], { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    this.recordings.set(id, { process: child, remotePath, localPath, serial: serial.trim() })
    child.once('close', () => { /* fin */ })
    return { ok: true, message: 'Grabación iniciada (máx. 3 min). Pulsa detener para guardar.', id, path: localPath }
  }

  async detenerGrabacion(id: string): Promise<{ ok: boolean; message: string; path: string }> {
    const entry = this.recordings.get(id)
    if (!entry) return { ok: false, message: 'No hay una grabación activa con ese identificador.', path: '' }
    try { entry.process.kill() } catch {}
    await new Promise((r) => setTimeout(r, 1200))
    const ruta = await this.runtime.rutaAdbResuelta()
    if (!ruta) { this.recordings.delete(id); return { ok: false, message: 'No se encontró ADB para descargar la grabación.', path: '' } }
    const pulled = await new Promise<{ ok: boolean; err: string }>((resolvePromise) => {
      const child = spawn(ruta, ['-s', entry.serial, 'pull', entry.remotePath, entry.localPath], { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
      let err = ''
      const timer = setTimeout(() => { try { child.kill() } catch {}; resolvePromise({ ok: false, err: 'Tiempo de espera agotado.' }) }, 30000)
      child.stderr.on('data', (d: Buffer) => { err += d.toString('utf8') })
      child.once('close', (code) => { clearTimeout(timer); resolvePromise({ ok: code === 0, err }) })
      child.once('error', (error) => { clearTimeout(timer); resolvePromise({ ok: false, err: String(error) }) })
    })
    try { await this.execute(entry.serial, ['shell', 'rm', '-f', entry.remotePath], 8000) } catch {}
    this.recordings.delete(id)
    if (!pulled.ok || !existsSync(entry.localPath)) return { ok: false, message: pulled.err || 'No se pudo guardar la grabación.', path: '' }
    return { ok: true, message: 'Grabación guardada.', path: entry.localPath }
  }

  async abrirScrcpy(serial: string): Promise<{ ok: boolean; message: string; pid: number }> {
    if (!serial.trim() || !validarSerialAdb(serial.trim())) return { ok: false, message: 'Selecciona un equipo con un serial ADB válido.', pid: 0 }
    const scrcpyChild = this.scrcpyProcess?.child
    if (scrcpyChild && scrcpyChild.exitCode === null) {
      const pid = scrcpyChild.pid
      return pid ? { ok: true, message: 'scrcpy ya está en ejecución.', pid } : { ok: true, message: 'scrcpy ya está en ejecución.', pid: 0 }
    }
    const scrcpyPath = resolveBundledTool('scrcpy', this.resourcesDirectory)
    const adbPath = await this.runtime.rutaAdbResuelta()
    try {
      const child = spawn(scrcpyPath, ['-s', serial.trim(), '--window-title', `ABCell Pro - ${serial.trim()}`, '--stay-awake'], {
        shell: false,
        windowsHide: false,
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: false,
        env: { ...process.env, ...(adbPath ? { ADB: adbPath } : {}) }
      })
      const proc: ProcesoControlado = { child, salida: [], error: [] }
      child.stderr.on('data', (d: Buffer) => { proc.error.push(d.toString('utf8')); if (proc.error.length > 20) proc.error.shift() })
      child.once('error', () => { this.scrcpyProcess = null })
      child.once('close', () => { this.scrcpyProcess = null })
      this.scrcpyProcess = proc
      const msg = (scrcpyPath === 'scrcpy' || scrcpyPath === 'scrcpy.exe')
        ? 'scrcpy iniciado (PATH). Si no aparece, coloca scrcpy portable en resources/tools/scrcpy.'
        : 'scrcpy iniciado (herramienta empaquetada en resources/tools).'
      return child.pid ? { ok: true, message: msg, pid: child.pid } : { ok: true, message: msg, pid: 0 }
    } catch (error) {
      return { ok: false, message: `No se pudo iniciar scrcpy: ${error instanceof Error ? error.message : String(error)}`, pid: 0 }
    }
  }

  async detenerScrcpy(): Promise<ResultadoOperacionAdb> {
    const proc = this.scrcpyProcess
    if (!proc || proc.child.exitCode !== null) { this.scrcpyProcess = null; return ok('scrcpy no estaba en ejecución.') }
    try { proc.child.kill() } catch {}
    this.scrcpyProcess = null
    return ok('scrcpy detenido.')
  }

  async obtenerBateria(serial: string): Promise<{ ok: boolean; message: string; data: ReturnType<typeof parsearBateria> }> {
    const result = await this.execute(serial, ['shell', 'dumpsys', 'battery'], 10000)
    if (!result.ok) return { ok: false, message: result.error || 'No se pudo leer la batería.', data: {} as ReturnType<typeof parsearBateria> }
    return { ok: true, message: 'Batería leída.', data: parsearBateria(result.salida) }
  }

  async verificarActualizacionOta(serial: string): Promise<{ ok: boolean; message: string; data: Record<string, string | number | boolean | null> }> {
    const props = await this.execute(serial, ['shell', 'getprop'], 10000)
    if (!props.ok) return { ok: false, message: props.error || 'No se pudo leer información del sistema.', data: {} }
    const p = parsearGetprop(props.salida)
    const build = p['ro.build.version.incremental'] || ''
    const security = p['ro.build.version.security_patch'] || ''
    const version = p['ro.build.version.release'] || ''
    await this.execute(serial, ['shell', 'am', 'start', '-a', 'android.settings.SYSTEM_UPDATE_SETTINGS'], 8000)
    return { ok: true, message: 'Se abrió la pantalla de actualización del sistema. La búsqueda real depende del fabricante.', data: { android: version, build, parche_seguridad: security } }
  }

  async cambiarIdioma(serial: string, locale: string): Promise<ResultadoOperacionAdb> {
    const clean = locale.trim().replace(/[^A-Za-z0-9-_,]/g, '')
    if (!clean) return fail('Indica un locale válido, por ejemplo es-MX o en-US.', 'invalid-argument')
    const result = await this.execute(serial, ['shell', 'setprop', 'persist.sys.locale', clean], 8000)
    const result2 = await this.execute(serial, ['shell', 'settings', 'put', 'system', 'system_locales', clean], 8000)
    if (result.ok || result2.ok) return ok(`Locale solicitado: ${clean}. Puede requerir reinicio o permisos del fabricante.`)
    return fail(result.error || 'No se pudo cambiar el idioma. Algunos equipos requieren permisos de sistema.', result.codigo || 'command-failed')
  }

  async ocultarOpcionesDesarrollador(serial: string): Promise<ResultadoOperacionAdb> {
    const one = await this.execute(serial, ['shell', 'settings', 'put', 'global', 'development_settings_enabled', '0'], 8000)
    const two = await this.execute(serial, ['shell', 'settings', 'put', 'secure', 'developer_options_enabled', '0'], 8000)
    if (one.ok || two.ok) return ok('Opciones de desarrollador ocultadas/desactivadas (según soporte del equipo).', !(one.ok && two.ok), [!one.ok ? one.error : '', !two.ok ? two.error : ''].filter(Boolean) as string[])
    return fail(one.error || two.error || 'No se pudo ocultar opciones de desarrollador.', one.codigo || 'command-failed')
  }

  async abrirAjustesRed(serial: string): Promise<ResultadoOperacionAdb> {
    const result = await this.execute(serial, ['shell', 'am', 'start', '-a', 'android.settings.WIRELESS_SETTINGS'], 8000)
    return result.ok ? ok('Se abrió la configuración de red en el equipo.') : fail(result.error || 'No se pudo abrir ajustes de red.', result.codigo || 'command-failed')
  }

  async habilitarAdbWifi(serial: string): Promise<{ ok: boolean; message: string; endpoint: string }> {
    const tcpip = await this.execute(serial, ['tcpip', '5555'], 12000)
    if (!tcpip.ok) {
      const shell = await this.execute(serial, ['shell', 'setprop', 'service.adb.tcp.port', '5555'], 8000)
      if (!shell.ok) return { ok: false, message: tcpip.error || 'No se pudo habilitar ADB por Wi-Fi.', endpoint: '' }
    }
    const ip = await this.execute(serial, ['shell', 'ip', 'route'], 8000)
    const match = ip.salida.match(/src\s+(\d+\.\d+\.\d+\.\d+)/)
    const endpoint = match?.[1] ? `${match[1]}:5555` : ''
    return { ok: true, message: endpoint ? `ADB TCP/IP habilitado. Endpoint probable: ${endpoint}` : 'ADB TCP/IP habilitado en puerto 5555. Conecta usando la IP del equipo.', endpoint }
  }

  async conectarAdbWifi(endpoint: string): Promise<{ ok: boolean; message: string; endpoint: string }> {
    const clean = endpoint.trim()
    if (!/^[A-Za-z0-9.\-:]+$/.test(clean)) return { ok: false, message: 'Endpoint ADB inválido.', endpoint: '' }
    const result = await this.runtime.ejecutarHost(['connect', clean], 12000)
    if (!result.ok) return { ok: false, message: result.error || 'No se pudo conectar por Wi-Fi.', endpoint: '' }
    return { ok: true, message: result.salida || `Conectado a ${clean}.`, endpoint: clean }
  }

  async desconectarAdbWifi(endpoint: string): Promise<ResultadoOperacionAdb> {
    const clean = (endpoint || '').trim()
    const args = clean ? ['disconnect', clean] : ['disconnect']
    if (clean && !/^[A-Za-z0-9.\-:]+$/.test(clean)) return fail('Endpoint ADB inválido.', 'invalid-argument')
    const result = await this.runtime.ejecutarHost(args, 10000)
    return result.ok ? ok(result.salida || 'ADB Wi-Fi desconectado.') : fail(result.error || 'No se pudo desconectar ADB Wi-Fi.', result.codigo || 'command-failed')
  }

  async crearRespaldo(serial: string): Promise<{ ok: boolean; message: string; path: string }> {
    if (!serial.trim() || !validarSerialAdb(serial.trim())) return { ok: false, message: 'Selecciona un equipo con un serial ADB válido.', path: '' }
    const dir = join(this.dataDirectory, 'respaldos_android')
    mkdirSync(dir, { recursive: true })
    const file = join(dir, `backup_${serial.replace(/[^A-Za-z0-9._-]+/g, '_')}_${new Date().toISOString().replaceAll(/[:.]/g, '-')}.txt`)
    const diag = await this.diagnosticarEquipo(serial)
    const packages = await this.listarPaquetes(serial, false)
    const content = [
      'ABCell Pro - Respaldo/Diagnóstico ADB',
      `Fecha: ${new Date().toLocaleString()}`,
      '',
      diag.ok ? diag.texto_reporte : `Diagnóstico no disponible: ${diag.error || 'error'}`,
      '',
      'PAQUETES DE USUARIO:',
      ...(packages.ok ? packages.packages.map((p) => `${p.package}\t${p.estado}\t${p.ruta_apk}`) : [packages.error || 'No disponible'])
    ].join('\n')
    const fs = await import('node:fs/promises')
    await fs.writeFile(file, content, 'utf8')
    return { ok: true, message: 'Respaldo local generado (reporte + lista de paquetes).', path: file }
  }

  async enviarKeyevent(serial: string, keycode: number | string): Promise<ResultadoOperacionAdb> {
    const code = String(keycode).trim()
    if (!/^[A-Za-z0-9_]+$/.test(code)) return fail('Keyevent inválido.', 'invalid-argument')
    const result = await this.execute(serial, ['shell', 'input', 'keyevent', code], 8000)
    return result.ok ? ok(`Keyevent enviado: ${code}.`) : fail(result.error || 'No se pudo enviar el keyevent.', result.codigo || 'command-failed')
  }

  async activarOta(serial: string, enabled: boolean): Promise<ResultadoOperacionAdb> {
    const targets = ['com.wssyncmldm', 'com.sec.android.soagent', 'com.google.android.gms/.update.SystemUpdateService']
    if (enabled) {
      for (const pkg of ['com.wssyncmldm', 'com.sec.android.soagent']) await this.execute(serial, ['shell', 'pm', 'enable', pkg], 8000)
      await this.execute(serial, ['shell', 'am', 'start', '-a', 'android.settings.SYSTEM_UPDATE_SETTINGS'], 8000)
      return ok('Se intentó reactivar OTA/actualizaciones (según fabricante) y se abri la pantalla de actualización.')
    }
    const notes: string[] = []
    for (const pkg of targets) {
      const r = await this.execute(serial, ['shell', 'pm', 'disable-user', '--user', '0', pkg], 8000)
      if (r.ok) notes.push(`Desactivado: ${pkg}`)
    }
    await this.execute(serial, ['shell', 'am', 'start', '-a', 'android.settings.SYSTEM_UPDATE_SETTINGS'], 8000)
    return ok(notes.length ? `OTA desactivada (best-effort). ${notes.join(' | ')}` : 'No se pudieron desactivar servicios OTA conocidos (varía por fabricante). Se abrió la pantalla de actualización.', notes.length === 0, notes.length === 0 ? ['Sin cambios aplicados por restricciones del fabricante.'] : [])
  }

  async ajustarEscalaAnimacion(serial: string, scale: number): Promise<ResultadoOperacionAdb> {
    const allowed = [0, 0.5, 1, 1.5, 2]
    if (!allowed.includes(scale)) return fail('Escala inválida. Usa 0, 0.5, 1, 1.5 o 2.', 'invalid-argument')
    const value = String(scale)
    const keys = ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale']
    const errors: string[] = []
    for (const key of keys) {
      const r = await this.execute(serial, ['shell', 'settings', 'put', 'global', key, value], 8000)
      if (!r.ok) errors.push(`${key}: ${r.error || 'error'}`)
    }
    if (errors.length === keys.length) return fail(`No se pudo ajustar la escala de animaciones. ${errors[0]}`, 'command-failed')
    return ok(`Escala de animaciones ajustada a ${value}x.`, errors.length > 0, errors)
  }

  async factoryReset(serial: string, confirmation: string): Promise<ResultadoOperacionAdb> {
    if (confirmation !== 'RESET') return fail('Confirmacin inválida. Escribe RESET para continuar.', 'confirmation-required')
    const result = await this.execute(serial, ['shell', 'am', 'broadcast', '-a', 'android.intent.action.MASTER_CLEAR'], 12000)
    if (result.ok) return ok('Se envió la solicitud de restablecimiento de fábrica. El equipo puede pedir confirmación en pantalla.')
    const alt = await this.execute(serial, ['shell', 'am', 'start', '-a', 'android.settings.BACKUP_AND_RESET_SETTINGS'], 8000)
    return alt.ok
       ? ok('No se pudo ejecutar el reset directo (restricción del sistema). Se abrió Ajustes de respaldo/restablecimiento para hacerlo manualmente.', true, [result.error || 'MASTER_CLEAR no permitido'])
      : fail(result.error || alt.error || 'No se pudo iniciar el restablecimiento de fábrica.', result.codigo || 'command-failed')
  }

  async extraerApk(serial: string, packageName: string): Promise<{ ok: boolean; message: string; path: string }> {
    const invalid = this.packageError(serial, packageName)
    if (invalid) return { ok: false, message: invalid.mensaje || invalid.error || 'Paquete inválido.', path: '' }
    const listed = await this.execute(serial, ['shell', 'pm', 'path', packageName], 10000)
    if (!listed.ok) return { ok: false, message: listed.error || 'No se pudo obtener la ruta del APK.', path: '' }
    const remote = (listed.salida.split(/\r?\n/).map((l) => l.trim()).find((l) => l.startsWith('package:')) ?? '').slice('package:'.length).trim()
    if (!remote) return { ok: false, message: 'No se encontró la ruta APK del paquete.', path: '' }
    const dir = join(this.dataDirectory, 'apks_extraidos')
    mkdirSync(dir, { recursive: true })
    const local = join(dir, `${safeName(packageName)}_${Date.now()}.apk`)
    const ruta = await this.runtime.rutaAdbResuelta()
    if (!ruta) return { ok: false, message: 'No se encontró ADB.', path: '' }
    const pulled = await new Promise<{ ok: boolean; err: string }>((resolvePromise) => {
      const child = spawn(ruta, ['-s', serial.trim(), 'pull', remote, local], { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
      let err = ''
      const timer = setTimeout(() => { try { child.kill() } catch {}; resolvePromise({ ok: false, err: 'Tiempo de espera agotado.' }) }, 120000)
      child.stderr.on('data', (d: Buffer) => { err += d.toString('utf8') })
      child.once('error', (e) => { clearTimeout(timer); resolvePromise({ ok: false, err: String(e) }) })
      child.once('close', (code) => { clearTimeout(timer); resolvePromise({ ok: code === 0, err }) })
    })
    if (!pulled.ok || !existsSync(local)) return { ok: false, message: pulled.err || 'No se pudo extraer el APK.', path: '' }
    return { ok: true, message: `APK extrado: ${local}`, path: local }
  }

  async exportarRespaldoMigracion(serial: string, baseOutputDir: string, options: { contacts: boolean; photos: boolean; documents: boolean; downloads: boolean; whatsapp: boolean }): Promise<{ ok: boolean; backupFolder: string; logs: string[] }> {
    if (!serial.trim() || !validarSerialAdb(serial.trim())) return { ok: false, backupFolder: '', logs: ['Serial ADB inválido.'] }
    const base = resolve(baseOutputDir)
    if (!existsSync(base)) mkdirSync(base, { recursive: true })
    const ts = new Date().toISOString().replace(/[:.]/g, '-')
    const backupFolder = join(base, `respaldo-celular-${ts}`)
    mkdirSync(backupFolder, { recursive: true })
    const logs: string[] = [`Carpeta de respaldo: ${backupFolder}`]
    const ruta = await this.runtime.rutaAdbResuelta()
    if (!ruta) return { ok: false, backupFolder, logs: [...logs, 'No se encontró ADB.'] }
    const runHost = (args: string[], timeoutMs = 120000) => new Promise<{ ok: boolean; out: string; err: string }>((resolvePromise) => {
      const child = spawn(ruta, args, { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
      let out = ''; let err = ''
      const timer = setTimeout(() => { try { child.kill() } catch {}; resolvePromise({ ok: false, out, err: err || 'Tiempo de espera agotado.' }) }, timeoutMs)
      child.stdout.on('data', (d: Buffer) => { out += d.toString('utf8'); if (out.length > 30000) out = out.slice(-30000) })
      child.stderr.on('data', (d: Buffer) => { err += d.toString('utf8'); if (err.length > 30000) err = err.slice(-30000) })
      child.once('error', (e) => { clearTimeout(timer); resolvePromise({ ok: false, out, err: String(e) }) })
      child.once('close', (code) => { clearTimeout(timer); resolvePromise({ ok: code === 0, out, err }) })
    })
    const pullIfExists = async (remotePath: string, localDest: string) => {
      const check = await this.execute(serial, ['shell', `[ -e "${remotePath}" ] && echo OK || echo NO`], 15000)
      if (!check.ok || !check.salida.includes('OK')) { logs.push(`Omitido (no existe): ${remotePath}`); return }
      mkdirSync(localDest, { recursive: true })
      const res = await runHost(['-s', serial.trim(), 'pull', remotePath, localDest], 300000)
      logs.push(res.ok ? `Respaldado: ${remotePath}` : `Error respaldando ${remotePath}: ${res.err || res.out}`)
    }
    if (options.contacts) {
      const query = await this.execute(serial, ['shell', 'content', 'query', '--uri', 'content://com.android.contacts/data/phones', '--projection', 'display_name:data1'], 30000)
      if (query.ok && query.salida.trim()) {
        const vcards = query.salida.split(/\r?\n/).filter(Boolean).map((line) => {
          const name = (line.match(/display_name=([^,]+)/)?.[1] || 'Contacto').trim()
          const tel = (line.match(/data1=([^,]+)/)?.[1] || '').trim()
          return `BEGIN:VCARD\nVERSION:3.0\nFN:${name}\nTEL;TYPE=CELL:${tel}\nEND:VCARD`
        })
        const fsp = await import('node:fs/promises')
        await fsp.writeFile(join(backupFolder, 'contactos.vcf'), vcards.join('\n'), 'utf8')
        logs.push(`Contactos exportados: ${vcards.length}`)
      } else {
        logs.push(`No se pudieron leer contactos directamente (${query.error || 'sin datos/permisos'}).`)
      }
    }
    if (options.photos) { await pullIfExists('/sdcard/DCIM', join(backupFolder, 'DCIM')); await pullIfExists('/sdcard/Pictures', join(backupFolder, 'Pictures')) }
    if (options.documents) await pullIfExists('/sdcard/Documents', join(backupFolder, 'Documents'))
    if (options.downloads) await pullIfExists('/sdcard/Download', join(backupFolder, 'Download'))
    if (options.whatsapp) {
      await pullIfExists('/sdcard/Android/media/com.whatsapp/WhatsApp/Media', join(backupFolder, 'WhatsApp_Media'))
      await pullIfExists('/sdcard/WhatsApp/Media', join(backupFolder, 'WhatsApp_Legacy_Media'))
    }
    return { ok: true, backupFolder, logs }
  }

  async enviarRespaldoMigracion(serial: string, backupFolder: string): Promise<{ ok: boolean; backupFolder: string; logs: string[] }> {
    if (!serial.trim() || !validarSerialAdb(serial.trim())) return { ok: false, backupFolder, logs: ['Serial ADB inválido.'] }
    const folder = resolve(backupFolder)
    if (!existsSync(folder)) return { ok: false, backupFolder: folder, logs: ['La carpeta de respaldo no existe.'] }
    const ruta = await this.runtime.rutaAdbResuelta()
    if (!ruta) return { ok: false, backupFolder: folder, logs: ['No se encontró ADB.'] }
    const logs: string[] = []
    const runHost = (args: string[], timeoutMs = 300000) => new Promise<{ ok: boolean; out: string; err: string }>((resolvePromise) => {
      const child = spawn(ruta, args, { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
      let out = ''; let err = ''
      const timer = setTimeout(() => { try { child.kill() } catch {}; resolvePromise({ ok: false, out, err: err || 'Tiempo de espera agotado.' }) }, timeoutMs)
      child.stdout.on('data', (d: Buffer) => { out += d.toString('utf8') })
      child.stderr.on('data', (d: Buffer) => { err += d.toString('utf8') })
      child.once('error', (e) => { clearTimeout(timer); resolvePromise({ ok: false, out, err: String(e) }) })
      child.once('close', (code) => { clearTimeout(timer); resolvePromise({ ok: code === 0, out, err }) })
    })
    const targets: Array<{ local: string; remote: string }> = [
      { local: join(folder, 'DCIM'), remote: '/sdcard/DCIM/' },
      { local: join(folder, 'Pictures'), remote: '/sdcard/Pictures/' },
      { local: join(folder, 'Documents'), remote: '/sdcard/Documents/' },
      { local: join(folder, 'Download'), remote: '/sdcard/Download/' },
      { local: join(folder, 'contactos.vcf'), remote: '/sdcard/Download/contactos.vcf' }
    ]
    for (const item of targets) {
      if (!existsSync(item.local)) continue
      const res = await runHost(['-s', serial.trim(), 'push', item.local, item.remote], 300000)
      logs.push(res.ok ? `Enviado: ${basename(item.local)} -> ${item.remote}` : `Error enviando ${basename(item.local)}: ${res.err || res.out}`)
    }
    if (logs.length === 0) logs.push('No se encontró contenido para enviar en la carpeta seleccionada.')
    return { ok: true, backupFolder: folder, logs }
  }
}

async function runAdbHostExtract(targetDir: string, archivePath: string): Promise<{ ok: boolean; message: string }> {
  const tar = await new Promise<{ ok: boolean; err: string }>((resolvePromise) => {
    const child = spawn('tar', ['-xf', archivePath, '-C', targetDir], { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    let err = ''
    const timer = setTimeout(() => { try { child.kill() } catch {}; resolvePromise({ ok: false, err: 'Tiempo de espera agotado al extraer.' }) }, 120000)
    child.stderr.on('data', (d: Buffer) => { err += d.toString('utf8') })
    child.once('error', (e) => { clearTimeout(timer); resolvePromise({ ok: false, err: String(e) }) })
    child.once('close', (code) => { clearTimeout(timer); resolvePromise({ ok: code === 0, err }) })
  })
  if (tar.ok) return { ok: true, message: 'Extraído.' }

  const tempZip = `${archivePath}.tmp.zip`
  try {
    const fs = await import('node:fs/promises')
    await fs.copyFile(archivePath, tempZip)
    const ps = await new Promise<{ ok: boolean; err: string }>((resolvePromise) => {
      const child = spawn('powershell', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${tempZip.replace(/'/g, "''")}' -DestinationPath '${targetDir.replace(/'/g, "''")}' -Force`], { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
      let err = ''
      const timer = setTimeout(() => { try { child.kill() } catch {}; resolvePromise({ ok: false, err: 'Tiempo de espera agotado al extraer.' }) }, 120000)
      child.stderr.on('data', (d: Buffer) => { err += d.toString('utf8') })
      child.once('error', (e) => { clearTimeout(timer); resolvePromise({ ok: false, err: String(e) }) })
      child.once('close', (code) => { clearTimeout(timer); resolvePromise({ ok: code === 0, err }) })
    })
    if (ps.ok) return { ok: true, message: 'Extraído.' }
    return { ok: false, message: `No se pudo extraer el paquete. ${tar.err || ps.err}`.trim() }
  } finally {
    try { const fs = await import('node:fs/promises'); await fs.rm(tempZip, { force: true }) } catch {}
  }
}

function listFilesRecursive(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...listFilesRecursive(full))
    else if (entry.isFile()) out.push(full)
  }
  return out
}

