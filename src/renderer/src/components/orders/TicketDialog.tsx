import { Check, Copy, ExternalLink, FolderOpen, Image, MessageCircle, Printer, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { errorMessage, type Orden, type TicketImage, type WhatsAppTemplate } from '@shared/api'
import { useWorkspace } from '../../context/WorkspaceContext'
import { folio as formatFolio } from '../../lib/format'
import { Button } from '../ui/Button'
import { Field, selectClass } from '../ui/Field'
import { InlineError, LoadingState } from '../ui/Feedback'
import { Modal } from '../ui/Modal'
import { Tabs } from '../ui/Page'

interface TicketDialogProps {
  order: Orden
  initialTab: 'text' | 'image'
  onClose: () => void
}

export function TicketDialog({ order, initialTab, onClose }: TicketDialogProps) {
  const [tab, setTab] = useState(initialTab)
  const [text, setText] = useState('')
  const [image, setImage] = useState<TicketImage | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [template, setTemplate] = useState<WhatsAppTemplate>(order.estatus === 'Listo para entregar' ? 'listo' : 'recibido')
  const { notify } = useWorkspace()

  const load = async (target: 'text' | 'image') => {
    setLoading(true)
    setError('')
    try {
      if (target === 'text') setText(await window.api.tickets.text(order.folio))
      else setImage(await window.api.tickets.png(order.folio))
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void load(tab) }, [tab, order.folio])

  const run = async (key: string, operation: () => Promise<void>) => {
    setBusy(key)
    setError('')
    try { await operation() } catch (reason) { setError(errorMessage(reason)) } finally { setBusy('') }
  }

  const resultMessage = (result: { ok: boolean; message: string }) => {
    if (!result.ok) throw new Error(result.message)
    notify(result.message)
  }

  return (
    <Modal open title={`Ticket ${formatFolio(order.folio)}`} description={`${order.cliente_nombre} · ${order.marca} ${order.modelo}`} onClose={onClose} size="large" closeDisabled={busy !== ''}>
      <Tabs label="Formato de ticket" value={tab} onChange={(value) => setTab(value as 'text' | 'image')} items={[{ id: 'text', label: 'Vista previa de texto' }, { id: 'image', label: 'Ticket digital PNG' }]} />
      {loading ? <LoadingState label={tab === 'text' ? 'Generando vista previa…' : 'Generando ticket PNG…'} /> : null}
      <InlineError message={error} />
      {!loading && tab === 'text' && text ? <pre className="ticket-text-preview" tabIndex={0}>{text}</pre> : null}
      {!loading && tab === 'image' && image ? <div className="ticket-image-preview"><img src={image.dataUrl} alt={`Vista previa del ticket ${formatFolio(order.folio)}`} /><code>{image.path}</code></div> : null}
      <div className="ticket-actions">
        <Button icon={RefreshCw} onClick={() => void load(tab)} disabled={loading || busy !== ''}>Actualizar vista</Button>
        <Button icon={Printer} loading={busy === 'print'} onClick={() => void run('print', async () => resultMessage(await window.api.tickets.print(order.folio)))}>Imprimir ticket</Button>
        {tab === 'text' && text ? <Button icon={Copy} loading={busy === 'copy-text'} onClick={() => void run('copy-text', async () => { await window.api.clipboard.copyText(text); notify('Vista previa copiada al portapapeles.') })}>Copiar texto</Button> : null}
        {tab === 'image' && image ? <>
          <Button icon={ExternalLink} loading={busy === 'open'} onClick={() => void run('open', async () => resultMessage(await window.api.files.open(image.path)))}>Abrir imagen</Button>
          <Button icon={FolderOpen} loading={busy === 'folder'} onClick={() => void run('folder', async () => resultMessage(await window.api.files.showInFolder(image.path)))}>Abrir carpeta</Button>
          <Button icon={Image} loading={busy === 'copy-image'} onClick={() => void run('copy-image', async () => resultMessage(await window.api.clipboard.copyImage(image.path)))}>Copiar PNG</Button>
        </> : null}
      </div>
      <div className="whatsapp-bar">
        <Field id="ticket-template" label="Plantilla de WhatsApp">
          <select id="ticket-template" className={selectClass} value={template} onChange={(event) => setTemplate(event.target.value as WhatsAppTemplate)}>
            <option value="recibido">Equipo recibido</option><option value="listo">Listo para entregar</option><option value="recordatorio">Recordatorio</option><option value="custom">Mensaje personalizado</option>
          </select>
        </Field>
        <Button variant="primary" icon={MessageCircle} loading={busy === 'whatsapp'} onClick={() => void run('whatsapp', async () => {
          if (tab === 'image' && image) resultMessage(await window.api.clipboard.copyImage(image.path))
          const result = await window.api.whatsapp.open(order.folio, template, tab === 'image' && image ? image.path : '')
          if (!result.ok || !result.data) throw new Error(result.message)
          notify(`${result.message}${result.data.imageCopied ? ' La imagen está copiada: pégala con Ctrl+V en el chat.' : ''}`)
        })}><Check size={17} aria-hidden="true" />Abrir WhatsApp</Button>
      </div>
    </Modal>
  )
}
