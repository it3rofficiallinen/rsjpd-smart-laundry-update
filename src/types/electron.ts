import { TagEvent } from './ipc'

export interface ReaderConnectionInfo {
  connected?: boolean
  scanning?: boolean
  busy?: boolean
  message?: string
}

export interface ReaderSettings {
  power: number
  session: number
  qValue: number
  target: number
  scanTime: number
  antennas: boolean[]
  beep: boolean
}

export interface ReaderStatus {
  connected: boolean
  portHandle: number
  comAddr: number
  ip: string
  port: number
  comPort: number
  scanning: boolean
  settings: ReaderSettings
}

export interface ElectronApi {
  reader: {
    status: () => Promise<ReaderStatus>
    connect: (opts: {
      ip?: string
      port?: number
      useCom?: boolean
      comPort?: number
      baud?: number
    }) => Promise<{ ok: boolean; message?: string; code?: number }>
    disconnect: () => Promise<{ ok: boolean; message?: string }>
    startScan: (target?: number) => Promise<{ ok: boolean; message?: string; code?: number }>
    stopScan: () => Promise<{ ok: boolean; message?: string }>
    updateSettings: (settings: Partial<ReaderSettings>) => Promise<{ ok: boolean }>
    beep: () => Promise<{ ok: boolean }>
    onTag: (cb: (tag: TagEvent) => void) => void
    onLog: (cb: (msg: string) => void) => void
    onConnection: (cb: (info: ReaderConnectionInfo) => void) => void
  }
  file: {
    save: (payload: {
      defaultPath?: string
      data: ArrayBuffer | Uint8Array
    }) => Promise<{ ok: boolean; canceled?: boolean; path?: string; message?: string }>
  }
  ai: {
    getConfig: () => Promise<{ apiKey?: string; model?: string }>
    setConfig: (cfg: { apiKey?: string; model?: string }) => Promise<{ ok: boolean }>
    ask: (payload: { prompt: string }) => Promise<{ ok: boolean; text?: string; error?: string }>
  }
}

export function isElectron(): boolean {
  return typeof window !== 'undefined' && !!window.electronApi
}