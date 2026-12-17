import { Save } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { errorMessage, type ServicioCatalogo, type ServicioInput, type Ubicacion, type UbicacionInput } from '@shared/api'
import { CATEGORIAS_EQUIPO } from '../../lib/constants'
import { numericValue } from '../../lib/format'
import { Button } from '../ui/Button'
import { Field, inputClass, selectClass, textareaClass } from '../ui/Field'
import { InlineError } from '../ui/Feedback'
import { Modal } from '../ui/Modal'

export function ServiceDialog({ service, onClose, onSaved }: { service: ServicioCatalogo | null; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<ServicioInput>({ categoria: service?.categoria ?? 'Celulares', marca: service?.marca ?? '', modelo: service?.modelo ?? '', nombre: service?.nombre ?? '', precio: service?.precio ?? 0, activo: service?.activo ?? true })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!form.nombre.trim()) { setError('Escribe el nombre del servicio.'); return }
    if (!Number.isFinite(form.precio) || form.precio < 0) { setError('El precio debe ser igual o mayor que cero.'); return }
    setSaving(true); setError('')
    try {
      const input = { ...form, nombre: form.nombre.trim(), marca: form.marca.trim(), modelo: form.modelo.trim() }
      const saved = service ? await window.api.services.update(service.id, input) : await window.api.services.create(input)
      if (!saved) throw new Error('El servicio ya no existe.')
      onSaved()
    } catch (reason) { setError(errorMessage(reason)) } finally { setSaving(false) }
  }
  return <Modal open title={service ? 'Editar servicio' : 'Agregar servicio'} description="El catálogo activo estará disponible como servicio rápido en Nueva orden." onClose={onClose} closeDisabled={saving} footer={<><Button onClick={onClose} disabled={saving}>Cancelar</Button><Button icon={Save} variant="primary" loading={saving} onClick={() => document.getElementById('service-submit')?.click()}>Guardar servicio</Button></>}>
    <form onSubmit={submit} className="form-grid two-columns">
      <Field id="service-category" label="Categoría"><select id="service-category" className={selectClass} value={form.categoria} onChange={(event) => setForm((current) => ({ ...current, categoria: event.target.value }))}>{CATEGORIAS_EQUIPO.map((item) => <option key={item}>{item}</option>)}{!CATEGORIAS_EQUIPO.includes(form.categoria as (typeof CATEGORIAS_EQUIPO)[number]) ? <option>{form.categoria}</option> : null}</select></Field>
      <Field id="service-name" label="Nombre del servicio" required><input id="service-name" className={inputClass} value={form.nombre} onChange={(event) => setForm((current) => ({ ...current, nombre: event.target.value }))} required /></Field>
      <Field id="service-brand" label="Marca / Consola"><input id="service-brand" className={inputClass} value={form.marca} onChange={(event) => setForm((current) => ({ ...current, marca: event.target.value }))} /></Field>
      <Field id="service-model" label="Modelo"><input id="service-model" className={inputClass} value={form.modelo} onChange={(event) => setForm((current) => ({ ...current, modelo: event.target.value }))} /></Field>
      <Field id="service-price" label="Precio"><input id="service-price" className={inputClass} type="number" min="0" step="0.01" value={form.precio} onChange={(event) => setForm((current) => ({ ...current, precio: numericValue(event.target.value) }))} /></Field>
      <label className="check-field align-end"><input type="checkbox" checked={form.activo} onChange={(event) => setForm((current) => ({ ...current, activo: event.target.checked }))} /><span>Servicio activo en Nueva orden</span></label>
      <button id="service-submit" type="submit" className="sr-only">Guardar servicio</button>
    </form><InlineError message={error} />
  </Modal>
}

export function LocationDialog({ location, onClose, onSaved }: { location: Ubicacion | null; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<UbicacionInput>({ nombre: location?.nombre ?? '', tipo: location?.tipo ?? 'General', descripcion: location?.descripcion ?? '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!form.nombre.trim()) { setError('Escribe el nombre de la ubicación.'); return }
    setSaving(true); setError('')
    try {
      const input = { nombre: form.nombre.trim(), tipo: form.tipo.trim() || 'General', descripcion: form.descripcion.trim() }
      const saved = location ? await window.api.locations.update(location.id, input) : await window.api.locations.create(input)
      if (!saved) throw new Error('La ubicación ya no existe o el nombre ya está en uso.')
      onSaved()
    } catch (reason) { setError(errorMessage(reason)) } finally { setSaving(false) }
  }
  return <Modal open title={location ? 'Editar ubicación' : 'Agregar ubicación'} description="Usa nombres únicos y reconocibles para localizar los equipos dentro del taller." onClose={onClose} closeDisabled={saving} size="small" footer={<><Button onClick={onClose} disabled={saving}>Cancelar</Button><Button icon={Save} variant="primary" loading={saving} onClick={() => document.getElementById('location-submit')?.click()}>Guardar ubicación</Button></>}>
    <form onSubmit={submit} className="form-grid">
      <Field id="location-name" label="Nombre" required><input id="location-name" className={inputClass} value={form.nombre} onChange={(event) => setForm((current) => ({ ...current, nombre: event.target.value }))} required placeholder="Ej. Estante A-1" /></Field>
      <Field id="location-type" label="Tipo"><input id="location-type" className={inputClass} value={form.tipo} onChange={(event) => setForm((current) => ({ ...current, tipo: event.target.value }))} placeholder="Estante, gaveta, mostrador…" /></Field>
      <Field id="location-description" label="Descripción"><textarea id="location-description" className={textareaClass} rows={3} value={form.descripcion} onChange={(event) => setForm((current) => ({ ...current, descripcion: event.target.value }))} /></Field>
      <button id="location-submit" type="submit" className="sr-only">Guardar ubicación</button>
    </form><InlineError message={error} />
  </Modal>
}
