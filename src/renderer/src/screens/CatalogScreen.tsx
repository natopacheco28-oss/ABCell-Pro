import { Edit3, MapPin, Plus, Trash2, Wrench } from 'lucide-react'
import { useState } from 'react'
import { errorMessage, type ServicioCatalogo, type Ubicacion } from '@shared/api'
import { useWorkspace } from '../context/WorkspaceContext'
import { useRemote } from '../hooks/useRemote'
import { money } from '../lib/format'
import { LocationDialog, ServiceDialog } from '../components/catalog/CatalogDialogs'
import { Button, IconButton } from '../components/ui/Button'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { EmptyState, ErrorState, LoadingState } from '../components/ui/Feedback'
import { Card, PageHeader, TableFrame, Tabs } from '../components/ui/Page'

type DeleteTarget = { kind: 'service'; value: ServicioCatalogo } | { kind: 'location'; value: Ubicacion }

export function CatalogScreen() {
  const [tab, setTab] = useState('services')
  const [serviceDialog, setServiceDialog] = useState<ServicioCatalogo | null | 'new'>(null)
  const [locationDialog, setLocationDialog] = useState<Ubicacion | null | 'new'>(null)
  const [deleting, setDeleting] = useState<DeleteTarget | null>(null)
  const [busy, setBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const { refreshVersion, refreshAll, notify, hasMasterCode } = useWorkspace()
  const services = useRemote(() => window.api.services.list(false), [refreshVersion])
  const locations = useRemote(() => window.api.locations.list(false), [refreshVersion])
  const reload = async () => { await Promise.all([services.reload(), locations.reload()]); refreshAll() }

  return <div className="page catalog-page">
    <PageHeader eyebrow="Configuración operativa" title="Catálogo y ubicaciones" description="Administra servicios rápidos, precios y los espacios físicos de resguardo." actions={<Button variant="primary" icon={Plus} onClick={() => tab === 'services' ? setServiceDialog('new') : setLocationDialog('new')}>{tab === 'services' ? 'Agregar servicio' : 'Agregar ubicación'}</Button>} />
    <Tabs label="Catálogo y ubicaciones" value={tab} onChange={setTab} items={[{ id: 'services', label: 'Servicios' }, { id: 'locations', label: 'Ubicaciones' }]} />
    {tab === 'services' ? <Card title="Catálogo de servicios" description="Los servicios inactivos se conservan, pero no aparecen como opción rápida." className="table-card">
      {services.loading && !services.data ? <LoadingState label="Consultando servicios…" /> : null}{services.error ? <ErrorState message={services.error} onRetry={() => void services.reload()} /> : null}
      {!services.loading && !services.error && services.data?.length === 0 ? <EmptyState title="El catálogo está vacío" description="Agrega un servicio para agilizar la recepción de órdenes." action={<Button icon={Plus} onClick={() => setServiceDialog('new')}>Agregar servicio</Button>} /> : null}
      {services.data?.length ? <TableFrame label="Servicios del catálogo" minWidth={850}><thead><tr><th>ID</th><th>Categoría</th><th>Marca / Modelo</th><th>Servicio</th><th>Precio</th><th>Disponibilidad</th><th>Acciones</th></tr></thead><tbody>{services.data?.map((service) => <tr key={service.id}><td>{service.id}</td><td>{service.categoria}</td><td>{[service.marca, service.modelo].filter(Boolean).join(' · ') || 'General'}</td><td><strong>{service.nombre}</strong></td><td>{money(service.precio)}</td><td><span className={service.activo ? 'badge badge-success' : 'badge badge-neutral'}>{service.activo ? 'Activo' : 'Inactivo'}</span></td><td><div className="row-actions"><IconButton icon={Edit3} label={`Editar ${service.nombre}`} onClick={() => setServiceDialog(service)} /><IconButton icon={Trash2} variant="danger" label={`Eliminar ${service.nombre}`} onClick={() => setDeleting({ kind: 'service', value: service })} /></div></td></tr>)}</tbody></TableFrame> : null}
    </Card> : <Card title="Ubicaciones del taller" description="Las ubicaciones activas se ofrecen al recibir y actualizar órdenes." className="table-card">
      {locations.loading && !locations.data ? <LoadingState label="Consultando ubicaciones…" /> : null}{locations.error ? <ErrorState message={locations.error} onRetry={() => void locations.reload()} /> : null}
      {!locations.loading && !locations.error && locations.data?.length === 0 ? <EmptyState title="No hay ubicaciones" description="Crea una ubicación para organizar los equipos." action={<Button icon={Plus} onClick={() => setLocationDialog('new')}>Agregar ubicación</Button>} /> : null}
      {locations.data?.length ? <TableFrame label="Ubicaciones del taller" minWidth={750}><thead><tr><th>ID</th><th>Nombre</th><th>Tipo</th><th>Descripción</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>{locations.data?.map((location) => <tr key={location.id}><td>{location.id}</td><td><strong><MapPin size={14} />{location.nombre}</strong></td><td>{location.tipo}</td><td>{location.descripcion || '—'}</td><td><span className={location.activo ? 'badge badge-success' : 'badge badge-neutral'}>{location.activo ? 'Activa' : 'Inactiva'}</span></td><td><div className="row-actions"><IconButton icon={Edit3} label={`Editar ${location.nombre}`} onClick={() => setLocationDialog(location)} /><IconButton icon={Trash2} variant="danger" label={`Eliminar ${location.nombre}`} onClick={() => setDeleting({ kind: 'location', value: location })} /></div></td></tr>)}</tbody></TableFrame> : null}
    </Card>}
    {serviceDialog !== null ? <ServiceDialog service={serviceDialog === 'new' ? null : serviceDialog} onClose={() => setServiceDialog(null)} onSaved={() => { setServiceDialog(null); notify('Servicio guardado correctamente.'); void reload() }} /> : null}
    {locationDialog !== null ? <LocationDialog location={locationDialog === 'new' ? null : locationDialog} onClose={() => setLocationDialog(null)} onSaved={() => { setLocationDialog(null); notify('Ubicación guardada correctamente.'); void reload() }} /> : null}
    <ConfirmDialog open={deleting !== null} title={deleting?.kind === 'service' ? 'Eliminar servicio del catálogo' : 'Eliminar ubicación'} description={deleting ? `Se eliminará «${deleting.value.nombre}». Las órdenes ya registradas conservarán sus datos históricos.` : ''} confirmLabel="Eliminar" danger requireCode={hasMasterCode} loading={busy} error={deleteError} onClose={() => { setDeleting(null); setDeleteError('') }} onConfirm={(code) => {
      if (!deleting) return
      setBusy(true); setDeleteError('')
      const request = deleting.kind === 'service' ? window.api.services.remove(deleting.value.id, code) : window.api.locations.remove(deleting.value.id, code)
      void request.then((result) => { if (!result.ok) throw new Error(result.message); notify(result.message); setDeleting(null); return reload() }).catch((error: unknown) => setDeleteError(errorMessage(error))).finally(() => setBusy(false))
    }} />
    <div className="screen-footnote"><Wrench size={15} />Los cambios de catálogo y ubicaciones se reflejan en los formularios al volver a consultarlos.</div>
  </div>
}
