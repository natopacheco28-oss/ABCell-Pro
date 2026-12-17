import { _electron as electron } from '@playwright/test'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'

const project = resolve(process.cwd())
const dataDirectory = mkdtempSync(join(tmpdir(), 'abcell-packaged-smoke-'))
const artifacts = join(project, 'artifacts')
mkdirSync(artifacts, { recursive: true })
const executablePath = process.env.ABCELL_EXECUTABLE
  ? resolve(project, process.env.ABCELL_EXECUTABLE)
  : join(project, 'release', 'win-unpacked', 'ABCell Pro.exe')
const application = await electron.launch({
  executablePath,
  args: [],
  cwd: project,
  env: { ...process.env, ABCELL_DATA_DIR: dataDirectory, ABCELL_AUTOLOGIN: '0' }
})

try {
  const page = await application.firstWindow()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.locator('#login-username').fill('nato')
  await page.locator('#login-password').fill('1208')
  await page.getByRole('button', { name: 'Entrar al taller' }).click()
  await page.getByRole('heading', { name: 'Panel del taller' }).waitFor()

  const result = await page.evaluate(async () => {
    const order = await window.api.orders.create({
      cliente_nombre: 'Prueba portable', cliente_tel: '9860000000', categoria: 'Celulares',
      marca: 'Samsung', modelo: 'Verificación', color: '', imei: '', pin_pass: '',
      patron: '1 -> 2 -> 5', estado_fisico: '', falla: 'Prueba de paquete',
      servicio_nombre: '', ubicacion: 'Mostrador', costo_repuesto: 0,
      costo_total: 100, anticipo: 0, metodo_pago: 'Efectivo', notas_internas: ''
    })
    const ticket = await window.api.tickets.png(order.folio)
    const printers = await window.api.printers.status()
    const paths = await window.api.paths.get()
    return {
      folio: order.folio,
      patron: order.patron,
      ticketPng: ticket.dataUrl.startsWith('data:image/png;base64,'),
      printerScriptResponded: typeof printers.message === 'string',
      dataInsideTemporaryDirectory: paths.data.includes('abcell-packaged-smoke-')
    }
  })
  await page.screenshot({ path: join(artifacts, 'packaged-smoke.png') })
  if (errors.length) throw new Error(`Errores del renderer: ${errors.join(' | ')}`)
  if (!result.ticketPng || !result.printerScriptResponded || !result.dataInsideTemporaryDirectory) {
    throw new Error(`Verificación incompleta: ${JSON.stringify(result)}`)
  }
  console.log(JSON.stringify({ ok: true, ...result }, null, 2))
} finally {
  await application.close()
  rmSync(dataDirectory, { recursive: true, force: true })
}
