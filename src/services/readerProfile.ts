// Penyimpanan profil reader RFID (koneksi + setting antena) di localStorage.
//
// Tujuannya: sekali di-set di halaman Reader Settings, selepas itu aplikasi
// tidak perlu connect manual atau menyalakan antena lagi setiap dibuka. Profil
// ini dibaca ulang oleh autoConnect() saat aplikasi start.
import { logActivity } from '../store/activityLog'

const STORAGE_KEY = 'rsjpd.reader_profile'

export interface ReaderProfile {
  ip: string
  port: number
  useCom: boolean
  comPort: number
  baud: number
  antennas: boolean[]
  power: number[]
  beep: boolean
  savedAt: string
}

export const READER_PROFILE_DEFAULTS: Omit<ReaderProfile, 'savedAt'> = {
  ip: '192.168.1.190',
  port: 6000,
  useCom: false,
  comPort: 1,
  baud: 57600,
  antennas: [true, false, false, false],
  power: [33, 33, 33, 33],
  beep: true,
}

function clampAntennas(list: unknown): boolean[] {
  if (!Array.isArray(list)) return [...READER_PROFILE_DEFAULTS.antennas]
  // Batasi 16 port (batas MAX_ANTENNAS di SDK reader).
  return list.slice(0, 16).map((v) => !!v)
}

function clampPower(list: unknown, length: number): number[] {
  const fallback = 33
  if (!Array.isArray(list)) return new Array(length).fill(fallback)
  const next = list.slice(0, 16).map((v) => (typeof v === 'number' && v >= 0 ? v : fallback))
  while (next.length < length) next.push(fallback)
  return next
}

export function loadReaderProfile(): ReaderProfile | null {
  if (typeof window === 'undefined') return null
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    const antennas = clampAntennas(parsed.antennas)
    const port = Number(parsed.port) > 0 ? Number(parsed.port) : READER_PROFILE_DEFAULTS.port
    const comPort = Number(parsed.comPort) > 0 ? Number(parsed.comPort) : READER_PROFILE_DEFAULTS.comPort
    const baud = Number(parsed.baud) > 0 ? Number(parsed.baud) : READER_PROFILE_DEFAULTS.baud
    return {
      ip: typeof parsed.ip === 'string' && parsed.ip ? parsed.ip : READER_PROFILE_DEFAULTS.ip,
      port,
      useCom: !!parsed.useCom,
      comPort,
      baud,
      antennas,
      power: clampPower(parsed.power, antennas.length),
      beep: parsed.beep === undefined ? READER_PROFILE_DEFAULTS.beep : !!parsed.beep,
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : '',
    }
  } catch {
    return null
  }
}

export function saveReaderProfile(input: Partial<ReaderProfile> & { antennas?: boolean[] }): ReaderProfile {
  const antennas = clampAntennas(input.antennas ?? READER_PROFILE_DEFAULTS.antennas)
  const profile: ReaderProfile = {
    ip: input.ip || READER_PROFILE_DEFAULTS.ip,
    port: Number(input.port) > 0 ? Number(input.port) : READER_PROFILE_DEFAULTS.port,
    useCom: input.useCom ?? READER_PROFILE_DEFAULTS.useCom,
    comPort: Number(input.comPort) > 0 ? Number(input.comPort) : READER_PROFILE_DEFAULTS.comPort,
    baud: Number(input.baud) > 0 ? Number(input.baud) : READER_PROFILE_DEFAULTS.baud,
    antennas,
    power: clampPower(input.power, antennas.length),
    beep: input.beep ?? READER_PROFILE_DEFAULTS.beep,
    savedAt: new Date().toISOString(),
  }
  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile))
  }
  logActivity('success', 'reader', `Profil reader disimpan (${profile.useCom ? `COM${profile.comPort}` : `${profile.ip}:${profile.port}`})`)
  return profile
}

export function clearReaderProfile(): void {
  if (typeof window !== 'undefined') localStorage.removeItem(STORAGE_KEY)
  logActivity('info', 'reader', 'Profil reader dihapus, auto-connect dimatikan')
}
