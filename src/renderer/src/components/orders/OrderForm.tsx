import { Save, Trash2 } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { errorMessage, type ActualizacionOrden, type DiagnosticoBorrador, type NuevaOrden, type Orden, type OrderStatus } from '@shared/api'
import { CATEGORIAS_EQUIPO, ESTATUS_ORDEN, METODOS_PAGO, SUBCATEGORIAS_POR_CATEGORIA } from '../../lib/constants'
import { money, numericValue } from '../../lib/format'
import { useRemote } from '../../hooks/useRemote'
import { useWorkspace } from '../../context/WorkspaceContext'
import { Button } from '../ui/Button'
import { Card } from '../ui/Page'
import { Field, inputClass, selectClass, textareaClass } from '../ui/Field'
import { ErrorState, InlineError, LoadingState } from '../ui/Feedback'
import { PatternInput } from './PatternInput'

interface OrderFormState {
  cliente_nombre: string
  cliente_tel: string
  categoria: string
  marca: string
  modelo: string
  color: string
  imei: string
  pin_pass: string
  patron: string
  estado_fisico: string
  falla: string
  servicio_nombre: string
  ubicacion: string
  estatus: OrderStatus
  costo_repuesto: string
  costo_total: string
  anticipo: string
  metodo_pago: string
  notas_internas: string
}

function blankForm(draft: DiagnosticoBorrador | null): OrderFormState {
  return {
    cliente_nombre: '', cliente_tel: '', categoria: draft?.categoria ?? 'Celulares',
    marca: draft?.marca ?? '', modelo: draft?.modelo ?? '', color: '', imei: draft?.imei ?? '',
    pin_pass: '', patron: 'Sin patrón', estado_fisico: '', falla: '', servicio_nombre: '',
    ubicacion: 'Sin asignar', estatus: 'Recibido', costo_repuesto: '0', costo_total: '0',
    anticipo: '0', metodo_pago: 'Efectivo', notas_internas: draft?.notas_internas ?? ''
  }
}

function formFromOrder(order: Orden): OrderFormState {
  return {
    cliente_nombre: order.cliente_nombre,
    cliente_tel: order.cliente_tel,
    categoria: order.categoria,
    marca: order.marca,
    modelo: order.modelo,
    color: order.color,
    imei: order.imei,
    pin_pass: order.pin_pass,
    patron: order.patron || 'Sin patrón',
    estado_fisico: order.estado_fisico,
    falla: order.falla,
    servicio_nombre: order.servicio_nombre,
    ubicacion: order.ubicacion || 'Sin asignar',
    estatus: order.estatus,
    costo_repuesto: String(order.costo_repuesto),
    costo_total: String(order.costo_total),
    anticipo: String(order.anticipo),
    metodo_pago: order.metodo_pago,
    notas_internas: order.notas_internas
  }
}

interface OrderFormProps {
  order: Orden | null
  draft: DiagnosticoBorrador | null
  onSaved: (order: Orden) => void
  onCancel: (() => void) | null
}

