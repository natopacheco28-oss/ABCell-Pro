import { Globe2, Play, RefreshCw, ShieldCheck, WifiOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { EstadoDNS, ProveedorDNS } from '@shared/api'
import { useWorkspace } from '../../context/WorkspaceContext'
import { Button } from '../ui/Button'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { EmptyState } from '../ui/Feedback'
import { Field, inputClass, selectClass } from '../ui/Field'
import { Card } from '../ui/Page'
import type { AndroidChildProps } from './types'

export function AndroidDns({ serial, ready, busy, run, log, providers }: AndroidChildProps & { providers: ProveedorDNS[] }) {
  const [providerId, setProviderId] = useState('')
  const [hostname, setHostname] = useState('')
  const [status, setStatus] = useState<EstadoDNS | null>(null)
  const [resetAction, setResetAction] = useState<'automatic' | 'off' | null>(null)
  const { notify } = useWorkspace()
  const disabled = busy !== '' || !ready
  const provider = providers.find((item) => item.id === providerId)

  useEffect(() => {
    if (providerId || !providers[0]) return
    setProviderId(providers[0].id)
    setHostname(providers[0].hostname)
  }, [providers, providerId])

  const read = () => run('dns-read', async () => {
    const result = await window.api.android.dnsStatus(serial)
    setStatus(result); log(`DNS en ${serial}: ${result.descripcion_corta}`)
  })

  return <div className="android-section">
    <Card title="Estado actual de DNS Privado" description="Consulta la configuración global reportada por Android 9 o superior." actions={<Button icon={RefreshCw} loading={busy === 'dns-read'} disabled={disabled} onClick={read}>Leer DNS actual</Button>}>
      {status ? <div className="dns-status"><Globe2 size={22} /><div><strong>{status.descripcion_corta}</strong><span>Modo: {status.modo || 'No disponible'} · Servidor: {status.servidor || 'Sin servidor fijo'}</span></div></div> : <EmptyState title="Estado sin consultar" description={ready ? 'Pulsa «Leer DNS actual» para consultar el equipo seleccionado.' : 'Selecciona un equipo Android autorizado y listo.'} />}
    </Card>
    <Card title="Anclar DNS Privado" description="Selecciona un proveedor real del backend o escribe un hostname TLS personalizado.">
      <div className="form-grid two-columns">
        <Field id="dns-provider" label="Proveedor"><select id="dns-provider" className={selectClass} value={providerId} onChange={(event) => { const next = providers.find((item) => item.id === event.target.value); setProviderId(event.target.value); setHostname(next?.hostname ?? '') }}>{providers.map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}</select></Field>
        <Field id="dns-hostname" label="Servidor DNS (TLS)" hint="Ejemplo de formato: dns.adguard-dns.com. Android DNS Privado no acepta una URL con ruta."><input id="dns-hostname" className={inputClass} value={hostname} onChange={(event) => setHostname(event.target.value)} placeholder="Hostname DNS sobre TLS" /></Field>
      </div>
      {provider?.descripcion ? <p className="provider-description">{provider?.descripcion}</p> : null}
      <div className="button-row"><Button variant="primary" icon={ShieldCheck} loading={busy === 'dns-anchor'} disabled={disabled || !hostname.trim()} onClick={() => void run('dns-anchor', async () => {
        const result = await window.api.android.dnsAnchor(serial, hostname.trim())
        if (!result.ok) throw new Error(result.message)
        log(result.message); notify(result.message)
        setStatus(await window.api.android.dnsStatus(serial))
      })}>Anclar DNS en el equipo</Button><Button icon={Play} loading={busy === 'dns-test'} disabled={disabled} onClick={() => void run('dns-test', async () => {
        const result = await window.api.android.dnsTest(serial)
        log(result.message)
        if (!result.ok) { notify(result.message, 'error'); return }
        notify(result.message)
      })}>Probar conexión DNS</Button></div>
    </Card>
    <Card title="Restaurar configuración" description="Estas acciones cambian el DNS Privado del teléfono y requieren confirmación."><div className="button-row"><Button icon={RefreshCw} disabled={disabled} onClick={() => setResetAction('automatic')}>Restaurar DNS automático</Button><Button variant="danger" icon={WifiOff} disabled={disabled} onClick={() => setResetAction('off')}>Desactivar DNS privado</Button></div></Card>
    <ConfirmDialog open={resetAction !== null} title={resetAction === 'off' ? 'Desactivar DNS Privado' : 'Restaurar DNS automático'} description={`Se modificará la configuración DNS de ${serial}. ¿Deseas continuar`} confirmLabel={resetAction === 'off' ? 'Desactivar DNS' : 'Restaurar automático'} danger={resetAction === 'off'} loading={busy === 'dns-reset'} onClose={() => setResetAction(null)} onConfirm={() => {
      if (!resetAction) return
      const action = resetAction
      void run('dns-reset', async () => {
        const result = action === 'off' ? await window.api.android.dnsOff(serial) : await window.api.android.dnsAutomatic(serial)
        if (!result.ok) throw new Error(result.message)
        log(result.message); notify(result.message); setResetAction(null); setStatus(await window.api.android.dnsStatus(serial))
      })
    }} />
  </div>
}
