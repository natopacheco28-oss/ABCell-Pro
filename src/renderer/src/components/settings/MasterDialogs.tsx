import { DatabaseBackup, KeyRound, Save, ShieldAlert, Trash2, UserRound } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { errorMessage } from '@shared/api'
import { useWorkspace } from '../../context/WorkspaceContext'
import { Button } from '../ui/Button'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { Field, inputClass } from '../ui/Field'
import { InlineError } from '../ui/Feedback'
import { Modal } from '../ui/Modal'

export function BusinessCredentialsDialog({ open, hwid, onClose }: { open: boolean; hwid: string; onClose: () => void }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [masterKey, setMasterKey] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const { notify } = useWorkspace()
  useEffect(() => { if (open) { setUsername(''); setPassword(''); setConfirmation(''); setMasterKey(''); setError('') } }, [open])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!masterKey) { setError('Escribe la clave maestra para autorizar el cambio.'); return }
    if (username.trim().length < 3) { setError('El usuario debe tener al menos 3 caracteres.'); return }
    if (password.length < 4) { setError('La clave debe tener al menos 4 caracteres.'); return }
    if (password !== confirmation) { setError('Las claves no coinciden.'); return }
    setSaving(true); setError('')
    try {
      const result = await window.api.auth.setBusinessCredentials({ username: username.trim(), password, confirmation, masterKey })
      if (!result.ok) throw new Error(result.message)
      notify(result.message); onClose()
    } catch (reason) { setError(errorMessage(reason)) } finally { setSaving(false) }
  }

  return <Modal open={open} title="Crear / cambiar usuario y contraseña" description={`HWID ${hwid} · Se requiere la clave maestra para autorizar este cambio.`} onClose={onClose} closeDisabled={saving} size="small" footer={<><Button onClick={onClose} disabled={saving}>Cerrar</Button><Button variant="primary" icon={Save} loading={saving} onClick={() => document.getElementById('business-credentials-submit')?.click()}>Guardar credenciales</Button></>}>
    <div className="info-banner">Define el usuario y la clave con los que se abrir ABCell Pro en esta PC. La clave maestra se usa solo para autorizar; no se muestra ni se guarda en pantalla.</div>
    <form onSubmit={saveOrSubmit} className="form-grid">
      <Field id="business-master-key" label="Clave maestra" required><input id="business-master-key" type="password" className={inputClass} value={masterKey} onChange={(event) => setMasterKey(event.target.value)} autoComplete="off" /></Field>
      <Field id="business-username" label="Nuevo usuario" required><input id="business-username" className={inputClass} value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" minLength={3} /></Field>
      <Field id="business-password" label="Nueva clave" required><input id="business-password" type="password" className={inputClass} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" minLength={4} /></Field>
      <Field id="business-confirmation" label="Confirmar clave" required><input id="business-confirmation" type="password" className={inputClass} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="new-password" /></Field>
      <button id="business-credentials-submit" type="submit" className="sr-only">Guardar credenciales</button>
    </form><InlineError message={error} />
  </Modal>

  function saveOrSubmit(event: FormEvent) { return submit(event) }
}

