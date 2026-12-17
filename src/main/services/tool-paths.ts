import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'

export type BundledToolName = 'adb' | 'scrcpy'

/**
 * Resuelve herramientas empaquetadas (extraResources/tools) con fallback al PATH.
 * Compatible con desarrollo y empaquetado (app.isPackaged).
 */
export function resolveBundledTool(toolName: BundledToolName, resourcesDirectory: string): string {
  const exeName = process.platform === 'win32' ? `${toolName}.exe` : toolName
  const appPath = app.getAppPath()
  const resourcesPath = process.resourcesPath
  const devResources = resourcesDirectory || path.join(appPath, 'resources')

  const exeDir = path.dirname(process.execPath)
  const portableDir = process.env.PORTABLE_EXECUTABLE_DIR || ''
  const candidates = [
    // Empaquetado (extraResources -> process.resourcesPath/tools)
    path.join(resourcesPath, 'tools', toolName, exeName),
    path.join(resourcesPath, 'tools', toolName, 'platform-tools', exeName),
    path.join(resourcesPath, 'tools', exeName),
    // Portable: junto al ejecutable / carpeta del portable
    ...(portableDir ? [
      path.join(portableDir, 'tools', toolName, exeName),
      path.join(portableDir, 'tools', toolName, 'platform-tools', exeName),
      path.join(portableDir, 'tools', exeName),
      path.join(portableDir, exeName),
    ] : []),
    path.join(exeDir, 'tools', toolName, exeName),
    path.join(exeDir, 'tools', toolName, 'platform-tools', exeName),
    path.join(exeDir, 'tools', exeName),
    path.join(exeDir, 'resources', 'tools', toolName, exeName),
    path.join(exeDir, '..', 'tools', toolName, exeName),
    path.join(exeDir, '..', 'resources', 'tools', toolName, exeName),
    // Desarrollo / estructura real del proyecto
    path.join(devResources, 'tools', toolName, exeName),
    path.join(devResources, 'tools', toolName, 'platform-tools', exeName),
    path.join(devResources, 'tools', exeName),
    path.join(appPath, 'resources', 'tools', toolName, exeName),
    path.join(appPath, 'resources', 'tools', toolName, 'platform-tools', exeName),
    path.join(process.cwd(), 'resources', 'tools', toolName, exeName),
    path.join(process.cwd(), 'resources', 'tools', toolName, 'platform-tools', exeName),
  ]

  for (const candidate of candidates) {
    try {
      if (candidate && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate
    } catch {
      // continuar
    }
  }

  // Fallback al PATH del sistema.
  return exeName
}
