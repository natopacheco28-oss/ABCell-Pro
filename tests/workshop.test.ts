import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
import sharp from 'sharp'
import { createHash, pbkdf2Sync } from 'node:crypto'
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  DatabaseManager,
  importLegacyDatabase
} from '../src/main/services/database'
import { ConfigService, MASTER_CODE_ITERATIONS } from '../src/main/services/config'
import {
  LicenseService,
  LicenseStore,
  MASTER_HASH,
  hashPassword,
  verifyPassword
} from '../src/main/services/license'
import { WorkshopService } from '../src/main/services/workshop'
import type { CreateOrderDTO } from '../src/shared/domain'

function orderInput(overrides: Partial<CreateOrderDTO> = {}): CreateOrderDTO {
  return {
    cliente_nombre: 'Cliente de prueba',
    cliente_tel: '9991234567',
    categoria: 'Celulares',
    marca: 'Samsung',
    modelo: 'A54',
    falla: 'Pantalla rota',
    costo_repuesto: 200,
    costo_total: 1000,
    anticipo: 200,
    ...overrides
  }
}

function fileHash(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

describe('persistencia y negocio del taller', () => {
  let root: string
  let db: DatabaseManager
  let config: ConfigService
  let service: WorkshopService

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'abcell-electron-'))
    db = new DatabaseManager(join(root, 'data', 'abcell_taller.db'))
    config = new ConfigService(join(root, 'data', 'config.json'))
    service = new WorkshopService(db, config)
  })

  afterEach(() => {
    db.close()
    rmSync(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 30 })
  })

  it('crea el esquema/semillas y conserva el historial al editar y liquidar', () => {
    expect(db.integrityCheck()).toBe('ok')
    expect(db.counts().ubicaciones).toBe(4)
    expect(db.counts().servicios_catalogo).toBe(5)

    const folio = service.createOrder(orderInput())
    expect(folio).toBe(1)
    expect(service.getNextFolio()).toBe(2)
    expect(service.getOrder(folio)).toMatchObject({
      estatus: 'Recibido',
      anticipo: 200,
      saldo: 800,
      dias_espera: 0
    })
    expect(service.listPayments(folio)).toHaveLength(1)

    const paid = service.registerPayment(folio, 100, 'Transferencia')
    expect(paid).toMatchObject({ anticipo: 300, saldo: 700, metodo_pago: 'Transferencia' })
    expect(service.updateOrder(folio, { modelo: 'A55', costo_total: 1200 })).toBe(true)
    expect(service.getOrder(folio)).toMatchObject({ modelo: 'A55', anticipo: 300, saldo: 900 })
    expect(service.listPayments(folio).reduce((sum, payment) => sum + payment.monto, 0)).toBe(300)

    const notificationId = service.registerOrderNotification(folio, 'listo')
    expect(notificationId).toBeGreaterThan(0)
    expect(service.listNotifications('Cliente')).toHaveLength(1)

    const delivered = service.updateOrderDetail(folio, {
      estatus: 'Entregado',
      ubicacion: 'Mostrador',
      notas_internas: 'Entrega conforme',
      liquidar_al_entregar: true,
      metodo_pago_entrega: 'Tarjeta'
    })
    expect(delivered).toMatchObject({ estatus: 'Entregado', anticipo: 1200, saldo: 0 })
    expect(service.listPayments(folio).map((payment) => payment.monto)).toEqual([200, 100, 900])

    const report = service.generateFinancialReport()
    expect(report.ingresos_diarios).toBe(1200)
    expect(report.ingresos_mensuales).toBe(1200)
    expect(report.ganancia_neta_mes).toBe(1000)
    expect(report.saldos_pendientes).toBe(0)
    expect(report.por_categoria.Celulares).toMatchObject({ ordenes: 1, ganancia: 1000 })
    expect(service.getDashboardMetrics()).toMatchObject({ activas: 0, anticipos_totales: 1200 })
    expect(service.listClients('999')).toMatchObject([
      { total_ordenes: 1, total_facturado: 1200, saldo_pendiente: 0 }
    ])
    expect(
      service.listPaymentHistory({ busqueda: 'Cliente', metodo_pago: 'Tarjeta' })
    ).toMatchObject([{ folio, monto: 900, cliente_nombre: 'Cliente de prueba' }])
    expect(
      service.listClientOrders({ nombre: 'cliente de prueba', telefono: '9991234567' })
    ).toHaveLength(1)

    expect(service.deleteOrder(folio)).toBe(true)
    expect(service.getOrder(folio)).toBeNull()
    expect(service.listPayments(folio)).toEqual([])
    expect(service.listNotifications()).toEqual([])
    expect(service.deleteOrder(folio)).toBe(false)
  })

  it('valida dinero finito/no negativo y no registra pagos inválidos', () => {
    expect(() => service.createOrder(orderInput({ costo_total: Number.NaN }))).toThrow(/importe/)
    expect(() => service.createOrder(orderInput({ anticipo: -1 }))).toThrow(/no negativo/)
    expect(() => service.createOrder(orderInput({ costo_repuesto: Infinity }))).toThrow(/finito/)

    const folio = service.createOrder(orderInput({ anticipo: 0 }))
    const before = service.listPayments(folio).length
    expect(() => service.registerPayment(folio, -10)).toThrow(/no negativo/)
    expect(() => service.registerPayment(folio, Number.POSITIVE_INFINITY)).toThrow(/finito/)
    expect(service.listPayments(folio)).toHaveLength(before)
    expect(service.getOrderBalance(folio)).toBe(1000)
    expect(service.settleOrder(folio, 'Efectivo')).toMatchObject({ saldo: 0, anticipo: 1000 })
    expect(service.settleOrder(folio)).toMatchObject({ saldo: 0, anticipo: 1000 })
    expect(service.listPayments(folio)).toHaveLength(1)
    expect(() => service.saveService({ nombre: 'Inválido', precio: -0.01 })).toThrow(/no negativo/)
  })

  it('gestiona inventario, stock, catálogo y ubicaciones', () => {
    const productId = service.saveInventoryItem({
      codigo: 'PAN-A54',
      nombre: 'Pantalla A54',
      categoria: 'Pantallas',
      stock: 3,
      stock_minimo: 2,
      costo_compra: 100,
      precio_venta: 200
    })
    expect(service.updateInventoryItem(productId, { nombre: 'Pantalla Samsung A54' })).toBe(true)
    expect(service.adjustInventoryStock(productId, -1)).toMatchObject({ stock: 2 })
    expect(service.listInventory({ filtro_stock: 'Stock bajo' })).toHaveLength(1)
    expect(service.getInventorySummary()).toMatchObject({
      total_productos: 1,
      total_unidades: 2,
      stock_bajo: 1,
      agotados: 0,
      valor_costo: 200,
      valor_venta: 400,
      ganancia_potencial: 200
    })
    expect(service.adjustInventoryStock(productId, -20)).toMatchObject({ stock: 0 })
    expect(service.listInventory({ filtro_stock: 'Agotado' })).toHaveLength(1)
    expect(service.getInventorySummary().agotados).toBe(1)
    expect(() => service.saveInventoryItem({ nombre: '', stock: 1 })).toThrow(/obligatorio/)
    expect(() => service.saveInventoryItem({ nombre: 'X', precio_venta: -2 })).toThrow(/no negativo/)

    const serviceId = service.saveService({
      categoria: 'Celulares',
      marca: 'Samsung',
      modelo: 'A54',
      nombre: 'Diagnóstico',
      precio: 150,
      activo: true
    })
    expect(
      service.updateService(serviceId, {
        categoria: 'Celulares',
        marca: 'Samsung',
        modelo: 'A54',
        nombre: 'Diagnóstico completo',
        precio: 180,
        activo: false
      })
    ).toBe(true)
    expect(service.listServices(true).some((item) => item.id === serviceId)).toBe(false)
    expect(service.deleteService(serviceId)).toBe(true)

    expect(service.saveLocation('Estante prueba', 'Estante', 'Temporal')).toBe('Estante prueba')
    expect(service.saveLocation('Estante prueba')).toBeNull()
    const location = service.listLocations().find((item) => item.nombre === 'Estante prueba')
    expect(location).toBeDefined()
    if (!location) throw new Error('No se creó la ubicación de prueba.')
    expect(service.updateLocation(location.id, 'Estante editado')).toBe(true)
    expect(service.updateLocation(location.id, 'Mostrador')).toBe(false)
    expect(service.deleteLocation(location.id)).toBe(true)
    expect(service.deleteInventoryItem(productId)).toBe(true)
    expect(service.getInventoryItem(productId)).toBeNull()
  })

  it('crea respaldos SQLite y nunca restablece sin respaldo previo', async () => {
    const folio = service.createOrder(orderInput())
    const backupPath = await db.backup()
    expect(existsSync(backupPath)).toBe(true)
    const backup = new Database(backupPath, { readonly: true, fileMustExist: true })
    try {
      expect(backup.prepare('PRAGMA integrity_check').pluck().get()).toBe('ok')
      expect(backup.prepare('SELECT COUNT(*) FROM ordenes').pluck().get()).toBe(1)
    } finally {
      backup.close()
    }

    const preResetBackup = await db.resetOrdersWithBackup()
    expect(existsSync(preResetBackup)).toBe(true)
    expect(service.getOrder(folio)).toBeNull()
    expect(service.getNextFolio()).toBe(1)
    expect(service.createOrder(orderInput({ anticipo: 0 }))).toBe(1)

    service.saveInventoryItem({ nombre: 'Batería', stock: 4 })
    const fullBackup = await db.resetAllWithBackup()
    expect(existsSync(fullBackup)).toBe(true)
    expect(db.counts()).toMatchObject({
      ordenes: 0,
      pagos_orden: 0,
      inventario: 0,
      servicios_catalogo: 5,
      ubicaciones: 4
    })
  })

  it('restaura de forma segura y conserva un respaldo del estado reemplazado', async () => {
    const originalFolio = service.createOrder(orderInput())
    const backupPath = await db.backup()
    const secondFolio = service.createOrder(orderInput({ cliente_nombre: 'Segundo' }))
    expect(secondFolio).toBeGreaterThan(originalFolio)

    const report = await db.restoreFrom(backupPath)
    expect(report.previousBackupPath).toBeDefined()
    expect(existsSync(report.previousBackupPath ?? '')).toBe(true)
    expect(service.listOrders()).toHaveLength(1)
    expect(service.getOrder(originalFolio)).not.toBeNull()
    expect(service.getOrder(secondFolio)).toBeNull()
    expect(db.integrityCheck()).toBe('ok')
  })

  it('migra una copia del esquema antiguo sin alterar el archivo original', async () => {
    const sourcePath = join(root, 'legacy.db')
    const destinationPath = join(root, 'electron', 'abcell_taller.db')
    const legacy = new Database(sourcePath)
    legacy.exec(`
      CREATE TABLE ordenes (
        folio INTEGER PRIMARY KEY AUTOINCREMENT,
        cliente_nombre TEXT NOT NULL,
        cliente_tel TEXT NOT NULL,
        marca TEXT NOT NULL,
        modelo TEXT NOT NULL,
        falla TEXT NOT NULL,
        costo_total REAL DEFAULT 0,
        anticipo REAL DEFAULT 0,
        saldo REAL DEFAULT 0,
        fecha TEXT NOT NULL
      );
      CREATE TABLE pagos_orden (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        folio INTEGER NOT NULL,
        monto REAL NOT NULL,
        fecha TEXT NOT NULL
      );
      INSERT INTO ordenes (
        folio, cliente_nombre, cliente_tel, marca, modelo, falla,
        costo_total, anticipo, saldo, fecha
      ) VALUES (7, 'Legado', '9990000000', 'Apple', 'iPhone 11', 'Batería', 800, 100, 700, '2024-02-03 10:20:30');
      INSERT INTO pagos_orden (folio, monto, fecha) VALUES (7, 100, '2024-02-03 10:20:30');
    `)
    legacy.close()
    const originalHash = fileHash(sourcePath)

    const report = await importLegacyDatabase({ sourcePath, destinationPath })
    expect(report.sourceReadonly).toBe(true)
    expect(report.sourceCounts.ordenes).toBe(1)
    expect(report.copiedCounts.pagos_orden).toBe(1)
    expect(report.finalCounts.servicios_catalogo).toBe(5)
    expect(fileHash(sourcePath)).toBe(originalHash)

    const source = new Database(sourcePath, { readonly: true, fileMustExist: true })
    try {
      const columns = source.prepare('PRAGMA table_info(ordenes)').all() as { name: string }[]
      expect(columns.some((column) => column.name === 'fecha')).toBe(true)
      expect(columns.some((column) => column.name === 'fecha_ingreso')).toBe(false)
    } finally {
      source.close()
    }

    const migrated = new DatabaseManager(destinationPath)
    try {
      const migratedService = new WorkshopService(migrated, config)
      expect(migratedService.getOrder(7)).toMatchObject({
        cliente_nombre: 'Legado',
        fecha_ingreso: '2024-02-03 10:20:30',
        anticipo: 100,
        saldo: 700
      })
      expect(migratedService.listPayments(7)[0]?.metodo_pago).toBe('Efectivo')
      expect(migratedService.getNextFolio()).toBe(8)
      expect(migrated.integrityCheck()).toBe('ok')
    } finally {
      migrated.close()
    }
  })

  it('lee un origen WAL sin modificar su BD ni su sidecar', async () => {
    const sourcePath = join(root, 'wal-source.db')
    const destinationPath = join(root, 'wal-destination.db')
    const sourceManager = new DatabaseManager(sourcePath)
    try {
      sourceManager.connect().pragma('wal_autocheckpoint = 0')
      new WorkshopService(sourceManager, config).createOrder(orderInput())
      const walPath = `${sourcePath}-wal`
      expect(existsSync(walPath)).toBe(true)
      const sourceHash = fileHash(sourcePath)
      const walHash = fileHash(walPath)

      const report = await importLegacyDatabase({ sourcePath, destinationPath })
      expect(report.copiedCounts.ordenes).toBe(1)
      expect(fileHash(sourcePath)).toBe(sourceHash)
      expect(fileHash(walPath)).toBe(walHash)
      expect(new WorkshopService(sourceManager, config).listOrders()).toHaveLength(1)

      const imported = new DatabaseManager(destinationPath)
      try {
        expect(new WorkshopService(imported, config).listOrders()).toHaveLength(1)
      } finally {
        imported.close()
      }
    } finally {
      sourceManager.close()
    }
  })

  it('rechaza orígenes incompatibles y nunca permite origen=destino', async () => {
    const invalidPath = join(root, 'invalid.db')
    writeFileSync(invalidPath, 'archivo de prueba, no SQLite', 'utf8')
    const before = fileHash(invalidPath)
    await expect(
      importLegacyDatabase({ sourcePath: invalidPath, destinationPath: join(root, 'out.db') })
    ).rejects.toThrow()
    expect(fileHash(invalidPath)).toBe(before)
    await expect(
      importLegacyDatabase({ sourcePath: invalidPath, destinationPath: invalidPath })
    ).rejects.toThrow(/diferentes/)
  })
})

