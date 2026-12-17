import { useEffect, useState } from 'react'
import type { Session } from '@shared/api'
import { useWorkspace } from '../../context/WorkspaceContext'
import { AndroidScreen } from '../../screens/AndroidScreen'
import { CashScreen } from '../../screens/CashScreen'
import { CatalogScreen } from '../../screens/CatalogScreen'
import { ClientsScreen } from '../../screens/ClientsScreen'
import { DashboardScreen } from '../../screens/DashboardScreen'
import { InventoryScreen } from '../../screens/InventoryScreen'
import { NewOrderScreen } from '../../screens/NewOrderScreen'
import { OrdersScreen } from '../../screens/OrdersScreen'
import { SettingsScreen } from '../../screens/SettingsScreen'
import { ChangeMasterKeyDialog, ChangeUsernameDialog } from '../settings/MasterDialogs'
import { SnackbarRegion } from '../ui/Feedback'
import { OrderInspector } from './OrderInspector'
import { Sidebar } from './Sidebar'

export function AppShell({ session, hwid, onLogout }: { session: Session; hwid: string; onLogout: () => void }) {
  const { section, selectOrder, refreshAll } = useWorkspace()
  const [changeUserOpen, setChangeUserOpen] = useState(false)
  const [changeMasterOpen, setChangeMasterOpen] = useState(false)

  useEffect(() => {
    const shortcuts = (event: KeyboardEvent) => {
      if (!event.ctrlKey || event.altKey || event.shiftKey) return
      const key = event.key.toLowerCase()
      if (key === 'm') {
        event.preventDefault()
        setChangeUserOpen(true)
      }
      if (key === 'p') {
        event.preventDefault()
        setChangeMasterOpen(true)
      }
    }
    window.addEventListener('keydown', shortcuts)
    return () => window.removeEventListener('keydown', shortcuts)
  }, [])

  const screen = () => {
    switch (section) {
      case 'dashboard': return <DashboardScreen />
      case 'orders': return <OrdersScreen />
      case 'new-order': return <NewOrderScreen />
      case 'inventory': return <InventoryScreen />
      case 'catalog': return <CatalogScreen />
      case 'clients': return <ClientsScreen />
      case 'cash': return <CashScreen />
      case 'android': return <AndroidScreen />
      case 'settings': return <SettingsScreen />
    }
  }

  return <div className="workspace">
    <a className="skip-link" href="#main-content">Saltar al contenido principal</a>
    <Sidebar session={session} onLogout={onLogout} />
    <main id="main-content" className="main-content" tabIndex={-1}>{screen()}</main>
    <OrderInspector onClose={() => selectOrder(null)} />
    <SnackbarRegion />
    <ChangeUsernameDialog open={changeUserOpen} onClose={() => { setChangeUserOpen(false); refreshAll() }} />
    <ChangeMasterKeyDialog open={changeMasterOpen} onClose={() => { setChangeMasterOpen(false); refreshAll() }} />
  </div>
}
