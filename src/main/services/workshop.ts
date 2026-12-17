import type { ConfigService } from './config'
import type { DatabaseManager } from './database'
import {
  formatLocalDateTime,
  formatNotificationDate,
  parseLocalDateTime,
  type ClientKey,
  type ClientSummary,
  type CreateNotificationDTO,
  type CreateOrderDTO,
  type DashboardMetrics,
  type FinancialCategoryReport,
  type FinancialReport,
  type InventoryFilters,
  type InventoryItem,
  type InventoryItemDTO,
  type InventorySummary,
  type LocationDTO,
  type LocationItem,
  type Order,
  type OrderFilters,
  type Payment,
  type PaymentFilters,
  type ServiceCatalogDTO,
  type ServiceCatalogItem,
  type UpdateInventoryItemDTO,
  type UpdateOrderDetailDTO,
  type UpdateOrderDTO,
  type UpdateServiceCatalogDTO,
  type WhatsAppNotification
} from '../../shared/domain'

type SQLRow = Record<string, unknown>

function cleanText(value: unknown, fallback = ''): string {
  if (value === undefined || value === null) return fallback
  return String(value).trim()
}

function textOrDefault(value: unknown, fallback: string): string {
  return cleanText(value) || fallback
}

function finiteMoney(value: unknown, field: string, fallback = 0): number {
  const selected = value === undefined || value === null || value === '' ? fallback : value
  if (typeof selected !== 'number' || !Number.isFinite(selected) || selected < 0) {
    throw new Error(`${field} debe ser un importe finito y no negativo.`)
  }
  return selected
}

function readMoney(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0
}

function readNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function stockValue(value: unknown, field: string, fallback = 0): number {
  const selected = value === undefined || value === null || value === '' ? fallback : value
  if (typeof selected !== 'number' || !Number.isFinite(selected)) {
    throw new Error(`${field} debe ser un número finito.`)
  }
  return Math.max(0, Math.trunc(selected))
}

function integerDelta(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error('El ajuste de stock debe ser un número finito.')
  }
  return Math.trunc(value)
}

function validFolio(value: unknown): number {
  const folio = typeof value === 'string' && value.trim() ? Number(value) : value
  if (typeof folio !== 'number' || !Number.isSafeInteger(folio) || folio <= 0) {
    throw new Error('El folio debe ser un entero positivo.')
  }
  return folio
}

function validId(value: unknown, label: string): number {
  const id = typeof value === 'string' && value.trim() ? Number(value) : value
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) {
    throw new Error(`${label} debe ser un entero positivo.`)
  }
  return id
}

function lastId(value: number | bigint): number {
  const id = Number(value)
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error('SQLite devolvió un identificador inválido.')
  return id
}

function mapOrder(row: SQLRow, now: Date = new Date()): Order {
  return {
    folio: readNumber(row.folio),
    cliente_nombre: cleanText(row.cliente_nombre),
    cliente_tel: cleanText(row.cliente_tel),
    categoria: cleanText(row.categoria, 'Celulares'),
    marca: cleanText(row.marca),
    modelo: cleanText(row.modelo),
    color: cleanText(row.color),
    imei: cleanText(row.imei),
    pin_pass: cleanText(row.pin_pass),
    patron: cleanText(row.patron, 'Sin patrón'),
    estado_fisico: cleanText(row.estado_fisico),
    falla: cleanText(row.falla),
    servicio_nombre: cleanText(row.servicio_nombre),
    ubicacion: cleanText(row.ubicacion, 'Sin asignar'),
    estatus: cleanText(row.estatus, 'Recibido'),
    costo_repuesto: readMoney(row.costo_repuesto),
    costo_total: readMoney(row.costo_total),
    anticipo: readMoney(row.anticipo),
    saldo: readMoney(row.saldo),
    metodo_pago: cleanText(row.metodo_pago, 'Efectivo'),
    notas_internas: cleanText(row.notas_internas),
    fecha_ingreso: cleanText(row.fecha_ingreso),
    fecha_actualizacion: cleanText(row.fecha_actualizacion),
    dias_espera: daysBetween(now, cleanText(row.fecha_ingreso))
  }
}

function mapPayment(row: SQLRow): Payment {
  return {
    id: readNumber(row.id),
    folio: readNumber(row.folio),
    monto: readMoney(row.monto),
    metodo_pago: cleanText(row.metodo_pago, 'Efectivo'),
    fecha: cleanText(row.fecha),
    ...(row.cliente_nombre !== undefined
      ? { cliente_nombre: cleanText(row.cliente_nombre) }
      : {}),
    ...(row.equipo !== undefined ? { equipo: cleanText(row.equipo) } : {})
  }
}

