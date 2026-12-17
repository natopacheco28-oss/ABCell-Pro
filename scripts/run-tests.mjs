import { spawn } from 'node:child_process'
import electron from 'electron'
import { resolve } from 'node:path'

const vitest = resolve('node_modules/vitest/vitest.mjs')
const child = spawn(String(electron), [vitest, 'run', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1'
  }
})

child.on('error', (error) => {
  console.error(error)
  process.exitCode = 1
})
child.on('exit', (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0)
})
