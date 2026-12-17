import { Database, Download, FileImage, FolderOpen, HardDrive, ImageOff, KeyRound, Moon, Printer, RefreshCw, Save, ShieldCheck, Sun, Upload, Wifi } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { errorMessage, type AppPaths, type ConfiguracionTallerInput, type OpenablePath } from '@shared/api'
import { CREDITO_DESARROLLADOR, GARANTIA_EJEMPLO } from '../lib/constants'
import { useWorkspace } from '../context/WorkspaceContext'
import { useRemote } from '../hooks/useRemote'
import { BusinessCredentialsDialog, ChangeMasterKeyDialog, MasterCodeDialog } from '../components/settings/MasterDialogs'
import { Button } from '../components/ui/Button'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { Field, inputClass, selectClass, textareaClass } from '../components/ui/Field'
import { ErrorState, InlineError, LoadingState } from '../components/ui/Feedback'
import { Card, PageHeader } from '../components/ui/Page'

const emptyConfig: ConfiguracionTallerInput = {
  nombre_establecimiento: '', telefono: '', direccion: '', logo_path: '', politicas_garantia: '',
  texto_agradecimiento: '', simbolo_moneda: '$', codigo_pais: '52', plantilla_recibido: '',
  plantilla_listo: '', plantilla_recordatorio: '', plantilla_custom: '', theme: 'dark'
}

