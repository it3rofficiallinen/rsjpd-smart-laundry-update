import type { ComponentType } from 'react'
import {
  IconArchive,
  IconBasket,
  IconDashboard,
  IconLaundry,
  IconReport,
  IconRfid,
  IconSearch,
  IconSettings,
  IconSparkles,
  IconTag,
  IconTerminal,
} from '../components/icons'

type IconComponent = ComponentType<{ className?: string }>

export interface DesktopMenuTarget {
  path: string
  icon: IconComponent
}

/**
 * Peta key menu CMS (Master Data) ke halaman yang tersedia di aplikasi desktop.
 *
 * PENTING: daftar ini BUKAN definisi menu. Label, section, urutan, dan
 * tampil/tidaknya menu sepenuhnya diatur admin dari Master Data di server.
 * Peta ini hanya menghubungkan key CMS ke rute React Router + ikon, karena
 * aplikasi desktop punya halaman sendiri (bukan URL web Laravel).
 *
 * Menu CMS yang key-nya tidak ada di sini tidak ditampilkan karena desktop
 * memang tidak punya halamannya.
 */
export const DESKTOP_MENU_TARGETS: Record<string, DesktopMenuTarget> = {
  dashboard: { path: '/', icon: IconDashboard },
  rfid: { path: '/rfid-action', icon: IconRfid },
  rooms: { path: '/rooms', icon: IconSearch },
  'laundry.kotor': { path: '/laundry/kotor', icon: IconLaundry },
  'laundry.pencucian': { path: '/laundry/Vendor', icon: IconLaundry },
  'laundry.bersih': { path: '/laundry/bersih', icon: IconLaundry },
  'laundry.ruangan': { path: '/laundry/ruangan', icon: IconBasket },
  'laundry.rewash': { path: '/rewash', icon: IconLaundry },
  storage: { path: '/laundry/lemari', icon: IconArchive },
  tag: { path: '/register-tags', icon: IconTag },
  'tag.lookup': { path: '/tag-lookup', icon: IconSearch },
  record: { path: '/record', icon: IconReport },
  kirim_kembali: { path: '/kirim-kembali', icon: IconReport },
  activity: { path: '/activity', icon: IconTerminal },
  ai: { path: '/ai', icon: IconSparkles },
  settings: { path: '/reader-settings', icon: IconSettings },
  'settings.logo': { path: '/branding-logo', icon: IconSettings },
}

export function desktopMenuTarget(key?: string | null): DesktopMenuTarget | undefined {
  return key ? DESKTOP_MENU_TARGETS[key] : undefined
}
