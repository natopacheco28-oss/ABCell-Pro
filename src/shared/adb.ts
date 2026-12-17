export interface ProveedorDns {
  readonly id: string
  readonly nombre: string
  readonly hostname: string
  readonly descripcion: string
}

export const PROVEEDORES_DNS = [
  {
    id: 'adguard',
    nombre: 'AdGuard DNS — Bloquea anuncios y pop-ups (Recomendado)',
    hostname: 'dns.adguard-dns.com',
    descripcion:
      'Bloquea anuncios en aplicaciones, juegos y páginas web, además de rastreadores y dominios publicitarios molestos.'
  },
  {
    id: 'adguard_family',
    nombre: 'AdGuard Familiar — Sin anuncios + Protección familiar',
    hostname: 'family.adguard-dns.com',
    descripcion:
      'Bloquea anuncios, rastreadores, sitios peligrosos y contenido para adultos, activando búsqueda segura.'
  },
  {
    id: 'cloudflare_sec',
    nombre: 'Cloudflare Seguridad — Anti-Malware y Anti-Phishing',
    hostname: 'security.cloudflare-dns.com',
    descripcion:
      'DNS rápido que bloquea sitios conocidos de malware, virus, troyanos y páginas falsas de robo de contraseñas.'
  },
  {
    id: 'cloudflare_fam',
    nombre: 'Cloudflare Familiar — Anti-Malware + Control parental',
    hostname: 'family.cloudflare-dns.com',
    descripcion:
      'Protege contra malware y phishing, y bloquea sitios con contenido para adultos.'
  },
  {
    id: 'cloudflare',
    nombre: 'Cloudflare 1.1.1.1 — Velocidad y estabilidad',
    hostname: 'one.one.one.one',
    descripcion:
      'DNS privado rápido y estable sin bloqueo de contenido. Ideal cuando el DNS de la compañía telefónica o Wi-Fi falla.'
  },
  {
    id: 'quad9',
    nombre: 'Quad9 — Protección contra amenazas y sitios fraudulentos',
    hostname: 'dns.quad9.net',
    descripcion: 'Bloquea dominios maliciosos, spyware, botnets y enlaces peligrosos.'
  },
  {
    id: 'google',
    nombre: 'Google Public DNS — Estándar compatible',
    hostname: 'dns.google',
    descripcion: 'Servidor DNS global de Google, rápido y de alta compatibilidad.'
  },
  {
    id: 'custom',
    nombre: 'DNS Personalizado (NextDNS / Propio)',
    hostname: '',
    descripcion:
      'Escribe manualmente cualquier servidor DNS sobre TLS (DoT), por ejemplo abc123.dns.nextdns.io.'
  }
] as const satisfies readonly ProveedorDns[]

export const MAPA_IP_A_DOT: Readonly<Record<string, string>> = {
  '1.1.1.1': 'one.one.one.one',
  '1.0.0.1': 'one.one.one.one',
  '1.1.1.2': 'security.cloudflare-dns.com',
  '1.0.0.2': 'security.cloudflare-dns.com',
  '1.1.1.3': 'family.cloudflare-dns.com',
  '1.0.0.3': 'family.cloudflare-dns.com',
  '8.8.8.8': 'dns.google',
  '8.8.4.4': 'dns.google',
  '9.9.9.9': 'dns.quad9.net',
  '149.112.112.112': 'dns.quad9.net',
  '94.140.14.14': 'dns.adguard-dns.com',
  '94.140.15.15': 'dns.adguard-dns.com',
  '94.140.14.15': 'family.adguard-dns.com',
  '94.140.15.16': 'family.adguard-dns.com'
}

/** Componentes que no deben desinstalarse, desactivarse ni modificarse. */
export const PAQUETES_SISTEMA_BLOQUEADOS: ReadonlySet<string> = new Set([
  'android',
  'com.android.systemui',
  'com.android.settings',
  'com.android.phone',
  'com.android.server.telecom',
  'com.android.providers.settings',
  'com.android.providers.telephony',
  'com.android.providers.contacts',
  'com.android.providers.media',
  'com.android.providers.downloads',
  'com.android.packageinstaller',
  'com.google.android.packageinstaller',
  'com.android.permissioncontroller',
  'com.google.android.permissioncontroller',
  'com.android.vending',
  'com.google.android.gms',
  'com.google.android.gsf',
  'com.android.launcher',
  'com.android.launcher3',
  'com.sec.android.app.launcher',
  'com.miui.home',
  'com.motorola.launcher3'
])

