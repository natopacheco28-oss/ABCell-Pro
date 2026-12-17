import { AlertTriangle, Boxes, DollarSign, Edit3, Lock, LockOpen, Minus, PackagePlus, Plus, Search, Trash2, TrendingUp } from 'lucide-react'
import { useEffect, useState } from 'react'
import { errorMessage, type FiltrosInventario, type ProductoInventario } from '@shared/api'
import { useWorkspace } from '../context/WorkspaceContext'
import { useRemote } from '../hooks/useRemote'
import { CATEGORIAS_INVENTARIO } from '../lib/constants'
import { money } from '../lib/format'
import { ProductDialog } from '../components/inventory/ProductDialog'
import { Button, IconButton } from '../components/ui/Button'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { Field, inputClass, selectClass } from '../components/ui/Field'
import { EmptyState, ErrorState, InlineError, LoadingState } from '../components/ui/Feedback'
import { Card, MetricCard, PageHeader, TableFrame } from '../components/ui/Page'
import { StockBadge } from '../components/ui/StatusBadge'

export function InventoryScreen() {
  const { hasMasterCode, notify, refreshVersion, refreshAll } = useWorkspace()
  const [unlocked, setUnlocked] = useState(!hasMasterCode)
  const [unlocking, setUnlocking] = useState(false)
  const [filters, setFilters] = useState<FiltrosInventario>({ busqueda: '', categoria: 'Todas', filtro_stock: 'Todos' })
  const [dialog, setDialog] = useState<ProductoInventario | null | 'new'>(null)
  const [deleting, setDeleting] = useState<ProductoInventario | null>(null)
  const [busy, setBusy] = useState('')
  const [actionError, setActionError] = useState('')
  const list = useRemote(() => window.api.inventory.list(filters), [filters, refreshVersion])
  const summary = useRemote(() => window.api.inventory.summary(), [refreshVersion])
  const locked = hasMasterCode && !unlocked

  useEffect(() => { if (!hasMasterCode) setUnlocked(true); else setUnlocked(false) }, [hasMasterCode])

  const reload = async () => { await Promise.all([list.reload(), summary.reload()]); refreshAll() }
  const adjust = async (product: ProductoInventario, delta: number) => {
    setBusy(`stock-${product.id}`); setActionError('')
    try {
      const updated = await window.api.inventory.adjustStock(product.id, delta)
      if (!updated) throw new Error('El producto ya no existe.')
      notify(`Stock de «${product.nombre}»: ${updated.stock} unidades.`); await reload()
    } catch (error) { setActionError(errorMessage(error)) } finally { setBusy('') }
  }

  return (
    <div className="page inventory-page">
      <PageHeader eyebrow="Almacén" title="Inventario de productos y refacciones" description={hasMasterCode ? (locked ? 'La edición está protegida. Desbloquéala con el código maestro para modificar productos.' : 'Edición activa para esta sesión de trabajo.') : 'Edición libre: todavía no se ha configurado un código maestro.'} actions={<>{hasMasterCode ? <Button icon={locked ? Lock : LockOpen} onClick={() => locked ? setUnlocking(true) : setUnlocked(false)}>{locked ? 'Desbloquear edición' : 'Bloquear edición'}</Button> : null}<Button variant="primary" icon={PackagePlus} disabled={locked} onClick={() => setDialog('new')}>Agregar producto</Button></>} />
      {summary.loading && !summary.data ? <LoadingState label="Calculando inventario…" /> : null}
      {summary.error ? <ErrorState message={summary.error} onRetry={() => void summary.reload()} /> : null}
      {summary.data ? <div className="metrics-grid four">
        <MetricCard label="Productos registrados" value={summary.data.total_productos} detail={`${summary.data.total_unidades} unidades disponibles`} icon={Boxes} />
        <MetricCard label="Alertas de stock" value={summary.data.stock_bajo + summary.data.agotados} detail={`${summary.data.agotados} agotados · ${summary.data.stock_bajo} con stock bajo`} icon={AlertTriangle} tone="warning" />
        <MetricCard label="Valor en costo" value={money(summary.data.valor_costo)} detail="Inversión actual en almacén" icon={DollarSign} />
        <MetricCard label="Valor en venta" value={money(summary.data.valor_venta)} detail={`Ganancia potencial: ${money(summary.data.ganancia_potencial)}`} icon={TrendingUp} tone="success" />
      </div> : null}
      <Card className="filter-card"><div className="filters-grid inventory-filters">
        <Field id="inventory-search" label="Buscar productos"><div className="input-with-icon"><Search size={17} /><input id="inventory-search" className={inputClass} value={filters.busqueda} onChange={(event) => setFilters((current) => ({ ...current, busqueda: event.target.value }))} placeholder="Código, producto, compatibilidad, ubicación o notas" /></div></Field>
        <Field id="inventory-category" label="Categoría"><select id="inventory-category" className={selectClass} value={filters.categoria} onChange={(event) => setFilters((current) => ({ ...current, categoria: event.target.value }))}><option>Todas</option>{CATEGORIAS_INVENTARIO.map((item) => <option key={item}>{item}</option>)}</select></Field>
        <Field id="inventory-stock" label="Existencia"><select id="inventory-stock" className={selectClass} value={filters.filtro_stock} onChange={(event) => setFilters((current) => ({ ...current, filtro_stock: event.target.value as FiltrosInventario['filtro_stock'] }))}><option>Todos</option><option>Disponible</option><option>Stock bajo</option><option>Agotado</option></select></Field>
      </div></Card>
      <Card className="table-card">
        <InlineError message={actionError} />
        {list.loading && !list.data ? <LoadingState label="Consultando productos…" /> : null}
        {list.error ? <ErrorState message={list.error} onRetry={() => void list.reload()} /> : null}
        {!list.loading && !list.error && list.data?.length === 0 ? <EmptyState title="No hay productos con estos filtros" description="Agrega un producto o cambia los criterios de búsqueda." action={<Button icon={PackagePlus} disabled={locked} onClick={() => setDialog('new')}>Agregar producto</Button>} /> : null}
        {list.data?.length ? <TableFrame label="Productos del inventario" minWidth={1100}><thead><tr><th>ID</th><th>Código</th><th>Producto</th><th>Categoría</th><th>Marca / Ubicación</th><th>Stock</th><th>Costo</th><th>Venta</th><th>Acciones</th></tr></thead><tbody>{list.data?.map((product) => <tr key={product.id}><td>{product.id}</td><td>{product.codigo || '—'}</td><td><strong>{product.nombre}</strong>{product.notas ? <small>{product.notas}</small> : null}</td><td>{product.categoria}</td><td>{product.marca_modelo || '—'}<small>{product.ubicacion || 'Sin ubicación'}</small></td><td><StockBadge stock={product.stock} minimum={product.stock_minimo} /></td><td>{money(product.costo_compra)}</td><td>{money(product.precio_venta)}</td><td><div className="row-actions"><IconButton icon={Minus} label={`Restar una unidad a ${product.nombre}`} disabled={locked || busy !== '' || product.stock <= 0} loading={busy === `stock-${product.id}`} onClick={() => void adjust(product, -1)} /><IconButton icon={Plus} label={`Sumar una unidad a ${product.nombre}`} disabled={locked || busy !== ''} onClick={() => void adjust(product, 1)} /><IconButton icon={Edit3} label={`Editar ${product.nombre}`} disabled={locked || busy !== ''} onClick={() => setDialog(product)} /><IconButton icon={Trash2} variant="danger" label={`Eliminar ${product.nombre}`} disabled={locked || busy !== ''} onClick={() => setDeleting(product)} /></div></td></tr>)}</tbody></TableFrame> : null}
      </Card>
      {dialog !== null ? <ProductDialog product={dialog === 'new' ? null : dialog} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); notify('Producto guardado correctamente.'); void reload() }} /> : null}
      <ConfirmDialog open={unlocking} title="Desbloquear edición de inventario" description="El código se solicita una vez; podrás modificar productos hasta volver a bloquear el inventario o cerrar sesión." confirmLabel="Desbloquear" requireCode loading={busy === 'unlock'} error={actionError} onClose={() => { setUnlocking(false); setActionError('') }} onConfirm={(code) => {
        setBusy('unlock'); setActionError('')
        void window.api.security.verifyMasterCode(code).then((valid) => {
          if (!valid) throw new Error('El código maestro no es correcto.')
          setUnlocked(true); setUnlocking(false); notify('Edición de inventario desbloqueada.')
        }).catch((error: unknown) => setActionError(errorMessage(error))).finally(() => setBusy(''))
      }} />
      <ConfirmDialog open={deleting !== null} title="Eliminar producto" description={deleting ? `Se eliminará «${deleting.nombre}» del inventario. Las órdenes existentes no se modificarán.` : ''} confirmLabel="Eliminar producto" danger loading={busy === 'delete'} error={actionError} onClose={() => { setDeleting(null); setActionError('') }} onConfirm={() => {
        if (!deleting) return
        setBusy('delete'); setActionError('')
        void window.api.inventory.remove(deleting.id).then((result) => {
          if (!result.ok) throw new Error(result.message)
          notify(result.message); setDeleting(null); return reload()
        }).catch((error: unknown) => setActionError(errorMessage(error))).finally(() => setBusy(''))
      }} />
    </div>
  )
}
