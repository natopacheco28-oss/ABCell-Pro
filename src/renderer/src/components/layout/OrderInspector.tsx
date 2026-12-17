import { CalendarDays, Edit3, FileText, History, MapPin, MessageCircle, Plus, Printer, Save, Trash2, User, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { errorMessage, type Orden, type OrderStatus } from '@shared/api'
import { useWorkspace } from '../../context/WorkspaceContext'
import { folio, formatDate, money, numericValue } from '../../lib/format'
import { ESTATUS_ORDEN, METODOS_PAGO } from '../../lib/constants'
import { useRemote } from '../../hooks/useRemote'
import { OrderForm } from '../orders/OrderForm'
import { TicketDialog } from '../orders/TicketDialog'
import { Button, IconButton } from '../ui/Button'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { EmptyState, ErrorState, InlineError, LoadingState } from '../ui/Feedback'
import { Field, inputClass, selectClass } from '../ui/Field'
import { StatusBadge } from '../ui/StatusBadge'

export function OrderInspector({ onClose }: { onClose: (() => void) | null }) {
  const { selectedFolio, selectOrder, refreshVersion, refreshAll, notify, hasMasterCode } = useWorkspace()
  const remote = useRemote(
    () => selectedFolio === null ?
       Promise.resolve(null)
      : Promise.all([
          window.api.orders.get(selectedFolio),
          window.api.payments.list(selectedFolio),
          window.api.locations.list(true)
        ]).then(([order, payments, locations]) => ({ order, payments, locations })),
    [selectedFolio, refreshVersion]
  )
  const [status, setStatus] = useState<OrderStatus>('Recibido')
  const [location, setLocation] = useState('Sin asignar')
  const [settle, setSettle] = useState(true)
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('Efectivo')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const [ticket, setTicket] = useState<'text' | 'image' | null>(null)
  const [deleting, setDeleting] = useState(false)
  const order = remote.data?.order ?? null

  useEffect(() => {
    if (!order) return
    setStatus(order.estatus)
    setLocation(order.ubicacion || 'Sin asignar')
    setAmount(order.saldo > 0 ? String(order.saldo) : '')
    setMethod(order.metodo_pago || 'Efectivo')
  }, [order])

  const reload = async () => { await remote.reload(); refreshAll() }
  const run = async (key: string, operation: () => Promise<void>) => {
    setBusy(key); setError('')
    try { await operation() } catch (reason) { setError(errorMessage(reason)) } finally { setBusy('') }
  }

  return (
    <aside className={`order-inspector ${selectedFolio !== null ? 'has-order' : ''}`} aria-label="Inspector de orden seleccionada">
      <div className="inspector-heading"><div><span className="eyebrow">Inspector</span><h2>{order ? folio(order.folio) : 'Orden seleccionada'}</h2></div>{onClose ? <IconButton icon={X} label="Cerrar inspector" onClick={onClose} /> : null}</div>
      {selectedFolio === null ? <EmptyState title="Ninguna orden seleccionada" description="Selecciona una fila en Órdenes, Panel o Clientes para consultar detalles y acciones rápidas." /> : null}
      {selectedFolio !== null && remote.loading && !remote.data ? <LoadingState label="Cargando orden…" /> : null}
      {remote.error ? <ErrorState message={remote.error} onRetry={() => void remote.reload()} /> : null}
      {selectedFolio !== null && remote.data && !order ? <EmptyState title="Orden no disponible" description="La orden pudo haberse eliminado. Actualiza la lista para continuar." action={<Button onClick={() => selectOrder(null)}>Limpiar selección</Button>} /> : null}
      {order ? <div className="inspector-content">
        <div className="inspector-order-title"><div><StatusBadge status={order.estatus} /><h3>{order.marca} {order.modelo}</h3><p><User size={14} aria-hidden="true" />{order.cliente_nombre} · {order.cliente_tel}</p></div><IconButton icon={Edit3} label="Editar todos los datos de la orden" onClick={() => setEditing(true)} /></div>
        <div className="inspector-amounts"><div><span>Total</span><strong>{money(order.costo_total)}</strong></div><div><span>Pagado</span><strong>{money(order.anticipo)}</strong></div><div><span>Saldo</span><strong>{money(order.saldo)}</strong></div></div>
        <dl className="detail-list">
          <div><dt>Falla</dt><dd>{order.falla}</dd></div>
          <div><dt><MapPin size={13} />Ubicación</dt><dd>{order.ubicacion}</dd></div>
          <div><dt><CalendarDays size={13} />Ingreso</dt><dd>{formatDate(order.fecha_ingreso, true)}</dd></div>
          <div><dt>Categoría / color</dt><dd>{order.categoria} · {order.color || 'Sin color indicado'}</dd></div>
          {order.imei ? <div><dt>IMEI / Serie</dt><dd>{order.imei}</dd></div> : null}
          {order.estado_fisico ? <div><dt>Estado físico</dt><dd>{order.estado_fisico}</dd></div> : null}
          {order.pin_pass || (order.patron && order.patron !== 'Sin patrón') ? <div><dt>Acceso</dt><dd>{order.pin_pass ? `PIN: ${order.pin_pass}` : ''}{order.pin_pass && order.patron !== 'Sin patrón' ? ' · ' : ''}{order.patron !== 'Sin patrón' ? `Patrón: ${order.patron}` : ''}</dd></div> : null}
          {order.notas_internas ? <div><dt>Notas internas</dt><dd>{order.notas_internas}</dd></div> : null}
        </dl>

        <section className="inspector-section"><h3>Estado y ubicación</h3><div className="form-grid">
          <Field id="inspector-status" label="Estado"><select id="inspector-status" className={selectClass} value={status} onChange={(event) => setStatus(event.target.value as OrderStatus)}>{ESTATUS_ORDEN.map((item) => <option key={item}>{item}</option>)}</select></Field>
          <Field id="inspector-location" label="Ubicación"><select id="inspector-location" className={selectClass} value={location} onChange={(event) => setLocation(event.target.value)}><option>Sin asignar</option>{remote.data?.locations.map((item) => <option key={item.id}>{item.nombre}</option>)}{!remote.data?.locations.some((item) => item.nombre === location) && location !== 'Sin asignar' ? <option>{location}</option> : null}</select></Field>
          {status === 'Entregado' && order.saldo > 0 ? <label className="check-field"><input type="checkbox" checked={settle} onChange={(event) => setSettle(event.target.checked)} /><span>Liquidar {money(order.saldo)} al marcar como entregado</span></label> : null}
          <Button icon={Save} loading={busy === 'status'} disabled={busy !== ''} onClick={() => void run('status', async () => {
            const updated = await window.api.orders.updateStatus({ folio: order.folio, estatus: status, ubicacion: location, liquidar_al_entregar: settle, metodo_pago_entrega: method })
            if (!updated) throw new Error('La orden ya no existe.')
            notify('Estado y ubicación actualizados.'); await reload()
          })}>Guardar estado / ubicación</Button>
        </div></section>

        <section className="inspector-section"><h3>Registrar abono</h3><div className="form-grid two-columns">
          <Field id="inspector-amount" label="Monto"><input id="inspector-amount" className={inputClass} type="number" min="0" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} /></Field>
          <Field id="inspector-method" label="Método"><select id="inspector-method" className={selectClass} value={method} onChange={(event) => setMethod(event.target.value)}>{METODOS_PAGO.map((item) => <option key={item}>{item}</option>)}{!METODOS_PAGO.includes(method as (typeof METODOS_PAGO)[number]) ? <option>{method}</option> : null}</select></Field>
        </div><Button variant="primary" icon={Plus} loading={busy === 'payment'} disabled={busy !== '' || order.saldo <= 0} onClick={() => void run('payment', async () => {
          const value = numericValue(amount)
          if (value <= 0) throw new Error('Ingresa un abono mayor que cero.')
          if (value > order.saldo) throw new Error('El abono no puede superar el saldo pendiente.')
          const updated = await window.api.payments.add({ folio: order.folio, monto: value, metodo_pago: method })
          if (!updated) throw new Error('La orden ya no existe.')
          notify('Abono registrado correctamente.'); setAmount(''); await reload()
        })}>Registrar abono</Button></section>

        <section className="inspector-section"><h3><History size={16} />Historial de pagos</h3>
          {remote.data?.payments.length ? <ul className="payment-history">{remote.data?.payments.map((payment) => <li key={payment.id}><div><strong>{money(payment.monto)}</strong><span>{payment.metodo_pago}</span></div><time>{formatDate(payment.fecha, true)}</time></li>)}</ul> : <p className="muted">No hay pagos registrados en esta orden.</p>}
        </section>

        <section className="inspector-section"><h3>Documentos</h3><div className="button-grid two">
          <Button icon={FileText} onClick={() => setTicket('text')}>Vista previa texto</Button>
          <Button icon={Printer} loading={busy === 'print'} disabled={busy !== ''} onClick={() => void run('print', async () => {
            const result = await window.api.tickets.print(order.folio)
            if (!result.ok) throw new Error(result.message)
            notify(result.message)
          })}>Imprimir</Button>
          <Button icon={MessageCircle} loading={busy === 'whatsapp'} disabled={busy !== ''} onClick={() => void run('whatsapp', async () => {
            const image = await window.api.tickets.png(order.folio)
            const result = await window.api.whatsapp.open(order.folio, order.estatus === 'Listo para entregar' ? 'listo' : 'recibido', image.path)
            if (!result.ok) throw new Error(result.message)
            notify(`${result.message}${result.data?.imageCopied ? ' La imagen está copiada: pégala con Ctrl+V en el chat.' : ''}`)
          })}>Enviar por WhatsApp</Button>
          <Button variant="danger" icon={Trash2} onClick={() => setDeleting(true)} disabled={busy !== ''}>Eliminar orden</Button>
        </div></section>
        <InlineError message={error} />
      </div> : null}

      {editing && order ? <div className="modal-backdrop order-edit-backdrop"><div className="modal modal-full" role="dialog" aria-modal="true" aria-label={`Editar ${folio(order.folio)}`}><header className="modal-header"><div><h2>Editar {folio(order.folio)}</h2><p>Actualiza cualquier dato general. Los pagos permanecen en su historial.</p></div><IconButton icon={X} label="Cerrar edición" onClick={() => setEditing(false)} /></header><div className="modal-body"><OrderForm order={order} draft={null} onCancel={() => setEditing(false)} onSaved={() => { setEditing(false); void remote.reload() }} /></div></div></div> : null}
      {ticket && order ? <TicketDialog order={order} initialTab={ticket} onClose={() => setTicket(null)} /> : null}
      <ConfirmDialog open={deleting} title={`Eliminar ${order ? folio(order.folio) : 'orden'}`} description="Se eliminarán la orden, todos sus pagos y avisos asociados. Esta acción no se puede deshacer." confirmLabel="Eliminar definitivamente" danger requireCode={hasMasterCode} loading={busy === 'delete'} error={error} onClose={() => { setDeleting(false); setError('') }} onConfirm={(code) => void run('delete', async () => {
        if (!order) return
        const result = await window.api.orders.remove(order.folio, code)
        if (!result.ok) throw new Error(result.message)
        notify(result.message); setDeleting(false); selectOrder(null); refreshAll()
      })} />
    </aside>
  )
}
