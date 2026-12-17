import { useCallback, useEffect, useState } from 'react'
import { Cable, Radio, RefreshCw, ScanSearch, ShieldAlert, Smartphone, Wrench } from 'lucide-react'
import type { DispositivoADB } from '@shared/api'
import { AndroidApps } from '../components/android/AndroidApps'
import { AndroidDiagnostics } from '../components/android/AndroidDiagnostics'
import { AndroidDns } from '../components/android/AndroidDns'
import { AndroidMalware } from '../components/android/AndroidMalware'
import { AndroidUtilities } from '../components/android/AndroidUtilities'
import { AndroidBackups } from '../components/android/AndroidBackups'
import { AndroidMigration } from '../components/android/AndroidMigration'
import { Button } from '../components/ui/Button'
import { LoadingState } from '../components/ui/Feedback'
import { Field, selectClass } from '../components/ui/Field'
import { Card, PageHeader } from '../components/ui/Page'
import { useWorkspace } from '../context/WorkspaceContext'
import { useRemote } from '../hooks/useRemote'
import { errorMessage } from '@shared/api'

type AndroidTab = 'apps' | 'malware' | 'utilities' | 'diagnostics' | 'migration'

const tabs: Array<{ id: AndroidTab; label: string; icon: typeof Smartphone; description: string }> = [
  { id: 'apps', label: 'App Manager', icon: Smartphone, description: 'Gestion de apps, acciones en lote, extraer APK e instalar APK/xAPK/APKs.' },
  { id: 'malware', label: 'Malware / Bloatware', icon: ShieldAlert, description: 'Escaneo contra base local de amenazas, adware y bloatware riesgoso.' },
  { id: 'utilities', label: 'Pantalla y Utilidades', icon: Wrench, description: 'Ver pantalla con scrcpy, captura/grabación, batería, OTA, idioma, red y ADB Wi-Fi.' },
  { id: 'diagnostics', label: 'Diagnóstico', icon: ScanSearch, description: 'Estado del equipo, hardware, red, DNS privado y herramientas del taller.' },
  { id: 'migration', label: 'Traspaso y Respaldo', icon: RefreshCw, description: 'Respalda datos del equipo anterior a la PC y pasalos al celular nuevo por ADB.' }
]