function mapService(row: SQLRow): ServiceCatalogItem {
  return {
    id: readNumber(row.id),
    categoria: cleanText(row.categoria, 'Celulares'),
    marca: cleanText(row.marca),
    modelo: cleanText(row.modelo),
    nombre: cleanText(row.nombre),
    precio: readMoney(row.precio),
    activo: readNumber(row.activo, 1) === 0 ? 0 : 1
  }
}

function mapLocation(row: SQLRow): LocationItem {
  return {
    id: readNumber(row.id),
    nombre: cleanText(row.nombre),
    tipo: cleanText(row.tipo, 'General'),
    descripcion: cleanText(row.descripcion),
    activo: readNumber(row.activo, 1) === 0 ? 0 : 1
  }
}

function mapInventory(row: SQLRow): InventoryItem {
  return {
    id: readNumber(row.id),
    codigo: cleanText(row.codigo),
    nombre: cleanText(row.nombre),
    categoria: cleanText(row.categoria, 'Refacciones'),
    marca_modelo: cleanText(row.marca_modelo),
    stock: Math.max(0, Math.trunc(readNumber(row.stock))),
    stock_minimo: Math.max(0, Math.trunc(readNumber(row.stock_minimo, 2))),
    costo_compra: readMoney(row.costo_compra),
    precio_venta: readMoney(row.precio_venta),
    ubicacion: cleanText(row.ubicacion),
    notas: cleanText(row.notas),
    fecha_actualizacion: cleanText(row.fecha_actualizacion)
  }
}

function mapNotification(row: SQLRow): WhatsAppNotification {
  return {
    id: readNumber(row.id),
    folio: Math.max(0, Math.trunc(readNumber(row.folio))),
    cliente_nombre: cleanText(row.cliente_nombre),
    telefono: cleanText(row.telefono),
    tipo: cleanText(row.tipo),
    mensaje: cleanText(row.mensaje),
    estado: cleanText(row.estado, 'Abierto en WA'),
    fecha: cleanText(row.fecha)
  }
}

function daysBetween(date: Date, earlier: string): number {
  const parsed = parseLocalDateTime(earlier.slice(0, 19))
  if (!parsed) return 0
  return Math.max(0, Math.floor((date.getTime() - parsed.getTime()) / 86_400_000))
}

function activeValue(value: boolean | number | undefined, fallback = 1): number {
  if (value === undefined) return fallback
  return value === true || value === 1 ? 1 : 0
}

function formatMoney(value: number): string {
  return value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    useGrouping: true
  })
}

export class WorkshopService {
  constructor(
    readonly db: DatabaseManager,
    readonly config: ConfigService
  ) {}

  private now(): Date {
    return new Date()
  }

  private nowString(): string {
    return formatLocalDateTime(this.now())
  }

