import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import sharp from 'sharp'
import { ConfigService } from '../src/main/services/config'
import { importLegacyConfiguration } from '../src/main/services/legacy'

const temporaryDirectories: string[] = []
function temporaryDirectory(): string {
  const path = mkdtempSync(join(tmpdir(), 'abcell-legacy-test-'))
  temporaryDirectories.push(path)
  return path
}

afterEach(() => {
  for (const path of temporaryDirectories.splice(0)) rmSync(path, { recursive: true, force: true })
})

describe('importación de configuración heredada', () => {
  it('copia configuración y logos sin alterar la carpeta original', async () => {
    const root = temporaryDirectory()
    const source = join(root, 'legacy')
    const destination = join(root, 'electron')
    mkdirSync(join(source, 'logos'), { recursive: true })
    mkdirSync(destination, { recursive: true })
    writeFileSync(join(source, 'abcell_taller.db'), 'solo se usa su carpeta en esta prueba')
    const logo = await sharp({ create: { width: 8, height: 8, channels: 4, background: '#14B8A6' } }).png().toBuffer()
    writeFileSync(join(source, 'logos', 'taller.png'), logo)
    const legacyConfig = {
      identidad: { nombre_establecimiento: 'Taller Original', logo_personalizado: 'logos/taller.png' },
      contacto: { telefono: '9860000000', direccion: 'Centro' },
      notas: { nombre_comercial: 'Taller Original', mostrar_logo: true },
      whatsapp: { codigo_pais: '52' },
      apariencia: { tema: 'oscuro' },
      seguridad: { salt: '00112233445566778899aabbccddeeff', hash: 'abc123' }
    }
    const sourceConfigPath = join(source, 'config.json')
    writeFileSync(sourceConfigPath, JSON.stringify(legacyConfig))
    const sourceHash = readFileSync(sourceConfigPath)
    const config = new ConfigService(join(destination, 'config.json'))

    const report = await importLegacyConfiguration(join(source, 'abcell_taller.db'), config)

    expect(report.configImported).toBe(true)
    expect(report.logosCopied).toBe(1)
    expect(config.snapshot().identidad.nombre_establecimiento).toBe('Taller Original')
    expect(config.snapshot().contacto.telefono).toBe('9860000000')
    expect(config.snapshot().identidad.logo_personalizado).toMatch(/^logos\/logo-[a-f0-9]{64}\.png$/)
    expect(existsSync(config.getCustomLogoPath())).toBe(true)
    expect(readFileSync(sourceConfigPath)).toEqual(sourceHash)
    expect(existsSync(join(source, 'logos', 'taller.png'))).toBe(true)
  })

  it('informa que no había configuración sin crear una copia vacía', async () => {
    const root = temporaryDirectory()
    const source = join(root, 'legacy')
    mkdirSync(source, { recursive: true })
    const config = new ConfigService(join(root, 'electron', 'config.json'))
    const report = await importLegacyConfiguration(join(source, 'abcell_taller.db'), config)
    expect(report).toEqual({ configImported: false, logosCopied: 0, backupPath: '' })
    expect(existsSync(config.configPath)).toBe(false)
  })
})
