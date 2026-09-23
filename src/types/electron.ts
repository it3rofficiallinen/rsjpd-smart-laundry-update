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
  region?: { band: number; maxIdx?: number; minIdx?: number } | null
  workMode?: number | null
  retryTimes?: number | null
  drm?: boolean | null
  dwell?: { fccOnTime: number; s1Time?: number } | null
  intervalMs?: number | null
  mask?: { on?: boolean; mem?: number; addr?: string; len?: string; data?: string } | null
  tidRead?: boolean
  tidAdr?: number
  tidLen?: number
}

export interface TagOperation {
  epc?: string
  password?: string
  mem?: number
  wordPtr?: string
  num?: number
  data?: string
  select?: number
  setprotect?: number
}

export type TagOpResult =
  | { ok: true; data?: string; len?: number; words?: number; message?: string }
  | { ok: false; message: string }

export interface ReaderInfoResult {
  ok: boolean
  message?: string
  version?: string
  readerType?: number
  protocol?: number
  dmaxfre?: number
  dminfre?: number
  power?: number
  scanTime?: number
  antenna?: number
  beep?: number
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
    detectAntennas: () => Promise<{ ok: boolean; active?: number[]; muxRet?: number[]; message?: string }>
    readAntennaPower: () => Promise<{ ok: boolean; power?: number[]; length?: number; message?: string }>
    measureReturnLoss: (freqMhz?: number) => Promise<{
      ok: boolean
      freq?: number
      results?: { ant: number; ret: number; loss: number | null }[]
      message?: string
    }>
    getReaderInfo: () => Promise<ReaderInfoResult>
    readTag: (opts: TagOperation) => Promise<TagOpResult>
    writeTag: (opts: TagOperation) => Promise<TagOpResult>
    writeEpc: (opts: TagOperation) => Promise<TagOpResult>
    killTag: (opts: TagOperation) => Promise<TagOpResult>
    lockTag: (opts: TagOperation) => Promise<TagOpResult>
    saveToFlash: () => Promise<{ ok: boolean; message?: string }>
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