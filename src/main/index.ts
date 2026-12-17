import { app, BrowserWindow, dialog, shell } from 'electron'
import { join } from 'node:path'
import { optimizer, is } from '@electron-toolkit/utils'
import { resolveAppPaths } from './paths'
import { registerIpc, type ApplicationServices } from './ipc'

let mainWindow: BrowserWindow | null = null
let services: ApplicationServices | null = null

function createWindow(): BrowserWindow {
  const paths = resolveAppPaths()
  const window = new BrowserWindow({
    title: 'ABCell Pro V1.1.0',
    width: 1440,
    height: 900,
    minWidth: 1000,
    minHeight: 680,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#0E1621',
    icon: join(paths.assetsDirectory, 'abcell-pro.ico'),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      safeDialogs: true,
      navigateOnDragDrop: false
    }
  })

  window.on('ready-to-show', () => window.show())
  window.on('closed', () => {
    if (mainWindow === window) mainWindow = null
  })

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  window.webContents.on('will-navigate', (event, url) => {
    const current = window.webContents.getURL()
    if (url !== current) event.preventDefault()
  })

  if (is.dev && process.env.ELECTRON_RENDERER_URL) {
    void window.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return window
}

const hasLock = app.requestSingleInstanceLock()
if (!hasLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })

  app.whenReady().then(() => {
    app.on('browser-window-created', (_, window) => optimizer.watchWindowShortcuts(window))

    try {
      services = registerIpc(resolveAppPaths())
      mainWindow = createWindow()
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      dialog.showErrorBox('ABCell Pro no pudo iniciar', message)
      app.quit()
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0 && services) mainWindow = createWindow()
    })
  }).catch((error: unknown) => {
    dialog.showErrorBox('ABCell Pro no pudo iniciar', String(error))
    app.quit()
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('before-quit', () => {
    services?.close()
    services = null
  })
}
