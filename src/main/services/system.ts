import { BrowserWindow, ClipboardItem, clipboard, dialog, shell } from 'electron'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { isAbsolute, relative, resolve } from 'node:path'

function activeWindow(): BrowserWindow | undefined {
  return BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
}

function isInside(parent: string, candidate: string): boolean {
  const path = relative(resolve(parent), resolve(candidate))
  return path === '' || (!path.startsWith('..') && !isAbsolute(path))
}

export class SystemService {
  constructor(private readonly dataDirectory: string) {}

  private assertLocalArtifact(path: string): string {
    if (typeof path !== 'string' || !path.trim()) throw new Error('La ruta del archivo es obligatoria.')
    const resolved = resolve(path)
    if (!isInside(this.dataDirectory, resolved)) {
      throw new Error('Solo se pueden abrir archivos generados dentro de la carpeta de datos de ABCell Pro.')
    }
    if (!existsSync(resolved) || !statSync(resolved).isFile()) {
      throw new Error('El archivo solicitado no existe.')
    }
    return resolved
  }

  async pickLegacyDatabase(): Promise<string | null> {
    const window = activeWindow()
    if (!window) return null
    const result = await dialog.showOpenDialog(window, {
      title: 'Seleccionar base de datos ABCell Pro',
      buttonLabel: 'Validar e importar copia',
      properties: ['openFile'],
      filters: [
        { name: 'Base de datos SQLite', extensions: ['db', 'sqlite', 'sqlite3'] },
        { name: 'Todos los archivos', extensions: ['*'] }
      ]
    })
    return result.canceled ? null : (result.filePaths[0] ?? null)
  }

  async pickLogo(): Promise<string | null> {
    const window = activeWindow()
    if (!window) return null
    const result = await dialog.showOpenDialog(window, {
      title: 'Seleccionar logotipo del taller',
      properties: ['openFile'],
      filters: [{ name: 'Imágenes', extensions: ['png', 'jpg', 'jpeg', 'webp'] }]
    })
    return result.canceled ? null : (result.filePaths[0] ?? null)
  }

  async pickBackup(): Promise<string | null> {
    return this.pickLegacyDatabase()
  }


  async pickApkPackage(): Promise<string | null> {
    const window = activeWindow()
    if (!window) return null
    const result = await dialog.showOpenDialog(window, {
      title: 'Selecciona un paquete Android',
      filters: [
        { name: 'Paquetes Android', extensions: ['apk', 'xapk', 'apks', 'zip'] },
        { name: 'Todos los archivos', extensions: ['*'] }
      ],
      properties: ['openFile']
    })
    if (result.canceled) return null
    const file = result.filePaths[0]
    return file ? resolve(file) : null
  }

  async pickFolder(): Promise<string | null> {
    const window = activeWindow()
    const options = {
      title: 'Seleccionar carpeta de respaldo',
      properties: ['openDirectory', 'createDirectory'] as Array<'openDirectory' | 'createDirectory'>
    }
    const result = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options)
    if (result.canceled) return null
    const folder = result.filePaths[0]
    return folder ? resolve(folder) : null
  }
  async openArtifact(path: string): Promise<string> {
    const resolved = this.assertLocalArtifact(path)
    const error = await shell.openPath(resolved)
    if (error) throw new Error(`Windows no pudo abrir el archivo: ${error}`)
    return resolved
  }

  showArtifactInFolder(path: string): string {
    const resolved = this.assertLocalArtifact(path)
    shell.showItemInFolder(resolved)
    return resolved
  }

  async copyImage(path: string): Promise<void> {
    const resolved = this.assertLocalArtifact(path)
    const content = readFileSync(resolved)
    if (content.length === 0) throw new Error('La imagen está vacía y no se copió.')
    const item = new ClipboardItem({
      'image/png': new Blob([new Uint8Array(content)], { type: 'image/png' })
    })
    await clipboard.write([item])
  }

  async copyText(text: string): Promise<void> {
    if (typeof text !== 'string') throw new Error('El texto a copiar no es válido.')
    if (text.length > 2_000_000) throw new Error('El texto excede el límite permitido para el portapapeles.')
    await clipboard.writeText(text)
  }
}
