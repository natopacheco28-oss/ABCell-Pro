import { app, ipcMain, shell } from 'electron'
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { lstat, readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import sharp from 'sharp'
import { IPC } from '../shared/api'
import type * as Api from '../shared/api'
import { formatLocalDateTime } from '../shared/domain'
import type * as Domain from '../shared/domain'
import { buildTicketText } from '../shared/integrations'
import { PROVEEDORES_DNS } from '../shared/adb'
import type * as Adb from '../shared/adb'
import type { AppPaths as MainAppPaths } from './paths'
import { AdbService } from './services/adb'
import { ConfigService } from './services/config'
import { DatabaseManager } from './services/database'
import { importLegacyConfiguration } from './services/legacy'
import { LicenseService } from './services/license'
import { PrinterService } from './services/printer'
import { SystemService } from './services/system'
import { TicketService } from './services/ticket'
import { WhatsAppService } from './services/whatsapp'
import { WorkshopService } from './services/workshop'

const MAX_IMAGE_BYTES = 25 * 1024 * 1024

export interface ApplicationServices {
  close(): void
}

function ok<T = undefined>(message: string, data?: T): Api.ActionResult<T> {
  return { ok: true, message, data }
}

function fail<T = undefined>(message: string): Api.ActionResult<T> {
  return { ok: false, message }
}

function readableError(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message
  return String(error || 'Ocurrió un error inesperado.')
}

function samePath(left: string, right: string): boolean {
  const a = resolve(left)
  const b = resolve(right)
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b
}

function existingFile(path: string, label: string): string {
  if (typeof path !== 'string' || !path.trim()) {
    throw new Error(`${label}: selecciona un archivo.`)
  }
  const resolved = resolve(path)
  if (!existsSync(resolved) || !statSync(resolved).isFile()) {
    throw new Error(`${label}: el archivo seleccionado no existe.`)
  }
  return resolved
}

async function assertSafeImage(path: string): Promise<void> {
  const info = await lstat(path)
  if (!info.isFile() || info.isSymbolicLink()) {
    throw new Error('La imagen seleccionada no es un archivo válido.')
  }
  if (info.size <= 0 || info.size > MAX_IMAGE_BYTES) {
    throw new Error('La imagen debe pesar entre 1 byte y 25 MB.')
  }
}

async function logoDataUrl(path: string): Promise<string> {
  await assertSafeImage(path)
  const content = await sharp(path, { failOn: 'error' })
    .rotate()
    .resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true })
    .png()
    .toBuffer()
  return `data:image/png;base64,${content.toString('base64')}`
}

async function pngDataUrl(path: string): Promise<string> {
  await assertSafeImage(path)
  const content = await readFile(path)
  return `data:image/png;base64,${content.toString('base64')}`
}

function toOrder(order: Domain.Order): Api.Orden {
  return { ...order, estatus: order.estatus as Api.OrderStatus }
}

function toService(service: Domain.ServiceCatalogItem): Api.ServicioCatalogo {
  return { ...service, activo: service.activo !== 0 }
}

function toLocation(location: Domain.LocationItem): Api.Ubicacion {
  return { ...location, activo: location.activo !== 0 }
}

function toClient(client: Domain.ClientSummary): Api.ClienteResumen {
  return {
    id: String(client.id),
    nombre: client.nombre,
    telefono: client.telefono,
    total_ordenes: client.total_ordenes,
    total_facturado: client.total_facturado,
    saldo_pendiente: client.saldo_pendiente
  }
}

function toDns(status: Adb.EstadoDnsAdb): Api.EstadoDNS {
  return {
    ok: status.ok,
    modo: status.modo,
    servidor: status.servidor,
    descripcion_corta: status.descripcion_corta || status.error || 'No disponible'
  }
}

function adbOperation(result: Adb.ResultadoOperacionAdb): Api.ActionResult {
  const message = result.mensaje || result.error || 'La operación ADB no devolvió un detalle.'
  return result.ok ? ok(message) : fail(message)
}

function emptyBattery(): Api.BateriaAndroid {
  return {
    nivel: -1,
    estado: 'No disponible',
    salud: 'No disponible',
    temperatura_c: 0,
    alerta_temperatura: false,
    voltaje_mv: 0,
    fuente: '',
    tecnologia: '',
    contador_mah: 0
  }
}

function failedDiagnostic(serial: string, error: string): Api.DiagnosticoAndroid {
  return {
    ok: false,
    error,
    serial,
    serie_real: '',
    marca: '',
    fabricante: '',
    modelo: '',
    nombre_codigo: '',
    imei: '',
    android_version: '',
    sdk_int: '',
    parche_seguridad: '',
    procesador: '',
    bateria: emptyBattery(),
    almacenamiento: {
      resumen: 'No disponible',
      total_gb: 0,
      usado_gb: 0,
      libre_gb: 0,
      porcentaje: 0
    },
    ram: {
      resumen: 'No disponible',
      total_gb: 0,
      disponible_gb: 0,
      porcentaje: 0
    },
    pantalla: 'No disponible',
    dns: { ok: false, modo: '', servidor: '', descripcion_corta: error },
    texto_reporte: ''
  }
}