describe('configuración, logos y código maestro', () => {
  let root: string
  let configPath: string

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'abcell-config-'))
    configPath = join(root, 'data', 'config.json')
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 30 })
  })

  it('hace merge seguro, persiste temas y conserva defaults', () => {
    const config = new ConfigService(configPath)
    config.update({ contacto: { telefono: '9991112222' } })
    config.setColorMode('claro')
    const malicious = JSON.parse('{"__proto__":{"polluted":true},"contacto":{"direccion":"Centro"}}') as {
      contacto: { direccion: string }
    }
    config.update(malicious)

    const loaded = new ConfigService(configPath)
    expect(loaded.data.identidad.nombre_establecimiento).toBe('ABCell Tizimin')
    expect(loaded.data.contacto).toMatchObject({ telefono: '9991112222', direccion: 'Centro' })
    expect(loaded.getColorMode()).toBe('claro')
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    loaded.setColorMode('oscuro')
    expect(new ConfigService(configPath).getColorMode()).toBe('oscuro')
  })

  it('guarda logos PNG con hash portable y no altera la configuración ante errores', async () => {
    const config = new ConfigService(configPath)
    const sourceLogo = join(root, 'logo-original.png')
    await sharp({
      create: { width: 24, height: 12, channels: 4, background: { r: 20, g: 120, b: 220, alpha: 1 } }
    })
      .png()
      .toFile(sourceLogo)

    await config.saveWorkshop({
      nombre: 'Taller Norte',
      telefono: '9611111111',
      direccion: 'Calle Uno 123',
      logo: sourceLogo,
      garantia: 'Garantía vigente'
    })
    const relative = config.data.identidad.logo_personalizado
    expect(relative).toMatch(/^logos\/logo-[a-f0-9]{64}\.png$/)
    expect(config.data.identidad.linea_1_ticket).toBe('Taller')
    expect(config.data.identidad.linea_2_ticket).toBe('Norte')
    unlinkSync(sourceLogo)

    const loaded = new ConfigService(configPath)
    expect(existsSync(loaded.getCustomLogoPath())).toBe(true)
    expect(loaded.data.notas.mostrar_logo).toBe(true)
    expect(readdirSync(join(root, 'data', 'logos'))).toHaveLength(1)

    const savedBefore = readFileSync(configPath)
    await expect(
      loaded.saveWorkshop({ nombre: '', telefono: '', direccion: '', garantia: '' })
    ).rejects.toThrow(/nombre/)
    expect(readFileSync(configPath)).toEqual(savedBefore)
    const invalidLogo = join(root, 'invalid.png')
    writeFileSync(invalidLogo, 'no es una imagen', 'utf8')
    await expect(
      loaded.saveWorkshop({
        nombre: 'Otro',
        telefono: '',
        direccion: '',
        logo: invalidLogo,
        garantia: ''
      })
    ).rejects.toThrow(/logo/)
    expect(readFileSync(configPath)).toEqual(savedBefore)

    await loaded.saveWorkshop({ nombre: 'Otro taller', telefono: '', direccion: '', garantia: '' })
    expect(loaded.data.identidad.logo_personalizado).toBe('')
    expect(loaded.data.notas.mostrar_logo).toBe(false)
  })

  it('usa PBKDF2-HMAC-SHA256 de 120000 iteraciones compatible con Python', () => {
    const config = new ConfigService(configPath)
    config.setMasterCode('1234')
    expect(config.hasMasterCode()).toBe(true)
    expect(config.verifyMasterCode('1234')).toBe(true)
    expect(config.verifyMasterCode('0000')).toBe(false)

    const loaded = new ConfigService(configPath)
    const expected = pbkdf2Sync(
      '1234',
      Buffer.from(loaded.data.seguridad.salt, 'hex'),
      MASTER_CODE_ITERATIONS,
      32,
      'sha256'
    ).toString('hex')
    expect(loaded.data.seguridad.hash).toBe(expected)
    expect(loaded.verifyMasterCode('1234')).toBe(true)
    expect(readFileSync(configPath, 'utf8')).not.toContain('"1234"')
  })
})

