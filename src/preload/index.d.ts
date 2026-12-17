import type { AbcellApi } from '../shared/api'

declare global {
  interface Window {
    /** Único puente permitido: métodos tipados basados en ipcRenderer.invoke. */
    readonly api: AbcellApi
  }
}

export {}
