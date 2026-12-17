import { Filter, Plus, RefreshCw, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useWorkspace } from '../context/WorkspaceContext'
import { useRemote } from '../hooks/useRemote'
import { CATEGORIAS_EQUIPO, ESTATUS_ORDEN, ETAPAS } from '../lib/constants'
import { folio, money } from '../lib/format'
import { Button } from '../components/ui/Button'
import { Field, inputClass, selectClass } from '../components/ui/Field'
import { EmptyState, ErrorState, LoadingState } from '../components/ui/Feedback'
import { Card, PageHeader, TableFrame, Tabs } from '../components/ui/Page'
import { StatusBadge } from '../components/ui/StatusBadge'

export function OrdersScreen() {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('Todos')
  const [category, setCategory] = useState('Todas')
  const [stage, setStage] = useState('Todas')
  const { selectedFolio, selectOrder, navigate, refreshVersion } = useWorkspace()
  const remote = useRemote(() => window.api.orders.list({ busqueda: search, estatus: status, categoria: category }), [search, status, category, refreshVersion])
  const orders = useMemo(() => {
    const selectedStage = ETAPAS.find((item) => item.id === stage) ?? ETAPAS[0]
    if (!selectedStage || selectedStage.statuses.length === 0) return remote.data ?? []
    return (remote.data ?? []).filter((order) => (selectedStage.statuses as readonly string[]).includes(order.estatus))
  }, [remote.data, stage])

  const clear = () => { setSearch(''); setStatus('Todos'); setCategory('Todas'); setStage('Todas') }

  return (
    <div className="page orders-page">
      <PageHeader eyebrow="Gestión de servicio" title="Órdenes de trabajo" description="Busca, filtra y selecciona una orden para operar desde el inspector lateral." actions={<><Button icon={RefreshCw} onClick={() => void remote.reload()}>Actualizar</Button><Button variant="primary" icon={Plus} onClick={() => navigate('new-order')}>Nueva orden</Button></>} />
      <Tabs label="Etapas del taller" value={stage} onChange={setStage} items={ETAPAS.map((item) => ({ id: item.id, label: item.label }))} />
      <Card className="filter-card"><div className="filters-grid orders-filters">
        <Field id="orders-search" label="Buscar órdenes"><div className="input-with-icon"><Search size={17} aria-hidden="true" /><input id="orders-search" className={inputClass} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Folio, cliente, teléfono, equipo, falla o ubicación" /></div></Field>
        <Field id="orders-status" label="Estado"><select id="orders-status" className={selectClass} value={status} onChange={(event) => setStatus(event.target.value)}><option>Todos</option>{ESTATUS_ORDEN.map((item) => <option key={item}>{item}</option>)}</select></Field>
        <Field id="orders-category" label="Categoría"><select id="orders-category" className={selectClass} value={category} onChange={(event) => setCategory(event.target.value)}><option>Todas</option>{CATEGORIAS_EQUIPO.map((item) => <option key={item}>{item}</option>)}</select></Field>
        <Button icon={Filter} onClick={clear}>Limpiar filtros</Button>
      </div><p className="result-count" aria-live="polite">{orders.length} {orders.length === 1 ? 'orden encontrada' : 'órdenes encontradas'}</p></Card>
      <Card className="table-card">
        {remote.loading && !remote.data ? <LoadingState label="Consultando órdenes…" /> : null}
        {remote.error ? <ErrorState message={remote.error} onRetry={() => void remote.reload()} /> : null}
        {!remote.loading && !remote.error && orders.length === 0 ? <EmptyState title="No hay órdenes con estos filtros" description="Cambia la búsqueda o registra una nueva orden de trabajo." action={<Button variant="primary" icon={Plus} onClick={() => navigate('new-order')}>Registrar orden</Button>} /> : null}
        {orders.length ? <TableFrame label="Listado de órdenes" minWidth={930}><thead><tr><th>Folio</th><th>Estado</th><th>Equipo / Modelo</th><th>Cliente</th><th>Ubicación</th><th>Falla</th><th>Total</th><th>Saldo</th></tr></thead><tbody>{orders.map((order) => <tr key={order.folio} className={selectedFolio === order.folio ? 'selected-row' : 'selectable-row'} tabIndex={0} aria-selected={selectedFolio === order.folio} onClick={() => selectOrder(order.folio)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectOrder(order.folio) } }}><td><strong>{folio(order.folio)}</strong></td><td><StatusBadge status={order.estatus} /></td><td><strong>{order.marca} {order.modelo}</strong><small>{order.categoria}</small></td><td>{order.cliente_nombre}<small>{order.cliente_tel}</small></td><td>{order.ubicacion}</td><td className="wrap-cell">{order.falla}</td><td>{money(order.costo_total)}</td><td className={order.saldo > 0 ? 'amount-pending' : 'amount-paid'}>{money(order.saldo)}</td></tr>)}</tbody></TableFrame> : null}
      </Card>
    </div>
  )
}
