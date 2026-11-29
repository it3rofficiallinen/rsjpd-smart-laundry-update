const STORAGE_KEY_API_URL = 'rsjpd.api_base_url'
const STORAGE_KEY_AREA_CODE = 'rsjpd.area_code'

export function normalizeAreaCode(input: string): string {
  const code = (input || '').trim().toUpperCase()
  if (!code || code.length > 20 || !/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(code)) return ''
  return code
}

function loadAreaCode(): string {
  if (typeof window !== 'undefined') {
    const fromFile = (window as any).electronApi?.app?.prefsGet?.('rsjpd.area_code')
    const v = fromFile ?? localStorage.getItem(STORAGE_KEY_AREA_CODE)
    return normalizeAreaCode(v || '')
  }
  return ''
}

function loadApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    const fromFile = (window as any).electronApi?.app?.prefsGet?.('rsjpd.api_base_url')
    const saved = fromFile ?? localStorage.getItem(STORAGE_KEY_API_URL)
    if (saved) return saved
  }
  return ''
}

export const Config = {
  ApiBaseUrl: loadApiBaseUrl(),
  AreaCode: loadAreaCode(),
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
      ;(window as any).electronApi?.app?.prefsSet?.(STORAGE_KEY_API_URL, this.ApiBaseUrl)
    }
  },

  setAreaCode(code: string) {
    this.AreaCode = normalizeAreaCode(code)
    if (typeof window !== 'undefined') {
      if (this.AreaCode) {
        localStorage.setItem(STORAGE_KEY_AREA_CODE, this.AreaCode)
        ;(window as any).electronApi?.app?.prefsSet?.(STORAGE_KEY_AREA_CODE, this.AreaCode)
      } else {
        localStorage.removeItem(STORAGE_KEY_AREA_CODE)
        ;(window as any).electronApi?.app?.prefsSet?.(STORAGE_KEY_AREA_CODE, null)
      }
    }
  },
}

// Pastikan alamat server & kode area yang tersimpan di file prefs Electron dimuat
// ulang setelah aplikasi dibuka, termasuk bila localStorage kosong/race condition.
export function hydrateConfigFromPrefs() {
  if (typeof window === 'undefined' || !(window as any).electronApi?.app) return
  try {
    const appApi = (window as any).electronApi.app
    const savedUrl = appApi.prefsGet(STORAGE_KEY_API_URL)
    const savedArea = appApi.prefsGet(STORAGE_KEY_AREA_CODE)
    if (savedUrl) Config.setApiBaseUrl(String(savedUrl))
    if (savedArea) Config.setAreaCode(String(savedArea))
  } catch {
    // ignore; fallback tetap pakai nilai yang sudah ada
  }
}

hydrateConfigFromPrefs()
if (typeof window !== 'undefined') {
  window.setTimeout(hydrateConfigFromPrefs, 100)
  window.setTimeout(hydrateConfigFromPrefs, 500)
}

export const STATUS_META: Record<
  string,
  { label: string; color: string; bg: string; border: string; slug: string }
> = {
  GD: { label: 'Gudang Logistik', color: '#6b7280', bg: '#f3f4f6', border: '#e5e7eb', slug: 'gudang_logistik' },
  GP: { label: 'Gudang Pusat', color: '#16a085', bg: '#ecfdf5', border: '#a7f3d0', slug: 'gudang_pusat' },
  GT: { label: 'Gudang Tokushukai', color: '#8e44ad', bg: '#f5f3ff', border: '#ddd6fe', slug: 'gudang_tokushukai' },
  TS: { label: 'Tersimpan', color: '#3b82f6', bg: '#eff6ff', border: '#bfdbfe', slug: 'tersimpan' },
  DG: { label: 'Sedang Digunakan', color: '#10b981', bg: '#ecfdf5', border: '#a7f3d0', slug: 'sedang_digunakan' },
  LK: { label: 'Laundry Kotor', color: '#f59e0b', bg: '#fffbeb', border: '#fde68a', slug: 'laundry_kotor' },
  SN: { label: 'Masuk Proses Vendor Laundry', color: '#8b5cf6', bg: '#f5f3ff', border: '#ddd6fe', slug: 'proses_vendor' },
  LB: { label: 'Masuk Laundry Bersih', color: '#06b6d4', bg: '#ecfeff', border: '#a5f3fc', slug: 'laundry_bersih' },
  CU: { label: 'Cuci Ulang', color: '#6f42c1', bg: '#f5f3ff', border: '#ddd6fe', slug: 'cuci_ulang' },
  PS: { label: 'Pemusnahan', color: '#ef4444', bg: '#fef2f2', border: '#fecaca', slug: 'pemusnahan' },
}

