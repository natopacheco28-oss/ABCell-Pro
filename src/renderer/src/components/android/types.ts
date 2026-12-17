export type RunAndroidOperation = (key: string, operation: () => Promise<void>) => Promise<void>
export type AppendAndroidLog = (message: string) => void

export interface AndroidChildProps {
  serial: string
  ready: boolean
  busy: string
  run: RunAndroidOperation
  log: AppendAndroidLog
}
