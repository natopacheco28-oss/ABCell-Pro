import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { createHash, randomBytes } from 'node:crypto'
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path'
import sharp from 'sharp'
import { DEFAULT_CONFIG, type ConfigService } from './config'
import type { AppConfigPatch } from '../../shared/domain'

export interface LegacyConfigurationImportReport {
  configImported: boolean
  logosCopied: number
  backupPath: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isInside(parent: string, candidate: string): boolean {
  const path = relative(resolve(parent), resolve(candidate))
  return path === '' || (!path.startsWith('..') && !isAbsolute(path))
}

function timestamp(): string {
  return new Date().toISOString().replaceAll(':', '').replaceAll('-', '').replaceAll('.', '')
}

function backupCurrentConfig(config: ConfigService): string {
  if (!existsSync(config.configPath)) return ''
  const directory = join(dirname(config.configPath), 'respaldos')
  mkdirSync(directory, { recursive: true })
  const destination = join(directory, `config_antes_importar_${timestamp()}_${randomBytes(4).toString('hex')}.json`)
  copyFileSync(config.configPath, destination)
  return destination
}

function compatibleConfigPatch(source: Record<string, unknown>): AppConfigPatch {
  const patch: Record<string, Record<string, unknown>> = {}
  for (const [section, defaultValue] of Object.entries(DEFAULT_CONFIG)) {
    if (!isRecord(defaultValue)) continue
    const sourceSection = source[section]
    if (!isRecord(sourceSection)) continue
    const targetSection: Record<string, unknown> = {}
    for (const [key, fallback] of Object.entries(defaultValue)) {
      const value = sourceSection[key]
      if (typeof value !== typeof fallback) continue
      if (typeof value === 'number' && !Number.isFinite(value)) continue
      if (value === null || typeof value === 'object' || typeof value === 'function') continue
      targetSection[key] = value
    }
    if (Object.keys(targetSection).length > 0) patch[section] = targetSection
  }
  return patch as AppConfigPatch
}

function atomicCopyBuffer(destination: string, content: Buffer): void {
  mkdirSync(dirname(destination), { recursive: true })
  const temporary = `${destination}.${process.pid}.${randomBytes(5).toString('hex')}.tmp`
  try {
    writeFileSync(temporary, content, { flag: 'wx' })
    renameSync(temporary, destination)
  } finally {
    if (existsSync(temporary)) rmSync(temporary, { force: true })
  }
}

async function copyNormalizedLogo(source: string, logosDirectory: string): Promise<string> {
  const info = lstatSync(source)
  if (!info.isFile() || info.isSymbolicLink() || info.size > 25 * 1024 * 1024) {
    throw new Error('El logotipo heredado no es un archivo PNG/JPG/WEBP válido y seguro de importar.')
  }
  const content = await sharp(source, { failOn: 'error' })
    .rotate()
    .resize({ width: 2048, height: 2048, fit: 'inside', withoutEnlargement: true })
    .ensureAlpha()
    .png()
    .toBuffer()
  const filename = `logo-${createHash('sha256').update(content).digest('hex')}.png`
  const destination = join(logosDirectory, filename)
  if (!existsSync(destination)) atomicCopyBuffer(destination, content)
  return `logos/${filename}`
}

async function copyLegacyLogos(
  sourceDirectory: string,
  destinationDirectory: string,
  sourceConfig: Record<string, unknown>,
  patch: AppConfigPatch
): Promise<number> {
  const sourceLogos = join(sourceDirectory, 'logos')
  const destinationLogos = join(destinationDirectory, 'logos')
  mkdirSync(destinationLogos, { recursive: true })
  let copied = 0

  if (existsSync(sourceLogos)) {
    for (const entry of readdirSync(sourceLogos, { withFileTypes: true })) {
      if (!entry.isFile() || entry.isSymbolicLink() || extname(entry.name).toLowerCase() !== '.png') continue
      const source = join(sourceLogos, entry.name)
      if (statSync(source).size > 25 * 1024 * 1024) continue
      const destination = join(destinationLogos, basename(entry.name))
      if (!existsSync(destination)) {
        copyFileSync(source, destination)
        copied += 1
      }
    }
  }

  const identity = sourceConfig.identidad
  const configuredLogo = isRecord(identity) && typeof identity.logo_personalizado === 'string'
    ? identity.logo_personalizado.trim()
    : ''
  if (configuredLogo) {
    const sourceLogo = isAbsolute(configuredLogo)
      ? resolve(configuredLogo)
      : resolve(sourceDirectory, configuredLogo)
    if ((isAbsolute(configuredLogo) || isInside(sourceDirectory, sourceLogo)) && existsSync(sourceLogo)) {
      const relativeLogo = await copyNormalizedLogo(sourceLogo, destinationLogos)
      if (patch.identidad) patch.identidad.logo_personalizado = relativeLogo
      if (patch.notas) patch.notas.mostrar_logo = true
    }
  }
  return copied
}

/** Importa configuración y recursos; nunca escribe en la carpeta heredada. */
export async function importLegacyConfiguration(
  sourceDatabasePath: string,
  config: ConfigService
): Promise<LegacyConfigurationImportReport> {
  const sourceDirectory = dirname(resolve(sourceDatabasePath))
  const sourcePath = join(sourceDirectory, 'config.json')
  if (!existsSync(sourcePath)) {
    return { configImported: false, logosCopied: 0, backupPath: '' }
  }
  if (statSync(sourcePath).size > 2 * 1024 * 1024) {
    throw new Error('El config.json heredado excede el tamaño permitido.')
  }
  const parsed: unknown = JSON.parse(readFileSync(sourcePath, 'utf8'))
  if (!isRecord(parsed)) throw new Error('El config.json heredado no contiene un objeto válido.')

  const patch = compatibleConfigPatch(parsed)
  const backupPath = backupCurrentConfig(config)
  const logosCopied = await copyLegacyLogos(
    sourceDirectory,
    dirname(config.configPath),
    parsed,
    patch
  )
  config.update(patch)
  return { configImported: true, logosCopied, backupPath }
}