export const DASHBOARD_CARDS = [
  { code: 'GP', label: 'Gudang Pusat', bg: '#16a085' },
  { code: 'GD', label: 'Gudang Logistik', bg: '#3498db' },
  { code: 'GT', label: 'Gudang Tokushukai', bg: '#8e44ad' },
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
 * Kartu dashboard dibangun dari status Master Data. Urutan dan label selalu
 * mengikuti server; daftar statis di bawah hanya fallback saat offline.
 */
export function getDashboardCards(
  statuses?: { code: string; label: string; color?: string | null }[],
): { code: string; label: string; bg: string }[] {
  const source = statuses?.length
    ? statuses.map((s) => ({ code: s.code, label: s.label, color: s.color || '#6b7280' }))
    : Object.keys(serverStatusMeta).map((code) => ({
        code,
        label: serverStatusMeta[code].label,
        color: serverStatusMeta[code].color,
      }))

  const codes = source.length ? source.map((s) => s.code) : DASHBOARD_CARDS.map((card) => card.code)

  const priority = ['GP', 'GD', 'GT']
  const ordered = [...codes].sort((a, b) => {
    const ai = priority.indexOf(a)
    const bi = priority.indexOf(b)
    const aRank = ai === -1 ? priority.length : ai
    const bRank = bi === -1 ? priority.length : bi
    if (aRank !== bRank) return aRank - bRank
    return 0
  })

  return ordered.map((code) => {
    const found = source.find((s) => s.code === code)
    const fallback = DASHBOARD_CARDS.find((card) => card.code === code)
    return {
      code,
      label: found?.label || fallback?.label || getStatusMeta(code).label,
      bg: found?.color || fallback?.bg || '#6b7280',
    }
  })
}

/** Kode status gudang dari master data server. */
let serverWarehouseStatuses: string[] = []

/** Aturan status sumber yang diizinkan per aksi, dari master data server. */
let serverActionRules: Record<string, { source: string[]; target: string | null }> = {}

export function setWarehouseStatusesFromServer(codes: string[]): void {
  serverWarehouseStatuses = codes.map((code) => String(code).toUpperCase()).filter(Boolean)
}

export function setActionRulesFromServer(rules: Record<string, { source: string[]; target: string | null }>): void {
  serverActionRules = {}
  for (const [action, rule] of Object.entries(rules || {})) {
    serverActionRules[action] = {
      source: (rule.source || []).map((code) => String(code).toUpperCase()),
      target: rule.target ? String(rule.target).toUpperCase() : null,
    }
  }
}

/** Slug semantik status yang dipakai sebelum konfigurasi server termuat. */
const FALLBACK_SLUG_TO_CODE: Record<string, string> = {
  gudang_logistik: 'GD',
  gudang_pusat: 'GP',
  gudang_tokushukai: 'GT',
  tersimpan: 'TS',
  sedang_digunakan: 'DG',
  laundry_kotor: 'LK',
  proses_vendor: 'SN',
  laundry_bersih: 'LB',
  pemusnahan: 'PS',
  cuci_ulang: 'CU',
}

/** Target status per aksi sebelum konfigurasi server termuat. */
const FALLBACK_TARGET_STATUS: Record<string, string | null> = {
  'storage-in': 'TS',
  'storage-out': 'DG',
  'laundry-in': 'LK',
  'laundry-out': 'SN',
  'vendor-complete': 'LB',
  'rewash': 'LB',
  pemusnahan: 'PS',
  'warehouse-transfer': null,
  'kirim-kembali': 'DG',
  'kirim-vendor': 'SN',
}

/** Kode status berdasarkan slug semantik (mis. "sedang_digunakan" => "DG"). */
export function getStatusCodeBySlug(slug: string | null | undefined): string | null {
  if (!slug) return null
  const found = Object.entries(STATUS_META).find(([, meta]) => meta.slug === slug)
  if (found) return found[0]
  return FALLBACK_SLUG_TO_CODE[slug] ?? null
}

/** Slug semantik berdasarkan kode status (mis. "DG" => "sedang_digunakan"). */
export function getStatusSlug(code: string | null | undefined): string | null {
  if (!code) return null
  const found = Object.entries(STATUS_META).find(([c]) => c.toUpperCase() === String(code).toUpperCase())
  if (found) return found[1].slug ?? null
  for (const [slug, c] of Object.entries(FALLBACK_SLUG_TO_CODE)) {
    if (c === String(code).toUpperCase()) return slug
  }
  return null
}

/** Target status untuk suatu aksi (status yang di-set setelah aksi berhasil). */
export function getTargetStatus(action: string | null | undefined): string | null {
  if (!action) return null
  const rule = serverActionRules[action]
  if (rule && rule.target !== undefined) return rule.target
  return FALLBACK_TARGET_STATUS[action] ?? null
}

/** Cek apakah status sama dengan kode yang di-resolve dari slug. */
export function isStatus(status: string | null | undefined, slug: string | null | undefined): boolean {
  if (!status || !slug) return false
  const code = getStatusCodeBySlug(slug)
  return code ? String(status).toUpperCase() === String(code).toUpperCase() : false
}

const FALLBACK_WAREHOUSE_STATUSES = ['GD', 'GP', 'GT']

export function effectiveWarehouseStatuses(statuses?: string[] | null): string[] {
  return statuses?.length ? statuses : FALLBACK_WAREHOUSE_STATUSES
}

export function getWarehouseStatuses(): string[] {
  return effectiveWarehouseStatuses(serverWarehouseStatuses)
}

export function isWarehouseStatus(code: string | null | undefined): boolean {
  if (!code) return false
  return getWarehouseStatuses().includes(String(code).toUpperCase())
}

/**
 * Cek apakah sebuah status sumber diizinkan untuk suatu aksi.
 * Fallback hanya dipakai sebelum konfigurasi server termuat.
 */
const FALLBACK_ACTION_RULES: Record<string, { source: string[]; target: string | null }> = {
  'storage-in': { source: ['GD', 'GP', 'GT', 'LB', 'TS'], target: 'TS' },
  'storage-out': { source: ['GD', 'GP', 'GT', 'LB', 'TS'], target: 'DG' },
  'laundry-in': { source: ['GD', 'GP', 'GT', 'DG', 'LB', 'TS'], target: 'LK' },
  'laundry-out': { source: ['LK'], target: 'SN' },
  'vendor-complete': { source: ['SN', 'CU'], target: 'LB' },
  'rewash': { source: ['LB', 'TS'], target: 'LB' },
  pemusnahan: { source: ['GD', 'GP', 'GT', 'DG', 'LK', 'SN', 'LB', 'TS'], target: 'PS' },
  'warehouse-transfer': { source: ['GD', 'GP', 'GT', 'LB', 'TS'], target: null },
}

export function effectiveActionRules(rules?: Record<string, { source: string[]; target: string | null }> | null): Record<string, { source: string[]; target: string | null }> {
  return rules && Object.keys(rules).length ? rules : FALLBACK_ACTION_RULES
}

export function isActionAllowedFrom(
  rules: Record<string, { source: string[]; target: string | null }> | null | undefined,
  action: string,
  status: string | null | undefined,
): boolean {
  if (!status) return false
  const active = effectiveActionRules(rules)
  const key = Object.keys(active).find((item) => item.toLowerCase() === action.toLowerCase())
  return key ? active[key].source.includes(String(status).toUpperCase()) : false
}

export function isActionAllowed(action: string, status: string | null | undefined): boolean {
  return isActionAllowedFrom(serverActionRules, action, status)
}

export function allowedStatusesFrom(rules: Record<string, { source: string[]; target: string | null }> | null | undefined, action: string): string[] {
  const active = effectiveActionRules(rules)
  const key = Object.keys(active).find((item) => item.toLowerCase() === action.toLowerCase())
  return key ? active[key].source : []
}

export function allowedStatusesFor(action: string): string[] {
  return allowedStatusesFrom(serverActionRules, action)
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
const EXCLUDED_ROOM_KEYWORDS = ['gudang pusat', 'gudang logistik', 'area b', 'tokushukai', 'area c', 'pemusnahan', 'lemari penyimpanan', 'pencucian']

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
