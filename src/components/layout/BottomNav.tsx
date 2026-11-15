import { useMemo } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useAppConfig } from '../../store/appConfig'
import {
  IconDashboard,
  IconRfid,
  IconLaundry,
  IconActivity,
  IconUser,
  IconMenu,
  IconX,
  IconSettings,
  IconLink,
  IconReport,
  IconSearch,
  IconArchive,
  IconTerminal,
  IconBox,
  IconSparkles,
  IconChevronRight,
} from '../icons'

interface BottomNavProps {
  onOverflowToggle: () => void
  overflowOpen: boolean
}

const TABS = [
  { key: 'dashboard', label: 'Dashboard', icon: <IconDashboard />, path: '/', menuKey: 'dashboard' },
  { key: 'rfid', label: 'Scan', icon: <IconRfid />, path: '/rfid-action', menuKey: 'rfid' },
  { key: 'laundry', label: 'Laundry', icon: <IconLaundry />, path: '/laundry/kotor', menuKey: 'laundry.kotor' },
  { key: 'activity', label: 'Log', icon: <IconTerminal />, path: '/activity' },
  { key: 'profile', label: 'Profil', icon: <IconUser />, path: '/profile' },
]

const OVERFLOW = [
  { key: 'status', label: 'Detail Status', icon: <IconReport />, path: '/status/gd' },
  { key: 'rooms', label: 'Ruangan', icon: <IconSearch />, path: '/rooms', menuKey: 'rooms' },
  { key: 'record', label: 'Record / Laporan', icon: <IconReport />, path: '/record', menuKey: 'record' },
  { key: 'kirim-kembali', label: 'Kirim vs Kembali', icon: <IconReport />, path: '/kirim-kembali', menuKey: 'kirim_kembali', featureKey: 'kirim_kembali' },
  { key: 'tag-lookup', label: 'Cari Tag', icon: <IconSearch />, path: '/tag-lookup', menuKey: 'tag', featureKey: 'tag_lookup' },
  { key: 'register-tags', label: 'Register Tags', icon: <IconArchive />, path: '/register-tags', menuKey: 'tag', featureKey: 'register_tags' },
]

// Laundry modes as separate menu items in drawer
const LAUNDRY_MODES = [
  { key: 'laundry-kotor', label: 'Masuk Laundry Kotor', icon: <IconLaundry />, path: '/laundry/kotor', menuKey: 'laundry.kotor' },
  { key: 'laundry-Vendor', label: 'Proses Vendor Laundry', icon: <IconBox />, path: '/laundry/Vendor', menuKey: 'laundry.pencucian', featureKey: 'vendor_laundry' },
  { key: 'laundry-bersih', label: 'Masuk Laundry Bersih', icon: <IconLaundry />, path: '/laundry/bersih', menuKey: 'laundry.bersih' },
  { key: 'laundry-ruangan', label: 'Kirim ke Ruangan', icon: <IconChevronRight />, path: '/laundry/ruangan', menuKey: 'laundry.ruangan' },
  { key: 'laundry-lemari', label: 'Simpan ke Lemari', icon: <IconArchive />, path: '/laundry/lemari', menuKey: 'storage' },
]

