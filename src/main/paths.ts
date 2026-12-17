import { app } from 'electron'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'

export interface AppPaths {
  dataDirectory: string
  databaseFile: string
  configFile: string
  licenseFile: string
  resourcesDirectory: string
  scriptsDirectory: string
  assetsDirectory: string
}

function createDataDirectory(): string {
  const diagnosticDirectory = (process.env.ABCELL_DATA_DIR ?? '').trim()
  if (diagnosticDirectory) {
    mkdirSync(diagnosticDirectory, { recursive: true })
    return diagnosticDirectory
  }

  const portable = app.isPackaged
    ? join(dirname(app.getPath('exe')), 'data')
    : join(app.getAppPath(), 'data')

  try {
    mkdirSync(portable, { recursive: true })
    return portable
  } catch {
    const localAppData = process.env.LOCALAPPDATA ?? app.getPath('appData')
    const fallback = join(localAppData, 'ABCell_Gestion_Taller_Electron')
    mkdirSync(fallback, { recursive: true })
    return fallback
  }
}

export function resolveAppPaths(): AppPaths {
  const dataDirectory = createDataDirectory()
  const resourcesDirectory = app.isPackaged
    ? process.resourcesPath
    : join(app.getAppPath(), 'resources')

  return {
    dataDirectory,
    databaseFile: join(dataDirectory, 'abcell_taller.db'),
    configFile: join(dataDirectory, 'config.json'),
    licenseFile: join(dataDirectory, 'license.json'),
    resourcesDirectory,
    scriptsDirectory: join(resourcesDirectory, 'scripts'),
    assetsDirectory: join(resourcesDirectory, 'assets')
  }
}
