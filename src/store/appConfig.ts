import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { apiGet } from '../services/api'
import { ApiService } from '../services/api'
import { Config } from '../config/config'
import {
  allowedStatusesFrom,
  effectiveWarehouseStatuses,
  getDashboardCards,
  getLaundryVendorName,
  getStatusMeta,
  isActionAllowedFrom,
  setActionRulesFromServer,
  setStatusMetaFromServer,
  setVendorsFromServer,
  setWarehouseStatusesFromServer,
} from '../config/config'

export interface AppConfigStatus {
  code: string
  slug?: string
  label: string
  readable: string
  vendor: string | null
  vendor_id?: number | null
  is_vendor_stage?: boolean
  color: string | null
  icon: string | null
  sort_order: number
}

export interface AppConfigMenu {
  key: string
  label: string
  icon: string | null
  section: string
  route_name: string | null
  active_pattern: string | null
  url: string | null
  sort_order: number
}

export interface AppConfigRingtone {
  label: string
  group: string
  type: string
  gain: number
  notes: number[][]
}

export interface AppConfigPayload {
  version: string
  client?: string
  branding: {
    name: string
    subtitle: string
    footer: string
    navbar_tagline?: string
    logo?: string | null
    logo_mark?: string | null
    favicon?: string | null
    desktop_logo?: string | null
    desktop_logo_mark?: string | null
  }
  content?: Record<string, string>
  features?: Record<string, boolean>
  settings: Record<string, any>
  ringtone?: string
  ringtones?: Record<string, AppConfigRingtone>
  menus: AppConfigMenu[]
  sections: { label: string; items: AppConfigMenu[] }[]
  statuses: AppConfigStatus[]
  vendors: any[]
  warehouses: any[]
  warehouse_statuses?: string[]
  action_rules?: Record<string, { source: string[]; target: string | null }>
}

interface State {
  config: AppConfigPayload | null
  /** Identitas sesi (server + user) pemilik config yang tersimpan. */
  source: string | null
  loading: boolean
  /** Sudah pernah mencoba memuat config dari server (sukses atau gagal). */
  loaded: boolean
  load: (force?: boolean) => Promise<void>
  menuLabel: (key: string, fallback: string) => string
  hasMenu: (key: string) => boolean
  statusLabel: (code: string) => string | null
  content: (key: string, fallback: string) => string
  hasFeature: (key: string, defaultVal?: boolean) => boolean
}

/** Config hanya boleh dipakai untuk server + user yang sama. */
export function appConfigSessionKey(): string {
  return `${Config.ApiBaseUrl}|${Config.UserId ?? ''}|${Config.AreaCode || 'all'}`
}

export const useAppConfig = create<State>()(
  persist(
    (set, get) => ({
      config: null,
      source: null,
      loading: false,
      loaded: false,
      async load(force = false) {
        if (!Config.AuthToken && !Config.UserId) return
        if (get().loading) return

        // Buang cache milik user/server lain sebelum memuat yang baru.
        if (get().config && get().source !== appConfigSessionKey()) {
          set({ config: null, source: null })
        }

        set({ loading: true })
        try {
          const area = Config.AreaCode ? `&area=${encodeURIComponent(Config.AreaCode)}` : ''
          const res = await apiGet<{ success: boolean; data: AppConfigPayload }>(
            `${ApiService.getBaseUrl()}/api/app-config?client=desktop${area}&_=${Date.now()}`,
          )
          if (res.ok && res.data?.data) {
            const data = res.data.data
            set({ config: data, source: appConfigSessionKey() })
            if (data.statuses?.length) {
              setStatusMetaFromServer(
                data.statuses.map((s) => ({
                  code: s.code,
                  slug: s.slug ?? undefined,
                  label: s.label,
                  color: s.color ?? undefined,
                })),
              )
            }
            if (data.vendors?.length) {
              setVendorsFromServer(
                data.vendors.map((v: { code: string; name: string }) => ({ code: v.code, name: v.name })),
              )
            }
            if (data.warehouse_statuses?.length) {
              setWarehouseStatusesFromServer(data.warehouse_statuses)
            }
            if (data.action_rules && Object.keys(data.action_rules).length) {
              setActionRulesFromServer(data.action_rules)
            }
          }
        } catch {
          // abaikan; tetap pakai cache terakhir (bila ada)
        } finally {
          set({ loading: false, loaded: true })
        }
      },
      menuLabel(key, fallback) {
        const cfg = get().config
        if (!cfg || get().source !== appConfigSessionKey()) return fallback
        const found = cfg.menus.find((m) => m.key === key)
        return found?.label || fallback
      },
      hasMenu(key) {
        const cfg = get().config
        // Sebelum config CMS termuat, jangan tampilkan menu apa pun supaya
        // tidak ada menu lama/hardcode yang sempat berkedip.
        if (!cfg || get().source !== appConfigSessionKey()) return false
        return cfg.menus.some((m) => m.key === key)
      },
      statusLabel(code) {
        const cfg = get().config
        if (!cfg) return null
        const found = cfg.statuses.find((s) => s.code === code)
        return found?.label ?? null
      },
      content(key, fallback) {
        const cfg = get().config
        if (!cfg || !cfg.content) return fallback
        return cfg.content[key] || fallback
      },
      hasFeature(key, defaultVal = true) {
        const cfg = get().config
        if (!cfg || !cfg.features) return defaultVal
        return cfg.features[key] !== undefined ? Boolean(cfg.features[key]) : defaultVal
      },
    }),
    {
      name: 'rsjpd-app-config',
      version: 1,
      // Simpan config terakhir agar sidebar langsung tampil sesuai CMS saat
      // aplikasi dibuka, tanpa kedipan menu lama, lalu diperbarui dari server.
      partialize: (state) => ({ config: state.config, source: state.source }),
    },
  ),
)

