import { AlertTriangle, ArrowRight, CheckCircle2, ClipboardList, Clock3, Plus, WalletCards } from 'lucide-react'
import { useState } from 'react'
import { CATEGORIAS_EQUIPO } from '../lib/constants'
import { folio, formatDate, money } from '../lib/format'
import { useWorkspace } from '../context/WorkspaceContext'
import { useRemote } from '../hooks/useRemote'
import { Button } from '../components/ui/Button'
import { EmptyState, ErrorState, LoadingState } from '../components/ui/Feedback'
import { Card, MetricCard, PageHeader, TableFrame } from '../components/ui/Page'
import { Field, selectClass } from '../components/ui/Field'
import { StatusBadge } from '../components/ui/StatusBadge'

export function DashboardScreen() {
  const [category, setCategory] = useState('Todas')
  const { navigate, selectOrder, refreshVersion } = useWorkspace()
  const remote = useRemote(() => window.api.dashboard.metrics(category), [category, refreshVersion])
  const metrics = remote.data

  const openOrder = (value: number) => { selectOrder(value); navigate('orders') }

  return (
    <div className="page dashboard-page">
      <PageHeader eyebrow="Resumen operativo" title="Panel del taller" description="Órdenes, entregas y saldos calculados desde la base de datos local." actions={<Button variant="primary" icon={Plus} onClick={() => navigate('new-order')}>Nueva orden</Button>} />
      <Card className="filter-card"><Field id="dashboard-category" label="Categoría del resumen"><select id="dashboard-category" className={selectClass} value={category} onChange={(event) => setCategory(event.target.value)}><option>Todas</option>{CATEGORIAS_EQUIPO.map((item) => <option key={item}>{item}</option>)}</select></Field></Card>
      {remote.loading && !metrics ? <LoadingState label="Calculando métricas reales…" /> : null}
      {remote.error ? <ErrorState message={remote.error} onRetry={() => void remote.reload()} /> : null}
      {metrics ? <>
        <div className="metrics-grid five">
          <MetricCard label="Órdenes activas" value={metrics.activas} detail="Excluye entregadas y canceladas" icon={ClipboardList} />
          <MetricCard label="Listas para entregar" value={metrics.por_entregar} detail="Equipos con trabajo concluido" icon={CheckCircle2} tone="success" />
          <MetricCard label="7 días o más" value={metrics.guardados_7} detail="Activas que requieren seguimiento" icon={Clock3} tone="warning" />
          <MetricCard label="Anticipos acumulados" value={money(metrics.anticipos_totales)} detail="Pagos registrados en las órdenes" icon={WalletCards} />
          <MetricCard label="Saldos pendientes" value={money(metrics.saldos_pendientes)} detail="Únicamente órdenes activas" icon={AlertTriangle} tone="danger" />
        </div>
        <div className="dashboard-columns">
          <Card title="Próximas entregas" description="Órdenes marcadas como listas para entregar.">
            {metrics.lista_por_entregar.length ? <TableFrame label="Órdenes listas para entregar" minWidth={620}><thead><tr><th>Folio</th><th>Equipo</th><th>Cliente</th><th>Saldo</th><th>Ingreso</th><th><span className="sr-only">Abrir</span></th></tr></thead><tbody>{metrics.lista_por_entregar.map((order) => <tr key={order.folio}><td>{folio(order.folio)}</td><td><strong>{order.marca} {order.modelo}</strong><small>{order.falla}</small></td><td>{order.cliente_nombre}</td><td>{money(order.saldo)}</td><td>{formatDate(order.fecha_ingreso)}</td><td><Button icon={ArrowRight} onClick={() => openOrder(order.folio)}>Abrir</Button></td></tr>)}</tbody></TableFrame> : <EmptyState title="No hay entregas pendientes" description="Cuando una orden cambie a «Listo para entregar» aparecerá aquí." />}
          </Card>
          <Card title="Actividad reciente" description="Últimas órdenes registradas o actualizadas.">
            {metrics.actividad_reciente.length ? <div className="activity-list">{metrics.actividad_reciente.slice(0, 8).map((order) => <button type="button" key={order.folio} onClick={() => openOrder(order.folio)}><span className="activity-folio">{folio(order.folio)}</span><span><strong>{order.marca} {order.modelo}</strong><small>{order.cliente_nombre}</small></span><StatusBadge status={order.estatus} /></button>)}</div> : <EmptyState title="Sin actividad" description="Las nuevas órdenes aparecerán en esta sección." />}
          </Card>
        </div>
      </> : null}
    </div>
  )
}
