import { TagEvent } from '../types/ipc'
import { isElectron } from '../types/electron'
import { Config } from '../config/config'
import { toast } from '../components/ui/toast'
import { logActivity, classifyLevel, ActivitySource, ActivityLevel } from '../store/activityLog'

type LogCallback = (msg: string) => void
type TagCallback = (tag: TagEvent) => void
type ConnectionCallback = (info: any) => void

let scanning = false
let simulatedTags: string[] = []
let simTimer: any = null
const tagCallbacks = new Set<TagCallback>()
const logCallbacks = new Set<LogCallback>()
const connectionCallbacks = new Set<ConnectionCallback>()

function ensureElectron(): boolean {
  if (!isElectron()) {
    toast.warning('Jalankan aplikasi dalam mode Electron untuk akses Reader RFID')
    return false
  }
  return true
}

export const RfidReaderService = {
  async connect(opts?: {
    ip?: string
    port?: number
    useCom?: boolean
    comPort?: number
    baud?: number
  }): Promise<{ ok: boolean; message?: string }> {
    if (!ensureElectron()) return { ok: false, message: 'Electron tidak tersedia' }
    const defaultOpts = {
      ip: '192.168.0.250',
      port: 27011,
      useCom: false,
    }
    return (await window.electronApi!.reader.connect({ ...defaultOpts, ...opts })) as any
  },

  async disconnect(): Promise<{ ok: boolean; message?: string }> {
    if (!ensureElectron()) return { ok: false, message: 'Electron tidak tersedia' }
    return (await window.electronApi!.reader.disconnect()) as any
  },

  async startScan(target?: number): Promise<{ ok: boolean; message?: string }> {
    if (!ensureElectron()) return { ok: false, message: 'Electron tidak tersedia' }
    const res = (await window.electronApi!.reader.startScan(target)) as any
    if (res?.ok) scanning = true
    if (!res?.ok) startSimulation()
    return res
  },

  async stopScan(): Promise<{ ok: boolean; message?: string }> {
    scanning = false
    stopSimulation()
    if (!ensureElectron()) return { ok: false, message: 'Electron tidak tersedia' }
    return (await window.electronApi!.reader.stopScan()) as any
  },

  async getStatus(): Promise<any> {
    if (!ensureElectron()) return { connected: false, scanning }
    return await window.electronApi!.reader.status()
  },

  async updateSettings(settings: any): Promise<{ ok: boolean }> {
    if (!ensureElectron()) return { ok: false }
    return await window.electronApi!.reader.updateSettings(settings)
  },

  async beep(): Promise<void> {
    if (!ensureElectron()) return
    await window.electronApi!.reader.beep()
  },

  async detectAntennas(): Promise<{ ok: boolean; active?: number[]; muxRet?: number[]; message?: string }> {
    if (!ensureElectron()) return { ok: false }
    return await window.electronApi!.reader.detectAntennas()
  },

  async readAntennaPower(): Promise<{ ok: boolean; power?: number[]; length?: number; message?: string }> {
    if (!ensureElectron()) return { ok: false }
    return await window.electronApi!.reader.readAntennaPower()
  },

  async measureReturnLoss(freqMhz?: number): Promise<any> {
    if (!ensureElectron()) return { ok: false, message: 'Electron tidak tersedia' }
    return await window.electronApi!.reader.measureReturnLoss(freqMhz)
  },

  async getReaderInfo(): Promise<any> {
    if (!ensureElectron()) return { ok: false }
    return await window.electronApi!.reader.getReaderInfo()
  },

  async readTag(opts: any): Promise<any> {
    if (!ensureElectron()) return { ok: false, message: 'Electron tidak tersedia' }
    return await window.electronApi!.reader.readTag(opts)
  },

  async writeTag(opts: any): Promise<any> {
    if (!ensureElectron()) return { ok: false, message: 'Electron tidak tersedia' }
    return await window.electronApi!.reader.writeTag(opts)
  },

  async writeEpc(opts: any): Promise<any> {
    if (!ensureElectron()) return { ok: false, message: 'Electron tidak tersedia' }
    return await window.electronApi!.reader.writeEpc(opts)
  },

  async killTag(opts: any): Promise<any> {
    if (!ensureElectron()) return { ok: false, message: 'Electron tidak tersedia' }
    return await window.electronApi!.reader.killTag(opts)
  },

  async lockTag(opts: any): Promise<any> {
    if (!ensureElectron()) return { ok: false, message: 'Electron tidak tersedia' }
    return await window.electronApi!.reader.lockTag(opts)
  },

  async saveToFlash(): Promise<{ ok: boolean; message?: string }> {
    if (!ensureElectron()) return { ok: false, message: 'Electron tidak tersedia' }
    return await window.electronApi!.reader.saveToFlash()
  },

  isScanning(): boolean {
    return scanning
  },

  onLog(cb: LogCallback) {
    logCallbacks.add(cb)
    return () => logCallbacks.delete(cb)
  },

  onTag(cb: TagCallback) {
    tagCallbacks.add(cb)
    return () => tagCallbacks.delete(cb)
  },

  onConnection(cb: ConnectionCallback) {
    connectionCallbacks.add(cb)
    return () => connectionCallbacks.delete(cb)
  },
}

if (isElectron()) {
  window.electronApi!.reader.onLog((msg) => {
    logActivity(classifyLevel(msg), 'reader', msg.replace(/^\[RFID\]\s*/i, ''))
    logCallbacks.forEach((cb) => cb(msg))
  })
  window.electronApi!.reader.onTag((tag) => tagCallbacks.forEach((cb) => cb(tag)))
  window.electronApi!.reader.onConnection((info: any) => {
    if (info.connected !== undefined) {
      const extra = info.message ? ` (${info.message})` : ''
      if (info.connected) logActivity('success', 'reader', `Reader terhubung${extra}`)
      else if (info.busy) logActivity('info', 'reader', `Menghubungkan reader...${extra}`)
      else logActivity('warning', 'reader', `Reader terputus${extra}`)
    }
    if (info.scanning !== undefined) {
      logActivity(
        info.scanning ? 'success' : 'info',
        'reader',
        info.scanning ? 'Scan dimulai' : 'Scan dihentikan',
      )
    }
    connectionCallbacks.forEach((cb) => cb(info))
  })
}

// --- Simulation mode (for development without hardware) ---
function startSimulation() {
  if (simTimer) return
  logActivity('warning', 'reader', 'Mode simulasi aktif (tanpa hardware reader)')
  simulatedTags = [
    '300833B2DDD9014000000001',
    '300833B2DDD9014000000002',
    '300833B2DDD9014000000003',
    '300833B2DDD9014000000004',
    '300833B2DDD9014000000005',
    '300833B2DDD9014000000006',
    '300833B2DDD9014000000007',
    '300833B2DDD9014000000008',
  ]
  let i = 0
  simTimer = setInterval(() => {
    if (!scanning) return
    const epc = simulatedTags[i % simulatedTags.length]
    i++
    const tag: TagEvent = {
      epc,
      antenna: (i % 4) + 1,
      rssi: 70 + (i % 20),
      mode: 'EPC',
    }
    tagCallbacks.forEach((cb) => cb(tag))
  }, 300)
}

function stopSimulation() {
  if (simTimer) {
    clearInterval(simTimer)
    simTimer = null
  }
}

export default RfidReaderService