const PREFIJOS_APPS_CONFIABLES = [
  'com.whatsapp',
  'com.facebook.',
  'com.instagram.',
  'com.zhiliaoapp.musically',
  'com.ss.android.ugc.trill',
  'org.telegram.messenger',
  'com.spotify.music',
  'com.netflix.mediaclient',
  'com.disney.',
  'com.amazon.',
  'com.mercadolibre',
  'com.mercadopago.',
  'com.bbva.',
  'mx.bancosantander.',
  'com.banorte.',
  'com.citibanamex.',
  'com.nu.production',
  'com.spinbyoxxo',
  'com.paypal.android.',
  'com.microsoft.',
  'com.adobe.',
  'us.zoom.videomeetings',
  'com.ubercab',
  'com.didiglobal.',
  'com.canva.editor',
  'com.duolingo',
  'com.roblox.client',
  'com.dts.freefire',
  'com.activision.',
  'com.supercell.',
  'com.mojang.',
  'com.android.chrome',
  'org.mozilla.firefox',
  'com.brave.browser',
  'com.opera.',
  'com.sec.android.',
  'com.samsung.android.',
  'com.google.android.apps.',
  'com.google.android.youtube',
  'com.google.android.gm',
  'com.google.android.keep',
  'com.google.android.calendar',
  'com.google.android.calculator',
  'com.google.android.contacts',
  'com.google.android.dialer',
  'com.google.android.inputmethod',
  'com.google.android.tts',
  'com.google.android.webview',
  'com.google.ar.core'
] as const

const PATRONES_ALTO_RIESGO: ReadonlyArray<readonly [RegExp, string]> = [
  [/(^|\.)(junk|ram|phone|virus|super|magic|fancy|nox|keep|hyper|turbo|ultra|max|one|fast|smart|power|master|rocket|ace|zero)[_.](clean|cleaner|boost|booster|cooler|antivirus|security)/, 'Falso limpiador / optimizador con adware'],
  [/(^|\.)(clean|cleaner|booster|cooler)[_.](master|pro|plus|free|lite|max|fast|202\d)/, 'Limpiador / booster sospechoso de anuncios'],
  [/(cpu[_.]cooler|battery[_.]saver|ram[_.]booster|junk[_.]clean|phone[_.]cooler|fast[_.]charger)/, 'Utilidad falsa generadora de publicidad'],
  [/(pop[_.]ad|ad[_.]daemon|float[_.]ad|lucky[_.](spin|wheel|cash|box)|earn[_.]cash|walk[_.]earn)/, 'Módulo conocido de anuncios emergentes'],
  [/(flashlight|torch|linterna|magnifier|lupa|mirror)[_.](pro|free|led|super|bright|plus)/, 'App linterna/utilidad genérica frecuente en adware'],
  [/(horoscope|astrology|tarot|palm[_.]read|wifi[_.]master|wifi[_.]key|wifi[_.]hack)/, 'App gancho frecuente de spam publicitario']
]

const PATRONES_RIESGO_MEDIO: ReadonlyArray<readonly [RegExp, string]> = [
  [/(clean|cleaner|boost|booster|antivirus|virus|cooler|saver|launcher|theme|wallpaper|ringtone)/, 'Categoría frecuente de apps con anuncios invasivos'],
  [/(pdf|qrcode|barcode|scanner|scan|recover|filemanager|files)[_.](free|pro|fast|easy|lite|plus|master)/, 'Utilidad genérica (verificar si muestra anuncios)']
]

