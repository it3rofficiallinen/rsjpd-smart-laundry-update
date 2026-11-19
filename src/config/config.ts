const STORAGE_KEY_API_URL = 'rsjpd.api_base_url'

function loadApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    const saved = localStorage.getItem(STORAGE_KEY_API_URL)
    if (saved) return saved
  }
  // Default to empty - user must configure via settings
  return ''
}

export const Config = {
  ApiBaseUrl: loadApiBaseUrl(),
  AuthToken: '',
  UserId: null as string | null,
  UserName: null as string | null,
  UserEmail: null as string | null,
  UserAccess: null as number | null,
  HospitalId: null as string | null,

  // Inventory parameters (match RS UMUM defaults)
  Session: 0,
  QValue: 4,
  Target: 0,
  InventoryScanTime: 10,

  // Antenna states (only Antenna1 by default)
  Antenna1: true,
  Antenna2: false,
  Antenna3: false,
  Antenna4: false,
  Antenna5: false,
  Antenna6: false,
  Antenna7: false,
  Antenna8: false,
  Antenna9: false,
  Antenna10: false,
  Antenna11: false,
  Antenna12: false,
  Antenna13: false,
  Antenna14: false,
  Antenna15: false,
  Antenna16: false,

  get IsAdmin(): boolean {
    return this.UserAccess === 0 || this.UserAccess === 1
  },

  endpoints: {
    login: (base: string) => `${base}/api/auth/login`,
    checkTags: (base: string) => `${base}/rfid/check-tags`,
    registerTags: (base: string) => `${base}/rfid/register-tags`,
    storageIn: (base: string) => `${base}/rfid/storage-in`,
    storageOut: (base: string) => `${base}/rfid/storage-out`,
    warehouseTransfer: (base: string) => `${base}/rfid/warehouse-transfer`,
    laundryIn: (base: string) => `${base}/rfid/laundry-in`,
    laundryOut: (base: string) => `${base}/rfid/laundry-out`,
    VendorComplete: (base: string) => `${base}/rfid/vendor-complete`,
    pemusnahan: (base: string) => `${base}/rfid/pemusnahan`,
    shadowStore: (base: string) => `${base}/tagid/shadow/store`,
    dashboard: (base: string) => `${base}/rfid/dashboard`,
    statusDetail: (base: string, code: string) => `${base}/rfid/status-detail/${code}`,
    statusDetailGrouped: (base: string, code: string) => `${base}/rfid/status-detail-grouped/${code}`,
    statusDetailCategory: (base: string, code: string, categoryId: number) =>
      `${base}/rfid/status-detail-category/${code}/${categoryId}`,
    statusDetailItem: (base: string, code: string, itemId: number) =>
      `${base}/rfid/status-detail-item/${code}/${itemId}`,
    tagLookup: (base: string, epcs: string) => `${base}/tagid/rfid/${epcs}/`,
    rooms: (base: string) => `${base}/rfid/rooms`,
    searchItems: (base: string) => `${base}/rfid/search-items`,
    nextNumber: (base: string) => `${base}/rfid/next-number`,
    usingRooms: (base: string) => `${base}/rfid/using-rooms`,
    roomRecap: (base: string) => `${base}/rfid/room-recap`,
    usingRoomDetail: (base: string, id: number) => `${base}/rfid/using-room-detail/${id}`,
    statuses: (base: string) => `${base}/rfid/statuses`,
  },

  clearSession() {
    this.UserId = null
    this.UserName = null
    this.UserEmail = null
    this.UserAccess = null
    this.HospitalId = null
    this.AuthToken = ''
  },

  setApiBaseUrl(url: string) {
    this.ApiBaseUrl = url.replace(/\/$/, '')
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_API_URL, this.ApiBaseUrl)
    }
  },
}

export const STATUS_META: Record<
  string,
  { label: string; color: string; bg: string; border: string }