export function ChangeUsernameDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { notify, refreshAll } = useWorkspace()
  const [masterKey, setMasterKey] = useState('')
  const [newUsername, setNewUsername] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { if (open) { setMasterKey(''); setNewUsername(''); setError('') } }, [open])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!masterKey) { setError('Escribe la clave maestra.'); return }
    if (newUsername.trim().length < 3) { setError('El usuario debe tener al menos 3 caracteres.'); return }
    setSaving(true); setError('')
    try {
      const result = await window.api.auth.changeUsername({ masterKey, newUsername: newUsername.trim() })
      if (!result.ok) throw new Error(result.message)
      notify(result.message); onClose(); refreshAll()
    } catch (reason) { setError(errorMessage(reason)) } finally { setSaving(false) }
  }

  return <Modal open={open} title="Cambiar usuario" description="Se requiere la clave maestra para autorizar el cambio. La clave maestra no se muestra." onClose={onClose} closeDisabled={saving} size="small" footer={<><Button onClick={onClose} disabled={saving}>Cancelar</Button><Button variant="primary" icon={UserRound} loading={saving} onClick={() => document.getElementById('change-username-submit')?.click()}>Cambiar usuario</Button></>}>
    <form onSubmit={submit} className="form-grid">
      <Field id="change-user-master-key" label="Clave maestra" required><input id="change-user-master-key" type="password" className={inputClass} value={masterKey} onChange={(event) => setMasterKey(event.target.value)} autoComplete="off" /></Field>
      <Field id="change-user-name" label="Nuevo usuario" required><input id="change-user-name" className={inputClass} value={newUsername} onChange={(event) => setNewUsername(event.target.value)} autoComplete="username" minLength={3} /></Field>
      <button id="change-username-submit" type="submit" className="sr-only">Cambiar usuario</button>
    </form><InlineError message={error} />
  </Modal>
}

export function ChangeMasterKeyDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { notify } = useWorkspace()
  const [currentMasterKey, setCurrentMasterKey] = useState('')
  const [newMasterKey, setNewMasterKey] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { if (open) { setCurrentMasterKey(''); setNewMasterKey(''); setConfirmation(''); setError('') } }, [open])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!currentMasterKey) { setError('Escribe la clave maestra actual.'); return }
    if (newMasterKey.trim().length < 4) { setError('La nueva clave maestra debe tener al menos 4 caracteres.'); return }
    if (newMasterKey !== confirmation) { setError('La confirmación no coincide.'); return }
    setSaving(true); setError('')
    try {
      const result = await window.api.auth.changeMasterKey({ currentMasterKey, newMasterKey, confirmation })
      if (!result.ok) throw new Error(result.message)
      notify(result.message); onClose()
    } catch (reason) { setError(errorMessage(reason)) } finally { setSaving(false) }
  }

  return <Modal open={open} title="Cambiar clave maestra" description="La clave maestra autoriza cambios sensibles. No se muestra en pantalla." onClose={onClose} closeDisabled={saving} size="small" footer={<><Button onClick={onClose} disabled={saving}>Cancelar</Button><Button variant="primary" icon={KeyRound} loading={saving} onClick={() => document.getElementById('change-master-key-submit')?.click()}>Guardar clave maestra</Button></>}>
    <form onSubmit={submit} className="form-grid">
      <Field id="master-key-current" label="Clave maestra actual" required><input id="master-key-current" type="password" className={inputClass} value={currentMasterKey} onChange={(event) => setCurrentMasterKey(event.target.value)} autoComplete="off" /></Field>
      <Field id="master-key-new" label="Nueva clave maestra" required><input id="master-key-new" type="password" className={inputClass} value={newMasterKey} onChange={(event) => setNewMasterKey(event.target.value)} autoComplete="new-password" minLength={4} /></Field>
      <Field id="master-key-confirm" label="Confirmar nueva clave maestra" required><input id="master-key-confirm" type="password" className={inputClass} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="new-password" /></Field>
      <button id="change-master-key-submit" type="submit" className="sr-only">Guardar clave maestra</button>
    </form><InlineError message={error} />
  </Modal>
}

