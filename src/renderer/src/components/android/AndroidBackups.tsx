import { useCallback, useState } from 'react'
import { FileDown, FolderOpen } from 'lucide-react'
import { useWorkspace } from '../../context/WorkspaceContext'
import { Button } from '../ui/Button'
import { Card } from '../ui/Page'
import type { AndroidChildProps } from './types'

export function AndroidBackups({ serial, ready, busy, run, log }: AndroidChildProps) {
  const { notify } = useWorkspace()
  const [lastBackup, setLastBackup] = useState('')

  const createBackup = useCallback(async () => {
    await run('backup-android', async () => {
      if (!ready || !serial) return
      const result = await window.api.android.createBackup(serial)
      if (!result.ok || !result.data) { notify(result.message, 'error'); log(`Error: ${result.message}`); return }
      setLastBackup(result.data.path)
      notify(result.message)
      log(`Respaldo generado: ${result.data.path}`)
    })
  }, [log, notify, ready, run, serial])

  const openFolder = useCallback(async () => {
    if (!lastBackup) return
    await window.api.files.showInFolder(lastBackup)
  }, [lastBackup])

  return (
    <Card title="Diagnóstico y respaldos" description="Genera un respaldo local (TXT) con diagnóstico y lista de paquetes del equipo. No reemplaza un respaldo completo de usuario/fabricante.">
      <div className="row-actions android-actions">
        <Button icon={FileDown} loading={busy === 'backup-android'} disabled={!ready || !serial} onClick={() => void createBackup()}>Generar respaldo local</Button>
        <Button variant="secondary" icon={FolderOpen} disabled={!lastBackup} onClick={() => void openFolder()}>Abrir carpeta</Button>
      </div>
      {lastBackup ? <p className="field-hint" style={{ marginTop: 10 }}>Último respaldo: <span className="cell-mono">{lastBackup}</span></p> : <p className="field-hint" style={{ marginTop: 10 }}>El respaldo se guarda en la carpeta de datos de ABCell Pro (respaldos_android).</p>}
    </Card>
  )
}