/** Navegadores conocidos para los que se permite la acción destructiva pm clear. */
export const NAVEGADORES_PERMITIDOS: ReadonlySet<string> = new Set([
  'com.android.chrome',
  'com.chrome.beta',
  'com.chrome.dev',
  'com.chrome.canary',
  'org.mozilla.firefox',
  'org.mozilla.firefox_beta',
  'org.mozilla.fenix',
  'org.mozilla.fennec_fdroid',
  'com.brave.browser',
  'com.brave.browser_beta',
  'com.opera.browser',
  'com.opera.mini.native',
  'com.opera.gx',
  'com.sec.android.app.sbrowser',
  'com.microsoft.emmx',
  'com.duckduckgo.mobile.android',
  'com.vivaldi.browser',
  'com.kiwibrowser.browser'
])

export const ADVERTENCIA_BORRADO_NAVEGADOR =
  'ADVERTENCIA: pm clear borra TODOS los datos locales del navegador: caché, cookies, sesiones, historial, pestañas, permisos y configuración. Puede cerrar sesiones y eliminar datos no sincronizados. No es una limpieza selectiva de notificaciones.'

export type CodigoErrorAdb =
  | 'offline'
  | 'unauthorized'
  | 'not-found'
  | 'timeout'
  | 'adb-not-found'
  | 'invalid-serial'
  | 'invalid-argument'
  | 'invalid-package'
  | 'protected-package'
  | 'confirmation-required'
  | 'permission-denied'
  | 'invalid-output'
  | 'io-error'
  | 'command-failed'

export interface ResultadoBaseAdb {
  ok: boolean
  /** Indica que faltó algún dato o que solo parte de la acción se completó. */
  parcial: boolean
  advertencias: string[]
  error?: string
  codigo_error?: CodigoErrorAdb
  detalle_error?: string
}

export interface ResultadoOperacionAdb extends ResultadoBaseAdb {
  mensaje: string
  requiere_confirmacion?: boolean
}

export interface ResultadoRutaAdb {
  ok: boolean
  adb_ok: boolean
  ruta_adb: string
  mensaje: string
}

export interface DispositivoAdb {
  serial: string
  estado: string
  estado_legible: string
  modelo: string
  transporte: string
}

export interface ResultadoListaDispositivos extends ResultadoBaseAdb {
  adb_ok: boolean
  ruta_adb: string
  dispositivos: DispositivoAdb[]
  mensaje: string
}

export interface BateriaAdb {
  nivel: number
  estado: string
  salud: string
  temperatura_c: number
  alerta_temperatura: boolean
  voltaje_mv: number
  fuente: string
  tecnologia: string
  contador_mah: number
}

export interface AlmacenamientoAdb {
  resumen: string
  total_gb: number
  usado_gb: number
  libre_gb: number
  porcentaje: number
}

export interface RamAdb {
  resumen: string
  total_gb: number
  disponible_gb: number
  porcentaje: number
}

export interface EstadoDnsAdb extends ResultadoBaseAdb {
  modo: string
  servidor: string
  descripcion_corta: string
}

export interface DiagnosticoAdbExito extends ResultadoBaseAdb {
  ok: true
  serial: string
  serie_real: string
  marca: string
  fabricante: string
  modelo: string
  nombre_codigo: string
  imei: string
  android_version: string
  sdk_int: string
  parche_seguridad: string
  procesador: string
  compilacion: string
  abi: string
  operador: string
  bootloader: string
  tiempo_encendido: string
  bateria: BateriaAdb
  almacenamiento: AlmacenamientoAdb
  ram: RamAdb
  pantalla: string
  densidad_pantalla: string
  dns: EstadoDnsAdb
  texto_reporte: string
}

export interface DiagnosticoAdbFallo extends ResultadoBaseAdb {
  ok: false
  error: string
  codigo_error: CodigoErrorAdb
}

export type ResultadoDiagnosticoAdb = DiagnosticoAdbExito | DiagnosticoAdbFallo

export interface ResultadoCapturaAdb extends ResultadoOperacionAdb {
  /** Ruta absoluta cuando ok=true; cadena vacía en caso contrario. */
  ruta: string
}

