import { CalendarDays, CircleDollarSign, ReceiptText, Search, TrendingUp, WalletCards } from 'lucide-react'
import { useState } from 'react'
import { useWorkspace } from '../context/WorkspaceContext'
import { useRemote } from '../hooks/useRemote'
import { METODOS_PAGO } from '../lib/constants'
import { folio, formatDate, localDateInput, money, monthStartInput } from '../lib/format'
import { Button } from '../components/ui/Button'
import { Field, inputClass, selectClass } from '../components/ui/Field'
import { EmptyState, ErrorState, LoadingState } from '../components/ui/Feedback'
import { Card, MetricCard, PageHeader, TableFrame } from '../components/ui/Page'

export function CashScreen() {
  const { refreshVersion, selectOrder, navigate } = useWorkspace()
  const [desde, setDesde] = useState(monthStartInput())
  const [hasta, setHasta] = useState(localDateInput())
  const [method, setMethod] = useState('Todos')
  const [search, setSearch] = useState('')
  const report = useRemote(() => window.api.finance.report(), [refreshVersion])
  const payments = useRemote(() => window.api.finance.payments({ desde, hasta, metodo_pago: method, busqueda: search }), [desde, hasta, method, search, refreshVersion])
  const filteredTotal = (payments.data ?? []).reduce((total, payment) => total + payment.monto, 0)

  return <div className="page cash-page">
    <PageHeader eyebrow="Finanzas" title="Caja y reportes" description="Consulta ingresos por pagos reales, saldos y margen estimado. No se generan cortes ni movimientos manuales no respaldados." />
    {report.loading && !report.data ? <LoadingState label="Calculando reporte financiero…" /> : null}{report.error ? <ErrorState message={report.error} onRetry={() => void report.reload()} /> : null}
    {report.data ? <div className="metrics-grid four">
      <MetricCard label="Ingresos del día" value={money(report.data.ingresos_diarios)} detail="Abonos y cobros registrados hoy" icon={CircleDollarSign} tone="success" />
      <MetricCard label="Ingresos del mes" value={money(report.data.ingresos_mensuales)} detail="Flujo de pagos del mes actual" icon={WalletCards} />
      <MetricCard label="Saldos por cobrar" value={money(report.data.saldos_pendientes)} detail="Pendiente en órdenes activas" icon={ReceiptText} tone="warning" />
      <MetricCard label="Margen estimado del mes" value={money(report.data.ganancia_neta_mes)} detail="Órdenes del mes menos costo de repuestos" icon={TrendingUp} />
    </div> : null}
    <Card title="Pagos registrados" description="Filtra el historial transaccional por fecha, método, folio, cliente o equipo." actions={<div className="filtered-total"><span>Total del filtro</span><strong>{money(filteredTotal)}</strong></div>}>
      <div className="filters-grid cash-filters">
        <Field id="cash-from" label="Desde"><input id="cash-from" type="date" className={inputClass} value={desde} max={hasta} onChange={(event) => setDesde(event.target.value)} /></Field>
        <Field id="cash-to" label="Hasta"><input id="cash-to" type="date" className={inputClass} value={hasta} min={desde} max={localDateInput()} onChange={(event) => setHasta(event.target.value)} /></Field>
        <Field id="cash-method" label="Método"><select id="cash-method" className={selectClass} value={method} onChange={(event) => setMethod(event.target.value)}><option>Todos</option>{METODOS_PAGO.map((item) => <option key={item}>{item}</option>)}</select></Field>
        <Field id="cash-search" label="Buscar"><div className="input-with-icon"><Search size={17} /><input id="cash-search" className={inputClass} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Folio, cliente o equipo" /></div></Field>
      </div>
      {payments.loading && !payments.data ? <LoadingState label="Consultando pagos…" /> : null}{payments.error ? <ErrorState message={payments.error} onRetry={() => void payments.reload()} /> : null}
      {!payments.loading && !payments.error && payments.data?.length === 0 ? <EmptyState title="No hay pagos en el período" description="Cambia las fechas o el método de pago para consultar otros resultados." /> : null}
      {payments.data?.length ? <TableFrame label="Historial de pagos" minWidth={850}><thead><tr><th>Fecha</th><th>Folio</th><th>Cliente</th><th>Equipo</th><th>Método</th><th>Monto</th><th><span className="sr-only">Abrir</span></th></tr></thead><tbody>{payments.data?.map((payment) => <tr key={payment.id}><td>{formatDate(payment.fecha, true)}</td><td><strong>{folio(payment.folio)}</strong></td><td>{payment.cliente_nombre || '—'}</td><td>{payment.equipo || '—'}</td><td>{payment.metodo_pago}</td><td><strong>{money(payment.monto)}</strong></td><td><Button onClick={() => { selectOrder(payment.folio); navigate('orders') }}>Abrir orden</Button></td></tr>)}</tbody></TableFrame> : null}
    </Card>
    <Card title="Reporte por categoría" description="Facturación y ganancia estimada según las órdenes y sus costos de repuesto registrados.">
      {report.data?.por_categoria.length ? <TableFrame label="Reporte financiero por categoría" minWidth={720}><thead><tr><th>Categoría</th><th>Órdenes</th><th>Facturado</th><th>Costo repuestos</th><th>Ganancia estimada</th></tr></thead><tbody>{report.data?.por_categoria.map((item) => <tr key={item.categoria}><td><strong>{item.categoria}</strong></td><td>{item.ordenes}</td><td>{money(item.facturado)}</td><td>{money(item.costo_rep)}</td><td className={item.ganancia >= 0 ? 'amount-paid' : 'amount-pending'}>{money(item.ganancia)}</td></tr>)}</tbody></TableFrame> : <EmptyState title="Sin datos por categoría" description="El reporte se completará cuando existan órdenes registradas." />}
    </Card>
    <div className="screen-footnote"><CalendarDays size={15} />El margen es una estimación contable del taller; no representa un corte de caja independiente.</div>
  </div>
}