export function SettingsScreen() {
  const { theme, changeTheme, notify, refreshAll, hasMasterCode } = useWorkspace()
  const config = useRemote(() => window.api.config.get(), [])
  const printers = useRemote(() => window.api.printers.status(), [])
  const paths = useRemote(() => window.api.paths.get(), [])
  const [form, setForm] = useState<ConfiguracionTallerInput>(emptyConfig)
  const [logoPreview, setLogoPreview] = useState('')
  const [printerName, setPrinterName] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [warrantyConfirm, setWarrantyConfirm] = useState(false)
  const [codeDialog, setCodeDialog] = useState(false)
  const [credentialsDialog, setCredentialsDialog] = useState(false)
  const [masterKeyDialog, setMasterKeyDialog] = useState(false)
  const [resetDbConfirm, setResetDbConfirm] = useState(false)
  const [factoryConfirm, setFactoryConfirm] = useState(false)
  const [importPath, setImportPath] = useState('')
  const [restorePath, setRestorePath] = useState('')

  useEffect(() => {
    if (!config.data) return
    const { logo_data_url, ...input } = config.data
    setForm(input); setLogoPreview(logo_data_url)
  }, [config.data])
  useEffect(() => { if (printers.data) setPrinterName(printers.data.defaultName || printers?.data?.printers[0]?.name || '') }, [printers.data])
  useEffect(() => { setForm((current) => ({ ...current, theme })) }, [theme])

  const set = <K extends keyof ConfiguracionTallerInput>(key: K, value: ConfiguracionTallerInput[K]) => setForm((current) => ({ ...current, [key]: value }))
  const run = async (key: string, operation: () => Promise<void>) => {
    setBusy(key); setError('')
    try { await operation() } catch (reason) { setError(errorMessage(reason)); notify(errorMessage(reason), 'error') } finally { setBusy('') }
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!form.nombre_establecimiento.trim()) { setError('Escribe el nombre del taller.'); return }
    if (!form.codigo_pais.trim()) { setError('Indica el código de país para WhatsApp.'); return }
    await run('save', async () => {
      const updated = await window.api.config.update({ ...form, nombre_establecimiento: form.nombre_establecimiento.trim() })
      const { logo_data_url, ...input } = updated
      setForm(input); setLogoPreview(logo_data_url); notify('Configuración guardada correctamente.'); refreshAll()
    })
  }

  const pathLabels: { key: OpenablePath; label: string; value: (paths: AppPaths) => string }[] = [
    { key: 'data', label: 'Carpeta de datos', value: (item) => item.data },
    { key: 'database', label: 'Base de datos activa', value: (item) => item.database },
    { key: 'backups', label: 'Respaldos', value: (item) => item.backups },
    { key: 'tickets', label: 'Tickets digitales', value: (item) => item.tickets },
    { key: 'captures', label: 'Capturas Android', value: (item) => item.captures }
  ]

  if (config.loading && !config.data) return <div className="page"><LoadingState label="Cargando configuración del taller…" /></div>
  if (config.error && !config.data) return <div className="page"><ErrorState message={config.error} onRetry={() => void config.reload()} /></div>

  return <div className="page settings-page">
    <PageHeader eyebrow="Preferencias locales" title="Configuración del taller" description="Guarda los cambios antes de imprimir o generar tickets. Los datos se conservan localmente." actions={<Button variant="primary" icon={Save} loading={busy === 'save'} onClick={() => document.getElementById('settings-submit')?.click()}>Guardar configuración</Button>} />
    <InlineError message={error} />
    <form onSubmit={save} className="settings-form">
      <Card title="Identidad y garantía" description="Estos datos encabezan las notas impresas y los tickets digitales.">
        <div className="form-grid two-columns">
          <Field id="settings-name" label="Nombre del negocio" required><input id="settings-name" className={inputClass} value={form.nombre_establecimiento} onChange={(event) => set('nombre_establecimiento', event.target.value)} required /></Field>
          <Field id="settings-phone" label="Teléfono / WhatsApp"><input id="settings-phone" className={inputClass} value={form.telefono} onChange={(event) => set('telefono', event.target.value)} /></Field>
          <Field id="settings-address" label="Dirección" className="span-two"><input id="settings-address" className={inputClass} value={form.direccion} onChange={(event) => set('direccion', event.target.value)} /></Field>
          <Field id="settings-currency" label="Símbolo de moneda"><input id="settings-currency" className={inputClass} value={form.simbolo_moneda} onChange={(event) => set('simbolo_moneda', event.target.value)} maxLength={4} /></Field>
          <Field id="settings-thanks" label="Texto de agradecimiento"><input id="settings-thanks" className={inputClass} value={form.texto_agradecimiento} onChange={(event) => set('texto_agradecimiento', event.target.value)} /></Field>
          <Field id="settings-warranty" label="Políticas de garantía" className="span-two" hint="Se imprimen al final de cada nota. Déjalas vacías para omitirlas."><textarea id="settings-warranty" className={textareaClass} rows={6} value={form.politicas_garantia} onChange={(event) => set('politicas_garantia', event.target.value)} /></Field>
        </div>
        <Button icon={FileImage} onClick={() => form.politicas_garantia.trim() ? setWarrantyConfirm(true) : set('politicas_garantia', GARANTIA_EJEMPLO)}>Insertar garantía de ejemplo</Button>
      </Card>

      <Card title="Logo del taller" description="El selector y la copia de la imagen se procesan mediante IPC; el renderer no accede al sistema de archivos.">
        <div className="logo-settings">
          <div className="logo-preview">{logoPreview ? <img src={logoPreview} alt="Logo actual del taller" /> : <ImageOff size={30} aria-label="Sin logo" />}</div>
          <div><code>{form.logo_path || 'Sin logo personalizado'}</code><div className="button-row"><Button icon={FileImage} loading={busy === 'logo'} onClick={() => void run('logo', async () => {
            const selection = await window.api.config.chooseLogo()
            if (selection.canceled || !selection.path) return
            set('logo_path', selection.path); setLogoPreview(selection.dataUrl ?? '')
          })}>Elegir logo</Button><Button icon={ImageOff} disabled={!form.logo_path && !logoPreview} onClick={() => { set('logo_path', ''); setLogoPreview(''); notify('El logo se quitará al guardar la configuración.', 'info') }}>Quitar logo</Button></div></div>
        </div>
      </Card>

      <Card title="Impresora de tickets" description="Consulta las impresoras del sistema y selecciona la predeterminada antes de probar." actions={<Button icon={RefreshCw} onClick={() => void printers.reload()}>Detectar</Button>}>
        {printers.loading && !printers.data ? <LoadingState label="Consultando impresoras…" /> : null}{printers.error ? <ErrorState message={printers.error} onRetry={() => void printers.reload()} /> : null}
        {printers.data ? <><p className={printers.data.ok ? 'success-text' : 'warning-text'}>{printers.data.message}</p><div className="inline-form"><Field id="settings-printer" label="Impresora seleccionada"><select id="settings-printer" className={selectClass} value={printerName} onChange={(event) => setPrinterName(event.target.value)}>{printers.data.printers.length === 0 ? <option value="">Sin impresoras detectadas</option> : null}{printers.data.printers.map((printer) => <option key={printer.name} value={printer.name}>{printer.name} · {printer.format}{printer.isDefault ? ' · Predeterminada' : ''}</option>)}</select></Field><Button icon={Printer} disabled={!printerName || busy !== ''} loading={busy === 'default-printer'} onClick={() => void run('default-printer', async () => { const result = await window.api.printers.setDefault(printerName); if (!result.ok) throw new Error(result.message); notify(result.message); await printers.reload() })}>Establecer predeterminada</Button><Button icon={Printer} loading={busy === 'test-printer'} disabled={busy !== ''} onClick={() => void run('test-printer', async () => { const result = await window.api.printers.test(); if (!result.ok) throw new Error(result.message); notify(result.message); await printers.reload() })}>Probar impresión</Button></div></> : null}
      </Card>

      <Card title="Apariencia" description="El tema se aplica de inmediato y se conserva para la siguiente sesión."><div className="theme-options"><button type="button" className={theme === 'light' ? 'theme-option active' : 'theme-option'} aria-pressed={theme === 'light'} onClick={() => void changeTheme('light')}><Sun size={22} /><span><strong>Claro</strong><small>Fondo #F8FAFC · superficies blancas</small></span></button><button type="button" className={theme === 'dark' ? 'theme-option active' : 'theme-option'} aria-pressed={theme === 'dark'} onClick={() => void changeTheme('dark')}><Moon size={22} /><span><strong>Oscuro</strong><small>Fondo #0E1621 · superficies #16202E</small></span></button></div></Card>

      <Card title="WhatsApp y plantillas" description="Variables disponibles: {cliente}, {negocio}, {equipo}, {folio}, {falla}, {total}, {anticipo} y {saldo}.">
        <div className="form-grid two-columns">
          <Field id="settings-country" label="Código de país" hint="Para números locales de 10 dígitos; por ejemplo, 52 para México."><input id="settings-country" className={inputClass} value={form.codigo_pais} onChange={(event) => set('codigo_pais', event.target.value.replace(/\D/g, ''))} inputMode="numeric" /></Field>
          <Field id="template-received" label="Equipo recibido" className="span-two"><textarea id="template-received" className={textareaClass} rows={3} value={form.plantilla_recibido} onChange={(event) => set('plantilla_recibido', event.target.value)} /></Field>
          <Field id="template-ready" label="Listo para entregar" className="span-two"><textarea id="template-ready" className={textareaClass} rows={3} value={form.plantilla_listo} onChange={(event) => set('plantilla_listo', event.target.value)} /></Field>
          <Field id="template-reminder" label="Recordatorio" className="span-two"><textarea id="template-reminder" className={textareaClass} rows={3} value={form.plantilla_recordatorio} onChange={(event) => set('plantilla_recordatorio', event.target.value)} /></Field>
          <Field id="template-custom" label="Mensaje personalizado" className="span-two"><textarea id="template-custom" className={textareaClass} rows={3} value={form.plantilla_custom} onChange={(event) => set('plantilla_custom', event.target.value)} /></Field>
        </div>
      </Card>

      <Card title="Importar base del ABCell Pro original" description="Selecciona una base SQLite mediante el diálogo. El backend debe validarla, respaldar la actual y copiar los datos sin modificar el archivo fuente.">
        <Button icon={Upload} loading={busy === 'choose-import'} disabled={busy !== ''} onClick={() => void run('choose-import', async () => { const selection = await window.api.config.chooseLegacyDatabase(); if (!selection.canceled && selection.path) setImportPath(selection.path) })}>Seleccionar base original</Button>
      </Card>

      <Card title="Respaldos y restauración" description="Crea copias de seguridad antes del mantenimiento. Restaurar reemplaza la base activa y requiere confirmación.">
        <div className="button-row"><Button icon={Download} loading={busy === 'backup'} disabled={busy !== ''} onClick={() => void run('backup', async () => { const result = await window.api.backup.create(); if (!result.ok || !result.data) throw new Error(result.message); notify(`${result.message} ${result.data.path}`) })}>Crear respaldo ahora</Button><Button icon={Upload} loading={busy === 'choose-restore'} disabled={busy !== ''} onClick={() => void run('choose-restore', async () => { const selection = await window.api.backup.chooseRestore(); if (!selection.canceled && selection.path) setRestorePath(selection.path) })}>Seleccionar respaldo para restaurar</Button></div>
      </Card>

      <Card title="Seguridad y acceso" description="Cambia credenciales de acceso y el código maestro de protección. Los cambios sensibles requieren la clave maestra.">
        <div className="button-row">
          <Button icon={KeyRound} onClick={() => setCredentialsDialog(true)}>Crear / cambiar usuario y contraseña</Button>
          <Button icon={KeyRound} onClick={() => setMasterKeyDialog(true)}>Cambiar clave maestra</Button>
          <Button icon={KeyRound} onClick={() => setCodeDialog(true)}>{hasMasterCode ? 'Cambiar código maestro (acciones)' : 'Crear código maestro (acciones)'}</Button>
        </div>
        <p className="field-hint">La clave maestra nunca se muestra en pantalla.</p>
      </Card>

      <Card title="Reinicio y datos locales" description="Acciones destructivas. Se solicitará el código maestro de acciones y confirmación exacta.">
        <div className="confirm-warning danger"><ShieldCheck size={20} /><p>Usa estas opciones solo si estás seguro. "Empezar de cero" reinicia la base de datos del taller. "Borrar todo" también elimina configuración y modificaciones locales del usuario.</p></div>
        <div className="button-row">
          <Button variant="danger" icon={Database} onClick={() => setResetDbConfirm(true)}>Eliminar base de datos y empezar de cero</Button>
          <Button variant="danger" icon={Database} onClick={() => setFactoryConfirm(true)}>Borrar BD y todas las modificaciones del usuario</Button>
        </div>
      </Card>

      <Card title="Rutas de datos" description="Abre las ubicaciones reales utilizadas por el proceso principal.">
        {paths.loading && !paths.data ? <LoadingState label="Consultando rutas…" /> : null}{paths.error ? <ErrorState message={paths.error} onRetry={() => void paths.reload()} /> : null}
        {paths.data ? <div className="paths-list">{pathLabels.map((item) => <div key={item.key}><HardDrive size={17} /><div><strong>{item.label}</strong><code>{item.value(paths.data as AppPaths)}</code></div><Button icon={FolderOpen} loading={busy === `path-${item.key}`} onClick={() => void run(`path-${item.key}`, async () => { const result = await window.api.paths.open(item.key); if (!result.ok) throw new Error(result.message); notify(result.message) })}>Abrir</Button></div>)}</div> : null}
      </Card>
      <button id="settings-submit" type="submit" className="sr-only">Guardar configuración</button>
    </form>
    <footer className="developer-credit"><ShieldCheck size={18} /><span>{CREDITO_DESARROLLADOR}</span></footer>

    <ConfirmDialog open={warrantyConfirm} title="Reemplazar políticas de garantía" description="Ya escribiste una garantía. El ejemplo sustituirá el texto actual al confirmar." confirmLabel="Reemplazar texto" onClose={() => setWarrantyConfirm(false)} onConfirm={() => { set('politicas_garantia', GARANTIA_EJEMPLO); setWarrantyConfirm(false) }} />
    <BusinessCredentialsDialog open={credentialsDialog} hwid={paths.data?.data ? 'esta PC' : 'esta PC'} onClose={() => { setCredentialsDialog(false); refreshAll() }} />
    <ChangeMasterKeyDialog open={masterKeyDialog} onClose={() => setMasterKeyDialog(false)} />
    <MasterCodeDialog open={codeDialog} onClose={() => setCodeDialog(false)} />
    <ConfirmDialog open={Boolean(importPath)} title="Importar base de datos original" description={`Se importará «${importPath}». El archivo fuente no se modificará. Antes de sustituir la base activa, el backend debe validar el origen y crear un respaldo.`} confirmLabel="Validar e importar" danger confirmationText="IMPORTAR" loading={busy === 'import'} error={error} onClose={() => { setImportPath(''); setError('') }} onConfirm={() => void run('import', async () => {
      const result = await window.api.config.importLegacyDatabase(importPath)
      if (!result.ok || !result.data) throw new Error(result.message)
      notify(`${result.message} Respaldo: ${result.data.backupPath}`); setImportPath(''); refreshAll(); await config.reload()
    })} />
    <ConfirmDialog open={Boolean(restorePath)} title="Restaurar respaldo" description={`Se reemplazará la base activa con «${restorePath}». Cierra otras operaciones antes de continuar.`} confirmLabel="Restaurar base de datos" danger requireCode={hasMasterCode} confirmationText="RESTAURAR" loading={busy === 'restore'} error={error} onClose={() => { setRestorePath(''); setError('') }} onConfirm={(code) => void run('restore', async () => {
      const result = await window.api.backup.restore(restorePath, code)
      if (!result.ok) throw new Error(result.message)
      notify(result.message); setRestorePath(''); refreshAll(); await config.reload()
    })} />
    <ConfirmDialog open={resetDbConfirm} title="Eliminar base de datos y empezar de cero" description="Se borrarán órdenes, pagos, inventario, catálogo y ubicaciones, y se restaurarán los datos iniciales. Se creará un respaldo automático antes de borrar." confirmLabel="Eliminar base de datos" danger requireCode={hasMasterCode} confirmationText="RESTABLECER TODO" loading={busy === 'reset-db'} error={error} onClose={() => { setResetDbConfirm(false); setError('') }} onConfirm={(code) => void run('reset-db', async () => {
      const result = await window.api.security.resetDatabase({ code, confirmation: 'RESTABLECER TODO' })
      if (!result.ok) throw new Error(result.message)
      const backup = result.data?.path ? ` Respaldo: ${result.data.path}` : ''
      notify(`${result.message}${backup}`); setResetDbConfirm(false); refreshAll(); await config.reload()
    })} />
    <ConfirmDialog open={factoryConfirm} title="Borrar base de datos y todas las modificaciones" description="Se eliminarán la base de datos, configuración, logo, respaldos, tickets/capturas y credenciales/licencia locales. La aplicación quedará como recién instalada en esta PC." confirmLabel="Borrar todo" danger requireCode={hasMasterCode} confirmationText="BORRAR TODO" loading={busy === 'factory-reset'} error={error} onClose={() => { setFactoryConfirm(false); setError('') }} onConfirm={(code) => void run('factory-reset', async () => {
      const result = await window.api.security.factoryReset({ code, confirmation: 'BORRAR TODO' })
      if (!result.ok) throw new Error(result.message)
      const backup = result.data?.path ? ` Respaldo: ${result.data.path}` : ''
      notify(`${result.message}${backup}`); setFactoryConfirm(false); refreshAll(); await config.reload()
    })} />
  </div>
}
