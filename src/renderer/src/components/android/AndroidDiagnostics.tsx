import { Camera, Clipboard, ExternalLink, FileInput, FolderOpen, Play, RefreshCw, RotateCcw, Smartphone } from 'lucide-react'
import { useState } from 'react'
import type { CapturaAndroid, DiagnosticoAndroid } from '@shared/api'
import { useWorkspace } from '../../context/WorkspaceContext'
import { Button } from '../ui/Button'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { Field, selectClass } from '../ui/Field'
import { EmptyState, InlineError } from '../ui/Feedback'
import { Card, MetricCard } from '../ui/Page'
import { Modal } from '../ui/Modal'
import type { AndroidChildProps } from './types'

export function AndroidDiagnostics({ serial, ready, busy, run, log }: AndroidChildProps) {
  const [diagnostic, setDiagnostic] = useState<DiagnosticoAndroid | null>(null)
  const [capture, setCapture] = useState<CapturaAndroid | null>(null)
  const [rebootMode, setRebootMode] = useState<'' | 'recovery' | 'bootloader'>('')
  const [confirmReboot, setConfirmReboot] = useState(false)
  const [error, setError] = useState('')
  const { setAndroidDraft, navigate, notify } = useWorkspace()
  const disabled = busy !== '' || !ready

  const diagnose = () => run('diagnose', async () => {
    setError('')
    const result = await window.api.android.diagnose(serial)
    if (!result.ok) throw new Error(result.error || 'No se pudo diagnosticar el equipo.')
    setDiagnostic(result)
    log(`Diagnóstico completado: ${result.marca} ${result.modelo} (${serial}).`)
  }).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason)))

  const sendToOrder = () => {
    if (!diagnostic) return
    const battery = diagnostic.bateria
    setAndroidDraft({
      categoria: 'Celulares', marca: diagnostic.marca, modelo: diagnostic.modelo,
      imei: diagnostic.imei && !diagnostic.imei.startsWith('Protegido') ? diagnostic.imei : diagnostic.serie_real,
      notas_internas: `ADB: Android ${diagnostic.android_version} · Batería ${battery.nivel}% (${battery.salud}, ${battery.temperatura_c} °C) · Almacenamiento: ${diagnostic.almacenamiento.resumen} · RAM: ${diagnostic.ram.resumen}`
    })
    navigate('new-order')
  }

  return <div className="android-section">
    <Card title="Diagnóstico del equipo" description="Lee información técnica directamente del Android seleccionado mediante ADB." actions={<Button variant="primary" icon={Play} loading={busy === 'diagnose'} disabled={disabled} onClick={diagnose}>Ejecutar diagnóstico completo</Button>}>
      <InlineError message={error} />
      <div className="button-row">
        <Button icon={Clipboard} disabled={!diagnostic || busy !== ''} onClick={() => void run('copy-report', async () => { if (!diagnostic) return; await window.api.clipboard.copyText(diagnostic.texto_reporte); notify('Reporte de diagnóstico copiado.'); log('Reporte copiado al portapapeles.') })}>Copiar reporte</Button>
        <Button icon={FileInput} disabled={!diagnostic || busy !== ''} onClick={sendToOrder}>Enviar a Nueva Orden</Button>
        <Button icon={Camera} loading={busy === 'capture'} disabled={disabled} onClick={() => void run('capture', async () => {
          const result = await window.api.android.capture(serial)
          if (!result.ok || !result.data) throw new Error(result.message)
          setCapture(result.data); log(`Captura guardada: ${result.data.path}`); notify(result.message)
        })}>Captura de pantalla</Button>
      </div>
    </Card>
    {diagnostic ? <>
      <div className="metrics-grid four">
        <MetricCard label="Equipo detectado" value={`${diagnostic.marca} ${diagnostic.modelo}`} detail={`Serie: ${diagnostic.serie_real}`} icon={Smartphone} />
        <MetricCard label="Sistema Android" value={`Android ${diagnostic.android_version} · API ${diagnostic.sdk_int}`} detail={`Parche: ${diagnostic.parche_seguridad}`} icon={Play} />
        <MetricCard label="Batería y temperatura" value={`${diagnostic.bateria.nivel >= 0 ? `${diagnostic.bateria.nivel}%` : 'N/D'} · ${diagnostic.bateria.temperatura_c > 0 ? `${diagnostic.bateria.temperatura_c} °C` : 'N/D'}`} detail={`${diagnostic.bateria.salud} · ${diagnostic.bateria.estado}`} icon={Play} tone={diagnostic.bateria.alerta_temperatura ? 'danger' : 'success'} />
        <MetricCard label="Almacenamiento" value={diagnostic.almacenamiento.total_gb > 0 ? `${diagnostic.almacenamiento.libre_gb} GB libres` : 'No disponible'} detail={`RAM: ${diagnostic.ram.resumen}`} icon={Play} />
      </div>
      <Card title="Reporte técnico" description={`Resultado asociado exclusivamente al equipo ${serial}.`}><pre className="diagnostic-report" tabIndex={0}>{diagnostic.texto_reporte}</pre></Card>
    </> : <Card><EmptyState title="Diagnóstico pendiente" description={ready ? 'Ejecuta el diagnóstico para consultar hardware, batería, memoria, pantalla, IMEI y DNS.' : 'Selecciona un equipo autorizado y en estado «device» para habilitar el diagnóstico.'} /></Card>}
    <Card title="Reinicio del equipo" description="El comando se envía únicamente después de tu confirmación."><div className="inline-form"><Field id="android-reboot-mode" label="Modo de reinicio"><select id="android-reboot-mode" className={selectClass} value={rebootMode} onChange={(event) => setRebootMode(event.target.value as typeof rebootMode)}><option value="">Reinicio normal</option><option value="recovery">Modo Recovery</option><option value="bootloader">Modo Bootloader / Fastboot</option></select></Field><Button icon={RotateCcw} disabled={disabled} onClick={() => setConfirmReboot(true)}>Reiniciar equipo</Button></div></Card>
    <ConfirmDialog open={confirmReboot} title="Reiniciar equipo Android" description={`Se enviará «${rebootMode || 'Reinicio normal'}» al equipo ${serial}. La conexión ADB se interrumpirá durante el reinicio.`} confirmLabel="Enviar reinicio" loading={busy === 'reboot'} onClose={() => setConfirmReboot(false)} onConfirm={() => void run('reboot', async () => {
      const result = await window.api.android.reboot(serial, rebootMode)
      if (!result.ok) throw new Error(result.message)
      log(result.message); notify(result.message); setConfirmReboot(false); setDiagnostic(null)
    })} />
    {capture ? <Modal open title="Captura de pantalla Android" description={`Archivo generado desde ${serial}.`} onClose={() => setCapture(null)} size="large"><div className="capture-preview"><img src={capture.dataUrl} alt={`Captura del equipo ${serial}`} /><code>{capture.path}</code></div><div className="button-row"><Button icon={ExternalLink} onClick={() => void run('open-capture', async () => { const result = await window.api.files.open(capture.path); if (!result.ok) throw new Error(result.message); notify(result.message) })}>Abrir imagen</Button><Button icon={FolderOpen} onClick={() => void run('folder-capture', async () => { const result = await window.api.files.showInFolder(capture.path); if (!result.ok) throw new Error(result.message); notify(result.message) })}>Abrir carpeta</Button><Button icon={RefreshCw} onClick={() => setCapture(null)}>Cerrar vista</Button></div></Modal> : null}
  </div>
}
