import { Save } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { errorMessage, type ProductoInventario, type ProductoInventarioInput } from '@shared/api'
import { CATEGORIAS_INVENTARIO } from '../../lib/constants'
import { money, numericValue } from '../../lib/format'
import { useRemote } from '../../hooks/useRemote'
import { Button } from '../ui/Button'
import { Field, inputClass, selectClass, textareaClass } from '../ui/Field'
import { InlineError } from '../ui/Feedback'
import { Modal } from '../ui/Modal'

interface ProductDialogProps {
  product: ProductoInventario | null
  onClose: () => void
  onSaved: () => void
}

export function ProductDialog({ product, onClose, onSaved }: ProductDialogProps) {
  const [form, setForm] = useState<ProductoInventarioInput>(() => ({
    codigo: product?.codigo ?? '', nombre: product?.nombre ?? '', categoria: product?.categoria ?? 'Refacciones',
    marca_modelo: product?.marca_modelo ?? '', stock: product?.stock ?? 0, stock_minimo: product?.stock_minimo ?? 2,
    costo_compra: product?.costo_compra ?? 0, precio_venta: product?.precio_venta ?? 0,
    ubicacion: product?.ubicacion ?? '', notas: product?.notas ?? ''
  }))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const locations = useRemote(() => window.api.locations.list(true), [])
  const set = <K extends keyof ProductoInventarioInput>(key: K, value: ProductoInventarioInput[K]) => setForm((current) => ({ ...current, [key]: value }))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!form.nombre.trim()) { setError('Escribe el nombre del producto o refacción.'); return }
    if (![form.stock, form.stock_minimo, form.costo_compra, form.precio_venta].every((value) => Number.isFinite(value) && value >= 0)) { setError('Stock e importes deben ser valores válidos iguales o mayores que cero.'); return }
    setSaving(true); setError('')
    try {
      const input = { ...form, nombre: form.nombre.trim(), stock: Math.trunc(form.stock), stock_minimo: Math.trunc(form.stock_minimo) }
      const saved = product ? await window.api.inventory.update(product.id, input) : await window.api.inventory.create(input)
      if (!saved) throw new Error('El producto ya no existe.')
      onSaved()
    } catch (reason) { setError(errorMessage(reason)) } finally { setSaving(false) }
  }

  return (
    <Modal open title={product ? 'Editar producto' : 'Agregar producto al inventario'} description="Registra existencias, costos y compatibilidad sin alterar el historial de órdenes." onClose={onClose} closeDisabled={saving} size="large" footer={<><Button onClick={onClose} disabled={saving}>Cancelar</Button><Button variant="primary" icon={Save} loading={saving} onClick={() => document.getElementById('product-form-submit')?.click()}>Guardar producto</Button></>}>
      <form id="product-form" onSubmit={submit} className="form-grid three-columns">
        <Field id="product-code" label="Código / SKU"><input id="product-code" className={inputClass} value={form.codigo} onChange={(event) => set('codigo', event.target.value)} /></Field>
        <Field id="product-name" label="Producto / Refacción" required className="span-two"><input id="product-name" className={inputClass} value={form.nombre} onChange={(event) => set('nombre', event.target.value)} required /></Field>
        <Field id="product-category" label="Categoría"><input id="product-category" className={inputClass} list="inventory-categories" value={form.categoria} onChange={(event) => set('categoria', event.target.value)} /><datalist id="inventory-categories">{CATEGORIAS_INVENTARIO.map((item) => <option key={item} value={item} />)}</datalist></Field>
        <Field id="product-model" label="Marca / Modelo compatible" className="span-two"><input id="product-model" className={inputClass} value={form.marca_modelo} onChange={(event) => set('marca_modelo', event.target.value)} /></Field>
        <Field id="product-stock" label="Stock disponible"><input id="product-stock" type="number" min="0" step="1" className={inputClass} value={form.stock} onChange={(event) => set('stock', numericValue(event.target.value))} /></Field>
        <Field id="product-minimum" label="Alerta de stock mínimo"><input id="product-minimum" type="number" min="0" step="1" className={inputClass} value={form.stock_minimo} onChange={(event) => set('stock_minimo', numericValue(event.target.value))} /></Field>
        <Field id="product-location" label="Ubicación"><input id="product-location" className={inputClass} list="product-locations" value={form.ubicacion} onChange={(event) => set('ubicacion', event.target.value)} /><datalist id="product-locations">{locations.data?.map((item) => <option key={item.id} value={item.nombre} />)}</datalist></Field>
        <Field id="product-cost" label="Costo de compra"><input id="product-cost" type="number" min="0" step="0.01" className={inputClass} value={form.costo_compra} onChange={(event) => set('costo_compra', numericValue(event.target.value))} /></Field>
        <Field id="product-price" label="Precio de venta"><input id="product-price" type="number" min="0" step="0.01" className={inputClass} value={form.precio_venta} onChange={(event) => set('precio_venta', numericValue(event.target.value))} /></Field>
        <div className="calculated-field"><span>Utilidad unitaria estimada</span><strong>{money(form.precio_venta - form.costo_compra)}</strong></div>
        <Field id="product-notes" label="Notas / Proveedor" className="span-three"><textarea id="product-notes" className={textareaClass} rows={3} value={form.notas} onChange={(event) => set('notas', event.target.value)} /></Field>
        <button id="product-form-submit" type="submit" className="sr-only">Guardar producto</button>
      </form>
      <InlineError message={error} />
    </Modal>
  )
}
