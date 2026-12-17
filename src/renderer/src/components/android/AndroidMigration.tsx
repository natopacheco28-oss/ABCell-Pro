import { useState } from 'react'
import { FolderOpen, HardDriveDownload, Send } from 'lucide-react'
import type { AndroidMigrationOptions } from '@shared/api'
import { useWorkspace } from '../../context/WorkspaceContext'
import { Button } from '../ui/Button'
import { Card } from '../ui/Page'
import type { AndroidChildProps } from './types'

const defaultOptions: AndroidMigrationOptions = {
  contacts: true,
  photos: true,
  documents: true,
  downloads: true,
  whatsapp: true
}

export function AndroidMigration({ serial, ready, busy, run, log }: AndroidChildProps) {
  const { notify } = useWorkspace()
  const [options, setOptions] = useState<AndroidMigrationOptions>(defaultOptions)
  const [backupDir, setBackupDir] = useState('')
  const [logs, setLogs] = useState<string[]>([])

  const toggle = (key: keyof AndroidMigrationOptions) => setOptions((prev) => ({ ...prev, [key]: !prev[key] }))

  const pickFolder = async () => {
    const selected = await window.api.android.pickFolder()
    if (!selected.canceled && selected.path) setBackupDir(selected.path)
  }

  const exportBackup = async () => {
    if (!ready || !serial) return
    const folder = backupDir || (await window.api.android.pickFolder().then((r) => (!r.canceled && r.path ? r.path : '')))
    if (!folder) return
    setBackupDir(folder)
    await run('migration-export', async () => {
      const result = await window.api.android.exportMigrationBackup(serial, folder, options)
      setLogs(result.logs || [])
      for (const line of result.logs || []) log(line)
      if (result.ok) {
        notify(`Respaldo generado en: ${result.backupFolder}`)
        log(`Respaldo generado: ${result.backupFolder}`)
      } else {
        notify(result.logs?.[0] || 'No se pudo completar el respaldo.', 'error')
      }
    })
  }

  const pushBackup = async () => {
    if (!ready || !serial) return
    const folder = backupDir || (await window.api.android.pickFolder().then((r) => (!r.canceled && r.path ? r.path : '')))
    if (!folder) return
    setBackupDir(folder)
    await run('migration-push', async () => {
      const result = await window.api.android.pushMigrationBackup(serial, folder)
      setLogs(result.logs || [])
      for (const line of result.logs || []) log(line)
      if (result.ok) notify('Transferencia al equipo destino finalizada (revisa el registro).')
      else notify(result.logs?.[0] || 'No se pudo transferir el respaldo.', 'error')
    })
  }

  return (
    <Card title="Traspaso y Respaldo" description="Respalda datos del equipo anterior a la PC y envíalos a un celular nuevo conectado por ADB. Los datos reales dependen de permisos y fabricante.">
      <div className="migration-grid">
        {([
          ['contacts', 'Contactos (.vcf)'],
          ['photos', 'Fotos y galería (DCIM / Pictures)'],
          ['documents', 'Documentos'],
          ['downloads', 'Descargas (Download)'],
          ['whatsapp', 'Multimedia de WhatsApp']
        ] as Array<[keyof AndroidMigrationOptions, string]>).map(([key, label]) => (
          <label key={key} className="checkline migration-check">
            <input type="checkbox" checked={options[key]} onChange={() => toggle(key)} disabled={busy !== ''} />
            <span>{label}</span>
          </label>
        ))}
      </div>

      <div className="toolbar-grid android-toolbar">
        <label className="field">
          <span className="field-label">Carpeta de respaldo (PC)</span>
          <input className="input" value={backupDir} readOnly placeholder="Selecciona o crea una carpeta..." />
        </label>
        <div className="row-actions align-end">
          <Button variant="secondary" icon={FolderOpen} onClick={() => void pickFolder()}>Elegir carpeta</Button>
        </div>
      </div>

      <div className="row-actions android-actions">
        <Button icon={HardDriveDownload} loading={busy === 'migration-export'} disabled={!ready || busy !== ''} onClick={() => void exportBackup()}>1. Respaldar celular anterior a PC</Button>
        <Button variant="secondary" icon={Send} loading={busy === 'migration-push'} disabled={!ready || busy !== ''} onClick={() => void pushBackup()}>2. Enviar respaldo a celular nuevo</Button>
      </div>

      <div className="android-log migration-log" aria-live="polite">
        {logs.length === 0 ? <p className="field-hint">Sin actividad aún.</p> : <ul>{logs.map((line, i) => <li key={`${i}-${line}`}>{line}</li>)}</ul>}
      </div>
      <p className="field-hint">Recomendación: conecta primero el celular anterior, genera el respaldo, luego conecta el celular nuevo y usa “Enviar respaldo”. Los contactos se exportan como VCF (importación manual en el destino según Android).</p>
    </Card>
  )
}