> = {
  GD: { label: 'Gudang Baru', color: '#6b7280', bg: '#f3f4f6', border: '#e5e7eb' },
  TS: { label: 'Tersimpan', color: '#3b82f6', bg: '#eff6ff', border: '#bfdbfe' },
  DG: { label: 'Sedang Digunakan', color: '#10b981', bg: '#ecfdf5', border: '#a7f3d0' },
  LK: { label: 'Laundry Kotor', color: '#f59e0b', bg: '#fffbeb', border: '#fde68a' },
  SN: { label: 'Masuk Proses Vendor Laundry', color: '#8b5cf6', bg: '#f5f3ff', border: '#ddd6fe' },
  LB: { label: 'Masuk Laundry Bersih', color: '#06b6d4', bg: '#ecfeff', border: '#a5f3fc' },
  CU: { label: 'Cuci Ulang', color: '#6f42c1', bg: '#f5f3ff', border: '#ddd6fe' },
  PS: { label: 'Pemusnahan', color: '#ef4444', bg: '#fef2f2', border: '#fecaca' },
}

export const DASHBOARD_CARDS = [
  { code: 'GD', label: 'Gudang Baru', bg: '#3498db' },
  { code: 'TS', label: 'Tersimpan', bg: '#2ecc71' },
  { code: 'DG', label: 'Digunakan', bg: '#f1c40f' },
  { code: 'LK', label: 'Laundry Kotor', bg: '#e67e22' },
  { code: 'SN', label: 'Masuk Proses Vendor Laundry', bg: '#9b59b6' },
  { code: 'LB', label: 'Masuk Laundry Bersih', bg: '#1abc9c' },
  { code: 'CU', label: 'Cuci Ulang', bg: '#6f42c1' },
  { code: 'PS', label: 'Pemusnahan', bg: '#95a5a6' },
]

/**
 * Label status dari master data server. Server adalah sumber utama; nilai di
 * STATUS_META hanya dipakai sebagai cadangan bila konfigurasi belum termuat.
 */
const serverStatusMeta: Record<string, { label: string; color: string; bg: string; border: string }> = {}

export function setStatusMetaFromServer(
  statuses: { code: string; label: string; color?: string | null }[],
): void {
  for (const key of Object.keys(serverStatusMeta)) delete serverStatusMeta[key]
  for (const status of statuses) {
    const color = status.color || '#6b7280'
    serverStatusMeta[status.code] = {
      label: status.label,
      color,
      bg: `${color}14`,
      border: `${color}33`,
    }
  }
}

export function getStatusMeta(code: string) {
  return (
    serverStatusMeta[code] ??
    STATUS_META[code] ?? {
      label: code,
      color: '#6b7280',
      bg: '#f3f4f6',
      border: '#e5e7eb',
    }
  )
}

/**
 * Nama vendor dari master data server (mis. Vendor). Dipakai untuk label
 * seperti "Kirim ke <vendor>" agar admin bisa mengganti nama vendor tanpa
 * membangun ulang aplikasi.
 */
const serverVendorNames: Record<string, string> = {}

export function setVendorsFromServer(vendors: { code: string; name: string }[]): void {
  for (const key of Object.keys(serverVendorNames)) delete serverVendorNames[key]
  for (const vendor of vendors) {
    if (vendor.code && vendor.name) serverVendorNames[vendor.code] = vendor.name
  }
}

export function getVendorName(code: string, fallback = 'Vendor Laundry'): string {
  return serverVendorNames[code] || fallback
}

export function getLaundryVendorName(fallback = 'Vendor Laundry'): string {
  return getVendorName('Vendor', fallback)
}

/**
 * Kata kunci ruangan internal yang tidak boleh muncul sebagai "ruangan tujuan".
 * Nama status/vendor ikut diperhitungkan agar tetap benar setelah admin
 * mengganti nama di Master Data.
 */
const EXCLUDED_ROOM_KEYWORDS = ['gudang pusat', 'pemusnahan', 'lemari penyimpanan', 'pencucian']

export function isExcludedRoom(name: string): boolean {
  const n = (name || '').toLowerCase()
  const dynamic = [
    getStatusMeta('LK').label,
    getStatusMeta('LB').label,
    getStatusMeta('SN').label,
    getVendorName('Vendor', ''),
  ]

  return [...EXCLUDED_ROOM_KEYWORDS, ...dynamic].some((keyword) => {
    const k = (keyword || '').toLowerCase()
    return k !== '' && (n === k || n.includes(k))
  })
}
