import { BarChart3, Boxes, ChevronRight, CircleUserRound, ClipboardList, Cog, LogOut, Moon, PackageSearch, Plus, Printer, Smartphone, Sun, UsersRound, WalletCards, Wifi, WifiOff, Wrench } from 'lucide-react'
import type { Session } from '@shared/api'
import { useWorkspace, type Section } from '../../context/WorkspaceContext'
import { useRemote } from '../../hooks/useRemote'
import { IconButton } from '../ui/Button'
import logo from '../../assets/abcell-pro.jpg'

const navigation: { id: Section; label: string; icon: typeof BarChart3 }[] = [
  { id: 'dashboard', label: 'Panel', icon: BarChart3 },
  { id: 'orders', label: 'Órdenes', icon: ClipboardList },
  { id: 'new-order', label: 'Nueva orden', icon: Plus },
  { id: 'inventory', label: 'Inventario', icon: Boxes },
  { id: 'catalog', label: 'Catálogo / Ubicaciones', icon: PackageSearch },
  { id: 'clients', label: 'Clientes', icon: UsersRound },
  { id: 'cash', label: 'Caja', icon: WalletCards },
  { id: 'android', label: 'Utilidades Android', icon: Smartphone },
  { id: 'settings', label: 'Configuración', icon: Cog }
]

export function Sidebar({ session, onLogout }: { session: Session; onLogout: () => void }) {
  const { section, navigate, theme, changeTheme } = useWorkspace()
  const status = useRemote(() => Promise.all([window.api.android.devices(), window.api.printers.status()]).then(([adb, printer]) => ({ adb, printer })), [])
  const connected = status.data?.adb.dispositivos.filter((device) => device.estado === 'device').length ?? 0

  return <aside className="sidebar">
    <div className="sidebar-brand"><img src={logo} alt="ABCell Pro" /><div><strong>ABCell Pro</strong><span>Gestión de taller</span></div></div>
    <div className="sidebar-date">{new Intl.DateTimeFormat('es-MX', { dateStyle: 'full' }).format(new Date())}</div>
    <nav className="sidebar-nav" aria-label="Navegación principal">
      {navigation.map((item) => <button key={item.id} type="button" className={section === item.id ? 'nav-item active' : 'nav-item'} aria-current={section === item.id ? 'page' : undefined} title={item.label} onClick={() => navigate(item.id)}><item.icon size={19} aria-hidden="true" /><span>{item.label}</span><ChevronRight size={15} className="nav-chevron" aria-hidden="true" /></button>)}
    </nav>
    <div className="sidebar-status" aria-label="Estado del sistema">
      <div title={status.data?.adb.mensaje}><span className={status.data?.adb.adb_ok ? 'status-dot online' : 'status-dot'}>{status.data?.adb.adb_ok ? <Wifi size={13} /> : <WifiOff size={13} />}</span><p><strong>ADB</strong><small>{status.loading ? 'Consultando…' : status.data?.adb.adb_ok ? `${connected} equipo(s) listo(s)` : 'No localizado'}</small></p></div>
      <div title={status.data?.printer.message}><span className={status.data?.printer.ok ? 'status-dot online' : 'status-dot'}><Printer size={13} /></span><p><strong>Impresora</strong><small>{status.loading ? 'Consultando…' : status.data?.printer.defaultName || 'No predeterminada'}</small></p></div>
    </div>
    <div className="sidebar-session"><CircleUserRound size={21} /><div><strong>{session.technician || session.username}</strong><span>{session.isMaster ? 'Sesión maestra' : 'Técnico · sesión local'}</span></div><IconButton icon={LogOut} label="Cerrar sesión" onClick={onLogout} /></div>
    <button type="button" className="theme-toggle" onClick={() => void changeTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={`Cambiar a tema ${theme === 'dark' ? 'claro' : 'oscuro'}`}>{theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}<span>Tema {theme === 'dark' ? 'claro' : 'oscuro'}</span></button>
    <div className="sidebar-mark"><Wrench size={13} /><span>Datos locales · Sin nube</span></div>
  </aside>
}