export function OrderForm({ order, draft, onSaved, onCancel }: OrderFormProps) {
  const editing = order !== null
  const [form, setForm] = useState<OrderFormState>(() => order ? formFromOrder(order) : blankForm(draft))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [serviceId, setServiceId] = useState('')
  const { notify, refreshAll } = useWorkspace()
  const catalog = useRemote(
    () => Promise.all([window.api.services.list(true), window.api.locations.list(true)]).then(([services, locations]) => ({ services, locations })),
    []
  )

  const brands = useMemo(() => SUBCATEGORIAS_POR_CATEGORIA[form.categoria] ?? ['Otra marca'], [form.categoria])
  const total = numericValue(form.costo_total)
  const anticipo = editing ? order.anticipo : numericValue(form.anticipo)
  const saldo = Math.max(0, total - anticipo)

  const set = (key: keyof OrderFormState, value: string) => {
    setForm((current) => ({ ...current, [key]: value }))
    setErrors((current) => { const next = { ...current }; delete next[key]; return next })
  }

  const applyService = (id: string) => {
    setServiceId(id)
    const service = catalog.data?.services.find((item) => String(item.id) === id)
    if (!service) return
    setForm((current) => ({
      ...current,
      categoria: service.categoria || current.categoria,
      marca: service.marca || current.marca,
      modelo: service.modelo && !current.modelo.trim() ? service.modelo : current.modelo,
      falla: service.nombre,
      servicio_nombre: service.nombre,
      costo_total: String(service.precio)
    }))
  }

  const validate = (): boolean => {
    const next: Record<string, string> = {}
    if (!form.cliente_nombre.trim()) next.cliente_nombre = 'Escribe el nombre del cliente.'
    if (!form.cliente_tel.trim()) next.cliente_tel = 'Escribe un teléfono de contacto.'
    if (!form.marca.trim()) next.marca = 'Indica la marca o consola.'
    if (!form.modelo.trim()) next.modelo = 'Indica el modelo o versión.'
    if (!form.falla.trim()) next.falla = 'Describe la falla o el servicio solicitado.'
    for (const key of ['costo_repuesto', 'costo_total', 'anticipo'] as const) {
      const value = Number(form[key])
      if (!Number.isFinite(value) || value < 0) next[key] = 'Usa un importe válido igual o mayor que cero.'
    }
    if (!editing && numericValue(form.anticipo) > total) next.anticipo = 'El anticipo no puede superar el total.'
    setErrors(next)
    const first = Object.keys(next)[0]
    if (first) document.getElementById(`order-${first}`)?.focus()
    return Object.keys(next).length === 0
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!validate()) return
    setSaving(true)
    setSubmitError('')
    const common = {
      cliente_nombre: form.cliente_nombre.trim(),
      cliente_tel: form.cliente_tel.trim(),
      categoria: form.categoria,
      marca: form.marca.trim(),
      modelo: form.modelo.trim(),
      color: form.color.trim(),
      imei: form.imei.trim(),
      pin_pass: form.pin_pass,
      patron: form.patron.trim() || 'Sin patrón',
      estado_fisico: form.estado_fisico.trim(),
      falla: form.falla.trim(),
      servicio_nombre: form.servicio_nombre.trim(),
      ubicacion: form.ubicacion.trim() || 'Sin asignar',
      costo_repuesto: numericValue(form.costo_repuesto),
      costo_total: total,
      metodo_pago: form.metodo_pago,
      notas_internas: form.notas_internas.trim()
    }
    try {
      let saved: Orden | null
      if (editing) {
        const input: ActualizacionOrden = { ...common, estatus: form.estatus }
        saved = await window.api.orders.update(order.folio, input)
      } else {
        const input: NuevaOrden = { ...common, anticipo: numericValue(form.anticipo) }
        saved = await window.api.orders.create(input)
      }
      if (!saved) throw new Error('La orden ya no existe. Actualiza la lista e inténtalo de nuevo.')
      notify(editing ? `Orden #${String(saved.folio).padStart(4, '0')} actualizada.` : `Orden #${String(saved.folio).padStart(4, '0')} registrada correctamente.`)
      refreshAll()
      onSaved(saved)
    } catch (error) {
      setSubmitError(errorMessage(error))
    } finally {
      setSaving(false)
    }
  }

  if (catalog.loading && !catalog.data) return <LoadingState label="Cargando catálogo y ubicaciones…" />
  if (catalog.error && !catalog.data) return <ErrorState message={catalog.error} onRetry={() => void catalog.reload()} />

  return (
    <form className="order-form" onSubmit={submit} noValidate>
      {draft ? <div className="info-banner">Se cargaron los datos reales del último diagnóstico ADB. Completa el cliente, la falla y los importes.</div> : null}
      <Card title="01 · Cliente" description="Datos de contacto para el seguimiento de la reparación.">
        <div className="form-grid two-columns">
          <Field id="order-cliente_nombre" label="Cliente" required error={errors.cliente_nombre}>
            <input id="order-cliente_nombre" className={inputClass} value={form.cliente_nombre} onChange={(event) => set('cliente_nombre', event.target.value)} aria-invalid={Boolean(errors.cliente_nombre)} autoComplete="name" />
          </Field>
          <Field id="order-cliente_tel" label="Teléfono / WhatsApp" required error={errors.cliente_tel}>
            <input id="order-cliente_tel" className={inputClass} value={form.cliente_tel} onChange={(event) => set('cliente_tel', event.target.value)} aria-invalid={Boolean(errors.cliente_tel)} autoComplete="tel" inputMode="tel" />
          </Field>
        </div>
      </Card>

      <Card title="02 · Equipo" description="Identificación y estado físico al recibir.">
        <div className="form-grid three-columns">
          <Field id="order-categoria" label="Categoría">
            <select id="order-categoria" className={selectClass} value={form.categoria} onChange={(event) => setForm((current) => ({ ...current, categoria: event.target.value, marca: '' }))}>
              {CATEGORIAS_EQUIPO.map((category) => <option key={category}>{category}</option>)}
              {!CATEGORIAS_EQUIPO.includes(form.categoria as (typeof CATEGORIAS_EQUIPO)[number]) ? <option>{form.categoria}</option> : null}
            </select>
          </Field>
          <Field id="order-marca" label="Marca / Consola" required error={errors.marca}>
            <input id="order-marca" className={inputClass} list="order-brands" value={form.marca} onChange={(event) => set('marca', event.target.value)} aria-invalid={Boolean(errors.marca)} />
            <datalist id="order-brands">{brands.map((brand) => <option key={brand} value={brand} />)}</datalist>
          </Field>
          <Field id="order-modelo" label="Modelo / Versión" required error={errors.modelo}>
            <input id="order-modelo" className={inputClass} value={form.modelo} onChange={(event) => set('modelo', event.target.value)} aria-invalid={Boolean(errors.modelo)} />
          </Field>
          <Field id="order-color" label="Color"><input id="order-color" className={inputClass} value={form.color} onChange={(event) => set('color', event.target.value)} /></Field>
          <Field id="order-imei" label="IMEI / Número de serie"><input id="order-imei" className={inputClass} value={form.imei} onChange={(event) => set('imei', event.target.value)} /></Field>
          <Field id="order-estado_fisico" label="Estado físico"><input id="order-estado_fisico" className={inputClass} value={form.estado_fisico} onChange={(event) => set('estado_fisico', event.target.value)} placeholder="Golpes, rayones, accesorios…" /></Field>
        </div>
      </Card>

      <Card title="03 · Diagnóstico y servicio" description="Aplica un servicio del catálogo o describe el trabajo manualmente.">
        <div className="form-grid two-columns">
          <Field id="order-service-quick" label="Servicio rápido del catálogo">
            <select id="order-service-quick" className={selectClass} value={serviceId} onChange={(event) => applyService(event.target.value)}>
              <option value="">Seleccionar servicio…</option>
              {catalog.data?.services.map((service) => <option key={service.id} value={service.id}>[{service.categoria}] {service.nombre} · {money(service.precio)}</option>)}
            </select>
          </Field>
          <Field id="order-servicio_nombre" label="Nombre del servicio"><input id="order-servicio_nombre" className={inputClass} value={form.servicio_nombre} onChange={(event) => set('servicio_nombre', event.target.value)} /></Field>
          <Field id="order-falla" label="Falla reportada / Servicio solicitado" required error={errors.falla} className="span-two">
            <textarea id="order-falla" className={textareaClass} value={form.falla} onChange={(event) => set('falla', event.target.value)} aria-invalid={Boolean(errors.falla)} rows={3} />
          </Field>
          <Field id="order-ubicacion" label="Ubicación física">
            <select id="order-ubicacion" className={selectClass} value={form.ubicacion} onChange={(event) => set('ubicacion', event.target.value)}>
              <option value="Sin asignar">Sin asignar</option>
              {catalog.data?.locations.map((location) => <option key={location.id} value={location.nombre}>{location.nombre}</option>)}
              {form.ubicacion !== 'Sin asignar' && !catalog.data?.locations.some((location) => location.nombre === form.ubicacion) ? <option>{form.ubicacion}</option> : null}
            </select>
          </Field>
          {editing ? <Field id="order-estatus" label="Estado de la orden">
            <select id="order-estatus" className={selectClass} value={form.estatus} onChange={(event) => set('estatus', event.target.value as OrderStatus)}>{ESTATUS_ORDEN.map((status) => <option key={status}>{status}</option>)}</select>
          </Field> : <div className="initial-status"><span>Estado inicial</span><strong>Recibido</strong></div>}
        </div>
      </Card>

      <Card title="04 · Clave y patrón" description="Datos de acceso proporcionados voluntariamente por el cliente.">
        <div className="form-grid two-columns access-grid">
          <Field id="order-pin_pass" label="PIN / Contraseña escrita"><input id="order-pin_pass" className={inputClass} value={form.pin_pass} onChange={(event) => set('pin_pass', event.target.value)} autoComplete="off" /></Field>
          <PatternInput id="order-patron" value={form.patron} onChange={(value) => set('patron', value)} disabled={saving} />
        </div>
      </Card>

      <Card title="05 · Importes y notas" description="El saldo se calcula con el total menos los pagos registrados.">
        <div className="form-grid three-columns">
          <Field id="order-costo_repuesto" label="Costo del repuesto" error={errors.costo_repuesto}><input id="order-costo_repuesto" type="number" min="0" step="0.01" className={inputClass} value={form.costo_repuesto} onChange={(event) => set('costo_repuesto', event.target.value)} /></Field>
          <Field id="order-costo_total" label="Costo total" error={errors.costo_total}><input id="order-costo_total" type="number" min="0" step="0.01" className={inputClass} value={form.costo_total} onChange={(event) => set('costo_total', event.target.value)} /></Field>
          {!editing ? <Field id="order-anticipo" label="Anticipo" error={errors.anticipo}><input id="order-anticipo" type="number" min="0" step="0.01" className={inputClass} value={form.anticipo} onChange={(event) => set('anticipo', event.target.value)} /></Field> : <div className="calculated-field"><span>Pagos registrados</span><strong>{money(order.anticipo)}</strong><small>Se modifican desde el historial de abonos.</small></div>}
          <Field id="order-metodo_pago" label={editing ? 'Método de pago preferido' : 'Método del anticipo'}>
            <select id="order-metodo_pago" className={selectClass} value={form.metodo_pago} onChange={(event) => set('metodo_pago', event.target.value)}>
              {METODOS_PAGO.map((method) => <option key={method}>{method}</option>)}
              {!METODOS_PAGO.includes(form.metodo_pago as (typeof METODOS_PAGO)[number]) ? <option>{form.metodo_pago}</option> : null}
            </select>
          </Field>
          <div className="calculated-field balance"><span>Saldo restante</span><strong>{money(saldo)}</strong><small>Cálculo actualizado en tiempo real.</small></div>
          <Field id="order-notas_internas" label="Notas internas" className="span-three"><textarea id="order-notas_internas" className={textareaClass} rows={3} value={form.notas_internas} onChange={(event) => set('notas_internas', event.target.value)} /></Field>
        </div>
      </Card>

      <InlineError message={submitError} />
      <div className="form-actions sticky-actions">
        {onCancel ? <Button onClick={onCancel} disabled={saving}>Cancelar</Button> : <Button icon={Trash2} onClick={() => { setForm(blankForm(null)); setServiceId(''); setErrors({}); setSubmitError('') }} disabled={saving}>Limpiar formulario</Button>}
        <Button type="submit" variant="primary" icon={Save} loading={saving}>{editing ? 'Guardar cambios' : 'Guardar orden'}</Button>
      </div>
    </form>
  )
}