export default function BottomNav({ onOverflowToggle, overflowOpen }: BottomNavProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const appConfig = useAppConfig()

  const isActive = (path: string) => {
    if (path === '/laundry/kotor') {
      return location.pathname.startsWith('/laundry/')
    }
    return location.pathname === path
  }

  return (
    <>
      <nav className="bottom-nav" role="navigation" aria-label="Navigasi utama">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            className={`bottom-nav-item ${isActive(tab.path) ? 'active' : ''}`}
            onClick={() => navigate(tab.path)}
            title={(tab as any).menuKey ? appConfig.menuLabel((tab as any).menuKey, tab.label) : tab.label}
            aria-current={isActive(tab.path) ? 'page' : undefined}
          >
            <span className="bottom-nav-icon">{tab.icon}</span>
            <span className="bottom-nav-label">{(tab as any).menuKey ? appConfig.menuLabel((tab as any).menuKey, tab.label) : tab.label}</span>
          </button>
        ))}
        <button
          className={`bottom-nav-item bottom-nav-overflow ${overflowOpen ? 'active' : ''}`}
          onClick={onOverflowToggle}
          title="Menu lain"
          aria-expanded={overflowOpen}
          aria-controls="bottom-nav-drawer"
        >
          <span className="bottom-nav-icon">{overflowOpen ? <IconX /> : <IconMenu />}</span>
          <span className="bottom-nav-label">Lainnya</span>
        </button>
      </nav>

      {overflowOpen && (
        <>
          <div className="bottom-nav-backdrop" onClick={onOverflowToggle} />
          <aside id="bottom-nav-drawer" className="bottom-nav-drawer" role="dialog" aria-label="Menu tambahan">
            <div className="bottom-nav-drawer-header">
              <span className="bottom-nav-drawer-title">Menu & Pengaturan</span>
              <button className="bottom-nav-drawer-close" onClick={onOverflowToggle} aria-label="Tutup">
                <IconX />
              </button>
            </div>
            <div className="bottom-nav-drawer-content">
              <div className="bottom-nav-drawer-section">
                <div className="bottom-nav-drawer-section-title">Pengaturan Reader</div>
                <button
                  key="connect"
                  className="bottom-nav-drawer-item"
                  onClick={() => { navigate('/reader-settings'); onOverflowToggle(); }}
                >
                  <span className="bottom-nav-drawer-icon"><IconLink /></span>
                  <span className="bottom-nav-drawer-label">Hubungkan Reader</span>
                </button>
                <button
                  key="settings"
                  className="bottom-nav-drawer-item"
                  onClick={() => { navigate('/reader-settings'); onOverflowToggle(); }}
                >
                  <span className="bottom-nav-drawer-icon"><IconSettings /></span>
                  <span className="bottom-nav-drawer-label">Pengaturan Reader</span>
                </button>
              </div>
              <div className="bottom-nav-drawer-section">
                <div className="bottom-nav-drawer-section-title">Laundry</div>
                {LAUNDRY_MODES.filter((item) => {
                  if ((item as any).menuKey && !appConfig.hasMenu((item as any).menuKey)) return false
                  if ((item as any).featureKey && !appConfig.hasFeature((item as any).featureKey)) return false
                  return true
                }).map((item) => (
                  <button
                    key={item.key}
                    className="bottom-nav-drawer-item"
                    onClick={() => { navigate(item.path); onOverflowToggle(); }}
                  >
                    <span className="bottom-nav-drawer-icon">{item.icon}</span>
                    <span className="bottom-nav-drawer-label">{(item as any).menuKey ? appConfig.menuLabel((item as any).menuKey, item.label) : item.label}</span>
                  </button>
                ))}
              </div>
              <div className="bottom-nav-drawer-section">
                <div className="bottom-nav-drawer-section-title">Log & AI</div>
                <button
                  className="bottom-nav-drawer-item"
                  onClick={() => { navigate('/activity'); onOverflowToggle(); }}
                >
                  <span className="bottom-nav-drawer-icon"><IconTerminal /></span>
                  <span className="bottom-nav-drawer-label">Aktivitas Log</span>
                </button>
                {appConfig.hasFeature('ai_chat') && appConfig.hasMenu('ai') && (
                  <button
                    className="bottom-nav-drawer-item"
                    onClick={() => { navigate('/ai'); onOverflowToggle(); }}
                  >
                    <span className="bottom-nav-drawer-icon"><IconSparkles /></span>
                    <span className="bottom-nav-drawer-label">Sistem AI</span>
                  </button>
                )}
              </div>
              <div className="bottom-nav-drawer-section">
                <div className="bottom-nav-drawer-section-title">Laporan & Detail</div>
                {OVERFLOW.filter((item) => {
                  if ((item as any).menuKey && !appConfig.hasMenu((item as any).menuKey)) return false
                  if ((item as any).featureKey && !appConfig.hasFeature((item as any).featureKey)) return false
                  return true
                }).map((item) => (
                  <button
                    key={item.key}
                    className="bottom-nav-drawer-item"
                    onClick={() => { navigate(item.path); onOverflowToggle(); }}
                  >
                    <span className="bottom-nav-drawer-icon">{item.icon}</span>
                    <span className="bottom-nav-drawer-label">{(item as any).menuKey ? appConfig.menuLabel((item as any).menuKey, item.label) : item.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </aside>
        </>
      )}
    </>
  )
}
