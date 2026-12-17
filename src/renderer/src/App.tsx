import { useCallback, useEffect, useState } from 'react'
import { errorMessage, type AppBootstrap, type Session, type ThemeName } from '@shared/api'
import { AppShell } from './components/layout/AppShell'
import { Button } from './components/ui/Button'
import { WorkspaceProvider } from './context/WorkspaceContext'
import { LoginScreen } from './screens/LoginScreen'
import logo from './assets/abcell-pro.jpg'

function savedTheme(): ThemeName | null {
  const value = localStorage.getItem('abcell-theme')
  return value === 'dark' || value === 'light' ? value : null
}

export default function App() {
  const [bootstrap, setBootstrap] = useState<AppBootstrap | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [hasMasterCode, setHasMasterCode] = useState(false)
  const [theme, setTheme] = useState<ThemeName>(() => savedTheme() ?? 'dark')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const data = await window.api.auth.bootstrap()
      setBootstrap(data); setSession(data.session); setHasMasterCode(data.hasMasterCode); setTheme(savedTheme() ?? data.theme)
    } catch (reason) { setError(errorMessage(reason)) } finally { setLoading(false) }
  }, [])
  useEffect(() => { void load() }, [load])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.documentElement.style.colorScheme = theme
    localStorage.setItem('abcell-theme', theme)
  }, [theme])

  const changeTheme = useCallback(async (next: ThemeName) => {
    setTheme(next)
    localStorage.setItem('abcell-theme', next)
    const current = await window.api.config.get()
    const { logo_data_url: _logo, ...input } = current
    await window.api.config.update({ ...input, theme: next })
  }, [])

  const logout = async () => {
    try { await window.api.auth.logout() } finally { setSession(null) }
  }

  if (loading) return <main className="app-loading"><img src={logo} alt="ABCell Pro" /><div className="loading-line" /><p>Preparando el espacio de trabajo…</p></main>
  if (error || !bootstrap) return <main className="app-loading"><img src={logo} alt="ABCell Pro" /><h1>No se pudo iniciar ABCell Pro</h1><p>{error || 'El contrato IPC no está disponible.'}</p><Button variant="primary" onClick={() => void load()}>Reintentar</Button></main>

  return <WorkspaceProvider theme={theme} onThemeChange={changeTheme} hasMasterCode={hasMasterCode} onMasterCodeChange={setHasMasterCode}>
    {session ? <AppShell session={session} hwid={bootstrap.hwidShort} onLogout={() => void logout()} /> : <LoginScreen hwid={bootstrap.hwidShort} onLogin={setSession} />}
  </WorkspaceProvider>
}
