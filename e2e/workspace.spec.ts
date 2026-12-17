import { _electron as electron, expect, test } from '@playwright/test'
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'

const project = resolve(__dirname, '..')
const artifacts = join(project, 'artifacts', 'e2e')

test('flujo local real: login, orden, patrón, abono, PNG, inventario y respaldo', async () => {
  mkdirSync(artifacts, { recursive: true })
  const dataDirectory = mkdtempSync(join(tmpdir(), 'abcell-electron-e2e-'))
  const application = await electron.launch({
    args: ['.'],
    cwd: project,
    env: {
      ...process.env,
      ABCELL_DATA_DIR: dataDirectory,
      ABCELL_AUTOLOGIN: '0'
    }
  })

  const pageErrors: string[] = []
  try {
    const page = await application.firstWindow()
    page.on('pageerror', (error) => pageErrors.push(error.message))
    await page.setViewportSize({ width: 1440, height: 900 })

    await page.locator('#login-username').fill('nato')
    await page.locator('#login-password').fill('1208')
    await page.getByRole('button', { name: 'Entrar al taller' }).click()
    await expect(page.getByRole('heading', { name: 'Panel del taller' })).toBeVisible()
    await page.screenshot({ path: join(artifacts, '01-panel.png') })

    await page.getByRole('button', { name: 'Nueva orden', exact: true }).first().click()
    await page.locator('#order-cliente_nombre').fill('Cliente E2E')
    await page.locator('#order-cliente_tel').fill('9860000000')
    await page.locator('#order-marca').fill('Samsung')
    await page.locator('#order-modelo').fill('Galaxy A54')
    await page.locator('#order-falla').fill('Prueba automatizada de recepción')
    await page.locator('#order-costo_total').fill('1000')
    await page.locator('#order-anticipo').fill('200')
    await page.getByRole('button', { name: '1', exact: true }).click()
    await page.getByRole('button', { name: '2', exact: true }).click()
    await page.getByRole('button', { name: '5', exact: true }).click()
    await expect(page.locator('.pattern-value')).toHaveText('1 -> 2 -> 5')
    await page.getByRole('button', { name: 'Guardar orden', exact: true }).click()

    await expect(page.getByRole('heading', { name: 'Órdenes de trabajo' })).toBeVisible()
    await expect(page.locator('tbody').getByText('#0001', { exact: true })).toBeVisible()
    await expect(page.locator('.order-inspector')).toContainText('Cliente E2E')
    await expect(page.locator('.order-inspector')).toContainText('Patrón: 1 -> 2 -> 5')

    await page.locator('#inspector-amount').fill('100')
    await page.getByRole('button', { name: 'Registrar abono', exact: true }).click()
    await expect(page.locator('.payment-history')).toContainText('$100.00')

    await page.getByRole('button', { name: 'Vista previa texto', exact: true }).click()
    await expect(page.getByRole('dialog')).toContainText('Ticket #0001')
    await page.getByRole('tab', { name: 'Ticket digital PNG' }).click()
    const ticket = page.locator('.ticket-image-preview img')
    await expect(ticket).toBeVisible()
    expect(await ticket.getAttribute('src')).toMatch(/^data:image\/png;base64,/)
    await page.screenshot({ path: join(artifacts, '02-ticket.png') })
    await page.getByRole('button', { name: 'Cerrar ventana' }).click()

    await page.getByRole('button', { name: 'Inventario', exact: true }).click()
    await page.getByRole('button', { name: 'Agregar producto', exact: true }).first().click()
    await page.locator('#product-code').fill('E2E-001')
    await page.locator('#product-name').fill('Refacción E2E')
    await page.locator('#product-stock').fill('3')
    await page.locator('#product-cost').fill('100')
    await page.locator('#product-price').fill('180')
    await page.locator('.modal-footer').getByRole('button', { name: 'Guardar producto', exact: true }).click()
    await expect(page.locator('tbody')).toContainText('Refacción E2E')
    await page.getByRole('button', { name: 'Restar una unidad a Refacción E2E' }).click()
    await expect(page.locator('tbody')).toContainText('2 · Bajo')
    await page.screenshot({ path: join(artifacts, '03-inventario.png') })

    await page.getByRole('button', { name: 'Configuración', exact: true }).click()
    await page.getByRole('button', { name: 'Crear respaldo ahora', exact: true }).click()
    await expect(page.locator('.snackbar-region')).toContainText('Respaldo creado correctamente')
    const backups = readdirSync(join(dataDirectory, 'respaldos')).filter((file) => file.endsWith('.db'))
    expect(backups.length).toBeGreaterThan(0)
    expect(readFileSync(join(dataDirectory, 'abcell_taller.db')).length).toBeGreaterThan(0)
    expect(pageErrors).toEqual([])
  } finally {
    await application.close()
    rmSync(dataDirectory, { recursive: true, force: true })
  }
})
