import { useCallback, useState } from 'react'
import { Camera, Cast, Languages, MonitorSmartphone, Network, PlugZap, RefreshCcw, Smartphone, Square, Video, Wifi } from 'lucide-react'
import { useWorkspace } from '../../context/WorkspaceContext'
import { Button } from '../ui/Button'
import { Field, inputClass, selectClass } from '../ui/Field'
import { Card } from '../ui/Page'
import type { AndroidChildProps } from './types'

export function AndroidUtilities({ serial, ready, busy, run, log }: AndroidChildProps) {
  const { notify } = useWorkspace()
  const [locale, setLocale] = useState('es-MX')
  const [wifiEndpoint, setWifiEndpoint] = useState('')
  const [recordingId, setRecordingId] = useState('')
  const [lastCapture, setLastCapture] = useState<{ path: string; dataUrl: string } | null>(null)
  const [battery, setBattery] = useState('')
  const [animScale, setAnimScale] = useState('1')

  const simple = useCallback((key: string, fn: () => Promise<any>, success?: (r: any) => void) => run(key, async () => {
    if (!ready || !serial) return
    const result = await fn() as any
    if (result.ok) { notify(result.message || 'Accion completada.'); log(result.message || 'OK'); success?.(result) }
    else { notify(result.message || 'Error', 'error'); log(`Error: ${result.message || 'desconocido'}`) }
  }), [log, notify, ready, run, serial])

  const capture = useCallback(() => run('capture', async () => {
    if (!ready || !serial) return
    const result = await window.api.android.capture(serial)
    if (!result.ok || !result.data) { notify(result.message, 'error'); log(`Error: ${result.message}`); return }
    setLastCapture({ path: result.data.path, dataUrl: result.data.dataUrl })
    notify(result.message); log(`Captura guardada: ${result.data.path}`)
  }), [log, notify, ready, run, serial])

  const startRecording = useCallback(() => run('record-start', async () => {
    if (!ready || !serial) return
    const result = await window.api.android.recordScreenStart(serial)
    if (!result.ok || !result.data) { notify(result.message, 'error'); log(`Error: ${result.message}`); return }
    setRecordingId(result.data.id)
    notify(result.message); log(result.message)
  }), [log, notify, ready, run, serial])

  const stopRecording = useCallback(() => run('record-stop', async () => {
    if (!recordingId) return
    const result = await window.api.android.recordScreenStop(recordingId)
    setRecordingId('')
    if (!result.ok) { notify(result.message, 'error'); log(`Error: ${result.message}`); return }
    notify(result.message); log(`Grabacion: ${result.data?.path || 'guardada'}`)
    if (result.data?.path) await window.api.files.showInFolder(result.data?.path)
  }), [log, notify, recordingId, run])

  return (
    <div className="stack">
      <Card title="Pantalla y control" description="scrcpy para ver/controlar el equipo; captura y grabacion por ADB (asincrono).">
        <div className="row-actions android-actions">
          <Button icon={Cast} loading={busy === 'scrcpy-open'} disabled={!ready || !serial} onClick={() => void simple('scrcpy-open', () => window.api.android.openScrcpy(serial))}>Abrir scrcpy</Button>
          <Button variant="secondary" icon={Square} loading={busy === 'scrcpy-stop'} onClick={() => void run('scrcpy-stop', async () => { const r = await window.api.android.stopScrcpy(); if (r.ok) { notify(r.message); log(r.message) } else { notify(r.message, 'error') } })}>Detener scrcpy</Button>
          <Button variant="secondary" icon={Camera} loading={busy === 'capture'} disabled={!ready || !serial} onClick={() => void capture()}>Capturar pantalla</Button>
          <Button variant="secondary" icon={Video} loading={busy === 'record-start'} disabled={!ready || !serial || Boolean(recordingId)} onClick={() => void startRecording()}>{recordingId ? 'Grabando...' : 'Iniciar grabacion'}</Button>
          <Button variant="secondary" icon={Square} loading={busy === 'record-stop'} disabled={!recordingId} onClick={() => void stopRecording()}>Detener grabacion</Button>
        </div>
        {lastCapture ? <div className="android-capture-preview"><p className="field-hint">Ultima captura: {lastCapture.path}</p><img src={lastCapture.dataUrl} alt="Captura de pantalla Android" className="android-capture-image" /></div> : null}
        <p className="field-hint">Usa scrcpy empaquetado en resources/tools (si existe) o el del PATH. La grabacion usa <span className="cell-mono">screenrecord</span> (max. 3 min) y se descarga al terminar.</p>
      </Card>

      <div className="two-column-grid">
        <Card title="Utilidades rápidas" description="Acciones comunes de taller. Algunas dependen del fabricante/versión de Android.">
          <div className="row-actions android-actions">
            <Button variant="secondary" icon={Smartphone} loading={busy === 'battery'} disabled={!ready || !serial} onClick={() => void simple('battery', () => window.api.android.batteryInfo(serial), (r) => { const d = r.data; if (d) setBattery(`Nivel: ${d.nivel}% | Estado: ${d.estado} | Salud: ${d.salud} | Temp: ${d.temperatura_c}C`) })}>Ver bateria</Button>
            <Button variant="secondary" icon={Wifi} loading={busy === 'ota'} disabled={!ready} onClick={() => void simple('ota', () => window.api.android.checkOta(serial), (r) => { const d = r.data as Record<string,string> | undefined; if (d) log(`Android ${d.android || ''} | build ${d.build || ''} | parche ${d.parche_seguridad || ''}`) })}>Buscar/abrir OTA</Button>
            <Button variant="secondary" loading={busy === 'ota-off'} disabled={!ready} onClick={() => void simple('ota-off', () => window.api.android.setOtaEnabled(serial, false))}>Desactivar OTA (best-effort)</Button>
            <Button variant="secondary" loading={busy === 'ota-on'} disabled={!ready} onClick={() => void simple('ota-on', () => window.api.android.setOtaEnabled(serial, true))}>Activar OTA</Button>
            <Button variant="secondary" icon={MonitorSmartphone} loading={busy === 'hide-dev'} disabled={!ready || !serial} onClick={() => void simple('hide-dev', () => window.api.android.hideDeveloperOptions(serial))}>Ocultar opciones desarrollador</Button>
            <Button variant="secondary" icon={Network} loading={busy === 'net-settings'} disabled={!ready || !serial} onClick={() => void simple('net-settings', () => window.api.android.openNetworkSettings(serial))}>Ajustes de red</Button>
          </div>
          {battery ? <p className="field-hint" style={{ marginTop: 10 }}>{battery}</p> : null}
          <div className="form-grid" style={{ marginTop: 12 }}>
            <Field id="android-locale" label="Idioma / locale">
              <select id="android-locale" className={selectClass} value={locale} onChange={(e) => setLocale(e.target.value)}>
                <option value="es-MX">Espanol (Mexico) - es-MX</option>
                <option value="es-US">Espanol (EE. UU.) - es-US</option>
                <option value="en-US">English (US) - en-US</option>
                <option value="pt-BR">Portugues (Brasil) - pt-BR</option>
              </select>
            </Field>
            <div className="row-actions align-end">
              <Button variant="secondary" icon={Languages} loading={busy === 'locale'} disabled={!ready || !serial} onClick={() => void simple('locale', () => window.api.android.setLanguage(serial, locale))}>Aplicar idioma</Button>
            </div>
          </div>

          <div className="divider" />
          <p className="field-hint">Botones fisicos (input keyevent ADB):</p>
          <div className="row-actions android-actions">
            {([['Inicio','3'],['Atras','4'],['Recientes','187'],['Subir vol','24'],['Bajar vol','25'],['Encendido','26']] as const).map(([label, code]) => (
              <Button key={code} variant="secondary" disabled={!ready || busy !== ''} onClick={() => void simple(`key-${code}`, () => window.api.android.sendKeyevent(serial as string, code))}>{label}</Button>
            ))}
          </div>
          <div className="toolbar-grid android-toolbar">
            <Field id="anim-scale" label="Escala animaciones">
              <select id="anim-scale" className={inputClass} value={animScale} onChange={(e) => setAnimScale(e.target.value)}>
                <option value="0">0x (sin animacion)</option>
                <option value="0.5">0.5x</option>
                <option value="1">1x</option>
                <option value="1.5">1.5x</option>
                <option value="2">2x</option>
              </select>
            </Field>
            <div className="row-actions align-end">
              <Button variant="secondary" disabled={!ready || busy !== ''} loading={busy === 'anim-scale'} onClick={() => void simple('anim-scale', () => window.api.android.setAnimationScale(serial, Number(animScale)))}>Aplicar escala</Button>
            </div>
          </div>
        </Card>

        <Card title="Reinicio y ADB por Wi-Fi" description="Reinicios y conexión inalámbrica. ADB Wi-Fi requiere que el equipo y la PC estén en la misma red.">
          <div className="row-actions android-actions">
            <Button variant="secondary" icon={RefreshCcw} loading={busy === 'reboot'} disabled={!ready || !serial} onClick={() => void simple('reboot', () => window.api.android.reboot(serial, ''))}>Reiniciar</Button>
            <Button variant="secondary" icon={RefreshCcw} loading={busy === 'reboot-recovery'} disabled={!ready || !serial} onClick={() => void simple('reboot-recovery', () => window.api.android.reboot(serial, 'recovery'))}>Recovery</Button>
            <Button variant="secondary" icon={RefreshCcw} loading={busy === 'reboot-bootloader'} disabled={!ready || !serial} onClick={() => void simple('reboot-bootloader', () => window.api.android.reboot(serial, 'bootloader'))}>Bootloader</Button>
            <Button variant="danger" loading={busy === 'reboot-download'} disabled={!ready || !serial} onClick={() => void simple('reboot-download', () => window.api.android.reboot(serial, 'download'))}>Download (Samsung)</Button>
          </div>
          <div className="divider" />
          <div className="form-grid">
            <Field id="wifi-endpoint" label="IP:puerto (Wi-Fi ADB)" hint="Ejemplo: 192.168.1.50:5555">
              <input id="wifi-endpoint" className={inputClass} value={wifiEndpoint} onChange={(e) => setWifiEndpoint(e.target.value)} placeholder="192.168.1.50:5555" />
            </Field>
          </div>
          <div className="row-actions android-actions">
            <Button variant="secondary" icon={Wifi} loading={busy === 'wifi-enable'} disabled={!ready || !serial} onClick={() => void simple('wifi-enable', () => window.api.android.enableWifiAdb(serial), (r) => { if ((r as any).endpoint) setWifiEndpoint((r as any).endpoint) })}>Habilitar tcpip 5555</Button>
            <Button variant="secondary" icon={PlugZap} loading={busy === 'wifi-connect'} disabled={!wifiEndpoint.trim()} onClick={() => void run('wifi-connect', async () => { const r = await window.api.android.connectWifiAdb(wifiEndpoint.trim()); if (r.ok) { notify(r.message); log(r.message) } else { notify(r.message, 'error'); log(`Error: ${r.message}`) } })}>Conectar</Button>
            <Button variant="ghost" loading={busy === 'wifi-disconnect'} disabled={!wifiEndpoint.trim() && !serial} onClick={() => void simple('wifi-disconnect', () => window.api.android.disconnectWifiAdb(wifiEndpoint.trim() || undefined))}>Desconectar</Button>
          </div>
          <div className="divider" />
          <div className="row-actions android-actions">
            <Button variant="danger" loading={busy === 'factory-reset'} disabled={!ready} onClick={() => {
              const first = window.prompt('FACTORY RESET: esto borrara datos del equipo. Escribe RESET para continuar.')
              if (first !== 'RESET') { notify('Factory reset cancelado.', 'info'); return }
              const second = window.prompt('Confirmacion final: escribe RESET otra vez.')
              if (second !== 'RESET') { notify('Factory reset cancelado.', 'info'); return }
              void simple('factory-reset', () => window.api.android.factoryReset(serial, 'RESET'))
            }}>Factory reset (doble confirmación)</Button>
          </div>
        </Card>
      </div>
    </div>
  )
}