describe('licencia local compatible', () => {
  let root: string

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'abcell-license-'))
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 30 })
  })

  it('verifica hashes PBKDF2 y las credenciales heredadas nato/1208', () => {
    expect(verifyPassword('1208', MASTER_HASH)).toBe(true)
    expect(verifyPassword('1209', MASTER_HASH)).toBe(false)
    const encoded = hashPassword('secreto123')
    expect(verifyPassword('secreto123', encoded)).toBe(true)
    expect(verifyPassword('otra', encoded)).toBe(false)
    expect(verifyPassword('x', 'pbkdf2_sha256$nope$$')).toBe(false)

    const store = new LicenseStore(join(root, 'data', 'license.json'))
    const license = new LicenseService(store, 'hwid-pc-A')
    expect(license.ensure()).toEqual({ username: 'nato', is_master: true })
    expect(license.verifyLogin('nato', '0000').ok).toBe(false)
    expect(license.verifyLogin('nato', '1208')).toMatchObject({ ok: true, is_master: true })
    expect(license.sessionUser).toBe('nato')
    expect(license.setBusinessCredentials('martina', 'clave1234', 'clave1234').ok).toBe(true)
    license.closeSession()
    expect(license.verifyLogin('martina', 'clave1234')).toMatchObject({ ok: true, is_master: false })

    const storedJson = readFileSync(store.path, 'utf8')
    expect(storedJson).not.toContain('clave1234')
    expect(storedJson).not.toContain('"1208"')
  })

  it('descarta credenciales del negocio al cambiar de HWID', () => {
    const store = new LicenseStore(join(root, 'license.json'))
    const first = new LicenseService(store, 'hwid-A')
    expect(first.verifyLogin('nato', '1208').ok).toBe(true)
    expect(first.setBusinessCredentials('negocio', 'abcd', 'abcd').ok).toBe(true)

    const moved = new LicenseService(store, 'hwid-B')
    expect(moved.ensure()).toEqual({ username: 'nato', is_master: true })
    expect(moved.verifyLogin('negocio', 'abcd').ok).toBe(false)
    expect(moved.verifyLogin('nato', '1208').ok).toBe(true)
    expect(moved.setBusinessCredentials('ab', 'abcd', 'abcd').ok).toBe(false)
    expect(moved.setBusinessCredentials('negocio', 'abc', 'abc').ok).toBe(false)
    expect(moved.setBusinessCredentials('negocio', 'abcd', 'abce').ok).toBe(false)
  })
})