/**
 * Section menu CMS yang valid untuk sesi aktif.
 *
 * Komponen hanya memakai cache bila cache tersebut milik user + server yang
 * sedang aktif, sehingga menu user lain tidak pernah tampil.
 */
export function useAppConfigSections() {
  const config = useAppConfig((s) => s.config)
  const source = useAppConfig((s) => s.source)
  const loading = useAppConfig((s) => s.loading)

  const isCurrentSession = source !== null && source === appConfigSessionKey()

  return {
    sections: isCurrentSession ? (config?.sections ?? []) : [],
    ready: isCurrentSession && config !== null,
    loading,
  }
}


/**
 * Label status yang reaktif: ikut berubah begitu master data selesai dimuat.
 * Dipakai halaman yang menampilkan nama status di judul/tombol.
 */
export function useStatusLabel() {
  const config = useAppConfig((s) => s.config)

  return (code: string, fallback = ''): string => {
    const found = config?.statuses.find((s) => s.code === code)
    return found?.label || getStatusMeta(code).label || fallback
  }
}

/**
 * Kode status gudang dari Master Data (reaktif terhadap config).
 */
export function useWarehouseStatuses(): string[] {
  const configured = useAppConfig((s) => s.config?.warehouse_statuses)
  return effectiveWarehouseStatuses(configured)
}

/**
 * Cek aturan aksi dari Master Data (reaktif terhadap config).
 */
export function useActionAllowed() {
  const rules = useAppConfig((s) => s.config?.action_rules)
  return (action: string, status: string | null | undefined): boolean =>
    isActionAllowedFrom(rules, action, status)
}

/**
 * Daftar status sumber yang diizinkan untuk sebuah aksi (reaktif).
 */
export function useAllowedStatuses() {
  const rules = useAppConfig((s) => s.config?.action_rules)
  return (action: string): string[] => allowedStatusesFrom(rules, action)
}

/**
 * Kartu dashboard dari Master Data (reaktif terhadap config).
 */
export function useDashboardCards() {
  const statuses = useAppConfig((s) => s.config?.statuses)
  return getDashboardCards(statuses)
}

/**
 * Nama vendor laundry dari master data, mis. untuk teks "Kirim ke <vendor>".
 */
export function useLaundryVendorName(fallback = 'Vendor Laundry') {
  const config = useAppConfig((s) => s.config)
  const found = config?.vendors?.find((v: { code?: string }) => v?.code === 'Vendor')
  return found?.name || getLaundryVendorName(fallback)
}

/**
 * Hook untuk membaca judul & teks dinamis dari CMS Master Data.
 */
export function useAppContent() {
  const content = useAppConfig((s) => s.config?.content)
  return (key: string, fallback: string): string => {
    return content?.[key] || fallback
  }
}

/**
 * Hook untuk mengecek status aktif/nonaktifnya fitur dari CMS.
 */
export function useAppFeature() {
  const features = useAppConfig((s) => s.config?.features)
  return (key: string, defaultVal = true): boolean => {
    if (!features) return defaultVal
    return features[key] !== undefined ? Boolean(features[key]) : defaultVal
  }
}

/**
 * Kode status yang reaktif terhadap config, di-resolve dari slug semantik.
 * Mis. useStatusCode('sedang_digunakan') => 'DG' (atau kode lain dari master data).
 */
export function useStatusCode(slug: string): string | null {
  const config = useAppConfig((s) => s.config)
  if (!config) return null
  const found = config.statuses?.find((s) => s.slug === slug)
  return found ? found.code : null
}

/**
 * Target status untuk suatu aksi, reaktif terhadap config.
 */
export function useTargetStatus(action: string): string | null {
  const config = useAppConfig((s) => s.config)
  if (!config) return null
  const rule = config.action_rules?.[action]
  return rule?.target ?? null
}
export function useAppBranding() {
  const branding = useAppConfig((s) => s.config?.branding)
  return {
    name: branding?.name || 'Smart Laundry',
    subtitle: branding?.subtitle || 'RSJPD Harapan Kita',
    footer: branding?.footer || 'RSJPD Harapan Kita V2.0',
    navbarTagline: branding?.navbar_tagline || 'Smart Laundry Management System',
    logo: branding?.logo || null,
    logoMark: branding?.logo_mark || null,
    favicon: branding?.favicon || null,
    desktopLogo: branding?.desktop_logo || null,
    desktopLogoMark: branding?.desktop_logo_mark || null,
  }
}