export interface AppAnalizadaAdb {
  package: string
  ruta_apk: string
  prioridad: 0 | 1 | 2
  riesgo: string
  estado: 'Activa' | 'Desactivada'
  tiene_overlay: boolean
  instala_apks: boolean
  motivos: string
}

export interface ResultadoEscaneoAppsAdb extends ResultadoBaseAdb {
  apps: AppAnalizadaAdb[]
  total: number
  sospechosas: number
  alto_riesgo: number
  datos_permisos_completos: boolean
  datos_estado_completo: boolean
}

export interface ResultadoAppPantallaAdb extends ResultadoBaseAdb {
  package: string
  es_usuario: boolean
  es_protegido: boolean
  /** false significa que es_usuario no pudo verificarse con pm. */
  usuario_verificado: boolean
}

export interface NormalizacionDns {
  es_valido: boolean
  hostname: string
  mensaje_aviso: string
}

export interface ResultadoParserDispositivos {
  dispositivos: DispositivoAdb[]
  advertencias: string[]
}

export interface PaqueteInstaladoAdb {
  package: string
  ruta_apk: string
}

export interface ResultadoParserPaquetes {
  paquetes: PaqueteInstaladoAdb[]
  advertencias: string[]
}

export interface EvaluacionRiesgoApp {
  prioridad: 0 | 1 | 2
  riesgo: string
  motivos: string[]
}

