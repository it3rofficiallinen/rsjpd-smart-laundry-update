import { TagEvent } from '../types/ipc'
import { isElectron } from '../types/electron'
import { Config } from '../config/config'
import { toast } from '../components/ui/toast'
import { logActivity, classifyLevel, ActivitySource, ActivityLevel } from '../store/activityLog'
import { Capacitor, registerPlugin } from '@capacitor/core'
import { loadReaderProfile, ReaderProfile } from './readerProfile'

// Kirim status antennas + daya per port dari profil tersimpan ke reader.
async function applyAntennaProfile(profile: ReaderProfile): Promise<void> {
  try {
    await RfidReaderService.updateSettings({
      antennas: profile.antennas,
      power: profile.power,
      beep: profile.beep,
    })
  } catch (e: any) {
    dispatchLog(`Gagal menerapkan profil antena: ${e?.message || e}`)
  }
}

type LogCallback = (msg: string) => void
type TagCallback = (tag: TagEvent) => void
type ConnectionCallback = (info: any) => void

let scanning = false
let simulatedTags: string[] = []
let simTimer: any = null
const tagCallbacks = new Set<TagCallback>()
const logCallbacks = new Set<LogCallback>()
const connectionCallbacks = new Set<ConnectionCallback>()
const antennaCallbacks = new Set<(info: any) => void>()

let platformWarned = false
let nativePlugin: any = null
let electronApi: any = null

function initTransports() {
  if (isElectron()) {
    electronApi = (window as any).electronApi
  } else if (Capacitor.isNativePlatform()) {
    nativePlugin = registerPlugin('RfidReader')
  } else if (!platformWarned) {
    platformWarned = true
    toast.warning('Mode browser: Reader RFID tidak tersedia. Gunakan Electron (desktop) atau build Android.')
  }
}

initTransports()

function dispatchLog(msg: string) {
  logActivity(classifyLevel(msg), 'reader', msg.replace(/^\[RFID\]\s*/i, ''))
  logCallbacks.forEach((cb) => cb(msg))
}

function dispatchTag(tag: TagEvent) {
  tagCallbacks.forEach((cb) => cb(tag))
}

function dispatchConnection(info: any) {
  if (info.connected !== undefined) {
    const extra = info.message ? ` (${info.message})` : ''
    if (info.connected) logActivity('success', 'reader', `Reader terhubung${extra}`)
    else if (info.busy) logActivity('info', 'reader', `Menghubungkan reader...${extra}`)
    else logActivity('warning', 'reader', `Reader terputus${extra}`)
  }
  if (info.scanning !== undefined) {
    if (info.scanning) {
      logActivity('success', 'reader', 'Scan dimulai')
    } else if (scanning) {
      logActivity('info', 'reader', 'Scan dihentikan')
    } else if (info.message) {
      logActivity('error', 'reader', `Scan gagal: ${info.message}`)
    }
    scanning = !!info.scanning
  }
  connectionCallbacks.forEach((cb) => cb(info))
}

function dispatchAntennas(info: any) {
  const active = Array.isArray(info?.active) ? info.active : []
  const total = info?.antennaNum ?? active.length
  if (active.length > 0) {
    logActivity('success', 'reader', `Auto-detek antena: ${active.length}/${total} port aktif`)
  } else {
    logActivity('info', 'reader', `Auto-detek antena: tidak ada kartu saat probe, ${total} port diaktifkan`)
  }
  antennaCallbacks.forEach((cb) => cb(info))
}

function setupListeners() {
  if (electronApi) {
    electronApi.reader.onLog(dispatchLog)
    electronApi.reader.onTag(dispatchTag)
    electronApi.reader.onConnection(dispatchConnection)
  } else if (nativePlugin) {
    nativePlugin.addListener('log', (event: any) => dispatchLog(event?.message ?? JSON.stringify(event)))
    nativePlugin.addListener('tag', (event: any) => {
      const tag = event?.tag ?? event
      if (tag) dispatchTag(tag)
    })
    nativePlugin.addListener('connection', (event: any) => dispatchConnection(event))
    nativePlugin.addListener('antennas', (event: any) => dispatchAntennas(event))
  }
}

setupListeners()

