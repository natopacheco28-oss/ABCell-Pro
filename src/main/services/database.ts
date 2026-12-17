import {
  copyFileSync,
  existsSync,
  mkdirSync,
  renameSync,
  rmSync,
  statSync
} from 'node:fs'
import { dirname, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import Database from 'better-sqlite3'
import {
  WORKSHOP_TABLES,
  formatLocalDateTime,
  type DatabaseCounts,
  type DatabaseValidation,
  type ImportDatabaseOptions,
  type ImportDatabaseReport,
  type WorkshopTable
} from '../../shared/domain'

type SQLiteConnection = Database.Database
type RunResult = Database.RunResult
type SQLRow = Record<string, unknown>

export const DEFAULT_DATABASE_FILENAME = 'abcell_taller.db'

const ORDER_COLUMNS: Readonly<Record<string, string>> = {
  cliente_nombre: "TEXT DEFAULT ''",
  cliente_tel: "TEXT DEFAULT ''",
  categoria: "TEXT DEFAULT 'Celulares'",
  marca: "TEXT DEFAULT ''",
  modelo: "TEXT DEFAULT ''",
  color: "TEXT DEFAULT ''",
  imei: "TEXT DEFAULT ''",
  pin_pass: "TEXT DEFAULT ''",
  patron: "TEXT DEFAULT 'Sin patrón'",
  estado_fisico: "TEXT DEFAULT ''",
  falla: "TEXT DEFAULT ''",
  servicio_nombre: "TEXT DEFAULT ''",
  ubicacion: "TEXT DEFAULT 'Sin asignar'",
  estatus: "TEXT DEFAULT 'Recibido'",
  costo_repuesto: 'REAL DEFAULT 0.0',
  costo_total: 'REAL DEFAULT 0.0',
  anticipo: 'REAL DEFAULT 0.0',
  saldo: 'REAL DEFAULT 0.0',
  metodo_pago: "TEXT DEFAULT 'Efectivo'",
  notas_internas: "TEXT DEFAULT ''",
  fecha_ingreso: "TEXT DEFAULT ''",
  fecha_actualizacion: "TEXT DEFAULT ''"
}

const PAYMENT_COLUMNS: Readonly<Record<string, string>> = {
  metodo_pago: "TEXT DEFAULT 'Efectivo'"
}

const NOTIFICATION_COLUMNS: Readonly<Record<string, string>> = {
  estado: "TEXT DEFAULT 'Abierto en WA'"
}

const INVENTORY_COLUMNS: Readonly<Record<string, string>> = {
  codigo: "TEXT DEFAULT ''",
  nombre: "TEXT DEFAULT ''",
  categoria: "TEXT DEFAULT 'Refacciones'",
  marca_modelo: "TEXT DEFAULT ''",
  stock: 'INTEGER DEFAULT 0',
  stock_minimo: 'INTEGER DEFAULT 2',
  costo_compra: 'REAL DEFAULT 0.0',
  precio_venta: 'REAL DEFAULT 0.0',
  ubicacion: "TEXT DEFAULT ''",
  notas: "TEXT DEFAULT ''",
  fecha_actualizacion: "TEXT DEFAULT ''"
}

const ORDER_COLUMN_LIST = [
  'folio',
  'cliente_nombre',
  'cliente_tel',
  'categoria',
  'marca',
  'modelo',
  'color',
  'imei',
  'pin_pass',
  'patron',
  'estado_fisico',
  'falla',
  'servicio_nombre',
  'ubicacion',
  'estatus',
  'costo_repuesto',
  'costo_total',
  'anticipo',
  'saldo',
  'metodo_pago',
  'notas_internas',
  'fecha_ingreso',
  'fecha_actualizacion'
] as const

const BASE_LOCATIONS = [
  ['Mostrador', 'Recepción', 'Recepción y entrega rápida'],
  ['Estante A-1', 'Estante', 'Celulares y tablets'],
  ['Estante B-1', 'Estante', 'Consolas y controles'],
  ['Gaveta 1', 'Gaveta', 'Equipos en diagnóstico o refacción']
] as const

const BASE_SERVICES = [
  ['Celulares', 'Samsung', '', 'Cambio de pantalla / módulo', 950],
  ['Celulares', 'Apple (iPhone)', '', 'Cambio de batería', 650],
  ['Celulares', '', '', 'Limpieza de centro de carga', 250],
  ['Consolas', 'PlayStation 4', '', 'Mantenimiento y cambio de pasta térmica', 550],
  ['Consolas', 'Xbox One', '', 'Mantenimiento y limpieza interna', 550]
] as const

const MONEY_COLUMNS: Partial<Record<WorkshopTable, readonly string[]>> = {
  ordenes: ['costo_repuesto', 'costo_total', 'anticipo', 'saldo'],
  pagos_orden: ['monto'],
  servicios_catalogo: ['precio'],
  inventario: ['costo_compra', 'precio_venta']
}

const REQUIRED_COLUMNS: Partial<Record<WorkshopTable, readonly string[]>> = {
  ordenes: ['folio'],
  pagos_orden: ['id', 'folio', 'monto', 'fecha'],
  servicios_catalogo: ['id', 'nombre'],
  ubicaciones: ['id', 'nombre'],
  notificaciones_wa: ['id', 'fecha'],
  inventario: ['id', 'nombre']
}

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`
}

function ordersTableSql(tableName = 'ordenes'): string {
  return `
    CREATE TABLE IF NOT EXISTS ${quoteIdentifier(tableName)} (
      folio INTEGER PRIMARY KEY AUTOINCREMENT,
      cliente_nombre TEXT NOT NULL,
      cliente_tel TEXT NOT NULL,
      categoria TEXT DEFAULT 'Celulares',
      marca TEXT NOT NULL,
      modelo TEXT NOT NULL,
      color TEXT DEFAULT '',
      imei TEXT DEFAULT '',
      pin_pass TEXT DEFAULT '',
      patron TEXT DEFAULT 'Sin patrón',
      estado_fisico TEXT DEFAULT '',
      falla TEXT NOT NULL,
      servicio_nombre TEXT DEFAULT '',
      ubicacion TEXT DEFAULT 'Sin asignar',
      estatus TEXT DEFAULT 'Recibido',
      costo_repuesto REAL DEFAULT 0.0,
      costo_total REAL DEFAULT 0.0,
      anticipo REAL DEFAULT 0.0,
      saldo REAL DEFAULT 0.0,
      metodo_pago TEXT DEFAULT 'Efectivo',
      notas_internas TEXT DEFAULT '',
      fecha_ingreso TEXT NOT NULL,
      fecha_actualizacion TEXT NOT NULL
    )
  `
}

function createTables(connection: SQLiteConnection): void {
  connection.exec(ordersTableSql())
  connection.exec(`
    CREATE TABLE IF NOT EXISTS pagos_orden (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      folio INTEGER NOT NULL,
      monto REAL NOT NULL,
      metodo_pago TEXT DEFAULT 'Efectivo',
      fecha TEXT NOT NULL,
      FOREIGN KEY (folio) REFERENCES ordenes (folio)
    )
  `)
  connection.exec(`
    CREATE TABLE IF NOT EXISTS servicios_catalogo (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      categoria TEXT DEFAULT 'Celulares',
      marca TEXT DEFAULT '',
      modelo TEXT DEFAULT '',
      nombre TEXT NOT NULL,
      precio REAL DEFAULT 0.0,
      activo INTEGER DEFAULT 1
    )
  `)
  connection.exec(`
    CREATE TABLE IF NOT EXISTS ubicaciones (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL UNIQUE,
      tipo TEXT DEFAULT 'General',
      descripcion TEXT DEFAULT '',
      activo INTEGER DEFAULT 1
    )
  `)
  connection.exec(`
    CREATE TABLE IF NOT EXISTS notificaciones_wa (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      folio INTEGER DEFAULT 0,
      cliente_nombre TEXT DEFAULT '',
      telefono TEXT DEFAULT '',
      tipo TEXT DEFAULT '',
      mensaje TEXT DEFAULT '',
      estado TEXT DEFAULT 'Abierto en WA',
      fecha TEXT NOT NULL
    )
  `)
  connection.exec(`
    CREATE TABLE IF NOT EXISTS inventario (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      codigo TEXT DEFAULT '',
      nombre TEXT NOT NULL,
      categoria TEXT DEFAULT 'Refacciones',
      marca_modelo TEXT DEFAULT '',
      stock INTEGER DEFAULT 0,
      stock_minimo INTEGER DEFAULT 2,
      costo_compra REAL DEFAULT 0.0,
      precio_venta REAL DEFAULT 0.0,
      ubicacion TEXT DEFAULT '',
      notas TEXT DEFAULT '',
      fecha_actualizacion TEXT DEFAULT ''
    )
  `)
}

function tableColumns(connection: SQLiteConnection, table: string): Set<string> {
  const rows = connection
    .prepare<unknown[], { name: string }>(`PRAGMA table_info(${quoteIdentifier(table)})`)
    .all()
  return new Set(rows.map((row) => row.name))
}

function existingTables(connection: SQLiteConnection): string[] {
  return connection
    .prepare<unknown[], { name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
    )
    .all()
    .map((row) => row.name)
}

function addColumns(
  connection: SQLiteConnection,
  table: string,
  definitions: Readonly<Record<string, string>>
): void {
  const columns = tableColumns(connection, table)
  if (columns.size === 0) return
  for (const [name, definition] of Object.entries(definitions)) {
    if (!columns.has(name)) {
      connection.exec(
        `ALTER TABLE ${quoteIdentifier(table)} ADD COLUMN ${quoteIdentifier(name)} ${definition}`
      )
    }
  }
}

function migrateLegacyOrders(connection: SQLiteConnection): void {
  const oldColumns = tableColumns(connection, 'ordenes')
  if (!oldColumns.has('fecha') || oldColumns.has('fecha_ingreso')) return

  // Se construye otra tabla en vez de alterar la original. Así se elimina el
  // antiguo NOT NULL de "fecha" sin romper las referencias de pagos_orden.
  connection.exec('DROP TABLE IF EXISTS ordenes_migrada')
  connection.exec(ordersTableSql('ordenes_migrada'))
  const newColumns = tableColumns(connection, 'ordenes_migrada')
  const common = ORDER_COLUMN_LIST.filter(
    (name) =>
      name !== 'fecha_ingreso' &&
      name !== 'fecha_actualizacion' &&
      oldColumns.has(name) &&
      newColumns.has(name)
  )
  const destination = [...common, 'fecha_ingreso', 'fecha_actualizacion']
  const updateExpression = oldColumns.has('fecha_actualizacion')
    ? "COALESCE(NULLIF(fecha_actualizacion, ''), fecha, datetime('now', 'localtime'))"
    : "COALESCE(fecha, datetime('now', 'localtime'))"
  const source = [
    ...common.map((name) => quoteIdentifier(name)),
    "COALESCE(fecha, datetime('now', 'localtime'))",
    updateExpression
  ]
  connection.exec(`
    INSERT INTO ordenes_migrada (${destination.map(quoteIdentifier).join(', ')})
    SELECT ${source.join(', ')} FROM ordenes
  `)
  connection.exec('DROP TABLE ordenes')
  connection.exec('ALTER TABLE ordenes_migrada RENAME TO ordenes')
}

function seedInitialData(connection: SQLiteConnection): void {
  const locationCount = connection
    .prepare<unknown[], { total: number }>('SELECT COUNT(*) AS total FROM ubicaciones')
    .get()?.total ?? 0
  if (locationCount === 0) {
    const insert = connection.prepare(
      'INSERT OR IGNORE INTO ubicaciones (nombre, tipo, descripcion, activo) VALUES (?, ?, ?, 1)'
    )
    for (const location of BASE_LOCATIONS) insert.run(...location)
  }

  const serviceCount = connection
    .prepare<unknown[], { total: number }>('SELECT COUNT(*) AS total FROM servicios_catalogo')
    .get()?.total ?? 0
  if (serviceCount === 0) {
    const insert = connection.prepare(
      `INSERT INTO servicios_catalogo (categoria, marca, modelo, nombre, precio, activo)
       VALUES (?, ?, ?, ?, ?, 1)`
    )
    for (const service of BASE_SERVICES) insert.run(...service)
  }
}

function initializeSchema(connection: SQLiteConnection, useWal: boolean): void {
  connection.pragma('busy_timeout = 5000')
  connection.pragma('foreign_keys = OFF')
  connection.pragma('legacy_alter_table = ON')
  try {
    connection.transaction(() => {
      createTables(connection)
      migrateLegacyOrders(connection)
      addColumns(connection, 'ordenes', ORDER_COLUMNS)
      addColumns(connection, 'pagos_orden', PAYMENT_COLUMNS)
      addColumns(connection, 'notificaciones_wa', NOTIFICATION_COLUMNS)
      addColumns(connection, 'inventario', INVENTORY_COLUMNS)

      const locationColumns = tableColumns(connection, 'ubicaciones')
      if (!locationColumns.has('activo')) {
        connection.exec('ALTER TABLE ubicaciones ADD COLUMN activo INTEGER DEFAULT 1')
      }
      if (locationColumns.has('activa')) {
        connection.exec('UPDATE ubicaciones SET activo = COALESCE(activa, 1)')
      }

      const serviceColumns = tableColumns(connection, 'servicios_catalogo')
      if (!serviceColumns.has('activo')) {
        connection.exec('ALTER TABLE servicios_catalogo ADD COLUMN activo INTEGER DEFAULT 1')
      }
      if (serviceColumns.has('activa')) {
        connection.exec('UPDATE servicios_catalogo SET activo = COALESCE(activa, 1)')
      }

      seedInitialData(connection)
    }).immediate()
  } finally {
    connection.pragma('legacy_alter_table = OFF')
    connection.pragma('foreign_keys = ON')
  }

  if (useWal && !connection.memory) connection.pragma('journal_mode = WAL')
  connection.pragma('synchronous = NORMAL')
}

function emptyCounts(): DatabaseCounts {
  return {
    ordenes: 0,
    pagos_orden: 0,
    servicios_catalogo: 0,
    ubicaciones: 0,
    notificaciones_wa: 0,
    inventario: 0
  }
}

function readCounts(connection: SQLiteConnection): DatabaseCounts {
  const tables = new Set(existingTables(connection))
  const counts = emptyCounts()
  for (const table of WORKSHOP_TABLES) {
    if (!tables.has(table)) continue
    const row = connection
      .prepare<unknown[], { total: number }>(
        `SELECT COUNT(*) AS total FROM ${quoteIdentifier(table)}`
      )
      .get()
    counts[table] = Number(row?.total ?? 0)
  }
  return counts
}

function integrityCheck(connection: SQLiteConnection): string {
  const rows = connection
    .prepare<unknown[], { integrity_check: string }>('PRAGMA integrity_check')
    .all()
  return rows.map((row) => row.integrity_check).join('; ') || 'unknown'
}

function foreignKeyIssueCount(connection: SQLiteConnection): number {
  try {
    return connection.prepare('PRAGMA foreign_key_check').all().length
  } catch {
    // Una tabla antigua aún no migrada puede no tener el esquema referenciado.
    return 0
  }
}

function validateMoneyValues(connection: SQLiteConnection, tables: ReadonlySet<string>): void {
  for (const [table, columns] of Object.entries(MONEY_COLUMNS) as [
    WorkshopTable,
    readonly string[]
  ][]) {
    if (!tables.has(table) || !columns) continue
    const existing = tableColumns(connection, table)
    const selected = columns.filter((column) => existing.has(column))
    if (selected.length === 0) continue
    const rows = connection
      .prepare(`SELECT ${selected.map(quoteIdentifier).join(', ')} FROM ${quoteIdentifier(table)}`)
      .all() as SQLRow[]
    for (const row of rows) {
      for (const column of selected) {
        const value = row[column]
        if (value === null || value === undefined || value === '') continue
        if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
          throw new Error(
            `La BD contiene un importe inválido en ${table}.${column}; no se modificó el origen.`
          )
        }
      }
    }
  }
}

function validateWorkshopDatabase(connection: SQLiteConnection): DatabaseValidation {
  const integrity = integrityCheck(connection)
  if (integrity !== 'ok') {
    throw new Error(`La base SQLite no supera integrity_check: ${integrity}`)
  }
  const tables = existingTables(connection)
  const tableSet = new Set(tables)
  if (!tableSet.has('ordenes')) {
    throw new Error('El archivo no es una BD de taller compatible: falta la tabla ordenes.')
  }
  for (const [table, required] of Object.entries(REQUIRED_COLUMNS) as [
    WorkshopTable,
    readonly string[]
  ][]) {
    if (!tableSet.has(table) || !required) continue
    const columns = tableColumns(connection, table)
    const missing = required.filter((column) => !columns.has(column))
    if (missing.length > 0) {
      throw new Error(`Esquema incompatible en ${table}: faltan ${missing.join(', ')}.`)
    }
  }
  validateMoneyValues(connection, tableSet)
  return {
    integrity,
    counts: readCounts(connection),
    tables,
    foreignKeyIssues: foreignKeyIssueCount(connection)
  }
}

function assertSameCounts(left: DatabaseCounts, right: DatabaseCounts): void {
  for (const table of WORKSHOP_TABLES) {
    if (left[table] !== right[table]) {
      throw new Error(`La copia no coincide con el origen en el conteo de ${table}.`)
    }
  }
}

function samePath(left: string, right: string): boolean {
  const a = resolve(left)
  const b = resolve(right)
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b
}

function timestampForFilename(date = new Date()): string {
  return formatLocalDateTime(date).replaceAll('-', '').replaceAll(':', '').replace(' ', '_')
}

function unusedPath(path: string): string {
  if (!existsSync(path)) return path
  const suffix = `_${randomUUID().slice(0, 8)}`
  return path.endsWith('.db') ? `${path.slice(0, -3)}${suffix}.db` : `${path}${suffix}`
}

async function copyWithSqliteBackup(
  connection: SQLiteConnection,
  destinationPath: string
): Promise<void> {
  const temporary = `${destinationPath}.${process.pid}.${randomUUID()}.tmp`
  try {
    await connection.backup(temporary)
    const copy = new Database(temporary, { readonly: true, fileMustExist: true })
    try {
      if (integrityCheck(copy) !== 'ok') throw new Error('El respaldo SQLite no supera integrity_check.')
    } finally {
      copy.close()
    }
    renameSync(temporary, destinationPath)
  } finally {
    if (existsSync(temporary)) rmSync(temporary, { force: true })
  }
}

async function backupExistingDatabase(sourcePath: string, backupPath: string): Promise<void> {
  const source = new Database(sourcePath, { readonly: true, fileMustExist: true })
  try {
    source.pragma('query_only = ON')
    if (integrityCheck(source) !== 'ok') {
      throw new Error('La BD actual no supera integrity_check; no se reemplazó.')
    }
    await copyWithSqliteBackup(source, backupPath)
  } finally {
    source.close()
  }
}

/**
 * Importa una BD Python sin abrir nunca el origen en modo escritura. SQLite
 * Backup API incluye transacciones confirmadas en WAL; por eso no se copian ni
 * se borran manualmente los sidecars del archivo heredado.
 */
export async function importLegacyDatabase(
  options: ImportDatabaseOptions
): Promise<ImportDatabaseReport> {
  const sourcePath = resolve(options.sourcePath)
  const destinationPath = resolve(options.destinationPath)
  if (samePath(sourcePath, destinationPath)) {
    throw new Error('El origen y el destino deben ser archivos diferentes.')
  }
  if (!existsSync(sourcePath) || !statSync(sourcePath).isFile()) {
    throw new Error('Selecciona un archivo de base de datos existente.')
  }
  const destinationExists = existsSync(destinationPath)
  if (destinationExists && !options.overwrite) {
    throw new Error('Ya existe una BD Electron en el destino; no se sobrescribió.')
  }
  if (destinationExists) {
    for (const suffix of ['-wal', '-shm']) {
      if (existsSync(`${destinationPath}${suffix}`)) {
        throw new Error('Cierra la BD Electron antes de reemplazarla; sus sidecars siguen activos.')
      }
    }
  }

  mkdirSync(dirname(destinationPath), { recursive: true })
  const temporary = resolve(
    dirname(destinationPath),
    `.import-${process.pid}-${randomUUID()}.db`
  )
  let source: SQLiteConnection | undefined
  let copied: SQLiteConnection | undefined
  let previousBackupPath: string | undefined

  try {
    source = new Database(sourcePath, {
      readonly: true,
      fileMustExist: true,
      timeout: 5000
    })
    source.pragma('query_only = ON')
    const sourceValidation = validateWorkshopDatabase(source)

    // La escritura ocurre exclusivamente en la copia temporal del destino.
    await source.backup(temporary)
    source.close()
    source = undefined

    copied = new Database(temporary, { readonly: true, fileMustExist: true })
    copied.pragma('query_only = ON')
    const copiedValidation = validateWorkshopDatabase(copied)
    assertSameCounts(sourceValidation.counts, copiedValidation.counts)
    copied.close()
    copied = undefined

    // Normalización y semillas únicamente después de validar origen y copia.
    copied = new Database(temporary, { fileMustExist: true, timeout: 5000 })
    initializeSchema(copied, false)
    const finalValidation = validateWorkshopDatabase(copied)
    copied.close()
    copied = undefined

    if (destinationExists) {
      const backupDirectory = resolve(dirname(destinationPath), 'respaldos')
      mkdirSync(backupDirectory, { recursive: true })
      previousBackupPath = unusedPath(
        resolve(
          backupDirectory,
          `abcell_taller_antes_importar_${timestampForFilename()}.db`
        )
      )
      await backupExistingDatabase(destinationPath, previousBackupPath)
      // La apertura readonly de una BD cerrada en modo WAL puede crear -shm/-wal
      // vacíos. Antes del respaldo comprobamos que no existían; por tanto estos
      // sidecars pertenecen a nuestra lectura ya cerrada, no a otro proceso ni al
      // origen importado, y no deben mezclarse con el archivo restaurado.
      for (const suffix of ['-wal', '-shm']) {
        const sidecar = `${destinationPath}${suffix}`
        if (existsSync(sidecar)) rmSync(sidecar, { force: true })
      }
    }

    renameSync(temporary, destinationPath)

    // Comprobación final del archivo ya instalado, todavía sin abrirlo para uso.
    const installed = new Database(destinationPath, { readonly: true, fileMustExist: true })
    try {
      installed.pragma('query_only = ON')
      if (integrityCheck(installed) !== 'ok') {
        throw new Error('La BD importada no supera la comprobación final.')
      }
    } finally {
      installed.close()
    }

    return {
      sourcePath,
      destinationPath,
      sourceReadonly: true,
      integrity: 'ok',
      sourceCounts: sourceValidation.counts,
      copiedCounts: copiedValidation.counts,
      finalCounts: finalValidation.counts,
      foreignKeyIssues: finalValidation.foreignKeyIssues,
      importedAt: formatLocalDateTime(),
      previousBackupPath: previousBackupPath ?? ''
    }
  } finally {
    if (source?.open) source.close()
    if (copied?.open) copied.close()
    if (existsSync(temporary)) rmSync(temporary, { force: true })
    for (const suffix of ['-wal', '-shm']) {
      const sidecar = `${temporary}${suffix}`
      if (existsSync(sidecar)) rmSync(sidecar, { force: true })
    }
  }
}

/** Restaura una copia compatible y conserva antes un respaldo de la BD actual. */
export async function restoreDatabase(
  sourcePath: string,
  destinationPath: string
): Promise<ImportDatabaseReport> {
  return importLegacyDatabase({ sourcePath, destinationPath, overwrite: true })
}

export class DatabaseManager {
  readonly dbPath: string
  private connection: SQLiteConnection | null = null

  constructor(dbPath: string) {
    if (!dbPath.trim()) throw new Error('La ruta de la base de datos es obligatoria.')
    this.dbPath = resolve(dbPath)
    this.connect()
  }

  get db_path(): string {
    return this.dbPath
  }

  private openConnection(): SQLiteConnection {
    mkdirSync(dirname(this.dbPath), { recursive: true })
    const connection = new Database(this.dbPath, { timeout: 5000 })
    initializeSchema(connection, true)
    return connection
  }

  connect(): SQLiteConnection {
    if (this.connection === null || !this.connection.open) {
      this.connection = this.openConnection()
    }
    return this.connection
  }

  initDb(): void {
    if (this.connection === null || !this.connection.open) {
      this.connection = this.openConnection()
      return
    }
    initializeSchema(this.connection, true)
  }

  init_db(): void {
    this.initDb()
  }

  run(sql: string, params: unknown[] = []): RunResult {
    return this.connect().prepare(sql).run(...params)
  }

  get<T = SQLRow>(sql: string, params: unknown[] = []): T | null {
    return (this.connect().prepare(sql).get(...params) as T | undefined) ?? null
  }

  all<T = SQLRow>(sql: string, params: unknown[] = []): T[] {
    return this.connect().prepare(sql).all(...params) as T[]
  }

  transaction<T>(work: () => T): T {
    return this.connect().transaction(work).immediate() as T
  }

  consultarUno<T = SQLRow>(sql: string, params: unknown[] = []): T | null {
    return this.get<T>(sql, params)
  }

  consultarTodos<T = SQLRow>(sql: string, params: unknown[] = []): T[] {
    return this.all<T>(sql, params)
  }

  ejecutar(sql: string, params: unknown[] = []): RunResult {
    return this.run(sql, params)
  }

  integrityCheck(): string {
    return integrityCheck(this.connect())
  }

  counts(): DatabaseCounts {
    return readCounts(this.connect())
  }

  validate(): DatabaseValidation {
    return validateWorkshopDatabase(this.connect())
  }

  async backup(destinationPath = ''): Promise<string> {
    const backupDirectory = resolve(dirname(this.dbPath), 'respaldos')
    mkdirSync(backupDirectory, { recursive: true })
    const destination = unusedPath(
      destinationPath
        ? resolve(destinationPath)
        : resolve(backupDirectory, `abcell_taller_${timestampForFilename()}.db`)
    )
    if (samePath(destination, this.dbPath)) {
      throw new Error('El respaldo debe tener una ruta distinta de la BD activa.')
    }
    if (existsSync(destination)) throw new Error('El archivo de respaldo ya existe.')
    mkdirSync(dirname(destination), { recursive: true })
    await copyWithSqliteBackup(this.connect(), destination)
    return destination
  }

  async respaldar(destinationPath: string): Promise<string> {
    return this.backup(destinationPath)
  }

  async restoreFrom(sourcePath: string): Promise<ImportDatabaseReport> {
    this.close()
    try {
      const report = await restoreDatabase(sourcePath, this.dbPath)
      this.connect()
      return report
    } catch (error) {
      // Si el reemplazo falló, se reabre la BD anterior sin ocultar el error.
      this.connect()
      throw error
    }
  }

  resetOrders(): void {
    this.transaction(() => {
      this.run('DELETE FROM pagos_orden')
      this.run('DELETE FROM notificaciones_wa')
      this.run('DELETE FROM ordenes')
      this.run(
        "DELETE FROM sqlite_sequence WHERE name IN ('ordenes', 'pagos_orden', 'notificaciones_wa')"
      )
    })
  }

  restablecerOrdenes(): void {
    this.resetOrders()
  }

  restablecer_ordenes(): void {
    this.resetOrders()
  }

  resetAll(): void {
    this.transaction(() => {
      this.run('DELETE FROM pagos_orden')
      this.run('DELETE FROM notificaciones_wa')
      this.run('DELETE FROM ordenes')
      this.run('DELETE FROM inventario')
      this.run('DELETE FROM servicios_catalogo')
      this.run('DELETE FROM ubicaciones')
      this.run(
        `DELETE FROM sqlite_sequence WHERE name IN
         ('ordenes', 'pagos_orden', 'notificaciones_wa', 'inventario', 'servicios_catalogo', 'ubicaciones')`
      )
      seedInitialData(this.connect())
    })
  }

  restablecerTodo(): void {
    this.resetAll()
  }

  restablecer_todo(): void {
    this.resetAll()
  }

  /** Variantes seguras para la orquestación: jamás borran si falla el respaldo. */
  async resetOrdersWithBackup(): Promise<string> {
    const backupPath = await this.backup()
    this.resetOrders()
    return backupPath
  }

  async resetAllWithBackup(): Promise<string> {
    const backupPath = await this.backup()
    this.resetAll()
    return backupPath
  }

  close(): void {
    if (this.connection?.open) this.connection.close()
    this.connection = null
  }

  cerrar(): void {
    this.close()
  }
}

export { DatabaseManager as DatabaseService }

/** Utilidad explícita para copias de archivos no SQLite; no se usa en migración. */
export function copyFilePreservingSource(sourcePath: string, destinationPath: string): void {
  if (samePath(sourcePath, destinationPath)) throw new Error('Origen y destino deben diferir.')
  if (!existsSync(sourcePath) || !statSync(sourcePath).isFile()) {
    throw new Error('El archivo de origen no existe.')
  }
  if (existsSync(destinationPath)) throw new Error('El destino ya existe.')
  mkdirSync(dirname(destinationPath), { recursive: true })
  copyFileSync(sourcePath, destinationPath)
}
