/**
 * Contrato público ABCell Pro Electron.
 *
 * Todos los métodos de `AbcellApi` llegan al proceso principal mediante un
 * `ipcRenderer.invoke` explícito (constantes IPC). El preload no expone Node,
 * `ipcRenderer`, `send`, ni un canal genérico.
 *
 * Convenciones:
 * - Las consultas devuelven datos o rechazan la Promise con Error legible.
 * - Las mutaciones devuelven `ActionResult<T>`; `ok:false` es un resultado de
 *   negocio esperado (validación, permiso, impresora, ADB, etc.).
 * - Las fechas se transportan como texto ISO o como el texto legado SQLite.
 * - Los importes son números decimales; el main redondea al persistir.
 * - Las rutas nunca se leen con Node desde el renderer. Las vistas previas se
 *   entregan como data URL y las aperturas/copias se ejecutan en main.
 * - Los DTO usan los nombres de columnas del ABCell Pro original para que la
 *   importación/migración no requiera traducciones ambiguas.
 */
import type * as Domain from './domain'
import type * as Adb from './adb'
import type * as Integrations from './integrations'

/** Referencias de módulo, útiles para que main compruebe compatibilidad estructural. */
export type SharedTypeModules = {
  domain: typeof Domain
  adb: typeof Adb
  integrations: typeof Integrations
}

export const IPC = {
  authBootstrap: 'auth:bootstrap',
  authLogin: 'auth:login',
  authLogout: 'auth:logout',
  authSetBusinessCredentials: 'auth:business-credentials:set',
  authChangeUsername: 'auth:username:change',
  authVerifyMasterKey: 'auth:master-key:verify',
  authChangeMasterKey: 'auth:master-key:change',
  securityVerifyCode: 'security:master-code:verify',
  securitySetCode: 'security:master-code:set',
  securityResetOrders: 'security:reset:orders',
  securityResetDatabase: 'security:reset:database',
  securityFactoryReset: 'security:reset:factory',
  dashboardMetrics: 'dashboard:metrics',
  ordersList: 'orders:list',
  ordersGet: 'orders:get',
  ordersCreate: 'orders:create',
  ordersUpdate: 'orders:update',
  ordersUpdateStatus: 'orders:update-status',
  ordersDelete: 'orders:delete',
  paymentsList: 'payments:list',
  paymentsAdd: 'payments:add',
  clientsList: 'clients:list',
  clientsOrders: 'clients:orders',
  servicesList: 'catalog:services:list',
  servicesCreate: 'catalog:services:create',
  servicesUpdate: 'catalog:services:update',
  servicesDelete: 'catalog:services:delete',
  locationsList: 'catalog:locations:list',
  locationsCreate: 'catalog:locations:create',
  locationsUpdate: 'catalog:locations:update',
  locationsDelete: 'catalog:locations:delete',
  inventoryList: 'inventory:list',
  inventorySummary: 'inventory:summary',
  inventoryCreate: 'inventory:create',
  inventoryUpdate: 'inventory:update',
  inventoryAdjustStock: 'inventory:stock:adjust',
  inventoryDelete: 'inventory:delete',
  financeReport: 'finance:report',
  financePayments: 'finance:payments:list',
  ticketsText: 'tickets:text',
  ticketsPrint: 'tickets:print',
  ticketsPng: 'tickets:png',
  whatsappOpen: 'whatsapp:open',
  filesOpen: 'files:open',
  filesShowInFolder: 'files:show-in-folder',
  clipboardText: 'clipboard:copy-text',
  clipboardImage: 'clipboard:copy-image',
  androidDevices: 'android:devices:list',
  androidRestartServer: 'android:server:restart',
  androidDiagnose: 'android:diagnose',
  androidCapture: 'android:capture',
  androidRecordStart: 'android:record:start',
  androidRecordStop: 'android:record:stop',
  androidKeyevent: 'android:input:keyevent',
  androidOtaToggle: 'android:quick:ota-toggle',
  androidAnimationScale: 'android:quick:animation-scale',
  androidFactoryReset: 'android:quick:factory-reset',
  androidExtractApk: 'android:apk:extract',
  androidMigrationBackup: 'android:migration:backup',
  androidMigrationPush: 'android:migration:push',
  androidPickFolder: 'android:migration:pick-folder',
  androidReboot: 'android:reboot',
  androidScanApps: 'android:apps:scan',
  androidListPackages: 'android:packages:list',
  androidPackageIcon: 'android:packages:icon',
  androidForegroundApp: 'android:apps:foreground',
  androidAppsAction: 'android:apps:action',
  androidInstallApk: 'android:apk:install',
  androidCleanChrome: 'android:chrome:clean',
  androidDnsProviders: 'android:dns:providers',
  androidDnsStatus: 'android:dns:status',
  androidDnsAnchor: 'android:dns:anchor',
  androidDnsTest: 'android:dns:test',
  androidDnsAutomatic: 'android:dns:automatic',
  androidDnsOff: 'android:dns:off',
  androidOpenScrcpy: 'android:scrcpy:open',
  androidStopScrcpy: 'android:scrcpy:stop',
  androidBatteryInfo: 'android:quick:battery',
  androidOtaCheck: 'android:quick:ota',
  androidSetLanguage: 'android:quick:language',
  androidHideDeveloperOptions: 'android:quick:hide-dev-options',
  androidOpenNetworkSettings: 'android:quick:network-settings',
  androidWifiAdbEnable: 'android:wifi-adb:enable',
  androidWifiAdbConnect: 'android:wifi-adb:connect',
  androidWifiAdbDisconnect: 'android:wifi-adb:disconnect',
  androidBackup: 'android:backup:create',
  androidChooseApk: 'android:apk:choose',
  configGet: 'config:get',
  configUpdate: 'config:update',
  configChooseLogo: 'config:logo:choose',
  configChooseLegacyDatabase: 'config:legacy-database:choose',
  configImportLegacyDatabase: 'config:legacy-database:import',
  printersStatus: 'printers:status',
  printersSetDefault: 'printers:default:set',
  printersTest: 'printers:test',
  backupCreate: 'backup:create',
  backupChooseRestore: 'backup:restore:choose',
  backupRestore: 'backup:restore',
  pathsGet: 'system:paths:get',
  pathsOpen: 'system:paths:open'
} as const