export function MasterCodeDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { hasMasterCode, setHasMasterCode, notify } = useWorkspace()
  const [currentCode, setCurrentCode] = useState('')
  const [newCode, setNewCode] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { if (open) { setCurrentCode(''); setNewCode(''); setConfirmation(''); setError('') } }, [open])

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (newCode.trim().length < 4) { setError('Usa un código de al menos 4 caracteres.'); return }
    if (newCode !== confirmation) { setError('Los códigos nuevos no coinciden.'); return }
    setSaving(true); setError('')
    try {
      const result = await window.api.security.setMasterCode({ currentCode, newCode, confirmation })
      if (!result.ok) throw new Error(result.message)
      setHasMasterCode(true); notify(result.message); onClose()
    } catch (reason) { setError(errorMessage(reason)) } finally { setSaving(false) }
  }

  return <Modal open={open} title={hasMasterCode ? 'Cambiar código maestro' : 'Crear código maestro'} description="El código protege inventario y acciones destructivas. El backend debe guardar únicamente su hash." onClose={onClose} closeDisabled={saving} size="small" footer={<><Button onClick={onClose} disabled={saving}>Cancelar</Button><Button variant="primary" icon={KeyRound} loading={saving} onClick={() => document.getElementById('master-code-submit')?.click()}>Guardar código</Button></>}>
    <form onSubmit={save} className="form-grid">
      {hasMasterCode ? <Field id="master-current" label="Código actual" required><input id="master-current" type="password" className={inputClass} value={currentCode} onChange={(event) => setCurrentCode(event.target.value)} autoComplete="current-password" /></Field> : null}
      <Field id="master-new" label="Nuevo código" required><input id="master-new" type="password" className={inputClass} value={newCode} onChange={(event) => setNewCode(event.target.value)} autoComplete="new-password" minLength={4} /></Field>
      <Field id="master-confirm" label="Repetir nuevo código" required><input id="master-confirm" type="password" className={inputClass} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="new-password" /></Field>
      <button id="master-code-submit" type="submit" className="sr-only">Guardar código maestro</button>
    </form><InlineError message={error} />
  </Modal>
}

