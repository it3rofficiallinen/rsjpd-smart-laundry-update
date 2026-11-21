import { TagEvent } from './ipc'

export interface ReaderConnectionInfo {
  connected?: boolean
  scanning?: boolean
  busy?: boolean
  message?: string
}

export interface ReaderSettings {
  power: number[]
  session: number
  qValue: number
  target: number
  fastFlag: number
  scanTime: number
  antennas: boolean[]
  beep: boolean
  region?: { band: number; maxIdx?: number; minIdx?: number } | null
  workMode?: number | null
  retryTimes?: number | null
  drm?: number | null
  dwell?: { fccOnTime: number; s1Time?: number } | null
  intervalMs?: number | null
  mask?: { on?: boolean; mem?: number; addr?: string; len?: string; data?: string } | null
  tidRead?: boolean
  tidAdr?: number
  tidLen?: number
  customFreqOn?: number
  customFreq?: number
  customFreqStart?: number
  customFreqEnd?: number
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
  versionHex?: string
  readerType?: number
  readerTypeName?: string
  rdVersion?: string
  chipType?: string
  antennaNum?: number
  antennaNumDetected?: boolean
  protocol?: number
  dmaxfre?: number
  dminfre?: number
  power?: number
  powerPerPort?: number[]
  scanTime?: number
  antenna?: number
  beep?: boolean
  outputRep?: number
  checkAnt?: number
}

export interface ReaderIdentityResult {
  ok: boolean
  message?: string
  serial: string
  mac: string
  rj45Mac: string
  moduleVersion: string
  temperature: number | null
}

export interface RegionResult {
  ok: boolean
  message?: string
  band?: number
  maxIdx?: number
  minIdx?: number
}

export interface ReadParameterResult {
  ok: boolean
  message?: string
  readMode?: number
  tagType?: number
  repCondition?: number
  filterTime?: number
  sessionId?: number
  idSel?: number
  addrFlag?: number
  startAddr?: number
  maskLen?: number
  maskAddr?: string
}

export interface ReaderStatus {
  connected: boolean
  scanning: boolean
  /** Jumlah port asli hasil pembacaan ReaderType.ini (1/4/8/16). */
  antennaNum?: number
  antennaNumDetected?: boolean
  /** Deprecated: nama lama, dipetakan ke antennaNum. */
  antennaCount?: number
  antennaPowers?: number[]
  dllPath?: string
  missingFunctions?: string[]
  isStreamMode?: boolean
  settings: ReaderSettings
}

export interface PrinterInfo {
  name: string
  displayName?: string
  description?: string
  isDefault?: boolean
  status?: number
}

export interface PrintJobOptions {
  html: string
  deviceName?: string
  /** 'A4' | 'F4' | '58' | '80' */
  paper?: string
  heightMm?: number
}

export interface BluetoothPrinterResult {
  ok: boolean
  message?: string
  thermalPrinters: PrinterInfo[]
  allPrinters: PrinterInfo[]
  devices: { name: string; id: string }[]
  ports: { deviceId: string; name: string }[]
  bluetoothPorts: { deviceId: string; name: string }[]
}

export interface BluetoothDeviceInfo {
  id: string
  name: string
  mac: string
  paired: boolean
  comPort: string
  printer: string
  printerStatus?: string
  offline?: boolean
  pnpStatus?: string
  source?: 'paired' | 'nearby'
}

export interface BluetoothScanResult {
  ok: boolean
  message?: string
  devices: BluetoothDeviceInfo[]
}

export interface BluetoothPairResult {
  ok: boolean
  status?: string
  comPort?: string
  message?: string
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
    startScan: (target?: number) => Promise<{ ok: boolean; message?: string; antennaNum?: number }>
    startStreamScan: (target?: number) => Promise<{ ok: boolean; message?: string }>
    stopScan: () => Promise<{ ok: boolean; message?: string }>
    updateSettings: (settings: Partial<ReaderSettings>) => Promise<{
      ok: boolean
      applied?: number | null
      failed?: number
      skipped?: number
      message?: string
    }>
    applySettings: () => Promise<{
      ok: boolean
      failed?: number
      applied?: number
      skipped?: number
      message?: string
    }>
    beep: () => Promise<{ ok: boolean }>
    setBeep: (enabled: boolean) => Promise<{ ok: boolean; beep?: boolean; message?: string }>
    detectAntennas: () => Promise<{
      ok: boolean
      active?: number[]
      muxRet?: number[]
      antennaNum?: number
      message?: string
    }>
    readAntennaPower: () => Promise<{
      ok: boolean
      power?: number[]
      length?: number
      antennaNum?: number
      message?: string
    }>
    measureReturnLoss: (freqMhz?: number) => Promise<{
      ok: boolean
      freq?: number
      antennaNum?: number
      results?: { ant: number; ret: number; loss: number | null }[]
      message?: string
    }>
    getReaderInfo: () => Promise<ReaderInfoResult>
    getReaderIdentity: () => Promise<ReaderIdentityResult>
    readRegion: () => Promise<RegionResult>
    readReadParameter: () => Promise<ReadParameterResult>
    readQs: () => Promise<{ ok: boolean; q?: number; session?: number; message?: string }>
    readDrm: () => Promise<{ ok: boolean; drm?: number; message?: string }>
    readDwellTime: () => Promise<{
      ok: boolean
      fccOnTime?: number
      s1Time?: number
      message?: string
    }>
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
  print: {
    listPrinters: () => Promise<{ ok: boolean; printers: PrinterInfo[]; message?: string }>
    html: (payload: PrintJobOptions) => Promise<{ ok: boolean; message?: string }>
    preview: (payload: { html: string; title?: string }) => Promise<{ ok: boolean; message?: string }>
    bluetooth: () => Promise<BluetoothPrinterResult>
    connect: (payload: { printer: string }) => Promise<{ ok: boolean; status?: string; message?: string }>
    btScan: (payload?: { quick?: boolean }) => Promise<BluetoothScanResult>
    btPair: (payload: {
      deviceId: string
      mac?: string
      pin?: string
    }) => Promise<BluetoothPairResult>
    btConnect: (payload: {
      mac: string
      comPort?: string
      printer?: string
    }) => Promise<{ ok: boolean; status?: string; message?: string }>
    btPrint: (payload: {
      text: string
      comPort: string
      paper?: string
    }) => Promise<{ ok: boolean; message?: string }>
    openSettings: (target: 'bluetooth' | 'printers') => Promise<{ ok: boolean; message?: string }>
  }
  app: {
    openExternal: (url: string) => Promise<{ ok: boolean }>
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