  createOrder(data: CreateOrderDTO): number {
    if (!data || typeof data !== 'object') throw new Error('Los datos de la orden son obligatorios.')
    const now = this.nowString()
    const replacementCost = finiteMoney(data.costo_repuesto, 'El costo del repuesto')
    const totalCost = finiteMoney(data.costo_total, 'El costo total')
    const deposit = finiteMoney(data.anticipo, 'El anticipo')
    const balance = Math.max(0, totalCost - deposit)
    const paymentMethod = textOrDefault(data.metodo_pago, 'Efectivo')

    return this.db.transaction(() => {
      const result = this.db.run(
`INSERT INTO ordenes (
          cliente_nombre, cliente_tel, categoria, marca, modelo, color,
          imei, pin_pass, patron, estado_fisico, falla, servicio_nombre,
          ubicacion, estatus, costo_repuesto, costo_total, anticipo,
          saldo, metodo_pago, notas_internas, fecha_ingreso, fecha_actualizacion
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          cleanText(data.cliente_nombre),
          cleanText(data.cliente_tel),
          textOrDefault(data.categoria, 'Celulares'),
          cleanText(data.marca),
          cleanText(data.modelo),
          cleanText(data.color),
          cleanText(data.imei),
          cleanText(data.pin_pass),
          textOrDefault(data.patron, 'Sin patrón'),
          cleanText(data.estado_fisico),
          cleanText(data.falla),
          cleanText(data.servicio_nombre),
          textOrDefault(data.ubicacion, 'Sin asignar'),
          'Recibido',
          replacementCost,
          totalCost,
          deposit,
          balance,
          paymentMethod,
          cleanText(data.notas_internas),
          now,
          now
        ]
      )
      const folio = lastId(result.lastInsertRowid)
      if (deposit > 0) {
        this.db.run(
          'INSERT INTO pagos_orden (folio, monto, metodo_pago, fecha) VALUES (?, ?, ?, ?)',
          [folio, deposit, paymentMethod, now]
        )
      }
      return folio
    })
  }

  getOrder(folio: number): Order | null {
    const id = validFolio(folio)
    const row = this.db.get<SQLRow>('SELECT * FROM ordenes WHERE folio = ?', [id])
    if (!row) return null
    return mapOrder(row, this.now())
  }

  listOrders(filters: OrderFilters = {}): Order[] {
    const clauses = ['1=1']
    const params: unknown[] = []
    const status = cleanText(filters.estatus)
    const category = cleanText(filters.categoria)
    const search = cleanText(filters.busqueda)
    if (status && status !== 'Todos') {
      clauses.push('estatus = ?')
      params.push(status)
    }
    if (category && category !== 'Todas') {
      clauses.push('categoria = ?')
      params.push(category)
    }
    if (search) {
      const term = `%${search}%`
      clauses.push(`(
        CAST(folio AS TEXT) LIKE ? OR cliente_nombre LIKE ? OR cliente_tel LIKE ? 
        OR marca LIKE ? OR modelo LIKE ? OR falla LIKE ? OR ubicacion LIKE ? 
      )`)
      params.push(term, term, term, term, term, term, term)
    }
    return this.db
      .all<SQLRow>(`SELECT * FROM ordenes WHERE ${clauses.join(' AND ')} ORDER BY folio DESC`, params)
      .map((row) => mapOrder(row, this.now()))
  }

  listPayments(folio: number): Payment[] {
    const id = validFolio(folio)
    return this.db
      .all<SQLRow>('SELECT * FROM pagos_orden WHERE folio = ? ORDER BY id ASC', [id])
      .map(mapPayment)
  }

  listPaymentHistory(filters: PaymentFilters = {}): Payment[] {
    const clauses = ['1=1']
    const params: unknown[] = []
    const since = cleanText(filters.desde)
    const until = cleanText(filters.hasta)
    const method = cleanText(filters.metodo_pago)
    const search = cleanText(filters.busqueda)
    if (since) {
      clauses.push('substr(p.fecha, 1, 10) >= ?')
      params.push(since.slice(0, 10))
    }
    if (until) {
      clauses.push('substr(p.fecha, 1, 10) <= ?')
      params.push(until.slice(0, 10))
    }
    if (method && method !== 'Todos') {
      clauses.push('p.metodo_pago = ?')
      params.push(method)
    }
    if (search) {
      const term = `%${search}%`
      clauses.push(`(
        CAST(p.folio AS TEXT) LIKE ? OR COALESCE(o.cliente_nombre, '') LIKE ? 
        OR COALESCE(o.marca, '') LIKE ? OR COALESCE(o.modelo, '') LIKE ? 
        OR p.metodo_pago LIKE ? 
      )`)
      params.push(term, term, term, term, term)
    }
    return this.db
      .all<SQLRow>(
`SELECT p.*, o.cliente_nombre,
         TRIM(COALESCE(o.marca, '') || ' ' || COALESCE(o.modelo, '')) AS equipo
         FROM pagos_orden p LEFT JOIN ordenes o ON o.folio = p.folio
         WHERE ${clauses.join(' AND ')} ORDER BY p.id DESC`,
        params
      )
      .map(mapPayment)
  }

  registerPayment(folio: number, amount: number, paymentMethod = 'Efectivo'): Order | null {
    const id = validFolio(folio)
    const value = finiteMoney(amount, 'El abono')
    const method = textOrDefault(paymentMethod, 'Efectivo')
    return this.db.transaction(() => {
      const row = this.db.get<SQLRow>('SELECT * FROM ordenes WHERE folio = ?', [id])
      if (!row) return null
      const current = mapOrder(row)
      const now = this.nowString()
      const newDeposit = current.anticipo + value
      const newBalance = Math.max(0, current.costo_total - newDeposit)
      this.db.run(
        'INSERT INTO pagos_orden (folio, monto, metodo_pago, fecha) VALUES (?, ?, ?, ?)',
        [id, value, method, now]
      )
      this.db.run(
`UPDATE ordenes SET anticipo = ?, saldo = ?, metodo_pago = ?, fecha_actualizacion = ? 
         WHERE folio = ?`,
        [newDeposit, newBalance, method, now, id]
      )
      return this.getOrder(id)
    })
  }

  settleOrder(folio: number, paymentMethod = 'Efectivo'): Order | null {
    const order = this.getOrder(folio)
    if (!order || order.saldo <= 0) return order
    return this.registerPayment(folio, order.saldo, paymentMethod)
  }

  getOrderBalance(folio: number): number | null {
    return this.getOrder(folio)?.saldo ?? null
  }

  updateOrderDetail(folio: number, data: UpdateOrderDetailDTO): Order | null {
    const id = validFolio(folio)
    if (!data || typeof data !== 'object') throw new Error('Los datos de actualización son obligatorios.')
    return this.db.transaction(() => {
      const row = this.db.get<SQLRow>('SELECT * FROM ordenes WHERE folio = ?', [id])
      if (!row) return null
      const current = mapOrder(row)
      const now = this.nowString()
      let newDeposit = current.anticipo
      let newBalance = current.saldo
      const shouldSettle = data.liquidar_al_entregar ?? true
      const deliveryMethod = textOrDefault(data.metodo_pago_entrega, 'Efectivo')
      if (data.estatus === 'Entregado' && shouldSettle && newBalance > 0) {
        this.db.run(
          'INSERT INTO pagos_orden (folio, monto, metodo_pago, fecha) VALUES (?, ?, ?, ?)',
          [id, newBalance, deliveryMethod, now]
        )
        newDeposit = current.costo_total
        newBalance = 0
      }
      this.db.run(
`UPDATE ordenes SET estatus = ?, ubicacion = ?, notas_internas = ?,
         anticipo = ?, saldo = ?, fecha_actualizacion = ? WHERE folio = ?`,
        [
          cleanText(data.estatus),
          cleanText(data.ubicacion),
          cleanText(data.notas_internas),
          newDeposit,
          newBalance,
          now,
          id
        ]
      )
      return this.getOrder(id)
    })
  }

  updateOrder(folio: number, data: UpdateOrderDTO): boolean {
    const id = validFolio(folio)
    if (!data || typeof data !== 'object') throw new Error('Los datos de la orden son obligatorios.')
    return this.db.transaction(() => {
      const row = this.db.get<SQLRow>('SELECT * FROM ordenes WHERE folio = ?', [id])
      if (!row) return false
      const current = mapOrder(row)
      const replacementCost = finiteMoney(
        data.costo_repuesto ?? current.costo_repuesto,
        'El costo del repuesto'
      )
      const totalCost = finiteMoney(data.costo_total ?? current.costo_total, 'El costo total')
      const balance = Math.max(0, totalCost - current.anticipo)
      this.db.run(
`UPDATE ordenes SET cliente_nombre = ?, cliente_tel = ?, categoria = ?, marca = ?,
         modelo = ?, color = ?, imei = ?, pin_pass = ?, patron = ?, estado_fisico = ?,
         falla = ?, servicio_nombre = ?, ubicacion = ?, estatus = ?, costo_repuesto = ?,
         costo_total = ?, saldo = ?, notas_internas = ?, fecha_actualizacion = ? WHERE folio = ?`,
        [
          data.cliente_nombre === undefined ? current.cliente_nombre : cleanText(data.cliente_nombre),
          data.cliente_tel === undefined ? current.cliente_tel : cleanText(data.cliente_tel),
          data.categoria === undefined ? current.categoria : cleanText(data.categoria),
          data.marca === undefined ? current.marca : cleanText(data.marca),
          data.modelo === undefined ? current.modelo : cleanText(data.modelo),
          data.color === undefined ? current.color : cleanText(data.color),
          data.imei === undefined ? current.imei : cleanText(data.imei),
          data.pin_pass === undefined ? current.pin_pass : cleanText(data.pin_pass),
          data.patron === undefined ? current.patron : cleanText(data.patron),
          data.estado_fisico === undefined ? current.estado_fisico : cleanText(data.estado_fisico),
          data.falla === undefined ? current.falla : cleanText(data.falla),
          data.servicio_nombre === undefined ? current.servicio_nombre : cleanText(data.servicio_nombre),
          data.ubicacion === undefined ? current.ubicacion : cleanText(data.ubicacion),
          data.estatus === undefined ? current.estatus : cleanText(data.estatus),
          replacementCost,
          totalCost,
          balance,
          data.notas_internas === undefined ? current.notas_internas : cleanText(data.notas_internas),
          this.nowString(),
          id
        ]
      )
      return true
    })
  }

  deleteOrder(folio: number): boolean {
    const id = validFolio(folio)
    return this.db.transaction(() => {
      const exists = this.db.get('SELECT folio FROM ordenes WHERE folio = ?', [id])
      if (!exists) return false
      this.db.run('DELETE FROM pagos_orden WHERE folio = ?', [id])
      this.db.run('DELETE FROM notificaciones_wa WHERE folio = ?', [id])
      this.db.run('DELETE FROM ordenes WHERE folio = ?', [id])
      return true
    })
  }

  getNextFolio(): number {
    const sequence = this.db.get<{ seq: number }>(
      "SELECT seq FROM sqlite_sequence WHERE name = 'ordenes'"
    )
    if (sequence && Number.isSafeInteger(sequence.seq)) return sequence.seq + 1
    const maximum = this.db.get<{ folio: number | null }>('SELECT MAX(folio) AS folio FROM ordenes')
    return Math.max(0, maximum?.folio ?? 0) + 1
  }

  formatFolio(folio: number): string {
    return `#${String(validFolio(folio)).padStart(4, '0')}`
  }

  getDashboardMetrics(category = 'Todas'): DashboardMetrics {
    const orders = this.listOrders({ categoria: category })
    const closed = new Set(['Entregado', 'Cancelado'])
    const active = orders.filter((order) => !closed.has(order.estatus))
    const ready = orders.filter((order) => order.estatus === 'Listo para entregar')
    const now = this.now()
    return {
      activas: active.length,
      por_entregar: ready.length,
      guardados_7: active.filter((order) => daysBetween(now, order.fecha_ingreso) >= 7).length,
      anticipos_totales: orders.reduce((sum, order) => sum + order.anticipo, 0),
      saldos_pendientes: active.reduce((sum, order) => sum + order.saldo, 0),
      lista_por_entregar: ready.slice(0, 15),
      actividad_reciente: orders.slice(0, 15)
    }
  }

  listClients(search = ''): ClientSummary[] {
    const grouped = new Map<string, ClientSummary>()
    for (const order of this.listOrders()) {
      const name = order.cliente_nombre.trim()
      const phone = order.cliente_tel.trim()
      const key = `${name.toLowerCase()}|${phone}`
      let client = grouped.get(key)
      if (!client) {
        client = {
          id: grouped.size + 1,
          nombre: name,
          telefono: phone,
          total_ordenes: 0,
          total_facturado: 0,
          saldo_pendiente: 0
        }
        grouped.set(key, client)
      }
      client.total_ordenes += 1
      client.total_facturado += order.costo_total
      if (!['Entregado', 'Cancelado'].includes(order.estatus)) {
        client.saldo_pendiente += order.saldo
      }
    }
    const query = cleanText(search).toLowerCase()
    const clients = [...grouped.values()]
    return query
       ? clients.filter(
          (client) =>
            client.nombre.toLowerCase().includes(query) ||
            client.telefono.toLowerCase().includes(query)
        )
      : clients
  }

  listClientOrders(client: ClientKey): Order[] {
    const name = cleanText(client.nombre).toLowerCase()
    const phone = cleanText(client.telefono)
    return this.listOrders().filter(
      (order) =>
        order.cliente_nombre.trim().toLowerCase() === name && order.cliente_tel.trim() === phone
    )
  }

  listServices(onlyActive = false): ServiceCatalogItem[] {
    const where = onlyActive ? 'WHERE COALESCE(activo, 1) = 1' : ''
    return this.db
      .all<SQLRow>(`SELECT * FROM servicios_catalogo ${where} ORDER BY id DESC`)
      .map(mapService)
  }

  saveService(data: ServiceCatalogDTO): number {
    if (!data || typeof data !== 'object') throw new Error('Los datos del servicio son obligatorios.')
    if (!cleanText(data.nombre)) throw new Error('Escribe el nombre del servicio.')
    const price = finiteMoney(data.precio, 'El precio')
    const result = this.db.run(
`INSERT INTO servicios_catalogo (categoria, marca, modelo, nombre, precio, activo)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        textOrDefault(data.categoria, 'Celulares'),
        cleanText(data.marca),
        cleanText(data.modelo),
        cleanText(data.nombre),
        price,
        activeValue(data.activo)
      ]
    )
    return lastId(result.lastInsertRowid)
  }

  updateService(serviceId: number, data: UpdateServiceCatalogDTO): boolean {
    const id = validId(serviceId, 'El servicio')
    if (!data || typeof data !== 'object') throw new Error('Los datos del servicio son obligatorios.')
    if (!cleanText(data.nombre)) throw new Error('Escribe el nombre del servicio.')
    const current = this.db.get<SQLRow>('SELECT * FROM servicios_catalogo WHERE id = ?', [id])
    if (!current) return false
    const price = finiteMoney(data.precio, 'El precio')
    const active = activeValue(data.activo, readNumber(current.activo, 1) === 0 ? 0 : 1)
    this.db.run(
`UPDATE servicios_catalogo SET categoria = ?, marca = ?, modelo = ?, nombre = ?, precio = ?, activo = ? 
       WHERE id = ?`,
      [
        textOrDefault(data.categoria, 'Celulares'),
        cleanText(data.marca),
        cleanText(data.modelo),
        cleanText(data.nombre),
        price,
        active,
        id
      ]
    )
    return true
  }

  deleteService(serviceId: number): boolean {
    const id = validId(serviceId, 'El servicio')
    return this.db.run('DELETE FROM servicios_catalogo WHERE id = ?', [id]).changes > 0
  }

  listLocations(onlyActive = true): LocationItem[] {
    const where = onlyActive ? 'WHERE COALESCE(activo, 1) = 1' : ''
    return this.db.all<SQLRow>(`SELECT * FROM ubicaciones ${where} ORDER BY id ASC`).map(mapLocation)
  }

  saveLocation(name: string, type = 'General', description = ''): string | null {
    const cleanName = cleanText(name)
    if (!cleanName) return null
    const result = this.db.run(
      'INSERT OR IGNORE INTO ubicaciones (nombre, tipo, descripcion, activo) VALUES (?, ?, ?, 1)',
      [cleanName, textOrDefault(type, 'General'), cleanText(description)]
    )
    return result.changes > 0 ? cleanName : null
  }

  createLocation(data: LocationDTO): string | null {
    return this.saveLocation(data.nombre, data.tipo, data.descripcion)
  }

  updateLocation(
    locationId: number,
    name: string,
    type = 'General',
    description = ''
  ): boolean {
    const id = validId(locationId, 'La ubicación')
    const cleanName = cleanText(name)
    if (!cleanName) return false
    const exists = this.db.get('SELECT id FROM ubicaciones WHERE id = ?', [id])
    if (!exists) return false
    const duplicate = this.db.get('SELECT id FROM ubicaciones WHERE nombre = ? AND id != ?', [
      cleanName,
      id
    ])
    if (duplicate) return false
    this.db.run('UPDATE ubicaciones SET nombre = ?, tipo = ?, descripcion = ? WHERE id = ?', [
      cleanName,
      textOrDefault(type, 'General'),
      cleanText(description),
      id
    ])
    return true
  }

  deleteLocation(locationId: number): boolean {
    const id = validId(locationId, 'La ubicación')
    return this.db.run('DELETE FROM ubicaciones WHERE id = ?', [id]).changes > 0
  }

  listInventory(filters: InventoryFilters = {}): InventoryItem[] {
    const clauses = ['1=1']
    const params: unknown[] = []
    const category = cleanText(filters.categoria)
    const stockFilter = cleanText(filters.filtro_stock, 'Todos')
    const search = cleanText(filters.busqueda)
    if (category && category !== 'Todas') {
      clauses.push('categoria = ?')
      params.push(category)
    }
    if (stockFilter === 'Disponible') clauses.push('COALESCE(stock, 0) > 0')
    if (stockFilter === 'Stock bajo') {
      clauses.push('COALESCE(stock, 0) > 0 AND COALESCE(stock, 0) <= COALESCE(stock_minimo, 2)')
    }
    if (stockFilter === 'Agotado') clauses.push('COALESCE(stock, 0) <= 0')
    if (search) {
      const term = `%${search}%`
      clauses.push(
        '(codigo LIKE ? OR nombre LIKE ? OR categoria LIKE ? OR marca_modelo LIKE ? OR ubicacion LIKE ? OR notas LIKE )'
      )
      params.push(term, term, term, term, term, term)
    }
    return this.db
      .all<SQLRow>(
`SELECT * FROM inventario WHERE ${clauses.join(' AND ')}
         ORDER BY nombre COLLATE NOCASE ASC, id DESC`,
        params
      )
      .map(mapInventory)
  }

  getInventoryItem(productId: number): InventoryItem | null {
    const id = validId(productId, 'El producto')
    const row = this.db.get<SQLRow>('SELECT * FROM inventario WHERE id = ?', [id])
    return row ? mapInventory(row) : null
  }

  saveInventoryItem(data: InventoryItemDTO): number {
    if (!data || typeof data !== 'object') throw new Error('Los datos del producto son obligatorios.')
    const name = cleanText(data.nombre)
    if (!name) throw new Error('El nombre del producto es obligatorio.')
    const stock = stockValue(data.stock, 'El stock')
    const minimum = stockValue(data.stock_minimo, 'El stock mínimo', 2)
    const cost = finiteMoney(data.costo_compra, 'El costo de compra')
    const price = finiteMoney(data.precio_venta, 'El precio de venta')
    const result = this.db.run(
`INSERT INTO inventario (
        codigo, nombre, categoria, marca_modelo, stock, stock_minimo,
        costo_compra, precio_venta, ubicacion, notas, fecha_actualizacion
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        cleanText(data.codigo),
        name,
        textOrDefault(data.categoria, 'Refacciones'),
        cleanText(data.marca_modelo),
        stock,
        minimum,
        cost,
        price,
        cleanText(data.ubicacion),
        cleanText(data.notas),
        this.nowString()
      ]
    )
    return lastId(result.lastInsertRowid)
  }

  updateInventoryItem(productId: number, data: UpdateInventoryItemDTO): boolean {
    const id = validId(productId, 'El producto')
    if (!data || typeof data !== 'object') throw new Error('Los datos del producto son obligatorios.')
    const current = this.getInventoryItem(id)
    if (!current) return false
    const name = data.nombre === undefined ? current.nombre : cleanText(data.nombre)
    if (!name) return false
    const stock = stockValue(data.stock ?? current.stock, 'El stock')
    const minimum = stockValue(data.stock_minimo ?? current.stock_minimo, 'El stock mínimo')
    const cost = finiteMoney(data.costo_compra ?? current.costo_compra, 'El costo de compra')
    const price = finiteMoney(data.precio_venta ?? current.precio_venta, 'El precio de venta')
    this.db.run(
`UPDATE inventario SET codigo = ?, nombre = ?, categoria = ?, marca_modelo = ?,
       stock = ?, stock_minimo = ?, costo_compra = ?, precio_venta = ?, ubicacion = ?,
       notas = ?, fecha_actualizacion = ? WHERE id = ?`,
      [
        data.codigo === undefined ? current.codigo : cleanText(data.codigo),
        name,
        data.categoria === undefined
           ? current.categoria
          : textOrDefault(data.categoria, 'Refacciones'),
        data.marca_modelo === undefined ? current.marca_modelo : cleanText(data.marca_modelo),
        stock,
        minimum,
        cost,
        price,
        data.ubicacion === undefined ? current.ubicacion : cleanText(data.ubicacion),
        data.notas === undefined ? current.notas : cleanText(data.notas),
        this.nowString(),
        id
      ]
    )
    return true
  }

  adjustInventoryStock(productId: number, delta: number): InventoryItem | null {
    const id = validId(productId, 'El producto')
    const adjustment = integerDelta(delta)
    return this.db.transaction(() => {
      const current = this.getInventoryItem(id)
      if (!current) return null
      const newStock = Math.max(0, current.stock + adjustment)
      this.db.run('UPDATE inventario SET stock = ?, fecha_actualizacion = ? WHERE id = ?', [
        newStock,
        this.nowString(),
        id
      ])
      return this.getInventoryItem(id)
    })
  }

  deleteInventoryItem(productId: number): boolean {
    const id = validId(productId, 'El producto')
    return this.db.run('DELETE FROM inventario WHERE id = ?', [id]).changes > 0
  }

  getInventorySummary(): InventorySummary {
    const items = this.listInventory()
    let totalUnits = 0
    let lowStock = 0
    let exhausted = 0
    let costValue = 0
    let saleValue = 0
    for (const item of items) {
      totalUnits += item.stock
      if (item.stock <= 0) exhausted += 1
      else if (item.stock <= item.stock_minimo) lowStock += 1
      costValue += item.stock * item.costo_compra
      saleValue += item.stock * item.precio_venta
    }
    return {
      total_productos: items.length,
      total_unidades: totalUnits,
      stock_bajo: lowStock,
      agotados: exhausted,
      valor_costo: costValue,
      valor_venta: saleValue,
      ganancia_potencial: saleValue - costValue
    }
  }

  generateFinancialReport(): FinancialReport {
    const now = this.nowString()
    const today = now.slice(0, 10)
    const month = now.slice(0, 7)
    const payments = this.db.all<SQLRow>('SELECT * FROM pagos_orden').map(mapPayment)
    const orders = this.listOrders()
    const monthOrders = orders.filter((order) => order.fecha_ingreso.startsWith(month))
    const invoiced = monthOrders.reduce((sum, order) => sum + order.costo_total, 0)
    const replacements = monthOrders.reduce((sum, order) => sum + order.costo_repuesto, 0)
    const byCategory: Record<string, FinancialCategoryReport> = Object.create(null) as Record<
      string,
      FinancialCategoryReport
    >
    for (const order of orders) {
      const category = order.categoria || 'Otros'
      const current = byCategory[category] ?? {
        ordenes: 0,
        facturado: 0,
        costo_rep: 0,
        ganancia: 0
      }
      current.ordenes += 1
      current.facturado += order.costo_total
      current.costo_rep += order.costo_repuesto
      current.ganancia += order.costo_total - order.costo_repuesto
      byCategory[category] = current
    }
    return {
      ingresos_diarios: payments
        .filter((payment) => payment.fecha.startsWith(today))
        .reduce((sum, payment) => sum + payment.monto, 0),
      ingresos_mensuales: payments
        .filter((payment) => payment.fecha.startsWith(month))
        .reduce((sum, payment) => sum + payment.monto, 0),
      saldos_pendientes: orders
        .filter((order) => !['Entregado', 'Cancelado'].includes(order.estatus))
        .reduce((sum, order) => sum + order.saldo, 0),
      ganancia_neta_mes: invoiced - replacements,
      por_categoria: byCategory
    }
  }

  registerNotification(data: CreateNotificationDTO): number {
    if (!data || typeof data !== 'object') throw new Error('Los datos del aviso son obligatorios.')
    const folio = Number(data.folio)
    if (!Number.isSafeInteger(folio) || folio < 0) {
      throw new Error('El folio del aviso debe ser un entero no negativo.')
    }
    const result = this.db.run(
`INSERT INTO notificaciones_wa (folio, cliente_nombre, telefono, tipo, mensaje, fecha, estado)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        folio,
        cleanText(data.cliente_nombre),
        cleanText(data.telefono),
        cleanText(data.tipo),
        cleanText(data.mensaje),
        formatNotificationDate(this.now()),
        textOrDefault(data.estado, 'Abierto en WA')
      ]
    )
    return lastId(result.lastInsertRowid)
  }

  listNotifications(search = ''): WhatsAppNotification[] {
    const term = `%${cleanText(search)}%`
    return this.db
      .all<SQLRow>(
`SELECT * FROM notificaciones_wa
         WHERE CAST(folio AS TEXT) LIKE ? OR cliente_nombre LIKE ? OR telefono LIKE ? OR tipo LIKE ? OR mensaje LIKE ? 
         ORDER BY id DESC`,
        [term, term, term, term, term]
      )
      .map(mapNotification)
  }

  normalizePhone(phone: string, countryCode = '52'): string {
    const digits = cleanText(phone).replace(/\D/g, '')
    if (!digits) return ''
    const country = cleanText(countryCode, '52').replace(/\D/g, '') || '52'
    if (digits.length === 10) return `${country}${digits}`
    if (digits.length === 12 && digits.startsWith('521')) return `52${digits.slice(3)}`
    return digits
  }

  buildWhatsAppMessage(type: string, order: Order): string {
    const business = this.config.get<string>(
      'identidad',
      'nombre_establecimiento',
      'ABCell Tizimin'
    ) || 'ABCell Tizimin'
    const currency = this.config.get<string>('regional', 'simbolo_moneda', '$')
    const template =
      this.config.getWhatsAppTemplate(type) ||
      (type === 'recibido'
        ? 'Hola {cliente}, en {negocio} recibimos tu {equipo} (Folio {folio}) por: {falla}. Total: {total}, Anticipo: {anticipo}, Saldo: {saldo}.'
        : type === 'listo'
          ? 'Hola {cliente}, tu {equipo} (Folio {folio}) en {negocio} ya esta listo para entrega. Saldo pendiente: {saldo}.'
          : type === 'recordatorio'
            ? 'Hola {cliente}, te recordamos que tu {equipo} (Folio {folio}) esta listo en {negocio}. Saldo pendiente: {saldo}.'
            : 'Hola {cliente}, te escribimos de {negocio} respecto a tu {equipo} (Folio {folio}).')
    const replacements: Record<string, string> = {
      cliente: order.cliente_nombre || 'Cliente',
      negocio: business,
      equipo: `${order.marca} ${order.modelo}`.trim(),
      folio: this.formatFolio(order.folio),
      falla: order.falla,
      total: `${currency}${formatMoney(order.costo_total)}`,
      anticipo: `${currency}${formatMoney(order.anticipo)}`,
      saldo: `${currency}${formatMoney(order.saldo)}`
    }
    return template.replace(
      /\{(cliente|negocio|equipo|folio|falla|total|anticipo|saldo)\}/g,
      (token, key: string) => replacements[key] ?? token
    )
  }

  generateWhatsAppUrl(phone: string, message: string): string {
    const country = this.config.get<string>('whatsapp', 'codigo_pais', '52') || '52'
    const number = this.normalizePhone(phone, country)
    const text = encodeURIComponent(message || '')
    return number ? `https://wa.me/${number}?text=${text}` : `https://wa.me/?text=${text}`
  }

  registerOrderNotification(folio: number, type: string, status = 'Abierto en WA'): number | null {
    const order = this.getOrder(folio)
    if (!order) return null
    return this.registerNotification({
      folio: order.folio,
      cliente_nombre: order.cliente_nombre,
      telefono: order.cliente_tel,
      tipo: type,
      mensaje: this.buildWhatsAppMessage(type, order),
      estado: status
    })
  }
}