export function MasterModeDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { hasMasterCode, setHasMasterCode, notify, refreshAll } = useWorkspace()
  const [authorized, setAuthorized] = useState(false)
  const [code, setCode] = useState('')
  const [newCode, setNewCode] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [reset, setReset] = useState<'orders' | 'database' | 'factory' | null>(null)
  const [changingCode, setChangingCode] = useState(false)

  useEffect(() => {
    if (!open) return
    setAuthorized(false); setChangingCode(!hasMasterCode); setCode(''); setNewCode(''); setConfirmation(''); setError(''); setReset(null)
  }, [open, hasMasterCode])

  const verify = async (event: FormEvent) => {
    event.preventDefault(); setBusy('verify'); setError('')
    try {
      const valid = await window.api.security.verifyMasterCode(code)
      if (!valid) throw new Error('El código maestro no es correcto.')
      setAuthorized(true); setCode('')
    } catch (reason) { setError(errorMessage(reason)) } finally { setBusy('') }
  }

  const createOrChange = async (event: FormEvent) => {
    event.preventDefault()
    if (newCode.trim().length < 4) { setError('El código debe tener al menos 4 caracteres.'); return }
    if (newCode !== confirmation) { setError('Los códigos no coinciden.'); return }
    setBusy('code'); setError('')
    try {
      const result = await window.api.security.setMasterCode({ currentCode: code, newCode, confirmation })
      if (!result.ok) throw new Error(result.message)
      setHasMasterCode(true); setAuthorized(true); setChangingCode(false); setCode(''); setNewCode(''); setConfirmation(''); notify(result.message)
    } catch (reason) { setError(errorMessage(reason)) } finally { setBusy('') }
  }

  return <>
    <Modal open={open} title="Modo maestro" description="Operaciones protegidas de mantenimiento y seguridad." onClose={onClose} closeDisabled={busy !== ''} size="small">
      {!authorized && !changingCode ? <form onSubmit={verify} className="form-grid"><Field id="master-mode-code" label="Código maestro" required><input id="master-mode-code" type="password" className={inputClass} value={code} onChange={(event) => setCode(event.target.value)} autoComplete="current-password" /></Field><Button type="submit" variant="primary" icon={KeyRound} loading={busy === 'verify'}>Entrar al modo maestro</Button></form> : null}
      {changingCode ? <form onSubmit={createOrChange} className="form-grid">
        <p className="muted">{hasMasterCode ? 'Confirma el código actual para sustituirlo.' : 'Todava no existe un código maestro. Cralo para habilitar las acciones protegidas.'}</p>
        {hasMasterCode ? <Field id="master-mode-current" label="Código actual" required><input id="master-mode-current" type="password" className={inputClass} value={code} onChange={(event) => setCode(event.target.value)} /></Field> : null}
        <Field id="master-mode-new" label="Nuevo código" required><input id="master-mode-new" type="password" className={inputClass} value={newCode} onChange={(event) => setNewCode(event.target.value)} minLength={4} /></Field>
        <Field id="master-mode-confirm" label="Confirmar nuevo código" required><input id="master-mode-confirm" type="password" className={inputClass} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} /></Field>
        <Button type="submit" variant="primary" icon={KeyRound} loading={busy === 'code'}>Guardar código maestro</Button>
        {hasMasterCode ? <Button onClick={() => setChangingCode(false)}>Volver</Button> : null}
      </form> : null}
      {authorized && !changingCode ? <div className="master-actions"><div className="confirm-warning danger"><ShieldAlert size={20} /><p>Antes de borrar, el proceso principal debe crear un respaldo automático cuando aplique. Si el respaldo falla, no se debe ejecutar el reset.</p></div><Button variant="danger" icon={Trash2} onClick={() => setReset('orders')}>Borrar todas las órdenes</Button><Button variant="danger" icon={DatabaseBackup} onClick={() => setReset('database')}>Eliminar base de datos y empezar de cero</Button><Button variant="danger" icon={DatabaseBackup} onClick={() => setReset('factory')}>Borrar base de datos y todas las modificaciones del usuario</Button><Button icon={KeyRound} onClick={() => setChangingCode(true)}>Cambiar código maestro</Button></div> : null}
      <InlineError message={error} />
    </Modal>
    <ConfirmDialog open={reset !== null} title={reset === 'orders' ? 'Borrar todas las órdenes' : reset === 'factory' ? 'Borrar base de datos y todas las modificaciones' : 'Eliminar base de datos y empezar de cero'} description={reset === 'orders' ? 'Se borrarán todas las órdenes, pagos y avisos; los folios volverán a 1. Catálogo, ubicaciones e inventario se conservan. Se creará un respaldo primero.' : reset === 'factory' ? 'Se borrarán la base de datos, configuración, logo, respaldos, tickets/capturas y la licencia/credenciales locales. La app quedará como recién instalada. Se intentará crear un respaldo previo de la base de datos.' : 'Se borrarán órdenes, pagos, inventario, catálogo y ubicaciones antes de restaurar los datos iniciales. Se creará un respaldo primero.'} confirmLabel={reset === 'orders' ? 'Borrar órdenes con respaldo' : reset === 'factory' ? 'Borrar todo y empezar de cero' : 'Restablecer con respaldo'} danger requireCode confirmationText={reset === 'orders' ? 'BORRAR ÓRDENES' : reset === 'factory' ? 'BORRAR TODO' : 'RESTABLECER TODO'} loading={busy === 'reset'} error={error} onClose={() => { setReset(null); setError('') }} onConfirm={(masterCode) => {
      if (!reset) return
      const action = reset
      setBusy('reset'); setError('')
      const input = { code: masterCode, confirmation: action === 'orders' ? 'BORRAR ÓRDENES' : action === 'factory' ? 'BORRAR TODO' : 'RESTABLECER TODO' }
      const request = action === 'orders' ? window.api.security.resetOrders(input) : action === 'factory' ? window.api.security.factoryReset(input) : window.api.security.resetDatabase(input)
      void request.then((result) => {
        if (!result.ok) throw new Error(result.message)
        const backup = result.data?.path ? ` Respaldo: ${result.data?.path}` : ''
        notify(`${result.message}${backup}`); setReset(null); refreshAll(); if (action === 'factory') onClose()
      }).catch((reason: unknown) => setError(errorMessage(reason))).finally(() => setBusy(''))
    }} />
  </>
}