export type ActionResult<T = undefined> =
  | { ok: true; message: string; data?: T | undefined }
  | { ok: false; message: string; data?: never }

export type ThemeName = 'dark' | 'light'
export type OrderStatus =
  | 'Recibido'
  | 'En diagnóstico'
  | 'Esperando refacción'
  | 'En reparación'
  | 'Listo para entregar'
  | 'Entregado'
  | 'Cancelado'
export type PaymentMethod = 'Efectivo' | 'Transferencia' | 'Tarjeta' | 'Depósito'
export type WhatsAppTemplate = 'recibido' | 'listo' | 'recordatorio' | 'custom'

export interface Session {
  username: string
  technician: string
  isMaster: boolean
  loggedAt: string
}

export interface AppBootstrap {
  session: Session | null
  hwidShort: string
  hasMasterCode: boolean
  theme: ThemeName
  appName: 'ABCell Pro'
  version: string
}

export interface LoginInput {
  username: string
  password: string
}

export interface ChangeUsernameInput {
  masterKey: string
  newUsername: string
}

export interface ChangeMasterKeyInput {
  currentMasterKey: string
  newMasterKey: string
  confirmation: string
}

export interface BusinessCredentialsInput {
  masterKey: string
  username: string
  password: string
  confirmation: string
}

export interface MasterCodeInput {
  currentCode: string
  newCode: string
  confirmation: string
}

export interface SecureActionInput {
  code: string
  confirmation: string
}

