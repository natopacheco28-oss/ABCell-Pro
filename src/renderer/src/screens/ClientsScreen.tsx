import { ArrowRight, Search, UserRound } from 'lucide-react'
import { useState } from 'react'
import type { ClienteResumen } from '@shared/api'
import { useWorkspace } from '../context/WorkspaceContext'
import { useRemote } from '../hooks/useRemote'
import { folio, formatDate, money } from '../lib/format'
import { Button } from '../components/ui/Button'
import { Field, inputClass } from '../components/ui/Field'
import { EmptyState, ErrorState, LoadingState } from '../components/ui/Feedback'
import { Card, PageHeader, TableFrame } from '../components/ui/Page'
import { StatusBadge } from '../components/ui/StatusBadge'

export function ClientsScreen() {
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<ClienteResumen | null>(null)
  const { refreshVersion, selectOrder, navigate } = useWorkspace()
  const clients = useRemote(() => window.api.clients.list(search), [search, refreshVersion])
  const orders = useRemote(() => selected ? window.api.clients.orders({ nombre: selected.nombre, telefono: selected.telefono }) : Promise.resolve([]), [selected, refreshVersion])

  return <div className="page clients-page">
    <PageHeader eyebrow="Historial de contactos" title="Clientes" description="Directorio derivado de las órdenes reales; no crea perfiles duplicados ni información independiente." />
    <Card className="filter-card"><Field id="clients-search" label="Buscar clientes"><div className="input-with-icon"><Search size={17} /><input id="clients-search" className={inputClass} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nombre o teléfono" /></div></Field></Card>
    <div className="clients-layout">
      <Card title="Directorio" description={`${clients.data?.length ?? 0} clientes encontrados`} className="table-card">
        {clients.loading && !clients.data ? <LoadingState label="Consultando clientes…" /> : null}{clients.error ? <ErrorState message={clients.error} onRetry={() => void clients.reload()} /> : null}
        {!clients.loading && !clients.error && clients.data?.length === 0 ? <EmptyState title="No hay clientes coincidentes" description="Los clientes se agregan automáticamente al registrar órdenes de trabajo." /> : null}
        {clients.data?.length ? <TableFrame label="Clientes derivados de órdenes" minWidth={700}><thead><tr><th>Cliente</th><th>Teléfono</th><th>Órdenes</th><th>Facturado</th><th>Saldo activo</th><th><span className="sr-only">Historial</span></th></tr></thead><tbody>{clients.data?.map((client) => <tr key={client.id} className={selected?.id === client.id ? 'selected-row' : ''}><td><strong>{client.nombre}</strong></td><td>{client.telefono}</td><td>{client.total_ordenes}</td><td>{money(client.total_facturado)}</td><td>{money(client.saldo_pendiente)}</td><td><Button icon={ArrowRight} onClick={() => setSelected(client)}>Ver historial</Button></td></tr>)}</tbody></TableFrame> : null}
      </Card>
      <Card title={selected ? `Historial · ${selected.nombre}` : 'Detalle del cliente'} description={selected ? `${selected.telefono} · ${selected.total_ordenes} órdenes registradas` : 'Selecciona un cliente para consultar sus equipos.'}>
        {!selected ? <EmptyState title="Selecciona un cliente" description="Aquí se mostrará el historial completo asociado al mismo nombre y teléfono." /> : null}
        {selected && orders.loading ? <LoadingState label="Consultando historial…" /> : null}{orders.error ? <ErrorState message={orders.error} onRetry={() => void orders.reload()} /> : null}
        {selected && orders.data?.length === 0 && !orders.loading ? <EmptyState title="Sin órdenes asociadas" description="No se encontraron órdenes para este cliente." /> : null}
        {selected && orders.data?.length ? <div className="client-order-list">{orders.data?.map((order) => <article key={order.folio}><div><span>{folio(order.folio)} · {formatDate(order.fecha_ingreso)}</span><h3>{order.marca} {order.modelo}</h3><p>{order.falla}</p></div><div><StatusBadge status={order.estatus} /><strong>{money(order.costo_total)}</strong><Button icon={ArrowRight} onClick={() => { selectOrder(order.folio); navigate('orders') }}>Abrir orden</Button></div></article>)}</div> : null}
      </Card>
    </div>
    <div className="screen-footnote"><UserRound size={15} />Para corregir nombre o teléfono, edita la orden correspondiente desde su inspector.</div>
  </div>
}
