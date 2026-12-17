import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: 'list',
  outputDir: 'artifacts/playwright',
  use: {
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure'
  }
})