export interface Orden {
  folio: number
  cliente_nombre: string
  cliente_tel: string
  categoria: string
  marca: string
  modelo: string
  color: string
  imei: string
  pin_pass: string
  patron: string
  estado_fisico: string
  falla: string
  servicio_nombre: string
  ubicacion: string
  estatus: OrderStatus
  costo_repuesto: number
  costo_total: number
  anticipo: number
  saldo: number
  metodo_pago: PaymentMethod | string
  notas_internas: string
  fecha_ingreso: string
  fecha_actualizacion: string
  dias_espera: number
}

/** `anticipo` crea también el primer registro en pagos_orden cuando es > 0. */
export interface NuevaOrden {
  cliente_nombre: string
  cliente_tel: string
  categoria: string
  marca: string
  modelo: string
  color: string
  imei: string
  pin_pass: string
  patron: string
  estado_fisico: string
  falla: string
  servicio_nombre: string
  ubicacion: string
  costo_repuesto: number
  costo_total: number
  anticipo: number
  metodo_pago: string
  notas_internas: string
}

/** No incluye anticipo/saldo: éstos sólo cambian mediante pagos o liquidación. */
export interface ActualizacionOrden extends Omit<NuevaOrden, 'anticipo'> {
  estatus: OrderStatus
}

export interface FiltrosOrden {
  busqueda: string
  estatus: string
  categoria: string
}

export interface EstadoUbicacionInput {
  folio: number
  estatus: OrderStatus
  ubicacion: string
  liquidar_al_entregar: boolean
  metodo_pago_entrega: string
}

export interface PagoOrden {
  id: number
  folio: number
  monto: number
  metodo_pago: string
  fecha: string
  cliente_nombre?: string
  equipo?: string
}

export interface NuevoPago {
  folio: number
  monto: number
  metodo_pago: string
}

export interface MetricasDashboard {
  activas: number
  por_entregar: number
  guardados_7: number
  anticipos_totales: number
  saldos_pendientes: number
  lista_por_entregar: Orden[]
  actividad_reciente: Orden[]
}

export interface ClienteResumen {
  id: string
  nombre: string
  telefono: string
  total_ordenes: number
  total_facturado: number
  saldo_pendiente: number
}

export interface ClienteClave {
  nombre: string
  telefono: string
}

export interface ServicioCatalogo {
  id: number
  categoria: string
  marca: string
  modelo: string
  nombre: string
  precio: number
  activo: boolean
}

export type ServicioInput = Omit<ServicioCatalogo, 'id'>

export interface Ubicacion {
  id: number
  nombre: string
  tipo: string
  descripcion: string
  activo: boolean
}

export type UbicacionInput = Omit<Ubicacion, 'id' | 'activo'>

export interface ProductoInventario {
  id: number
  codigo: string
  nombre: string
  categoria: string
  marca_modelo: string
  stock: number
  stock_minimo: number
  costo_compra: number
  precio_venta: number
  ubicacion: string
  notas: string
  fecha_actualizacion: string
}

export type ProductoInventarioInput = Omit<ProductoInventario, 'id' | 'fecha_actualizacion'>

export interface FiltrosInventario {
  busqueda: string
  categoria: string
  filtro_stock: 'Todos' | 'Disponible' | 'Stock bajo' | 'Agotado'
}

export interface ResumenInventario {
  total_productos: number
  total_unidades: number
  stock_bajo: number
  agotados: number
  valor_costo: number
  valor_venta: number
  ganancia_potencial: number
}

export interface ReporteCategoria {
  categoria: string
  ordenes: number
  facturado: number
  costo_rep: number
  ganancia: number
}

export interface ReporteFinanciero {
  ingresos_diarios: number
  ingresos_mensuales: number
  saldos_pendientes: number
  ganancia_neta_mes: number
  por_categoria: ReporteCategoria[]
}

export interface FiltrosPagos {
  desde: string
  hasta: string
  metodo_pago: string
  busqueda: string
}

export interface ConfiguracionTaller {
  nombre_establecimiento: string
  telefono: string
  direccion: string
  logo_path: string
  logo_data_url: string
  politicas_garantia: string
  texto_agradecimiento: string
  simbolo_moneda: string
  codigo_pais: string
  plantilla_recibido: string
  plantilla_listo: string
  plantilla_recordatorio: string
  plantilla_custom: string
  theme: ThemeName
}

