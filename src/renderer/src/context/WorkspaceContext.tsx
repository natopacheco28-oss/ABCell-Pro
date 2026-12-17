import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { errorMessage, type DiagnosticoBorrador, type ThemeName } from '@shared/api'

export type Section = 'dashboard' | 'orders' | 'new-order' | 'inventory' | 'catalog' | 'clients' | 'cash' | 'android' | 'settings'
export type ToastTone = 'success' | 'error' | 'info'

export interface ToastMessage {
  id: number
  message: string
  tone: ToastTone
}

interface WorkspaceValue {
  section: Section
  navigate: (section: Section) => void
  selectedFolio: number | null
  selectOrder: (folio: number | null) => void
  androidDraft: DiagnosticoBorrador | null
  consumeAndroidDraft: () => DiagnosticoBorrador | null
  setAndroidDraft: (draft: DiagnosticoBorrador) => void
  refreshVersion: number
  refreshAll: () => void
  toasts: ToastMessage[]
  notify: (message: string, tone?: ToastTone) => void
  dismissToast: (id: number) => void
  theme: ThemeName
  changeTheme: (theme: ThemeName) => Promise<void>
  hasMasterCode: boolean
  setHasMasterCode: (configured: boolean) => void
}

const WorkspaceContext = createContext<WorkspaceValue | null>(null)

interface ProviderProps {
  children: ReactNode
  theme: ThemeName
  onThemeChange: (theme: ThemeName) => Promise<void>
  hasMasterCode: boolean
  onMasterCodeChange: (configured: boolean) => void
}

export function WorkspaceProvider({ children, theme, onThemeChange, hasMasterCode, onMasterCodeChange }: ProviderProps) {
  const [section, setSection] = useState<Section>('dashboard')
  const [selectedFolio, setSelectedFolio] = useState<number | null>(null)
  const [androidDraft, setAndroidDraftState] = useState<DiagnosticoBorrador | null>(null)
  const [refreshVersion, setRefreshVersion] = useState(0)
  const [toasts, setToasts] = useState<ToastMessage[]>([])
  const nextToast = useRef(1)

  const dismissToast = useCallback((id: number) => {
    setToasts((items) => items.filter((item) => item.id !== id))
  }, [])

  const notify = useCallback((message: string, tone: ToastTone = 'success') => {
    const id = nextToast.current++
    setToasts((items) => [...items.slice(-3), { id, message, tone }])
    globalThis.setTimeout(() => dismissToast(id), 4800)
  }, [dismissToast])

  const changeTheme = useCallback(async (nextTheme: ThemeName) => {
    try {
      await onThemeChange(nextTheme)
      notify(`Tema ${nextTheme === 'dark' ? 'oscuro' : 'claro'} aplicado y guardado.`)
    } catch (error) {
      notify(`El tema se aplicó, pero no se pudo guardar: ${errorMessage(error)}`, 'error')
    }
  }, [onThemeChange, notify])

  const value = useMemo<WorkspaceValue>(() => ({
    section,
    navigate: setSection,
    selectedFolio,
    selectOrder: setSelectedFolio,
    androidDraft,
    consumeAndroidDraft: () => {
      const draft = androidDraft
      setAndroidDraftState(null)
      return draft
    },
    setAndroidDraft: setAndroidDraftState,
    refreshVersion,
    refreshAll: () => setRefreshVersion((version) => version + 1),
    toasts,
    notify,
    dismissToast,
    theme,
    changeTheme,
    hasMasterCode,
    setHasMasterCode: onMasterCodeChange
  }), [section, selectedFolio, androidDraft, refreshVersion, toasts, notify, dismissToast, theme, changeTheme, hasMasterCode, onMasterCodeChange])

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
}

export function useWorkspace(): WorkspaceValue {
  const value = useContext(WorkspaceContext)
  if (!value) throw new Error('useWorkspace debe utilizarse dentro de WorkspaceProvider.')
  return value
}