export function AndroidScreen() {
  const { notify } = useWorkspace()
  const [activeTab, setActiveTab] = useState<AndroidTab>('apps')
  const [selectedSerial, setSelectedSerial] = useState('')
  const [busy, setBusy] = useState('')
  const [log, setLog] = useState<string[]>([])
  const devices = useRemote(() => window.api.android.devices(), [])
  const providers = useRemote(() => window.api.android.dnsProviders(), [])

  useEffect(() => {
    const current = devices.data?.dispositivos ?? []
    if (current.length === 0) {
      if (selectedSerial) setSelectedSerial('')
      return
    }
    if (!current.some((device) => device.serial === selectedSerial)) {
      const ready = current.find((device) => device.estado === 'device')
      setSelectedSerial((ready ?? current[0])?.serial ?? '')
    }
  }, [devices.data, selectedSerial])

  const appendLog = useCallback((message: string) => {
    const stamp = new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    setLog((current) => [`[${stamp}] ${message}`, ...current].slice(0, 120))
  }, [])

  const runOperation = useCallback(async (key: string, operation: () => Promise<void>) => {
    setBusy(key)
    try {
      await operation()
    } catch (error) {
      const message = errorMessage(error)
      notify(message, 'error')
      appendLog(`Error: ${message}`)
    } finally {
      setBusy((current) => (current === key ? '' : current))
    }
  }, [appendLog, notify])

  const refreshDevices = useCallback(async () => {
    await runOperation('devices', async () => {
      await devices.reload()
      appendLog('Lista de dispositivos ADB actualizada.')
    })
  }, [appendLog, devices, runOperation])

  const restartServer = useCallback(async () => {
    await runOperation('restart-adb', async () => {
      const result = await window.api.android.restartServer()
      if (!result.ok) {
        notify(result.message, 'error')
        appendLog(`ADB: ${result.message}`)
        return
      }
      notify(result.message)
      appendLog(result.message)
      await devices.reload()
    })
  }, [appendLog, devices, notify, runOperation])

  const currentDevices = devices.data?.dispositivos ?? []
  const selectedDevice = currentDevices.find((device) => device.serial === selectedSerial) ?? null
  const deviceReady = selectedDevice?.estado === 'device'

  return (
    <div className="screen">
      <PageHeader
        eyebrow="Herramientas Android"
        title="Android ADB"
        description="Modulo de taller: gestion de apps, limpieza de bloatware/malware conocido, utilidades de pantalla, diagnostico y traspaso de datos. Todo se ejecuta por ADB de forma asincrona."
        actions={<>
          <Button variant="secondary" icon={RefreshCw} loading={busy === 'devices' || devices.loading} onClick={() => void refreshDevices()}>Buscar equipos</Button>
          <Button variant="ghost" icon={Radio} loading={busy === 'restart-adb'} onClick={() => void restartServer()}>Reiniciar ADB</Button>
        </>}
      />

      <div className="android-layout">
        <aside className="android-sidebar">
          <Card title="Conexion" description="Selecciona el equipo activo antes de ejecutar una accion.">
            {devices.loading && !devices.data ? <LoadingState label="Consultando ADB..." /> : (
              <div className="form-grid">
                <Field id="android-device" label="Equipo conectado">
                  <select id="android-device" className={selectClass} value={selectedSerial} onChange={(event) => setSelectedSerial(event.target.value)}>
                    <option value="">Selecciona un equipo</option>
                    {currentDevices.map((device) => <option key={device.serial} value={device.serial}>{deviceLabel(device)}</option>)}
                  </select>
                </Field>
                <div className="android-device-state">
                  <span className={`status-pill ${deviceReady ? 'tone-success' : selectedDevice ? 'tone-warning' : 'tone-neutral'}`}>
                    {selectedDevice ? (deviceReady ? 'Listo para operar' : selectedDevice.estado) : 'Sin equipo seleccionado'}
                  </span>
                  <p className="field-hint">{devices.data?.adb_ok ? (devices.data?.ruta_adb ? `ADB: ${devices.data?.ruta_adb}` : 'ADB disponible.') : devices.data?.mensaje ?? 'Esperando lectura de ADB.'}</p>
                </div>
              </div>
            )}
            {!devices.loading && currentDevices.length === 0 ? <div className="empty-inline"><Cable size={18} aria-hidden="true" /><p>Conecta un Android por USB con depuracion USB activa y autoriza la huella RSA.</p></div> : null}
          </Card>

          <Card title="Registro local" description="Solo esta sesion. No se guarda en disco.">
            <div className="android-log" aria-live="polite">
              {log.length === 0 ? <p className="field-hint">Las acciones ADB apareceran aqui.</p> : <ul>{log.map((entry, index) => <li key={`${index}-${entry}`}>{entry}</li>)}</ul>}
            </div>
            <div className="row-actions"><Button variant="ghost" onClick={() => setLog([])}>Limpiar registro</Button></div>
          </Card>
        </aside>

        <section className="android-content">
          <div className="android-tab-grid" role="tablist" aria-label="Herramientas Android">
            {tabs.map((tab) => {
              const Icon = tab.icon
              const active = activeTab === tab.id
              return (
                <button key={tab.id} type="button" role="tab" aria-selected={active} className={`android-tab-cell ${active ? 'active' : ''}`} onClick={() => setActiveTab(tab.id)}>
                  <Icon size={20} aria-hidden="true" className="android-tab-icon" />
                  <span className="android-tab-label">{tab.label}</span>
                </button>
              )
            })}
          </div>
          <p className="field-hint android-tab-description android-tab-description-center">{tabs?.find((tab) => tab.id === activeTab)?.description}</p>

          {activeTab === 'apps' ? <AndroidApps serial={selectedSerial} ready={deviceReady} busy={busy} run={runOperation} log={appendLog} /> : null}
          {activeTab === 'malware' ? <AndroidMalware serial={selectedSerial} ready={deviceReady} busy={busy} run={runOperation} log={appendLog} /> : null}
          {activeTab === 'utilities' ? <AndroidUtilities serial={selectedSerial} ready={deviceReady} busy={busy} run={runOperation} log={appendLog} /> : null}
          {activeTab === 'diagnostics' ? (
            <div className="stack">
              <AndroidDiagnostics serial={selectedSerial} ready={deviceReady} busy={busy} run={runOperation} log={appendLog} />
              <AndroidDns serial={selectedSerial} ready={deviceReady} busy={busy} run={runOperation} log={appendLog} providers={providers.data ?? []} />
              <AndroidBackups serial={selectedSerial} ready={deviceReady} busy={busy} run={runOperation} log={appendLog} />
            </div>
          ) : null}
          {activeTab === 'migration' ? <AndroidMigration serial={selectedSerial} ready={deviceReady} busy={busy} run={runOperation} log={appendLog} /> : null}
        </section>
      </div>
    </div>
  )
}

function deviceLabel(device: DispositivoADB): string {
  const model = [device.modelo].filter(Boolean).join(' ').trim()
  const base = model || device.serial
  return device.estado === 'device' ? base : `${base} (${device.estado})`
}