export type ConfiguracionTallerInput = Omit<ConfiguracionTaller, 'logo_data_url'>

export interface FileSelection {
  canceled: boolean
  path: string
  dataUrl?: string
}

export interface ImportLegacyResult {
  backupPath: string
  importedAt: string
  sourcePath: string
}

export interface BackupResult {
  path: string
}

export interface AppPaths {
  data: string
  database: string
  backups: string
  tickets: string
  captures: string
}

export type OpenablePath = keyof AppPaths

export interface PrinterInfo {
  name: string
  isDefault: boolean
  format: '58mm' | '80mm' | 'Desconocido'
}

export interface PrinterStatus {
  ok: boolean
  message: string
  defaultName: string
  printers: PrinterInfo[]
}

export interface TicketImage {
  folio: number
  path: string
  dataUrl: string
}

export interface WhatsAppResult {
  url: string
  message: string
  imageCopied: boolean
}

export interface DispositivoADB {
  serial: string
  estado: string
  estado_legible: string
  modelo: string
  transporte: string
}

export interface ListaDispositivosADB {
  adb_ok: boolean
  ruta_adb: string
  dispositivos: DispositivoADB[]
  mensaje: string
}

export interface BateriaAndroid {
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

export interface AlmacenamientoAndroid {
  resumen: string
  total_gb: number
  usado_gb: number
  libre_gb: number
  porcentaje: number
}

export interface RamAndroid {
  resumen: string
  total_gb: number
  disponible_gb: number
  porcentaje: number
}

export interface EstadoDNS {
  ok: boolean
  modo: string
  servidor: string
  descripcion_corta: string
}

export interface DiagnosticoAndroid {
  ok: boolean
  error?: string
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
  bateria: BateriaAndroid
  almacenamiento: AlmacenamientoAndroid
  ram: RamAndroid
  pantalla: string
  dns: EstadoDNS
  texto_reporte: string
}

export interface CapturaAndroid {
  path: string
  dataUrl: string
}

export interface AppAndroid {
  package: string
  ruta_apk: string
  prioridad: number
  riesgo: string
  estado: string
  tiene_overlay: boolean
  instala_apks: boolean
  motivos: string
  label?: string
  iconDataUrl?: string
  es_sistema?: boolean
}

export interface AppPaqueteAndroid {
  package: string
  label: string
  ruta_apk: string
  estado: 'Activa' | 'Desactivada'
  tipo: 'usuario' | 'sistema'
  versionName?: string
  iconDataUrl?: string
}

export interface ResultadoListaPaquetes {
  ok: boolean
  error: string
  packages: AppPaqueteAndroid[]
  total: number
  advertencias: string[]
}

export interface GrabacionAndroid {
  id: string
  path: string
  dataUrl?: string
}

export interface ResultadoScrcpy {
  ok: boolean
  message: string
  pid?: number
}

export interface ResultadoWifiAdb {
  ok: boolean
  message: string
  endpoint?: string
}

export interface AndroidQuickActionResult {
  ok: boolean
  message: string
  data?: Record<string, string | number | boolean | null>
}

export interface AndroidMigrationOptions {
  contacts: boolean
  photos: boolean
  documents: boolean
  downloads: boolean
  whatsapp: boolean
}

export interface AndroidMigrationResult {
  ok: boolean
  backupFolder: string
  logs: string[]
}

export interface ResultadoEscaneoApps {
  ok: boolean
  error?: string
  apps: AppAndroid[]
  total: number
  sospechosas: number
  alto_riesgo: number
}

export interface AppEnPantalla {
  ok: boolean
  error?: string
  package: string
  es_usuario: boolean
  es_protegido: boolean
}

export type AndroidPackageAction = 'uninstall' | 'disable' | 'enable' | 'force-stop' | 'clear-data' | 'revoke-overlay' | 'extract-apk'

export interface AndroidPackageActionInput {
  serial: string
  packages: string[]
  action: AndroidPackageAction
}

export interface AndroidPackageActionResult {
  action: AndroidPackageAction
  package: string
  ok: boolean
  message: string
}

export interface ProveedorDNS {
  id: string
  nombre: string
  hostname: string
  descripcion: string
}

export interface DiagnosticoBorrador {
  categoria: 'Celulares'
  marca: string
  modelo: string
  imei: string
  notas_internas: string
}

/** API única expuesta como `window.api` por el preload. */
export interface AbcellApi {
  auth: {
    bootstrap(): Promise<AppBootstrap>
    login(input: LoginInput): Promise<ActionResult<Session | null>>
    logout(): Promise<void>
    setBusinessCredentials(input: BusinessCredentialsInput): Promise<ActionResult>
    changeUsername(input: ChangeUsernameInput): Promise<ActionResult>
    verifyMasterKey(masterKey: string): Promise<boolean>
    changeMasterKey(input: ChangeMasterKeyInput): Promise<ActionResult>
  }
  security: {
    verifyMasterCode(code: string): Promise<boolean>
    setMasterCode(input: MasterCodeInput): Promise<ActionResult>
    resetOrders(input: SecureActionInput): Promise<ActionResult<BackupResult | null>>
    resetDatabase(input: SecureActionInput): Promise<ActionResult<BackupResult | null>>
    factoryReset(input: SecureActionInput): Promise<ActionResult<BackupResult | null>>
  }
  dashboard: {
    metrics(categoria: string): Promise<MetricasDashboard>
  }
  orders: {
    list(filters: FiltrosOrden): Promise<Orden[]>
    get(folio: number): Promise<Orden | null>
    create(input: NuevaOrden): Promise<Orden>
    update(folio: number, input: ActualizacionOrden): Promise<Orden | null>
    updateStatus(input: EstadoUbicacionInput): Promise<Orden | null>
    remove(folio: number, code: string): Promise<ActionResult>
  }
  payments: {
    list(folio: number): Promise<PagoOrden[]>
    add(input: NuevoPago): Promise<Orden | null>
  }
  clients: {
    list(busqueda: string): Promise<ClienteResumen[]>
    orders(cliente: ClienteClave): Promise<Orden[]>
  }
  services: {
    list(activeOnly: boolean): Promise<ServicioCatalogo[]>
    create(input: ServicioInput): Promise<ServicioCatalogo>
    update(id: number, input: ServicioInput): Promise<ServicioCatalogo | null>
    remove(id: number, code: string): Promise<ActionResult>
  }
  locations: {
    list(activeOnly: boolean): Promise<Ubicacion[]>
    create(input: UbicacionInput): Promise<Ubicacion>
    update(id: number, input: UbicacionInput): Promise<Ubicacion | null>
    remove(id: number, code: string): Promise<ActionResult>
  }
  inventory: {
    list(filters: FiltrosInventario): Promise<ProductoInventario[]>
    summary(): Promise<ResumenInventario>
    create(input: ProductoInventarioInput): Promise<ProductoInventario>
    update(id: number, input: ProductoInventarioInput): Promise<ProductoInventario | null>
    adjustStock(id: number, delta: number): Promise<ProductoInventario | null>
    remove(id: number): Promise<ActionResult>
  }
  finance: {
    report(): Promise<ReporteFinanciero>
    payments(filters: FiltrosPagos): Promise<PagoOrden[]>
  }
  tickets: {
    text(folio: number): Promise<string>
    print(folio: number): Promise<ActionResult>
    png(folio: number): Promise<TicketImage>
  }
  whatsapp: {
    open(folio: number, template: WhatsAppTemplate, ticketPath?: string): Promise<ActionResult<WhatsAppResult | null>>
  }
  files: {
    open(path: string): Promise<ActionResult>
    showInFolder(path: string): Promise<ActionResult>
  }
  clipboard: {
    copyText(text: string): Promise<void>
    copyImage(path: string): Promise<ActionResult>
  }
  android: {
    devices(): Promise<ListaDispositivosADB>
    restartServer(): Promise<ActionResult>
    diagnose(serial: string): Promise<DiagnosticoAndroid>
    capture(serial: string): Promise<ActionResult<CapturaAndroid | null>>
    recordScreenStart(serial: string): Promise<ActionResult<GrabacionAndroid | null>>
    recordScreenStop(id: string): Promise<ActionResult<GrabacionAndroid | null>>
    reboot(serial: string, mode: '' | 'recovery' | 'bootloader' | 'download'): Promise<ActionResult>
    scanApps(serial: string): Promise<ResultadoEscaneoApps>
    listPackages(serial: string, includeSystem: boolean): Promise<ResultadoListaPaquetes>
    getPackageIcon(serial: string, packageName: string): Promise<ActionResult<string | null>>
    foregroundApp(serial: string): Promise<AppEnPantalla>
    appsAction(input: AndroidPackageActionInput): Promise<AndroidPackageActionResult[]>
    installApk(serial: string, path: string): Promise<ActionResult>
    chooseApk(): Promise<FileSelection>
    cleanChrome(serial: string): Promise<ActionResult>
    openScrcpy(serial: string): Promise<ResultadoScrcpy>
    stopScrcpy(): Promise<ActionResult>
    batteryInfo(serial: string): Promise<ActionResult<DiagnosticoAndroid['bateria'] | null>>
    checkOta(serial: string): Promise<AndroidQuickActionResult>
    setLanguage(serial: string, locale: string): Promise<ActionResult>
    hideDeveloperOptions(serial: string): Promise<ActionResult>
    openNetworkSettings(serial: string): Promise<ActionResult>
    sendKeyevent(serial: string, keycode: number | string): Promise<ActionResult>
    setOtaEnabled(serial: string, enabled: boolean): Promise<ActionResult>
    setAnimationScale(serial: string, scale: number): Promise<ActionResult>
    factoryReset(serial: string, confirmation: string): Promise<ActionResult>
    enableWifiAdb(serial: string): Promise<ResultadoWifiAdb>
    connectWifiAdb(endpoint: string): Promise<ResultadoWifiAdb>
    disconnectWifiAdb(endpoint?: string): Promise<ActionResult>
    createBackup(serial: string): Promise<ActionResult<BackupResult | null>>
    extractApk(serial: string, packageName: string): Promise<ActionResult<string | null>>
    exportMigrationBackup(serial: string, folder: string, options: AndroidMigrationOptions): Promise<AndroidMigrationResult>
    pushMigrationBackup(serial: string, folder: string): Promise<AndroidMigrationResult>
    pickFolder(): Promise<FileSelection>
    dnsProviders(): Promise<ProveedorDNS[]>
    dnsStatus(serial: string): Promise<EstadoDNS>
    dnsAnchor(serial: string, hostname: string): Promise<ActionResult>
    dnsTest(serial: string): Promise<ActionResult>
    dnsAutomatic(serial: string): Promise<ActionResult>
    dnsOff(serial: string): Promise<ActionResult>
  }
  config: {
    get(): Promise<ConfiguracionTaller>
    update(input: ConfiguracionTallerInput): Promise<ConfiguracionTaller>
    chooseLogo(): Promise<FileSelection>
    chooseLegacyDatabase(): Promise<FileSelection>
    importLegacyDatabase(path: string): Promise<ActionResult<ImportLegacyResult | null>>
  }
  printers: {
    status(): Promise<PrinterStatus>
    setDefault(name: string): Promise<ActionResult>
    test(): Promise<ActionResult>
  }
  backup: {
    create(): Promise<ActionResult<BackupResult | null>>
    chooseRestore(): Promise<FileSelection>
    restore(path: string, code: string): Promise<ActionResult>
  }
  paths: {
    get(): Promise<AppPaths>
    open(path: OpenablePath): Promise<ActionResult>
  }
}

/** Utilidad renderer: convierte resultados de negocio fallidos en excepciones. */
export function expectOk<T>(result: ActionResult<T>): T {
  if (!result.ok) throw new Error(result.message)
  return result.data as T
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)/, '')
  return String(error || 'Ocurrió un error inesperado.')
}




