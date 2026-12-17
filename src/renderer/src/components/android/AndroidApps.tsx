import { useCallback, useEffect, useMemo, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { Eraser, PackagePlus, Power, RefreshCw, Search, ShieldOff, Trash2 } from 'lucide-react'
import type { AppPaqueteAndroid } from '@shared/api'
import { useWorkspace } from '../../context/WorkspaceContext'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/Feedback'
import { Field, inputClass } from '../ui/Field'
import { Card } from '../ui/Page'
import type { AndroidChildProps } from './types'

type ActionName = 'disable' | 'enable' | 'uninstall' | 'force-stop' | 'clear-data' | 'extract-apk'

export function AndroidApps({ serial, ready, busy, run, log }: AndroidChildProps) {
  const { notify } = useWorkspace()
  const [confirm, setConfirm] = useState<{ action: ActionName; targets: string[] } | null>(null)
  const [query, setQuery] = useState('')
  const [includeSystem, setIncludeSystem] = useState(false)
  const [packages, setPackages] = useState<AppPaqueteAndroid[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [apkPath, setApkPath] = useState('')
  const [menu, setMenu] = useState<{ x: number; y: number; targets: string[] } | null>(null)
  const [actionMenuOpen, setActionMenuOpen] = useState(false)

  const loadPackages = useCallback(async () => {
    await run('apps-list', async () => {
      if (!ready || !serial) { setPackages([]); return }
      const result = await window.api.android.listPackages(serial, includeSystem)
      if (!result.ok) {
        notify(result.error || 'No se pudo listar paquetes.', 'error')
        log(`Error al listar paquetes: ${result.error || 'desconocido'}`)
        setPackages([])
        return
      }
      setPackages(result.packages)
      setSelected(new Set())
      for (const warning of result.advertencias || []) log(`Aviso: ${warning}`)
      log(`Paquetes listados: ${result.total}.`)
    })
  }, [includeSystem, log, notify, ready, run, serial])

  useEffect(() => { setPackages([]); setSelected(new Set()) }, [serial])
  useEffect(() => { if (ready && serial) void loadPackages() }, [ready, serial, includeSystem]) // eslint-disable-line react-hooks/exhaustive-deps

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return packages
    return packages.filter((item) => item.package.toLowerCase().includes(needle) || item.label.toLowerCase().includes(needle))
  }, [packages, query])

  const toggle = (pkg: string) => setSelected((current) => {
    const next = new Set(current)
    if (next.has(pkg)) next.delete(pkg); else next.add(pkg)
    return next
  })
  const toggleAll = (checked: boolean) => setSelected(checked ? new Set(visible.map((p) => p.package)) : new Set())

  const labels: Record<ActionName, string> = { disable: 'Desactivar', enable: 'Activar', uninstall: 'Desinstalar', 'force-stop': 'Forzar detención', 'clear-data': 'Borrar datos/cach', 'extract-apk': 'Extraer APK' }
  const doExecuteAction = useCallback(async (action: ActionName, targets: string[]) => {
    if (!serial || targets.length === 0) return
    await run(`app-action-${action}`, async () => {
      const results = await window.api.android.appsAction({ serial, action, packages: targets })
      let okCount = 0
      for (const result of results) {
        if (result.ok) { okCount++; log(`OK: ${result.message}`) } else { log(`Error: ${result.message}`); notify(result.message, 'error') }
      }
      if (okCount > 0) notify(`${labels[action]}: ${okCount}/${targets.length} completado(s).`)
      if (action !== 'extract-apk') await loadPackages()
    })
  }, [loadPackages, log, notify, run, serial])

  const executeAction = useCallback(async (action: ActionName, targets: string[]) => {
    if (!serial || targets.length === 0) return
    const dangerous = action === 'uninstall' || action === 'clear-data'
    if (dangerous) { setConfirm({ action, targets }); return }
    await doExecuteAction(action, targets)
  }, [doExecuteAction, serial])

  const openContextMenu = (e: ReactMouseEvent, pkg: string) => {
    e.preventDefault()
    const targets = selected.size > 0 && selected.has(pkg) ? [...selected] : [pkg]
    if (!(selected.size > 0 && selected.has(pkg))) setSelected(new Set([pkg]))
    setMenu({ x: e.clientX, y: e.clientY, targets })
  }

  const chooseApk = useCallback(async () => {
    const selectedPath = await window.api.android.chooseApk()
    if (!selectedPath.canceled && selectedPath.path) setApkPath(selectedPath.path)
  }, [])

  const installApk = useCallback(async () => {
    if (!serial || !apkPath) return
    await run('apk-install', async () => {
      log(`Instalando paquete: ${apkPath}`)
      const result = await window.api.android.installApk(serial, apkPath)
      if (result.ok) { notify(result.message); log(result.message); setApkPath(''); await loadPackages() }
      else { notify(result.message, 'error'); log(`Error: ${result.message}`) }
    })
  }, [apkPath, loadPackages, log, notify, run, serial])

  const selectedList = [...selected]

  return (
    <div className="stack" onClick={() => { setMenu(null); setActionMenuOpen(false) }}>
      <Card title="App Manager" description="Lista paquetes por ADB. Selecciona varios y usa clic derecho o el menú Acción para aplicar acciones. Las acciones peligrosas piden confirmación." actions={<Button icon={RefreshCw} loading={busy === 'apps-list'} disabled={!ready || !serial} onClick={() => void loadPackages()}>Load / Actualizar</Button>}>
        <div className="row-actions android-actions" style={{ marginBottom: 10, flexWrap: 'wrap' }}>
          <label className="checkline android-inline-check"><input type="radio" name="pkgFilter" checked={!includeSystem} onChange={() => { setIncludeSystem(false) }} /> <span>Usuario (Enabled/User)</span></label>
          <label className="checkline android-inline-check"><input type="radio" name="pkgFilter" checked={includeSystem} onChange={() => { setIncludeSystem(true) }} /> <span>System + User (All)</span></label>
          <label className="checkline android-inline-check"><input type="checkbox" checked={visible.length > 0 && visible.every((p) => selected.has(p.package))} onChange={(e) => toggleAll(e.target.checked)} /> <span>Select all ({visible.length})</span></label>
        </div>
        <div className="toolbar-grid android-toolbar">
          <Field id="apps-search" label="Search">
            <div className="input-with-icon"><Search size={16} aria-hidden="true" /><input id="apps-search" className={inputClass} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar paquete o app..." /><button type="button" className="input-clear-btn" onClick={() => setQuery('')} aria-label="Limpiar bsqueda"></button></div>
          </Field>
        </div>

        {visible.length === 0 ? <EmptyState title={ready ? 'Sin paquetes para mostrar' : 'Selecciona un equipo listo'} description={ready ? 'No se encontraron paquetes con el filtro actual.' : 'Conecta un equipo Android por ADB para listar aplicaciones.'} /> : (
          <div className="table-wrap">
            <table className="data-table compact-table">
              <thead><tr>
                <th className="col-select"><input type="checkbox" aria-label="Seleccionar visibles" checked={visible.length > 0 && visible.every((p) => selected.has(p.package))} onChange={(e) => toggleAll(e.target.checked)} /></th>
                <th>Package name</th><th>App name</th><th>Tipo</th><th>Estado</th>
              </tr></thead>
              <tbody>
                {visible.map((item) => (
                  <tr key={item.package} onContextMenu={(e) => openContextMenu(e, item.package)} className={selected.has(item.package) ? 'row-selected' : ''}>
                    <td><input type="checkbox" aria-label={`Seleccionar ${item.package}`} checked={selected.has(item.package)} onChange={() => toggle(item.package)} /></td>
                    <td>
                      <div className="android-package-cell">
                        <div className="android-package-icon" aria-hidden="true">{(item.label || item.package).slice(0, 1).toUpperCase()}</div>
                        <span className="cell-mono">{item.package}</span>
                      </div>
                    </td>
                    <td><strong className="entity-title">{item.label || item.package.split('.').pop()}</strong></td>
                    <td>{item.tipo}</td>
                    <td><span className={`status-pill ${item.estado === 'Activa' ? 'tone-success' : 'tone-neutral'}`}>{item.estado}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {menu ? (
          <div className="context-menu" style={{ top: menu.y, left: menu.x }} onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={() => { const t=menu.targets; setMenu(null); void executeAction('disable', t) }}>Desactivar</button>
            <button type="button" onClick={() => { const t=menu.targets; setMenu(null); void executeAction('enable', t) }}>Activar</button>
            <button type="button" onClick={() => { const t=menu.targets; setMenu(null); void executeAction('uninstall', t) }} className="danger">Desinstalar</button>
            <button type="button" onClick={() => { const t=menu.targets; setMenu(null); void executeAction('force-stop', t) }}>Forzar detención</button>
            <button type="button" onClick={() => { const t=menu.targets; setMenu(null); void executeAction('clear-data', t) }}>Limpiar datos/cach</button>
            <button type="button" onClick={() => { const t=menu.targets; setMenu(null); void executeAction('extract-apk', t) }}>Extraer APK</button>
          </div>
        ) : null}

        <div className="android-action-footer">
          <div className="action-menu-wrap">
            <Button variant="secondary" disabled={!ready} onClick={(e) => { e.stopPropagation(); setActionMenuOpen((v) => !v) }}>Action ({selectedList.length} items)</Button>
            {actionMenuOpen ? (
              <div className="action-menu" onClick={(e) => e.stopPropagation()}>
                <button type="button" onClick={() => { setActionMenuOpen(false); void executeAction('disable', selectedList) }}>Desactivar seleccionados</button>
                <button type="button" onClick={() => { setActionMenuOpen(false); void executeAction('enable', selectedList) }}>Activar seleccionados</button>
                <button type="button" onClick={() => { setActionMenuOpen(false); void executeAction('force-stop', selectedList) }}>Forzar detención</button>
                <button type="button" onClick={() => { setActionMenuOpen(false); void executeAction('clear-data', selectedList) }}>Limpiar datos/cach</button>
                <button type="button" onClick={() => { setActionMenuOpen(false); void executeAction('extract-apk', selectedList) }}>Extraer APK</button>
              </div>
            ) : null}
          </div>
          <div className="row-actions">
            <Button variant="danger" icon={Trash2} disabled={!ready || selectedList.length === 0 || busy !== ''} onClick={() => void executeAction('uninstall', selectedList)}>Delete bloatwares</Button>
            <Button variant="secondary" icon={PackagePlus} onClick={() => void chooseApk()}>Install APK/xAPK/APKs</Button>
            <Button icon={PackagePlus} loading={busy === 'apk-install'} disabled={!ready || !apkPath} onClick={() => void installApk()}>Instalar seleccionado</Button>
          </div>
        </div>
        <p className="field-hint">{selectedList.length} seleccionado(s). Clic derecho sobre una fila para acciones. El cono es fallback visual seguro (extraccin real de cono requiere herramienta externa).</p>
      </Card>

      <Card title="Instalar APK / XAPK / APKS" description="Selecciona un paquete local e instlalo por ADB. Soporta .apk, .xapk, .apks y .zip (con APKs dentro).">
        <div className="toolbar-grid android-toolbar">
          <Field id="apk-path" label="Archivo seleccionado">
            <input id="apk-path" className={inputClass} value={apkPath} readOnly placeholder="Ningn archivo seleccionado" />
          </Field>
          <div className="row-actions align-end">
            <Button variant="secondary" icon={PackagePlus} onClick={() => void chooseApk()}>Elegir archivo</Button>
            <Button icon={PackagePlus} loading={busy === 'apk-install'} disabled={!ready || !apkPath} onClick={() => void installApk()}>Instalar</Button>
          </div>
        </div>
      </Card>

      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.action === 'uninstall' ? 'Confirmar desinstalacin' : 'Confirmar borrado de datos'}
        description={confirm ? `Se aplicar "${labels[confirm.action]}" a ${confirm.targets.length} paquete(s). Esta accin puede afectar datos del usuario.` : ''}
        danger
        confirmLabel={confirm ? labels[confirm.action] : 'Confirmar'}
        onClose={() => setConfirm(null)}
        onConfirm={() => { const c = confirm; setConfirm(null); if (c) void doExecuteAction(c.action, c.targets) }}
      />
    </div>
  )
}



