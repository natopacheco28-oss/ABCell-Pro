import { Eye, EyeOff, LoaderCircle, LockKeyhole, LogIn, ShieldCheck, UserRound } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { errorMessage, type Session } from '@shared/api'
import { Button } from '../components/ui/Button'
import { Field, inputClass } from '../components/ui/Field'
import { InlineError } from '../components/ui/Feedback'
import logo from '../assets/abcell-pro.jpg'

const REMEMBER_KEY = 'abcell.login.remembered'

type RememberedLogin = { username: string; password: string }

function loadRemembered(): RememberedLogin | null {
  try {
    const raw = localStorage.getItem(REMEMBER_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<RememberedLogin>
    if (typeof parsed.username === 'string' && typeof parsed.password === 'string' && parsed.username) {
      return { username: parsed.username, password: parsed.password }
    }
  } catch { /* ignore */ }
  return null
}

export function LoginScreen({ hwid, onLogin }: { hwid: string; onLogin: (session: Session) => void }) {
  const remembered = useRef(loadRemembered())
  const [username, setUsername] = useState(remembered.current?.username ?? '')
  const [password, setPassword] = useState(remembered.current?.password ?? '')
  const [remember, setRemember] = useState(Boolean(remembered.current))
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const passwordRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    // Si haba credenciales recordadas, enfocar el botn/clave segn falte.
    if (remembered.current?.username && !remembered.current?.password) passwordRef.current?.focus()
  }, [])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!username.trim() || !password) { setError('Escribe tu usuario y clave para continuar.'); return }
    setLoading(true); setError('')
    try {
      const result = await window.api.auth.login({ username: username.trim(), password })
      if (!result.ok || !result.data) {
        setError(result.message || 'Usuario o clave incorrectos.')
        setPassword('')
        requestAnimationFrame(() => passwordRef.current?.focus())
        return
      }
      try {
        if (remember) localStorage.setItem(REMEMBER_KEY, JSON.stringify({ username: username.trim(), password }))
        else localStorage.removeItem(REMEMBER_KEY)
      } catch { /* no bloquear el inicio si el almacenamiento local falla */ }
      onLogin(result.data)
    } catch (reason) { setError(errorMessage(reason)) } finally { setLoading(false) }
  }

  return <main className="login-screen">
    <section className="login-brand-panel" aria-label="Presentacin de ABCell Pro">
      <div className="login-brand-copy"><span className="eyebrow">Sistema local de gestin</span><h1>Tu taller, organizado y bajo control.</h1><p>órdenes, clientes, inventario, caja y herramientas Android en un espacio de trabajo privado.</p><div className="login-benefits"><span><ShieldCheck size={17} />Licencia vinculada a esta PC</span><span><LockKeyhole size={17} />Sin dependencia de internet</span></div></div>
      <div className="login-brand-glow" aria-hidden="true" />
    </section>
    <section className="login-form-panel">
      <form className="login-card" onSubmit={submit} noValidate>
        <img className="login-logo" src={logo} alt="ABCell Pro" />
        <div className="login-title"><span className="eyebrow">Bienvenido</span><h2>ABCell Pro</h2><p>Inicia sesin para abrir el taller.</p></div>
        <Field id="login-username" label="Usuario" required><div className="input-with-icon"><UserRound size={18} aria-hidden="true" /><input id="login-username" className={inputClass} value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" autoFocus disabled={loading} placeholder="Usuario de esta PC" /></div></Field>
        <Field id="login-password" label="Clave" required><div className="input-with-icon password-input"><LockKeyhole size={18} aria-hidden="true" /><input ref={passwordRef} id="login-password" type={showPassword ? 'text' : 'password'} className={inputClass} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" disabled={loading} placeholder="Tu clave local" /><button type="button" aria-label={showPassword ? 'Ocultar clave' : 'Mostrar clave'} title={showPassword ? 'Ocultar clave' : 'Mostrar clave'} onClick={() => setShowPassword((value) => !value)}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></Field>
        <label className="login-remember"><input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} disabled={loading} /><span>Recordar usuario y contraseña en esta PC</span></label>
        <InlineError message={error} />
        <Button type="submit" variant="primary" icon={LogIn} loading={loading} className="login-submit">Entrar al taller</Button>
        {loading ? <p className="login-loading" role="status"><LoaderCircle size={14} className="spin" />Verificando credenciales locales</p> : null}
        <footer><span>Licencia local · HWID <strong>{hwid || 'Consultando'}</strong></span><small>La autenticación se procesa sin conexión a internet.</small></footer>
      </form>
    </section>
  </main>
}
