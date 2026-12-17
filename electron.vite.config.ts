import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const aliases = {
  '@shared': resolve('src/shared'),
  '@renderer': resolve('src/renderer/src')
}

export default defineConfig({
  main: {
    resolve: { alias: aliases },
    plugins: [externalizeDepsPlugin()]
  },
  preload: {
    resolve: { alias: aliases },
    plugins: [externalizeDepsPlugin()]
  },
  renderer: {
    resolve: { alias: aliases },
    plugins: [react(), tailwindcss()]
  }
})