export function registerIpc(paths: MainAppPaths): ApplicationServices {
  const db = new DatabaseManager(paths.databaseFile)
  const config = new ConfigService(paths.configFile)
  const license = new LicenseService(paths.licenseFile)
  const workshop = new WorkshopService(db, config)
  const printer = new PrinterService({
    dataDir: paths.dataDirectory,
    scriptsDir: paths.scriptsDirectory,
    logoBaseDir: paths.dataDirectory
  })
  const tickets = new TicketService({
    dataDir: paths.dataDirectory,
    logoBaseDir: paths.dataDirectory
  })
  const adb = new AdbService(
    paths.dataDirectory,
    config.get<string>('android', 'ruta_adb', ''),
    paths.resourcesDirectory
  )
  const system = new SystemService(paths.dataDirectory)

  const registeredChannels = new Set<string>()
  let loggedAt = ''
  let selectedLegacyDatabase = ''
  let closed = false

  const publicPaths: Api.AppPaths = {
    data: paths.dataDirectory,
    database: paths.databaseFile,
    backups: join(paths.dataDirectory, 'respaldos'),
    tickets: join(paths.dataDirectory, 'tickets'),
    captures: join(paths.dataDirectory, 'capturas_adb')
  }

  // Limpieza inicial de tickets digitales antiguos para evitar saturación.
  try {
    mkdirSync(publicPaths.tickets, { recursive: true });
    const now = Date.now();
    for (const entry of readdirSync(publicPaths.tickets)) {
      if (!entry.toLowerCase().endsWith('.png')) continue;
      const fullPath = join(publicPaths.tickets, entry);
      try {
        const stats = statSync(fullPath);
        if (now - stats.mtimeMs > 60 * 60 * 1000) rmSync(fullPath, { force: true });
      } catch {
        // Un archivo bloqueado no debe impedir el inicio de la app.
      }
    }
  } catch {
    // La carpeta de tickets puede no existir todavía; se crea al generar.
  }

  function session(): Api.Session | null {
    if (!license.sessionUser) return null
    return {
      username: license.sessionUser,
      technician: license.sessionUser,
      isMaster: license.sessionIsMaster,
      loggedAt
    }
  }

  function theme(): Api.ThemeName {
    return config.getColorMode() === 'claro' ? 'light' : 'dark'
  }

  function assertAuthenticated(): void {
    if (closed) throw new Error('Los servicios de ABCell Pro ya se cerraron.')
    if (!license.sessionUser.trim()) {
      throw new Error('Inicia sesión para usar ABCell Pro.')
    }
  }

  function handleQuery<Args extends unknown[], Result>(
    channel: string,
    listener: (...args: Args) => Result | Promise<Result>,
    isPublic = false
  ): void {
    registeredChannels.add(channel)
    ipcMain.handle(channel, async (_event, ...args: unknown[]): Promise<Result> => {
      if (!isPublic) assertAuthenticated()
      return listener(...args as Args)
    })
  }

  function handleAction<Args extends unknown[], Data>(
    channel: string,
    listener: (...args: Args) => Api.ActionResult<Data> | Promise<Api.ActionResult<Data>>,
    isPublic = false
  ): void {
    registeredChannels.add(channel)
    ipcMain.handle(channel, async (_event, ...args: unknown[]): Promise<Api.ActionResult<Data>> => {
      try {
        if (!isPublic) assertAuthenticated()
        return await listener(...args as Args)
      } catch (error) {
        return fail<Data>(readableError(error))
      }
    })
  }

  async function configuration(): Promise<Api.ConfiguracionTaller> {
    const current = config.snapshot()
    const logoPath = config.getCustomLogoPath()
    let preview = ''
    if (logoPath && existsSync(logoPath)) {
      try {
        preview = await logoDataUrl(logoPath)
      } catch {
        // Un logo dañado no debe impedir abrir la configuración para sustituirlo.
        preview = ''
      }
    }
    return {
      nombre_establecimiento: current.identidad.nombre_establecimiento,
      telefono: current.contacto.telefono,
      direccion: current.contacto.direccion,
      logo_path: current.identidad.logo_personalizado,
      logo_data_url: preview,
      politicas_garantia: current.notas.politicas_garantia,
      texto_agradecimiento: current.notas.texto_agradecimiento,
      simbolo_moneda: current.regional.simbolo_moneda,
      codigo_pais: current.whatsapp.codigo_pais,
      plantilla_recibido: current.whatsapp.plantilla_recibido,
      plantilla_listo: current.whatsapp.plantilla_listo,
      plantilla_recordatorio: current.whatsapp.plantilla_recordatorio,
      plantilla_custom: current.whatsapp.plantilla_custom,
      theme: theme()
    }
  }

  function requiredMasterCode(code: string): void {
    if (!config.hasMasterCode()) {
      throw new Error('Configura un código maestro antes de ejecutar esta acción.')
    }
    if (!config.verifyMasterCode(code)) throw new Error('El código maestro no es correcto.')
  }

  function optionalMasterCode(code: string): void {
    if (config.hasMasterCode() && !config.verifyMasterCode(code)) {
      throw new Error('El código maestro no es correcto.')
    }
  }

  function orderOrThrow(folio: number): Domain.Order {
    const order = workshop.getOrder(folio)
    if (!order) throw new Error(`No existe la orden con folio ${folio}.`)
    return order
  }

  handleQuery(IPC.authBootstrap, (): Api.AppBootstrap => ({
    session: session(),
    hwidShort: license.hwid.slice(0, 8).toUpperCase(),
    hasMasterCode: config.hasMasterCode(),
    theme: theme(),
    appName: 'ABCell Pro',
    version: app.getVersion()
  }), true)

  handleAction(IPC.authLogin, (input: Api.LoginInput): Api.ActionResult<Api.Session | null> => {
    const result = license.verifyLogin(input.username, input.password)
    if (!result.ok) {
      license.closeSession()
      loggedAt = ''
      return fail<Api.Session | null>(result.message)
    }
    loggedAt = new Date().toISOString()
    return ok(result.message, session())
  }, true)

  handleQuery(IPC.authLogout, (): void => {
    license.closeSession()
    loggedAt = ''
  }, true)

  handleAction(IPC.authSetBusinessCredentials, (input: Api.BusinessCredentialsInput): Api.ActionResult => {
    const result = license.setBusinessCredentials(input.username, input.password, input.confirmation, input.masterKey)
    return result.ok ? ok(result.message) : fail(result.message)
  })

  handleQuery(IPC.securityVerifyCode, (code: string): boolean => config.verifyMasterCode(code))

  handleAction(IPC.securitySetCode, (input: Api.MasterCodeInput): Api.ActionResult => {
    if (config.hasMasterCode() && !config.verifyMasterCode(input.currentCode)) {
      return fail('El código maestro actual no es correcto.')
    }
    if (typeof input.newCode !== 'string' || input.newCode.trim().length < 4) {
      return fail('Usa un código de al menos 4 caracteres.')
    }
    if (input.newCode !== input.confirmation) return fail('Los códigos nuevos no coinciden.')
    config.setMasterCode(input.newCode)
    return ok('Código maestro guardado correctamente.')
  })

  handleAction(
    IPC.securityResetOrders,
    async (input: Api.SecureActionInput): Promise<Api.ActionResult<Api.BackupResult | null>> => {
      requiredMasterCode(input.code)
      if (!['RESTABLECER', 'BORRAR', 'BORRAR ÓRDENES'].includes(input.confirmation)) {
        return fail<Api.BackupResult | null>('Escribe la confirmación exacta para borrar las órdenes.')
      }
      const backupPath = await db.resetOrdersWithBackup()
      return ok('Órdenes, pagos y avisos eliminados; se creó un respaldo previo.', { path: backupPath })
    }
  )

  handleAction(
    IPC.securityResetDatabase,
    async (input: Api.SecureActionInput): Promise<Api.ActionResult<Api.BackupResult | null>> => {
      requiredMasterCode(input.code)
      if (!['RESTABLECER', 'RESTABLECER TODO'].includes(input.confirmation)) {
        return fail<Api.BackupResult | null>("Escribe 'RESTABLECER' para confirmar el restablecimiento.")
      }
      const backupPath = await db.resetAllWithBackup()
      return ok('Base de datos restablecida; se creó un respaldo previo.', { path: backupPath })
    }
  )

  handleAction(
    IPC.securityFactoryReset,
    async (input: Api.SecureActionInput): Promise<Api.ActionResult<Api.BackupResult | null>> => {
      requiredMasterCode(input.code)
      if (input.confirmation !== 'BORRAR TODO') {
        return fail<Api.BackupResult | null>("Escribe 'BORRAR TODO' para confirmar la eliminacin completa.")
      }
      const backupPath = await db.backup().catch(() => null)
      db.close()
      const { rmSync, existsSync } = await import('node:fs')
      for (const p of [paths.databaseFile, `${paths.databaseFile}-wal`, `${paths.databaseFile}-shm`, paths.configFile, paths.licenseFile]) {
        try { if (existsSync(p)) rmSync(p, { force: true }) } catch { /* best effort */ }
      }
      for (const dir of [join(paths.dataDirectory, 'logos'), join(paths.dataDirectory, 'backups'), join(paths.dataDirectory, 'respaldos'), join(paths.dataDirectory, 'tickets'), join(paths.dataDirectory, 'captures'), join(paths.dataDirectory, 'capturas_adb')]) {
        try { if (existsSync(dir)) rmSync(dir, { recursive: true, force: true }) } catch { /* best effort */ }
      }
      db.connect()
      config.load()
      license.closeSession()
      license.ensure()
      loggedAt = ''
      selectedLegacyDatabase = ''
      return ok('Datos locales y modificaciones del usuario eliminados. La app qued en estado inicial.', backupPath ? { path: backupPath } : null)
    }
  )

  handleQuery(IPC.dashboardMetrics, (categoria: string): Api.MetricasDashboard => {
    const metrics = workshop.getDashboardMetrics(categoria)
    return {
      ...metrics,
      lista_por_entregar: metrics.lista_por_entregar.map(toOrder),
      actividad_reciente: metrics.actividad_reciente.map(toOrder)
    }
  })

  handleQuery(IPC.ordersList, (filters: Api.FiltrosOrden): Api.Orden[] =>
    workshop.listOrders(filters).map(toOrder)
  )
  handleQuery(IPC.ordersGet, (folio: number): Api.Orden | null => {
    const order = workshop.getOrder(folio)
    return order ? toOrder(order) : null
  })
  handleQuery(IPC.ordersCreate, (input: Api.NuevaOrden): Api.Orden => {
    const required: Array<[keyof Api.NuevaOrden, string]> = [
      ['cliente_nombre', 'el nombre del cliente'],
      ['cliente_tel', 'el teléfono'],
      ['marca', 'la marca'],
      ['modelo', 'el modelo'],
      ['falla', 'la falla reportada']
    ]
    for (const [key, label] of required) {
      const value = input[key]
      if (typeof value !== 'string' || !value.trim()) throw new Error(`Escribe ${label}.`)
    }
    if (!Number.isFinite(input.anticipo) || input.anticipo < 0 || input.anticipo > input.costo_total) {
      throw new Error('El anticipo debe ser positivo o cero y no puede superar el total.')
    }
    const folio = workshop.createOrder(input)
    return toOrder(orderOrThrow(folio))
  })
  handleQuery(IPC.ordersUpdate, (folio: number, input: Api.ActualizacionOrden): Api.Orden | null => {
    if (!workshop.updateOrder(folio, input)) return null
    return toOrder(orderOrThrow(folio))
  })
  handleQuery(IPC.ordersUpdateStatus, (input: Api.EstadoUbicacionInput): Api.Orden | null => {
    const current = workshop.getOrder(input.folio)
    if (!current) return null
    const updated = workshop.updateOrderDetail(input.folio, {
      estatus: input.estatus,
      ubicacion: input.ubicacion,
      notas_internas: current.notas_internas,
      liquidar_al_entregar: input.liquidar_al_entregar,
      metodo_pago_entrega: input.metodo_pago_entrega
    })
    return updated ? toOrder(updated) : null
  })
  handleAction(IPC.ordersDelete, (folio: number, code: string): Api.ActionResult => {
    optionalMasterCode(code)
    return workshop.deleteOrder(folio)
    ? ok('Orden eliminada correctamente.')
    : fail('No existe la orden indicada.')
  })

  handleQuery(IPC.paymentsList, (folio: number): Api.PagoOrden[] => workshop.listPayments(folio))
  handleQuery(IPC.paymentsAdd, (input: Api.NuevoPago): Api.Orden | null => {
    const current = workshop.getOrder(input.folio)
    if (!current) return null
    if (!Number.isFinite(input.monto) || input.monto <= 0) {
      throw new Error('El abono debe ser mayor que cero.')
    }
    if (input.monto > current.saldo) {
      throw new Error('El abono no puede superar el saldo pendiente.')
    }
    const order = workshop.registerPayment(input.folio, input.monto, input.metodo_pago)
    return order ? toOrder(order) : null
  })

  handleQuery(IPC.clientsList, (busqueda: string): Api.ClienteResumen[] =>
    workshop.listClients(busqueda).map(toClient)
  )
  handleQuery(IPC.clientsOrders, (cliente: Api.ClienteClave): Api.Orden[] => {
    const key: Domain.ClientKey = { nombre: cliente.nombre, telefono: cliente.telefono }
    return workshop.listClientOrders(key).map(toOrder)
  })

  handleQuery(IPC.servicesList, (activeOnly: boolean): Api.ServicioCatalogo[] =>
    workshop.listServices(activeOnly).map(toService)
  )
  handleQuery(IPC.servicesCreate, (input: Api.ServicioInput): Api.ServicioCatalogo => {
    const id = workshop.saveService(input)
    const created = workshop.listServices(false).find((service) => service.id === id)
    if (!created) throw new Error('El servicio se guardó, pero no se pudo volver a consultar.')
    return toService(created)
  })
  handleQuery(IPC.servicesUpdate, (id: number, input: Api.ServicioInput): Api.ServicioCatalogo | null => {
    if (!workshop.updateService(id, input)) return null
    const updated = workshop.listServices(false).find((service) => service.id === id)
    return updated ? toService(updated) : null
  })
  handleAction(IPC.servicesDelete, (id: number, code: string): Api.ActionResult => {
    optionalMasterCode(code)
    return workshop.deleteService(id)
    ? ok('Servicio eliminado correctamente.')
    : fail('No existe el servicio indicado.')
  })

  handleQuery(IPC.locationsList, (activeOnly: boolean): Api.Ubicacion[] =>
    workshop.listLocations(activeOnly).map(toLocation)
  )
  handleQuery(IPC.locationsCreate, (input: Api.UbicacionInput): Api.Ubicacion => {
    const name = workshop.createLocation(input)
    if (!name) throw new Error('Escribe un nombre de ubicación válido y que no esté duplicado.')
    const created = workshop.listLocations(false).find((location) => location.nombre === name)
    if (!created) throw new Error('No se pudo consultar la ubicación guardada.')
    return toLocation(created)
  })
  handleQuery(IPC.locationsUpdate, (id: number, input: Api.UbicacionInput): Api.Ubicacion | null => {
    const current = workshop.listLocations(false).find((location) => location.id === id)
    if (!current) return null
    if (!workshop.updateLocation(id, input.nombre, input.tipo, input.descripcion)) {
      throw new Error('No se pudo actualizar la ubicación; revisa el nombre y que no esté duplicado.')
    }
    const updated = workshop.listLocations(false).find((location) => location.id === id)
    return updated ? toLocation(updated) : null
  })
  handleAction(IPC.locationsDelete, (id: number, code: string): Api.ActionResult => {
    optionalMasterCode(code)
    return workshop.deleteLocation(id)
    ? ok('Ubicación eliminada correctamente.')
    : fail('No existe la ubicación indicada.')
  })

  handleQuery(IPC.inventoryList, (filters: Api.FiltrosInventario): Api.ProductoInventario[] =>
    workshop.listInventory(filters)
  )
  handleQuery(IPC.inventorySummary, (): Api.ResumenInventario => workshop.getInventorySummary())
  handleQuery(IPC.inventoryCreate, (input: Api.ProductoInventarioInput): Api.ProductoInventario => {
    const id = workshop.saveInventoryItem(input)
    const created = workshop.getInventoryItem(id)
    if (!created) throw new Error('El producto se guardó, pero no se pudo volver a consultar.')
    return created
  })
  handleQuery(
    IPC.inventoryUpdate,
    (id: number, input: Api.ProductoInventarioInput): Api.ProductoInventario | null => {
      if (!workshop.updateInventoryItem(id, input)) return null
      return workshop.getInventoryItem(id)
    }
  )
  handleQuery(IPC.inventoryAdjustStock, (id: number, delta: number): Api.ProductoInventario | null =>
    workshop.adjustInventoryStock(id, delta)
  )
  handleAction(IPC.inventoryDelete, (id: number): Api.ActionResult =>
    workshop.deleteInventoryItem(id)
    ? ok('Producto eliminado correctamente.')
    : fail('No existe el producto indicado.')
  )

  handleQuery(IPC.financeReport, (): Api.ReporteFinanciero => {
    const report = workshop.generateFinancialReport()
    return {
      ingresos_diarios: report.ingresos_diarios,
      ingresos_mensuales: report.ingresos_mensuales,
      saldos_pendientes: report.saldos_pendientes,
      ganancia_neta_mes: report.ganancia_neta_mes,
      por_categoria: Object.entries(report.por_categoria).map(([categoria, values]) => ({
        categoria,
        ordenes: values.ordenes,
        facturado: values.facturado,
        costo_rep: values.costo_rep,
        ganancia: values.ganancia
      }))
    }
  })
  handleQuery(IPC.financePayments, (filters: Api.FiltrosPagos): Api.PagoOrden[] =>
    workshop.listPaymentHistory({
      desde: filters.desde,
      hasta: filters.hasta,
      metodo_pago: filters.metodo_pago,
      busqueda: filters.busqueda
    })
  )

  handleQuery(IPC.ticketsText, (folio: number): string => buildTicketText(
    orderOrThrow(folio),
    config.snapshot(),
    { paperFormat: '58mm', includeBusinessName: true }
  ))
  handleAction(IPC.ticketsPrint, async (folio: number): Promise<Api.ActionResult> => {
    const result = await printer.printTicket(orderOrThrow(folio), config.snapshot())
    return result.ok ? ok(result.message) : fail(result.message)
  })
  handleQuery(IPC.ticketsPng, async (folio: number): Promise<Api.TicketImage> => {
    const image = await tickets.generateTicket(orderOrThrow(folio), config.snapshot())
    return { folio, path: image.filePath, dataUrl: image.dataUrl }
  })

  handleAction(
    IPC.whatsappOpen,
    async (
      folio: number,
      template: Api.WhatsAppTemplate,
      ticketPath: string
    ): Promise<Api.ActionResult<Api.WhatsAppResult | null>> => {
      const order = orderOrThrow(folio)
      const snapshot = config.snapshot()
      let imageCopied = false
      if (ticketPath.trim()) {
        const expected = resolve(
          publicPaths.tickets,
          `ticket_${String(folio).padStart(4, '0')}.png`
        )
        if (!samePath(ticketPath, expected)) {
          return fail<Api.WhatsAppResult | null>(
            'El ticket debe ser el PNG generado por ABCell Pro para este folio dentro de la carpeta de datos.'
          )
        }
        if (!existsSync(expected)) await tickets.generateTicket(order, snapshot)
        await system.copyImage(expected)
        imageCopied = true
        // Evita saturación: elimina el PNG digital unos minutos después del envío.
        const imageToDelete = expected
        setTimeout(() => {
          try {
            if (existsSync(imageToDelete)) rmSync(imageToDelete, { force: true })
          } catch {
            // Best effort: un archivo bloqueado se limpia en el siguiente inicio.
          }
        }, 10 * 60 * 1000)
      }

      // Se obtiene una conexión nueva en cada operación: restoreFrom puede cerrar
      // y sustituir el archivo SQLite entre dos aperturas de WhatsApp.
      const whatsapp = new WhatsAppService(db.connect())
      const message = whatsapp.buildMessage(template, order, snapshot)
      const opened = await whatsapp.openWhatsApp(template, order, snapshot)
      if (!opened.ok) {
        const copied = imageCopied ? ' La imagen sí quedó copiada al portapapeles.' : ''
        return fail<Api.WhatsAppResult | null>(`${opened.mensaje}${copied}`)
      }
      const cleanupNote = imageCopied ? ' El ticket digital se eliminará automáticamente en unos minutos.' : ''
      return ok(`${opened.mensaje}${cleanupNote}`, {
        url: opened.url,
        message,
        imageCopied
      })
    }
  )

  handleAction(IPC.filesOpen, async (path: string): Promise<Api.ActionResult> => {
    const opened = await system.openArtifact(path)
    return ok(`Archivo abierto: ${opened}`)
  })
  handleAction(IPC.filesShowInFolder, (path: string): Api.ActionResult => {
    const shown = system.showArtifactInFolder(path)
    return ok(`Ubicación mostrada en el explorador: ${shown}`)
  })
  handleQuery(IPC.clipboardText, async (text: string): Promise<void> => system.copyText(text))
  handleAction(IPC.clipboardImage, async (path: string): Promise<Api.ActionResult> => {
    await system.copyImage(path)
    return ok('Imagen copiada al portapapeles.')
  })

  handleQuery(IPC.androidDevices, async (): Promise<Api.ListaDispositivosADB> => {
    try {
      const result = await adb.listarDispositivos()
      return {
        adb_ok: result.adb_ok,
        ruta_adb: result.ruta_adb,
        dispositivos: result.dispositivos.map((device) => ({ ...device })),
        mensaje: result.mensaje || result.error || 'No se pudo consultar ADB.'
      }
    } catch (error) {
      return {
        adb_ok: false,
        ruta_adb: '',
        dispositivos: [],
        mensaje: readableError(error)
      }
    }
  })
  handleAction(IPC.androidRestartServer, async (): Promise<Api.ActionResult> =>
    adbOperation(await adb.reiniciarServidor())
  )
  handleQuery(IPC.androidDiagnose, async (serial: string): Promise<Api.DiagnosticoAndroid> => {
    try {
      const result = await adb.diagnosticarEquipo(serial)
      if (!result.ok) return failedDiagnostic(serial, result.error || 'No se pudo diagnosticar el equipo.')
      return {
        ok: true,
        serial: result.serial,
        serie_real: result.serie_real,
        marca: result.marca,
        fabricante: result.fabricante,
        modelo: result.modelo,
        nombre_codigo: result.nombre_codigo,
        imei: result.imei,
        android_version: result.android_version,
        sdk_int: result.sdk_int,
        parche_seguridad: result.parche_seguridad,
        procesador: result.procesador,
        bateria: { ...result.bateria },
        almacenamiento: { ...result.almacenamiento },
        ram: { ...result.ram },
        pantalla: result.pantalla,
        dns: toDns(result.dns),
        texto_reporte: result.texto_reporte
      }
    } catch (error) {
      return failedDiagnostic(serial, readableError(error))
    }
  })
  handleAction(
    IPC.androidCapture,
    async (serial: string): Promise<Api.ActionResult<Api.CapturaAndroid | null>> => {
      mkdirSync(publicPaths.captures, { recursive: true })
      const timestamp = formatLocalDateTime()
        .slice(0, 19)
        .replaceAll('-', '')
        .replaceAll(':', '')
        .replace(' ', '_')
      const destination = join(publicPaths.captures, `captura_${timestamp}.png`)
      const result = await adb.capturarPantalla(serial, destination)
      if (!result.ok) return fail<Api.CapturaAndroid | null>(result.mensaje || result.error || 'No se pudo capturar la pantalla.')
      const dataUrl = await pngDataUrl(result.ruta)
      return ok(result.mensaje || 'Captura guardada correctamente.', { path: result.ruta, dataUrl })
    }
  )
  handleAction(
    IPC.androidReboot,
    async (serial: string, mode: '' | 'recovery' | 'bootloader' | 'download'): Promise<Api.ActionResult> =>
      adbOperation(await adb.reiniciarEquipo(serial, mode))
  )
  handleQuery(IPC.androidScanApps, async (serial: string): Promise<Api.ResultadoEscaneoApps> => {
    try {
      const result = await adb.escanearMalware(serial)
      return {
        ok: result.ok,
        ...(result.ok ? {} : { error: result.error || 'No se pudo completar el escaneo.' }),
        apps: result.apps.map((application) => ({ ...application })),
        total: result.total,
        sospechosas: result.sospechosas,
        alto_riesgo: result.alto_riesgo
      }
    } catch (error) {
      return {
        ok: false,
        error: readableError(error),
        apps: [],
        total: 0,
        sospechosas: 0,
        alto_riesgo: 0
      }
    }
  })
  handleQuery(IPC.androidForegroundApp, async (serial: string): Promise<Api.AppEnPantalla> => {
    try {
      const result = await adb.detectarAppEnPantalla(serial)
      return {
        ok: result.ok,
        ...(result.ok ? {} : { error: result.error || 'No se pudo identificar la aplicación.' }),
        package: result.package,
        es_usuario: result.es_usuario,
        es_protegido: result.es_protegido
      }
    } catch (error) {
      return {
        ok: false,
        error: readableError(error),
        package: '',
        es_usuario: false,
        es_protegido: false
      }
    }
  })
  handleQuery(
    IPC.androidAppsAction,
    async (input: Api.AndroidPackageActionInput): Promise<Api.AndroidPackageActionResult[]> => {
      const results: Api.AndroidPackageActionResult[] = []
      const valid = ['uninstall', 'disable', 'enable', 'force-stop', 'clear-data', 'revoke-overlay', 'extract-apk']
      if (!valid.includes(input.action)) {
        return input.packages.map((packageName) => ({
          action: input.action,
          package: packageName,
          ok: false,
          message: 'La acción solicitada para aplicaciones Android no es válida.'
        }))
      }
      for (const packageName of input.packages) {
        try {
          const result = await adb.ejecutarAccionApp(input.serial, packageName, input.action as any)
          results.push({
            action: input.action,
            package: packageName,
            ok: result.ok,
            message: result.mensaje || result.error || 'La acción ADB no devolvió un detalle.'
          })
        } catch (error) {
          results.push({
            action: input.action,
            package: packageName,
            ok: false,
            message: readableError(error)
          })
        }
      }
      return results
    }
  )
  handleAction(IPC.androidCleanChrome, async (serial: string): Promise<Api.ActionResult> =>
    adbOperation(await adb.limpiarSpamNavegador(serial, 'com.android.chrome', true))
  )

  handleQuery(IPC.androidListPackages, async (serial: string, includeSystem: boolean): Promise<Api.ResultadoListaPaquetes> => {
    try {
      const result = await adb.listarPaquetes(serial, Boolean(includeSystem))
      return result
    } catch (error) {
      return { ok: false, error: readableError(error), packages: [], total: 0, advertencias: [] }
    }
  })
  handleAction(IPC.androidPackageIcon, async (serial: string, packageName: string): Promise<Api.ActionResult<string | null>> => {
    const result = await adb.obtenerIconoPaquete(serial, packageName)
    return result.ok ? ok(result.message, result.data ?? null) : ok(result.message, null)
  })
  handleAction(IPC.androidInstallApk, async (serial: string, path: string): Promise<Api.ActionResult> =>
    adbOperation(await adb.instalarApk(serial, path))
  )
  handleQuery(IPC.androidChooseApk, async (): Promise<Api.FileSelection> => {
    const selected = await system.pickApkPackage()
    return selected ? { canceled: false, path: selected } : { canceled: true, path: '' }
  })
  handleQuery(IPC.androidOpenScrcpy, async (serial: string): Promise<Api.ResultadoScrcpy> => {
    try { return await adb.abrirScrcpy(serial) } catch (error) { return { ok: false, message: readableError(error) } }
  })
  handleAction(IPC.androidStopScrcpy, async (): Promise<Api.ActionResult> => adbOperation(await adb.detenerScrcpy()))
  handleAction(IPC.androidBatteryInfo, async (serial: string): Promise<Api.ActionResult<Api.BateriaAndroid | null>> => {
    const result = await adb.obtenerBateria(serial)
    return result.ok && result.data ? ok(result.message, result.data as Api.BateriaAndroid) : fail<Api.BateriaAndroid | null>(result.message)
  })
  handleQuery(IPC.androidOtaCheck, async (serial: string): Promise<Api.AndroidQuickActionResult> => {
    try { return await adb.verificarActualizacionOta(serial) } catch (error) { return { ok: false, message: readableError(error) } }
  })
  handleAction(IPC.androidSetLanguage, async (serial: string, locale: string): Promise<Api.ActionResult> =>
    adbOperation(await adb.cambiarIdioma(serial, locale))
  )
  handleAction(IPC.androidHideDeveloperOptions, async (serial: string): Promise<Api.ActionResult> =>
    adbOperation(await adb.ocultarOpcionesDesarrollador(serial))
  )
  handleAction(IPC.androidOpenNetworkSettings, async (serial: string): Promise<Api.ActionResult> =>
    adbOperation(await adb.abrirAjustesRed(serial))
  )
  handleQuery(IPC.androidWifiAdbEnable, async (serial: string): Promise<Api.ResultadoWifiAdb> => {
    try { return await adb.habilitarAdbWifi(serial) } catch (error) { return { ok: false, message: readableError(error) } }
  })
  handleQuery(IPC.androidWifiAdbConnect, async (endpoint: string): Promise<Api.ResultadoWifiAdb> => {
    try { return await adb.conectarAdbWifi(endpoint) } catch (error) { return { ok: false, message: readableError(error) } }
  })
  handleAction(IPC.androidWifiAdbDisconnect, async (endpoint: string): Promise<Api.ActionResult> =>
    adbOperation(await adb.desconectarAdbWifi(endpoint))
  )
  handleAction(IPC.androidBackup, async (serial: string): Promise<Api.ActionResult<Api.BackupResult | null>> => {
    const result = await adb.crearRespaldo(serial)
    return result.ok ? ok(result.message, { path: result.path || '' }) : fail<Api.BackupResult | null>(result.message)
  })
  handleAction(IPC.androidRecordStart, async (serial: string): Promise<Api.ActionResult<Api.GrabacionAndroid | null>> => {
    const result = await adb.iniciarGrabacion(serial)
    return result.ok ? ok(result.message, { id: result.id || '', path: result.path || '' }) : fail<Api.GrabacionAndroid | null>(result.message)
  })
  handleAction(IPC.androidRecordStop, async (id: string): Promise<Api.ActionResult<Api.GrabacionAndroid | null>> => {
    const result = await adb.detenerGrabacion(id)
    return result.ok ? ok(result.message, { id, path: result.path || '' }) : fail<Api.GrabacionAndroid | null>(result.message)
  })

  handleAction(IPC.androidKeyevent, async (serial: string, keycode: number | string): Promise<Api.ActionResult> =>
    adbOperation(await adb.enviarKeyevent(serial, keycode))
  )
  handleAction(IPC.androidOtaToggle, async (serial: string, enabled: boolean): Promise<Api.ActionResult> =>
    adbOperation(await adb.activarOta(serial, Boolean(enabled)))
  )
  handleAction(IPC.androidAnimationScale, async (serial: string, scale: number): Promise<Api.ActionResult> =>
    adbOperation(await adb.ajustarEscalaAnimacion(serial, Number(scale)))
  )
  handleAction(IPC.androidFactoryReset, async (serial: string, confirmation: string): Promise<Api.ActionResult> =>
    adbOperation(await adb.factoryReset(serial, confirmation))
  )
  handleAction(IPC.androidExtractApk, async (serial: string, packageName: string): Promise<Api.ActionResult<string | null>> => {
    const result = await adb.extraerApk(serial, packageName)
    return result.ok ? ok(result.message, result.path || null) : fail<string | null>(result.message)
  })
  handleQuery(IPC.androidMigrationBackup, async (serial: string, folder: string, options: Api.AndroidMigrationOptions): Promise<Api.AndroidMigrationResult> => {
    try {
      if (typeof folder !== 'string' || !folder.trim()) return { ok: false, backupFolder: '', logs: ['Selecciona una carpeta de respaldo válida.'] }
      return await adb.exportarRespaldoMigracion(serial, folder, options)
    } catch (error) {
      return { ok: false, backupFolder: '', logs: [readableError(error)] }
    }
  })
  handleQuery(IPC.androidMigrationPush, async (serial: string, folder: string): Promise<Api.AndroidMigrationResult> => {
    try {
      if (typeof folder !== 'string' || !folder.trim()) return { ok: false, backupFolder: '', logs: ['Selecciona una carpeta de respaldo válida.'] }
      return await adb.enviarRespaldoMigracion(serial, folder)
    } catch (error) {
      return { ok: false, backupFolder: '', logs: [readableError(error)] }
    }
  })
  handleQuery(IPC.androidPickFolder, async (): Promise<Api.FileSelection> => {
    const selected = await system.pickFolder()
    return selected ? { canceled: false, path: selected } : { canceled: true, path: '' }
  })

  handleQuery(IPC.androidDnsProviders, (): Api.ProveedorDNS[] =>
    PROVEEDORES_DNS.map((provider) => ({ ...provider }))
  )
  handleQuery(IPC.androidDnsStatus, async (serial: string): Promise<Api.EstadoDNS> => {
    try {
      return toDns(await adb.obtenerEstadoDns(serial))
    } catch (error) {
      return {
        ok: false,
        modo: '',
        servidor: '',
        descripcion_corta: readableError(error)
      }
    }
  })
  handleAction(IPC.androidDnsAnchor, async (serial: string, hostname: string): Promise<Api.ActionResult> =>
    adbOperation(await adb.anclarDns(serial, hostname))
  )
  handleAction(IPC.androidDnsTest, async (serial: string): Promise<Api.ActionResult> =>
    adbOperation(await adb.probarConectividadDns(serial))
  )
  handleAction(IPC.androidDnsAutomatic, async (serial: string): Promise<Api.ActionResult> =>
    adbOperation(await adb.restaurarDnsAutomatico(serial))
  )
  handleAction(IPC.androidDnsOff, async (serial: string): Promise<Api.ActionResult> =>
    adbOperation(await adb.desactivarDnsPrivado(serial))
  )

  handleQuery(IPC.configGet, configuration)
  handleQuery(IPC.configUpdate, async (input: Api.ConfiguracionTallerInput): Promise<Api.ConfiguracionTaller> => {
    if (input.theme !== 'light' && input.theme !== 'dark') throw new Error('El tema debe ser light o dark.')
    const currentLogo = config.get<string>('identidad', 'logo_personalizado', '').trim()
    const currentResolvedLogo = config.getCustomLogoPath()
    let requestedLogo = input.logo_path.trim()
    const requestedResolvedLogo = requestedLogo
      ? resolve(paths.dataDirectory, requestedLogo)
      : ''
    const preserveLogo = Boolean(requestedLogo && (
      requestedLogo === currentLogo ||
      (currentResolvedLogo && samePath(requestedResolvedLogo, currentResolvedLogo))
    ))
    if (preserveLogo) requestedLogo = currentLogo

    await config.saveWorkshop({
      nombre: input.nombre_establecimiento,
      telefono: input.telefono,
      direccion: input.direccion,
      logo: requestedLogo,
      garantia: input.politicas_garantia
    })
    if (preserveLogo) {
      // saveWorkshop normaliza logotipos nuevos; uno sin cambios conserva también
      // su referencia original (relativa o absoluta) para no reemplazarlo en vano.
      config.data.identidad.logo_personalizado = currentLogo
      config.data.notas.mostrar_logo = Boolean(currentLogo)
    }
    config.update({
      notas: { texto_agradecimiento: input.texto_agradecimiento },
      regional: { simbolo_moneda: input.simbolo_moneda },
      whatsapp: {
        codigo_pais: input.codigo_pais,
        plantilla_recibido: input.plantilla_recibido,
        plantilla_listo: input.plantilla_listo,
        plantilla_recordatorio: input.plantilla_recordatorio,
        plantilla_custom: input.plantilla_custom
      },
      apariencia: { tema: input.theme }
    })
    return configuration()
  })
  handleQuery(IPC.configChooseLogo, async (): Promise<Api.FileSelection> => {
    const selected = await system.pickLogo()
    if (!selected) return { canceled: true, path: '' }
    return { canceled: false, path: selected, dataUrl: await logoDataUrl(selected) }
  })
  handleQuery(IPC.configChooseLegacyDatabase, async (): Promise<Api.FileSelection> => {
    const selected = await system.pickLegacyDatabase()
    selectedLegacyDatabase = selected ? resolve(selected) : ''
    return selected
      ? { canceled: false, path: selectedLegacyDatabase }
      : { canceled: true, path: '' }
  })
  handleAction(
    IPC.configImportLegacyDatabase,
    async (path: string): Promise<Api.ActionResult<Api.ImportLegacyResult | null>> => {
      if (!selectedLegacyDatabase || !samePath(path, selectedLegacyDatabase)) {
        return fail<Api.ImportLegacyResult | null>(
          'Selecciona primero la base original mediante el diálogo de ABCell Pro.'
        )
      }
      const sourcePath = existingFile(selectedLegacyDatabase, 'Importación')
      if (samePath(sourcePath, paths.databaseFile)) {
        return fail<Api.ImportLegacyResult | null>('La base original y la base activa deben ser archivos diferentes.')
      }
      const report = await db.restoreFrom(sourcePath)
      const data: Api.ImportLegacyResult = {
        backupPath: report.previousBackupPath ? report.previousBackupPath : '',
        sourcePath: report.sourcePath,
        importedAt: report.importedAt
      }
      try {
        await importLegacyConfiguration(sourcePath, config)
      } catch (error) {
        return fail<Api.ImportLegacyResult | null>(
          `La base de datos sí se importó correctamente (respaldo: ${data.backupPath || 'no disponible'}), `
          + `pero la configuración o los logos heredados no se importaron: ${readableError(error)}`
        )
      }
      return ok('Base de datos y configuración heredada importadas sin modificar el original.', data)
    }
  )

  handleQuery(IPC.printersStatus, async (): Promise<Api.PrinterStatus> => {
    try {
      const result = await printer.listPrinters()
      const active = result.activePrinter || result.defaultPrinter
      const details = [
        result.message,
        result.selectedPrinter ? `Seleccionada para ABCell Pro: ${result.selectedPrinter}.` : '',
        active ? `Impresora activa: ${active}.` : ''
      ].filter(Boolean).join(' ')
      return {
        ok: Boolean(active),
        message: details,
        defaultName: active,
        printers: result.printers.map((item) => ({
          name: item.name,
          isDefault: item.isDefault,
          format: item.format
        }))
      }
    } catch (error) {
      return {
        ok: false,
        message: readableError(error),
        defaultName: '',
        printers: []
      }
    }
  })
  handleAction(IPC.printersSetDefault, async (name: string): Promise<Api.ActionResult> => {
    const selected = await printer.selectPrinter(name)
    return selected
      ? ok(`Impresora «${selected}» seleccionada para ABCell Pro. No se modificó la predeterminada de Windows.`)
      : ok('ABCell Pro volverá a usar la impresora predeterminada de Windows.')
  })
  handleAction(IPC.printersTest, async (): Promise<Api.ActionResult> => {
    const result = await printer.printTest(config.snapshot())
    return result.ok ? ok(result.message) : fail(result.message)
  })

  handleAction(
    IPC.backupCreate,
    async (): Promise<Api.ActionResult<Api.BackupResult | null>> => {
      const path = await db.backup()
      return ok('Respaldo creado correctamente.', { path })
    }
  )
  handleQuery(IPC.backupChooseRestore, async (): Promise<Api.FileSelection> => {
    const selected = await system.pickBackup()
    return selected
      ? { canceled: false, path: resolve(selected) }
      : { canceled: true, path: '' }
  })
  handleAction(IPC.backupRestore, async (path: string, code: string): Promise<Api.ActionResult> => {
    optionalMasterCode(code)
    const sourcePath = existingFile(path, 'Restauración')
    const report = await db.restoreFrom(sourcePath)
    const backup = report.previousBackupPath
      ? ` Respaldo de la base anterior: ${report.previousBackupPath}.`
      : ''
    return ok(`Base de datos restaurada correctamente.${backup}`)
  })

  handleQuery(IPC.pathsGet, (): Api.AppPaths => ({ ...publicPaths }))
  handleAction(IPC.pathsOpen, async (key: Api.OpenablePath): Promise<Api.ActionResult> => {
    const directories: Record<Api.OpenablePath, string> = {
      data: publicPaths.data,
      database: dirname(publicPaths.database),
      backups: publicPaths.backups,
      tickets: publicPaths.tickets,
      captures: publicPaths.captures
    }
    if (!Object.hasOwn(directories, key)) return fail('La carpeta solicitada no es una ubicación conocida.')
    const directory = directories[key]
    mkdirSync(directory, { recursive: true })
    const error = await shell.openPath(directory)
    if (error) return fail(`Windows no pudo abrir la carpeta: ${error}`)
    return ok(`Carpeta abierta: ${directory}`)
  })

  return {
    close(): void {
      if (closed) return
      closed = true
      license.closeSession()
      for (const channel of registeredChannels) ipcMain.removeHandler(channel)
      registeredChannels.clear()
      db.close()
    }
  }
}
