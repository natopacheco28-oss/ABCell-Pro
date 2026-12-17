import { describe, expect, it } from 'vitest'
import sharp from 'sharp'
import {
  esPngValido,
  evaluarRiesgoPaquete,
  normalizarHostnameDns,
  parsearAlmacenamiento,
  parsearBateria,
  parsearDispositivos,
  parsearRam,
  validarSerialAdb
} from '../src/shared/adb'
import { AdbService } from '../src/main/services/adb'

describe('contratos y parsers ADB', () => {
  it('valida seriales sin admitir metacaracteres de shell', () => {
    expect(validarSerialAdb('emulator-5554')).toBe(true)
    expect(validarSerialAdb('192.168.1.20:5555')).toBe(true)
    expect(validarSerialAdb('')).toBe(false)
    expect(validarSerialAdb('serial;pm clear com.android.chrome')).toBe(false)
  })

  it('normaliza DNS TLS y convierte únicamente IP oficiales conocidas', () => {
    expect(normalizarHostnameDns('tls://1.1.1.1:853')).toMatchObject({ es_valido: true, hostname: 'one.one.one.one' })
    expect(normalizarHostnameDns('HTTPS://DNS.ADGUARD-DNS.COM/path')).toMatchObject({ es_valido: true, hostname: 'dns.adguard-dns.com' })
    expect(normalizarHostnameDns('192.168.1.1').es_valido).toBe(false)
    expect(normalizarHostnameDns('servidor-invalido').es_valido).toBe(false)
  })

  it('interpreta equipos y estados de adb devices -l', () => {
    const result = parsearDispositivos('List of devices attached\nemulator-5554 device product:sdk model:Pixel_8 transport_id:1\nusb123 unauthorized transport_id:2\n')
    expect(result.dispositivos).toHaveLength(2)
    expect(result.dispositivos[0]).toMatchObject({ serial: 'emulator-5554', estado: 'device', modelo: 'Pixel 8' })
    expect(result.dispositivos[1]?.estado).toBe('unauthorized')
  })

  it('interpreta batería y alerta de temperatura', () => {
    const result = parsearBateria('level: 85\nstatus: 2\nhealth: 2\ntemperature: 425\nvoltage: 4100\nusb powered: true\ntechnology: Li-ion')
    expect(result).toMatchObject({ nivel: 85, temperatura_c: 42.5, alerta_temperatura: true, fuente: 'Puerto USB' })
  })

  it('interpreta almacenamiento y memoria sin valores ficticios cuando faltan datos', () => {
    const storage = parsearAlmacenamiento('Filesystem 1K-blocks Used Available Use% Mounted on\n/dev/block/dm-0 1000000 250000 750000 25% /data')
    expect(storage.total_gb).toBeCloseTo(1)
    expect(storage.libre_gb).toBeCloseTo(.7)
    expect(parsearRam('MemTotal: 4000000 kB\nMemAvailable: 1000000 kB').total_gb).toBe(3.8)
    expect(parsearRam('').resumen).toBe('No disponible')
  })

  it('marca permisos peligrosos como revisión sin llamarlo antivirus', () => {
    const result = evaluarRiesgoPaquete('com.example.freecleaner', '', true, true)
    expect(result.prioridad).toBeGreaterThan(0)
    expect(result.motivos.length).toBeGreaterThan(0)
  })

  it('valida PNG reales y rechaza bytes incompletos', async () => {
    const png = await sharp({ create: { width: 2, height: 2, channels: 4, background: '#fff' } }).png().toBuffer()
    expect(esPngValido(png)).toBe(true)
    expect(esPngValido(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe(false)
  })

  it('bloquea acciones sensibles antes de iniciar ADB', async () => {
    const service = new AdbService('C:/carpeta-de-prueba')
    expect((await service.desinstalarPaquete('', 'com.example.app')).codigo_error).toBe('invalid-serial')
    expect((await service.desinstalarPaquete('emulator-5554', 'com.android.systemui')).codigo_error).toBe('protected-package')
    const unconfirmed = await service.limpiarSpamNavegador('emulator-5554', 'com.android.chrome', false)
    expect(unconfirmed.ok).toBe(false)
    expect(unconfirmed.requiere_confirmacion).toBe(true)
    expect(unconfirmed.codigo_error).toBe('confirmation-required')
  })
})