const RE_HOSTNAME = /^(?=.{3,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/
const RE_IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/
const RE_PAQUETE = /^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+$/
const RE_SERIAL = /^[A-Za-z0-9][A-Za-z0-9._:\-\[\]]{0,255}$/

export function validarSerialAdb(serial: string): boolean {
  return RE_SERIAL.test(serial.trim())
}

export function validarPaqueteAndroid(paquete: string): boolean {
  const limpio = paquete.trim()
  return limpio.length <= 255 && RE_PAQUETE.test(limpio)
}

export function esPaqueteProtegido(paquete: string): boolean {
  return PAQUETES_SISTEMA_BLOQUEADOS.has(paquete.trim().toLowerCase())
}

export function esAppConfiable(paquete: string): boolean {
  const pkg = paquete.trim().toLowerCase()
  return esPaqueteProtegido(pkg) || PREFIJOS_APPS_CONFIABLES.some((prefijo) => pkg.startsWith(prefijo))
}

export function normalizarHostnameDns(valor: string): NormalizacionDns {
  let limpio = String(valor || '').trim()
  if (!limpio) {
    return { es_valido: false, hostname: '', mensaje_aviso: 'Escribe o selecciona un servidor DNS.' }
  }

  for (const prefijo of ['tls://', 'https://', 'http://', 'quic://', 'sdns://']) {
    if (limpio.toLowerCase().startsWith(prefijo)) {
      limpio = limpio.slice(prefijo.length)
    }
  }

  if (limpio.includes('/')) limpio = limpio.split('/', 1)[0] ?? ''
  if (limpio.includes(':')) limpio = limpio.split(':', 1)[0] ?? ''
  limpio = limpio.trim().toLowerCase()

  const convertido = MAPA_IP_A_DOT[limpio]
  if (convertido) {
    return {
      es_valido: true,
      hostname: convertido,
      mensaje_aviso: `Se convirtió la IP ${limpio} a su servidor DNS privado oficial (${convertido}).`
    }
  }

  if (RE_IPV4.test(limpio)) {
    return {
      es_valido: false,
      hostname: '',
      mensaje_aviso:
        'Android DNS Privado requiere un nombre de servidor TLS (por ejemplo dns.adguard-dns.com u one.one.one.one), no una dirección IP numérica.'
    }
  }

  if (!RE_HOSTNAME.test(limpio)) {
    return {
      es_valido: false,
      hostname: '',
      mensaje_aviso: `El servidor '${limpio}' no tiene un formato de dominio válido (ejemplo: dns.adguard-dns.com).`
    }
  }

  return { es_valido: true, hostname: limpio, mensaje_aviso: '' }
}

/** Alias compatible con el nombre del contrato Python. */
export function normalizar_hostname_dns(valor: string): [boolean, string, string] {
  const resultado = normalizarHostnameDns(valor)
  return [resultado.es_valido, resultado.hostname, resultado.mensaje_aviso]
}

export function parsearGetprop(texto: string): Record<string, string> {
  const propiedades: Record<string, string> = {}
  const patron = /^\[([^\]]+)\]:\s*\[(.*)\]$/
  for (const linea of texto.split(/\r?\n/)) {
    const coincidencia = patron.exec(linea.trim())
    if (coincidencia) {
      const clave = coincidencia[1]
      if (clave) propiedades[clave] = (coincidencia[2] ?? "").trim()
    }
  }
  return propiedades
}

function enteroSeguro(valor: string | undefined, defecto: number): number {
  if (!valor || !/^-?\d+$/.test(valor)) return defecto
  const numero = Number(valor)
  return Number.isSafeInteger(numero) ? numero : defecto
}

export function parsearBateria(texto: string): BateriaAdb {
  const datos: Record<string, string> = {}
  for (const linea of texto.split(/\r?\n/)) {
    const separador = linea.indexOf(':')
    if (separador < 0) continue
    const clave = linea.slice(0, separador).trim().toLowerCase()
    if (clave) datos[clave] = linea.slice(separador + 1).trim()
  }

  const nivel = enteroSeguro(datos.level, -1)
  const temperaturaRaw = enteroSeguro(datos.temperature, 0)
  const temperatura = temperaturaRaw > 0 ? Number((temperaturaRaw / 10).toFixed(1)) : 0
  const voltaje = enteroSeguro(datos.voltage, 0)
  const estados: Record<string, string> = {
    '2': 'Cargando',
    '3': 'Descargando',
    '4': 'Sin cargar',
    '5': 'Carga completa'
  }
  const saludes: Record<string, string> = {
    '2': 'Buena',
    '3': 'Sobrecalentamiento',
    '4': 'Dañada / Muerta',
    '5': 'Sobrevoltaje',
    '6': 'Fallo general',
    '7': 'Temperatura baja'
  }

  const fuentes: string[] = []
  if ((datos['ac powered'] ?? '').toLowerCase() === 'true') fuentes.push('Cargador CA')
  if ((datos['usb powered'] ?? '').toLowerCase() === 'true') fuentes.push('Puerto USB')
  if ((datos['wireless powered'] ?? '').toLowerCase() === 'true') fuentes.push('Inalámbrica')

  const contadorUah = enteroSeguro(datos['charge counter'], 0)
  const alerta = temperatura >= 42
  let salud = saludes[datos.health ?? ""] ?? 'Desconocida'
  if (alerta && salud === 'Buena') salud = 'Buena (Temperatura elevada)'

  return {
    nivel,
    estado: estados[datos.status ?? ""] ?? 'Desconocido',
    salud,
    temperatura_c: temperatura,
    alerta_temperatura: alerta,
    voltaje_mv: voltaje,
    fuente: fuentes.length > 0 ? fuentes.join(", ") : "Batería",
    tecnologia: datos.technology || 'Li-ion',
    contador_mah: contadorUah > 1000 ? Math.round(contadorUah / 1000) : 0
  }
}

function redondearComoPython(valor: number): number {
  const inferior = Math.floor(valor)
  const fraccion = valor - inferior
  if (fraccion > 0.5) return inferior + 1
  if (fraccion < 0.5) return inferior
  return inferior % 2 === 0 ? inferior : inferior + 1
}

export function parsearAlmacenamiento(textoDf: string): AlmacenamientoAdb {
  const noDisponible = (): AlmacenamientoAdb => ({
    resumen: 'No disponible',
    total_gb: 0,
    usado_gb: 0,
    libre_gb: 0,
    porcentaje: 0
  })
  const lineas = textoDf.split(/\r?\n/).map((linea) => linea.trim()).filter(Boolean)
  if (lineas.length < 2) return noDisponible()

  const unido = lineas.slice(1).join(' ')
  const tokens = unido.split(/\s+/).slice(1)
  const numeros = tokens.filter((token) => /^\d+$/.test(token)).map(Number)
  if (numeros.length < 3) return noDisponible()

  const [totalKb = 0, usadoKb = 0, libreKb = 0] = numeros
  if (totalKb <= 0) return noDisponible()
  const divisor = 1024 * 1024
  const totalGb = totalKb / divisor
  const usadoGb = usadoKb / divisor
  const libreGb = libreKb / divisor
  const porcentaje = Math.min(100, redondearComoPython((usadoKb / totalKb) * 100))

  return {
    total_gb: Number(totalGb.toFixed(1)),
    usado_gb: Number(usadoGb.toFixed(1)),
    libre_gb: Number(libreGb.toFixed(1)),
    porcentaje,
    resumen: `${usadoGb.toFixed(1)} GB usados de ${totalGb.toFixed(1)} GB (${porcentaje}%) · ${libreGb.toFixed(1)} GB libres`
  }
}

export function parsearRam(textoMem: string): RamAdb {
  const valores: Record<string, number> = {}
  for (const linea of textoMem.split(/\r?\n/)) {
    const coincidencia = /^([A-Za-z_()]+):\s*(\d+)/.exec(linea.trim())
    if (!coincidencia) continue
    const clave = coincidencia[1]
    const valor = Number(coincidencia[2])
    if (clave && Number.isSafeInteger(valor)) valores[clave] = valor
  }

  const totalKb = valores.MemTotal ?? 0
  let disponibleKb = valores.MemAvailable ?? 0
  if (disponibleKb <= 0) {
    disponibleKb = (valores.MemFree ?? 0) + (valores.Buffers ?? 0) + (valores.Cached ?? 0)
  }
  if (totalKb <= 0) {
    return { resumen: 'No disponible', total_gb: 0, disponible_gb: 0, porcentaje: 0 }
  }

  const divisor = 1024 * 1024
  const totalGb = totalKb / divisor
  const disponibleGb = disponibleKb / divisor
  const usadoGb = Math.max(0, totalGb - disponibleGb)
  const porcentaje = Math.min(100, redondearComoPython((usadoGb / totalGb) * 100))
  return {
    total_gb: Number(totalGb.toFixed(1)),
    disponible_gb: Number(disponibleGb.toFixed(1)),
    porcentaje,
    resumen: `${disponibleGb.toFixed(1)} GB libres de ${totalGb.toFixed(1)} GB (${porcentaje}% en uso)`
  }
}

export function extraerImeiParcel(salida: string): string {
  if (!salida || !salida.includes('Parcel')) return ''
  const fragmentos = salida.matchAll(/'([0-9. ]+)'/g)
  let digitos = ''
  for (const fragmento of fragmentos) {
    digitos += (fragmento[1] ?? '').replace(/\D/g, '')
  }
  return (digitos.length >= 14 && digitos.length <= 17) ? digitos : ''
}

export function formatearUptime(textoUptime: string): string {
  const primerToken = textoUptime.trim().split(/\s+/)[0]
  if (!primerToken) return 'No disponible'
  const valor = Number(primerToken)
  if (!Number.isFinite(valor) || valor < 0) return 'No disponible'
  const segundos = Math.floor(valor)
  const dias = Math.floor(segundos / 86400)
  const horas = Math.floor((segundos % 86400) / 3600)
  const minutos = Math.floor((segundos % 3600) / 60)
  return dias > 0 ? `${dias}d ${horas}h ${minutos}m` : `${horas}h ${minutos}m`
}

export function formatearResolucionPantalla(texto: string): string {
  const lineas = texto.split(/\r?\n/).filter((linea) => linea.trim()).map((linea) =>
    linea.replace('Physical size:', 'Física:').replace('Override size:', 'Modificada:').trim()
  )
  return lineas.join(' / ') || 'No disponible'
}

export function formatearDensidadPantalla(texto: string): string {
  const lineas = texto.split(/\r?\n/).filter((linea) => linea.trim()).map((linea) =>
    linea.replace('Physical density:', 'Física:').replace('Override density:', 'Modificada:').trim()
  )
  return lineas.join(' / ') || 'No disponible'
}

const MAPA_ESTADOS_DISPOSITIVO: Readonly<Record<string, string>> = {
  device: 'Conectado y listo',
  unauthorized: 'No autorizado (acepta el aviso en la pantalla del celular)',
  offline: 'Sin respuesta (reconecta el cable USB)',
  recovery: 'Modo Recovery',
  sideload: 'Modo Sideload',
  authorizing: 'Autorizando conexión...',
  bootloader: 'Modo Bootloader',
  host: 'Conectado por host',
  'no permissions': 'Sin permisos de acceso USB'
}

export function parsearDispositivos(salida: string): ResultadoParserDispositivos {
  const dispositivos: DispositivoAdb[] = []
  const advertencias: string[] = []
  const seriales = new Set<string>()

  for (const lineaOriginal of salida.split(/\r?\n/)) {
    const linea = lineaOriginal.trim()
    if (!linea || linea.startsWith('List of devices') || linea.startsWith('*')) continue
    const partes = linea.split(/\s+/)
    if (partes.length < 2) {
      advertencias.push(`Línea ADB no reconocida: ${linea}`)
      continue
    }
    const serial = partes[0] ?? ''
    const estado = partes[1] ?? ''
    if (!validarSerialAdb(serial)) {
      advertencias.push(`Se ignoró un serial ADB inválido: ${serial || '(vacío)'}`)
      continue
    }
    if (seriales.has(serial)) {
      advertencias.push(`Se ignoró una entrada duplicada para ${serial}.`)
      continue
    }
    seriales.add(serial)

    const extras: Record<string, string> = {}
    for (const token of partes.slice(2)) {
      const separador = token.indexOf(':')
      if (separador <= 0) continue
      extras[token.slice(0, separador)] = token.slice(separador + 1)
    }
    const modelo = (extras.model ?? '').replace(/_/g, ' ').trim()
    const producto = (extras.product ?? '').trim()
    dispositivos.push({
      serial,
      estado,
      estado_legible: MAPA_ESTADOS_DISPOSITIVO[estado] ?? estado,
      modelo: modelo || producto || 'Android',
      transporte: extras.transport_id ?? ''
    })
  }

  return { dispositivos, advertencias }
}

export function extraerPaquetesAppops(texto: string): Set<string> {
  const encontrados = new Set<string>()
  for (const linea of texto.split(/\r?\n/)) {
    const limpia = linea.trim()
    if (!limpia || limpia.startsWith('Error') || limpia.startsWith('No operations')) continue
    const token = (limpia.split(/\s+/)[0] ?? '').trim()
    if (token.includes('.') && validarPaqueteAndroid(token)) encontrados.add(token)
  }
  return encontrados
}

export function parsearPaquetesInstalados(texto: string): ResultadoParserPaquetes {
  const paquetes: PaqueteInstaladoAdb[] = []
  const advertencias: string[] = []
  const vistos = new Set<string>()

  for (const original of texto.split(/\r?\n/)) {
    const linea = original.trim()
    if (!linea) continue
    if (!linea.startsWith('package:')) {
      advertencias.push(`Salida de pm no reconocida: ${linea}`)
      continue
    }
    const contenido = linea.slice('package:'.length)
    const separador = contenido.lastIndexOf('=')
    const rutaApk = separador >= 0 ? contenido.slice(0, separador) : ''
    const paquete = (separador >= 0 ? contenido.slice(separador + 1) : contenido).trim()
    if (!validarPaqueteAndroid(paquete)) {
      advertencias.push(`Se ignoró un nombre de paquete inválido: ${paquete || '(vacío)'}`)
      continue
    }
    if (vistos.has(paquete)) continue
    vistos.add(paquete)
    paquetes.push({ package: paquete, ruta_apk: rutaApk })
  }

  return { paquetes, advertencias }
}

export function parsearListaPaquetesSimple(texto: string): Set<string> {
  const paquetes = new Set<string>()
  for (const linea of texto.split(/\r?\n/)) {
    const limpia = linea.trim()
    if (!limpia.startsWith('package:')) continue
    const paquete = limpia.slice('package:'.length).trim()
    if (validarPaqueteAndroid(paquete)) paquetes.add(paquete)
  }
  return paquetes
}

export function evaluarRiesgoPaquete(
  paquete: string,
  rutaApk: string,
  tieneOverlay: boolean,
  instalaApks: boolean
): EvaluacionRiesgoApp {
  if (esAppConfiable(paquete)) {
    const motivos = tieneOverlay ? ['App conocida (permiso superposición)'] : ['Aplicación común reconocida']
    return { prioridad: 0, riesgo: 'Normal ? (Conocida)', motivos }
  }

  const pkg = paquete.toLowerCase()
  const motivos: string[] = []
  let puntaje = 0

  if (pkg.startsWith('com.android.') || pkg.startsWith('com.google.system') || pkg.startsWith('android.system')) {
    puntaje += 3
    motivos.push('Se camufla como paquete de sistema en espacio de usuario')
  }

  const segmentos = pkg.split('.')
  if (segmentos.length >= 2 && segmentos.slice(1).every((segmento) => segmento.length <= 2)) {
    puntaje += 3
    motivos.push('Identificador corto/oculto típico de adware invisible')
  }

  const patronAlto = PATRONES_ALTO_RIESGO.find(([patron]) => patron.test(pkg))
  if (patronAlto) {
    puntaje += 3
    motivos.push(patronAlto[1])
  } else {
    const patronMedio = PATRONES_RIESGO_MEDIO.find(([patron]) => patron.test(pkg))
    if (patronMedio) {
      puntaje += 1
      motivos.push(patronMedio[1])
    }
  }

  if (tieneOverlay) {
    puntaje += 2
    motivos.push('Permiso activo: Mostrar anuncios sobre otras apps')
  }
  if (instalaApks) {
    puntaje += 2
    motivos.push('Permiso activo: Instalar APKs externos')
  }
  if (rutaApk.includes('/mnt/expand/')) motivos.push('Instalada en memoria externa')

  if (puntaje >= 3) return { prioridad: 2, riesgo: 'ALTO ? (Sospechosa)', motivos }
  if (puntaje >= 1) return { prioridad: 1, riesgo: 'REVISAR', motivos }
  return { prioridad: 0, riesgo: 'Normal ? (Usuario)', motivos: motivos.length > 0 ? motivos : ['Instalada por el usuario'] }
}

export function extraerPaqueteEnPantalla(texto: string): string {
  const patron = /([A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+)\/[A-Za-z0-9_.$]+/g
  const coincidencias: string[] = []
  for (const coincidencia of texto.matchAll(patron)) {
    const paquete = coincidencia[1]
    if (paquete && validarPaqueteAndroid(paquete)) coincidencias.push(paquete)
  }
  return coincidencias.find((paquete) => paquete !== 'com.android.systemui') ?? ''
}

function textoEn(bytes: Uint8Array, inicio: number, longitud: number): string {
  let texto = ''
  for (let indice = inicio; indice < inicio + longitud; indice += 1) {
    texto += String.fromCharCode(bytes[indice] ?? 0)
  }
  return texto
}

function entero32BigEndian(bytes: Uint8Array, inicio: number): number {
  const b = (offset: number) => bytes[inicio + offset] ?? 0
  return ((b(0) << 24) >>> 0) + (((b(1) << 16) >>> 0) | ((b(2) << 8) >>> 0) | (b(3) >>> 0))
}

/** Comprueba firma, IHDR con dimensiones y chunk IEND; no decodifica la imagen. */
export function esPngValido(bytes: Uint8Array): boolean {
  const firma = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (bytes.length < 45 || !firma.every((valor, indice) => bytes[indice] === valor)) return false
  if (textoEn(bytes, 12, 4) !== 'IHDR') return false
  if (entero32BigEndian(bytes, 16) <= 0 || entero32BigEndian(bytes, 20) <= 0) return false
  const inicioIend = bytes.length - 12
  return entero32BigEndian(bytes, inicioIend) === 0 && textoEn(bytes, inicioIend + 4, 4) === 'IEND'
}