export const RfidReaderService = {
  async connect(opts?: {
    ip?: string
    port?: number
    useCom?: boolean
    comPort?: number
    baud?: number
  }): Promise<{ ok: boolean; message?: string }> {
    const defaultOpts = { ip: '192.168.1.190', port: 6000, useCom: false }
    if (electronApi) {
      return electronApi.reader.connect({ ...defaultOpts, ...opts }) as Promise<{ ok: boolean; message?: string }>
    }
    if (nativePlugin) {
      return nativePlugin.connect({ ...defaultOpts, ...opts }) as Promise<{ ok: boolean; message?: string }>
    }
    return { ok: false, message: 'Platform tidak didukung' }
  },

  async disconnect(): Promise<{ ok: boolean; message?: string }> {
    if (electronApi) return electronApi.reader.disconnect() as Promise<{ ok: boolean; message?: string }>
    if (nativePlugin) return nativePlugin.disconnect() as Promise<{ ok: boolean; message?: string }>
    return { ok: false, message: 'Platform tidak didukung' }
  },

  async startScan(target?: number): Promise<{ ok: boolean; message?: string; antennaNum?: number }> {
    if (electronApi) {
      const res = await electronApi.reader.startScan(target) as { ok: boolean; message?: string; antennaNum?: number }
      if (res?.ok) { scanning = true; stopSimulation() } else { startSimulation() }
      return res
    }
    if (nativePlugin) {
      const res = await nativePlugin.startScan({ target }) as { ok: boolean; message?: string; antennaNum?: number }
      if (res?.ok) { scanning = true; stopSimulation() } else { startSimulation() }
      return res
    }
    return { ok: false, message: 'Platform tidak didukung' }
  },

  async startStreamScan(target?: number): Promise<{ ok: boolean; message?: string }> {
    if (electronApi) {
      const res = await electronApi.reader.startStreamScan(target) as { ok: boolean; message?: string }
      if (res?.ok) { scanning = true; stopSimulation() } else { startSimulation() }
      return res
    }
    if (nativePlugin) {
      const res = await nativePlugin.startStreamScan({ target }) as { ok: boolean; message?: string }
      if (res?.ok) { scanning = true; stopSimulation() } else { startSimulation() }
      return res
    }
    return { ok: false, message: 'Platform tidak didukung' }
  },

  async stopScan(): Promise<{ ok: boolean; message?: string }> {
    scanning = false
    stopSimulation()
    if (electronApi) return electronApi.reader.stopScan() as Promise<{ ok: boolean; message?: string }>
    if (nativePlugin) return nativePlugin.stopScan() as Promise<{ ok: boolean; message?: string }>
    return { ok: false, message: 'Platform tidak didukung' }
  },

  async getStatus(): Promise<any> {
    if (electronApi) return electronApi.reader.status()
    if (nativePlugin) return nativePlugin.status()
    return { connected: false, scanning }
  },

  async updateSettings(settings: any): Promise<{ ok: boolean; message?: string }> {
    if (electronApi) return electronApi.reader.updateSettings(settings) as Promise<{ ok: boolean; message?: string }>
    if (nativePlugin) return nativePlugin.updateSettings({ settings }) as Promise<{ ok: boolean; message?: string }>
    return { ok: false, message: 'Platform tidak didukung' }
  },

  async applySettings(): Promise<{ ok: boolean; message?: string }> {
    if (electronApi) return electronApi.reader.applySettings() as Promise<{ ok: boolean; message?: string }>
    if (nativePlugin) return nativePlugin.applySettings() as Promise<{ ok: boolean; message?: string }>
    return { ok: false, message: 'Platform tidak didukung' }
  },

  async beep(): Promise<void> {
    if (electronApi) await electronApi.reader.beep()
    else if (nativePlugin) await nativePlugin.beep()
  },

  // Nyalakan/matikan bunyi reader tanpa menghentikan scan yang sedang jalan.
  async setBeep(enabled: boolean): Promise<{ ok: boolean; message?: string }> {
    if (electronApi) return electronApi.reader.setBeep(enabled)
    if (nativePlugin) return nativePlugin.setBeep({ enabled })
    return { ok: false, message: 'Platform tidak didukung' }
  },

  /**
   * Auto-connect reader memakai profil tersimpan (di-set sekali lewat
   * Halaman Reader Settings). Setelah terhubung, setting antena tersimpan
   * langsung dikirim ke reader supaya tidak perlu menyalakan antena manual.
   */
  async autoConnect(): Promise<{ ok: boolean; message?: string }> {
    const profile = loadReaderProfile()
    if (!profile) {
      return { ok: false, message: 'Profil reader belum disimpan' }
    }

    // Sudah terhubung? Cukup terapkan setting antena, tidak connect ulang.
    const current = await this.getStatus().catch(() => null)
    if (current?.connected) {
      await applyAntennaProfile(profile)
      return { ok: true, message: 'Reader sudah terhubung, antena diterapkan' }
    }

    const res = await this.connect(
      profile.useCom
        ? { useCom: true, comPort: profile.comPort, baud: profile.baud }
        : { useCom: false, ip: profile.ip, port: profile.port },
    )
    if (!res.ok) return res

    await applyAntennaProfile(profile)
    // Bunyi "tit" konfirmasi reader sudah siap dipakai tanpa/settings ulang.
    if (profile.beep) await this.beep().catch(() => undefined)
    return { ok: true, message: res.message || 'Reader terhubung otomatis' }
  },

  async detectAntennas(): Promise<any> {
    if (electronApi) return electronApi.reader.detectAntennas()
    if (nativePlugin) return nativePlugin.detectAntennas()
    return { ok: false, message: 'Platform tidak didukung' }
  },

  async readAntennaPower(): Promise<any> {
    if (electronApi) return electronApi.reader.readAntennaPower()
    if (nativePlugin) return nativePlugin.readAntennaPower()
    return { ok: false, message: 'Platform tidak didukung' }
  },

  async measureReturnLoss(freqMhz?: number): Promise<any> {
    if (electronApi) return electronApi.reader.measureReturnLoss(freqMhz)
    if (nativePlugin) return nativePlugin.measureReturnLoss({ freqMhz })
    return { ok: false, message: 'Platform tidak didukung' }
  },

  async getReaderInfo(): Promise<any> {
    if (electronApi) return electronApi.reader.getReaderInfo()
    if (nativePlugin) return nativePlugin.getReaderInfo()
    return { ok: false, message: 'Platform tidak didukung' }
  },

  async getReaderIdentity(): Promise<any> {
    if (electronApi) return electronApi.reader.getReaderIdentity()
    if (nativePlugin) return nativePlugin.getReaderIdentity()
    return { ok: false, message: 'Platform tidak didukung' }
  },

  async readRegion(): Promise<any> {
    if (electronApi) return electronApi.reader.readRegion()
    if (nativePlugin) return nativePlugin.readRegion()
    return { ok: false, message: 'Platform tidak didukung' }
  },

  async readReadParameter(): Promise<any> {
    if (electronApi) return electronApi.reader.readReadParameter()
    if (nativePlugin) return nativePlugin.readReadParameter()
    return { ok: false, message: 'Platform tidak didukung' }
  },

  async readQs(): Promise<any> {
    if (electronApi) return electronApi.reader.readQs()
    if (nativePlugin) return nativePlugin.readQs()
    return { ok: false, message: 'Platform tidak didukung' }
  },

  async readDrm(): Promise<any> {
    if (electronApi) return electronApi.reader.readDrm()
    if (nativePlugin) return nativePlugin.readDrm()
    return { ok: false, message: 'Platform tidak didukung' }
  },

  async readDwellTime(): Promise<any> {
    if (electronApi) return electronApi.reader.readDwellTime()
    if (nativePlugin) return nativePlugin.readDwellTime()
    return { ok: false, message: 'Platform tidak didukung' }
  },

  async readTag(opts: any): Promise<any> {
    if (electronApi) return electronApi.reader.readTag(opts)
    if (nativePlugin) return nativePlugin.readTag(opts)
    return { ok: false, message: 'Platform tidak didukung' }
  },

  async writeTag(opts: any): Promise<any> {
    if (electronApi) return electronApi.reader.writeTag(opts)
    if (nativePlugin) return nativePlugin.writeTag(opts)
    return { ok: false, message: 'Platform tidak didukung' }
  },

  async writeEpc(opts: any): Promise<any> {
    if (electronApi) return electronApi.reader.writeEpc(opts)
    if (nativePlugin) return nativePlugin.writeEpc(opts)
    return { ok: false, message: 'Platform tidak didukung' }
  },

  async killTag(opts: any): Promise<any> {
    if (electronApi) return electronApi.reader.killTag(opts)
    if (nativePlugin) return nativePlugin.killTag(opts)
    return { ok: false, message: 'Platform tidak didukung' }
  },

  async lockTag(opts: any): Promise<any> {
    if (electronApi) return electronApi.reader.lockTag(opts)
    if (nativePlugin) return nativePlugin.lockTag(opts)
    return { ok: false, message: 'Platform tidak didukung' }
  },

  async saveToFlash(): Promise<{ ok: boolean; message?: string }> {
    if (electronApi) return electronApi.reader.saveToFlash() as Promise<{ ok: boolean; message?: string }>
    if (nativePlugin) return nativePlugin.saveToFlash() as Promise<{ ok: boolean; message?: string }>
    return { ok: false, message: 'Platform tidak didukung' }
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

  onAntennas(cb: (info: any) => void) {
    antennaCallbacks.add(cb)
    return () => antennaCallbacks.delete(cb)
  },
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
