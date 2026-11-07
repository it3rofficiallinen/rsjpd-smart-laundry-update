import { useState, useEffect, useRef } from 'react'
import { Outlet, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../../store/auth'
import {
  IconDashboard,
  IconRfid,
  IconLaundry,
  IconArchive,
  IconTag,
  IconBasket,
  IconSettings,
  IconSearch,
  IconLogout,
  IconChevronLeft,
  IconReport,
  IconTerminal,
  IconSparkles,
} from '../icons'
import { ReaderBadge } from '../ui/badges'
import { getRoleLabel, logout } from '../../services/auth'
import { Config } from '../../config/config'
import RfidReaderService from '../../services/rfid'
import { toast } from '../ui/toast'
import logo from '../../assets/rsjpharkit.png'
import logoSq from '../../assets/rsjpharkit-square.png'
import { useIsAndroid, useAndroidClass } from '../../hooks/usePlatform'
import BottomNav from './BottomNav'

interface NavItem {
  key: string
  label: string
  icon: React.ReactNode
  path?: string
  children?: ({ label?: string; path?: string; badge?: string; type?: 'link' | 'group'; icon?: React.ReactNode })[]
}

const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', icon: <IconDashboard />, path: '/' },
  { key: 'rfid', label: 'Aksi RFID', icon: <IconRfid />, path: '/rfid-action' },
  {
    key: 'laundry-kotor',
    label: 'Laundry Kotor',
    icon: <IconLaundry />,
    children: [
      { label: 'Masuk Laundry Kotor', path: '/laundry/kotor', icon: <IconLaundry className="w-4 h-4" /> },
      { label: 'Proses Sitanala', path: '/laundry/sitanala', icon: <IconLaundry className="w-4 h-4" /> },
    ],
  },
  {
    key: 'laundry-bersih',
    label: 'Laundry Bersih',
    icon: <IconLaundry />,
    children: [
      { label: 'Masuk Laundry Bersih', path: '/laundry/bersih', icon: <IconLaundry className="w-4 h-4" /> },
      { label: 'Kirim ke Ruangan', path: '/laundry/ruangan', icon: <IconBasket className="w-4 h-4" /> },
    ],
  },
  {
    key: 'storage',
    label: 'Penyimpanan',
    icon: <IconArchive />,
    children: [
      { label: 'Simpan Lemari', path: '/laundry/lemari', icon: <IconArchive className="w-4 h-4" /> },
      { label: 'Register Tags', path: '/register-tags', icon: <IconTag className="w-4 h-4" /> },
    ],
  },
  { key: 'lookup', label: 'Cari Tag', icon: <IconSearch />, path: '/tag-lookup' },
  { key: 'record', label: 'Record / Laporan', icon: <IconReport />, path: '/record' },
  { key: 'kirim-kembali', label: 'Kirim vs Kembali', icon: <IconReport />, path: '/kirim-kembali' },
  { key: 'activity', label: 'Aktivitas Log', icon: <IconTerminal />, path: '/activity' },
  { key: 'ai', label: 'Sistem AI', icon: <IconSparkles />, path: '/ai' },
  { key: 'settings', label: 'Pengaturan Reader', icon: <IconSettings />, path: '/reader-settings' },
]

export default function MainLayout() {
  const isAndroid = useIsAndroid()
  useAndroidClass()

  const [collapsed, setCollapsed] = useState(false)
  const [openGroup, setOpenGroup] = useState<string | null>(null)
  const [profileOpen, setProfileOpen] = useState(false)
  const [readerConnected, setReaderConnected] = useState(false)
  const [showLogout, setShowLogout] = useState(false)
  const [overflowOpen, setOverflowOpen] = useState(false)
  const profileRef = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const location = useLocation()
  const { user } = useAuth()

  useEffect(() => {
    if (location.pathname.startsWith('/laundry/kotor')) setOpenGroup('laundry-kotor')
    if (location.pathname.startsWith('/laundry/sitanala')) setOpenGroup('laundry-kotor')
    if (location.pathname.startsWith('/laundry/bersih')) setOpenGroup('laundry-bersih')
    if (location.pathname.startsWith('/laundry/ruangan')) setOpenGroup('laundry-bersih')
    if (location.pathname.startsWith('/laundry/lemari')) setOpenGroup('storage')
    if (collapsed) setOpenGroup(null)
  }, [location, collapsed])

  useEffect(() => {
    const refresh = () => RfidReaderService.getStatus().then((s) => setReaderConnected(!!s?.connected))
    refresh()
    const off = RfidReaderService.onConnection((info: any) => {
      if (info.connected !== undefined) setReaderConnected(info.connected)
    })
    const timer = setInterval(refresh, 5000)
    return () => {
      clearInterval(timer)
      off()
    }
  }, [])

  // Auto-connect reader begitu masuk aplikasi memakai profil yang tersimpan.
  // Kalau reader belum siap (IP mati / daya belum nyala) tetap dicoba
  // berkala supaya operator tidak perlu connect manual.
  useEffect(() => {
    let cancelled = false
    let retry: any = null
    let warned = false

    const attempt = async () => {
      if (cancelled) return
      const res = await RfidReaderService.autoConnect().catch((e: any) => ({
        ok: false,
        message: e?.message || String(e),
      }))
      if (cancelled) return
      if (res.ok) {
        setReaderConnected(true)
        return
      }
      if (!warned) {
        warned = true
        toast.info('Reader belum merespons, mencoba lagi otomatis...')
      }
      retry = setTimeout(attempt, 10000)
    }

    attempt()
    return () => {
      cancelled = true
      if (retry) clearTimeout(retry)
    }
  }, [])

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setProfileOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const handleLogout = async () => {
    setShowLogout(false)
    await logout()
    navigate('/login')
  }

  const isActive = (path?: string) => (path ? location.pathname === path : false)
  const isChildActive = (path: string) => location.pathname.startsWith(path)

  const initial = (user?.name || '?').charAt(0).toUpperCase()

  // Desktop sidebar toggle
  const toggleSidebar = () => setCollapsed((c) => !c)

  // Android drawer toggle
  const toggleOverflow = () => setOverflowOpen((o) => !o)

  const go = (path: string) => {
    navigate(path)
    setOverflowOpen(false)
  }

  const avatarUrl = user?.photo ? `${Config.ApiBaseUrl}/storage/${user.photo}` : null
  const initialLetter = (user?.name || '?').charAt(0).toUpperCase()

  return (
    <div className="flex h-full w-full bg-background overflow-hidden">
      {/* Desktop: Sidebar */}
      {!isAndroid && (
        <aside
          className={`h-full bg-[#0f172a] text-white flex flex-col shrink-0 transition-all duration-300 ease-in-out ${
            collapsed ? 'w-[72px]' : 'w-[250px]'
          }`}
        >
          {/* Logo */}
          <div className={`flex items-center gap-3 px-4 h-16 border-b border-white/10 shrink-0 overflow-hidden`}>
            {collapsed ? (
              <img src={logoSq} alt="RSJPD Harapan Kita" className="w-9 h-9 rounded-lg object-contain shrink-0" />
            ) : (
              <>
                <img src={logo} alt="RSJPD Harapan Kita" className="h-8 w-auto max-w-[130px] object-contain shrink-0" />
                <div className="min-w-0 animate-fade-in">
                  <p className="font-semibold text-sm leading-tight truncate">Smart Laundry</p>
                  <p className="text-[11px] text-gray-400 leading-tight truncate">RSJPD Harapan Kita</p>
                </div>
              </>
            )}
          </div>

          {/* Collapse toggle */}
          <button
            onClick={toggleSidebar}
            className={`flex items-center gap-2 w-full px-4 py-2.5 text-gray-300 hover:text-white hover:bg-white/5 transition-colors text-xs ${
              collapsed ? 'justify-center' : ''
            }`}
          >
            <IconChevronLeft className={`w-4 h-4 transition-transform duration-300 ${collapsed ? 'rotate-180' : ''}`} />
            {!collapsed && <span>Persempit Menu</span>}
          </button>

          {/* Nav */}
          <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-1">
            {NAV_ITEMS.map((item) => {
              const active = isActive(item.path)
              const childActive = item.children?.some((c) => c.type !== 'group' && c.path && isChildActive(c.path))
              const isOpen = openGroup === item.key

              if (item.children) {
                return (
                  <div key={item.key}>
                    <button
                      onClick={() => setOpenGroup(isOpen ? null : item.key)}
                      title={collapsed ? item.label : undefined}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-200 ${
                        collapsed ? 'justify-center' : ''
                      } ${childActive ? 'bg-primary text-white' : 'text-gray-300 hover:bg-white/10 hover:text-white'}`}
                    >
                      <span className="shrink-0">{item.icon}</span>
                      {!collapsed && <span className="flex-1 text-left">{item.label}</span>}
                      {!collapsed && (
                        <svg
                          className={`w-4 h-4 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                        </svg>
                      )}
                    </button>
                    {!collapsed && isOpen && (
                      <div className="ml-4 pl-4 border-l border-white/10 mt-1 space-y-1 animate-fade-in">
                        {item.children.map((c, i) =>
                          c.type === 'group' ? (
                            <div key={`g-${i}`} className="px-3 pt-3 text-[10px] font-semibold uppercase tracking-wider text-gray-500">
                              {c.label}
                            </div>
                          ) : (
                            <button
                              key={c.path}
                              onClick={() => {
                                navigate(c.path!)
                                setOpenGroup(null)
                              }}
                              className={`w-full text-left px-3 py-2 rounded-lg text-[13px] transition-colors ${
                                isChildActive(c.path!)
                                  ? 'bg-primary/15 text-primary font-medium'
                                  : 'text-gray-400 hover:text-white hover:bg-white/5'
                              }`}
>
                               {c.icon && <span className="shrink-0">{c.icon}</span>}
                               {c.label}
                             </button>
                          ),
                        )}
                      </div>
                    )}
                  </div>
                )
              }

              return (
                <button
                  key={item.key}
                  onClick={() => item.path && navigate(item.path)}
                  title={collapsed ? item.label : undefined}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-200 ${
                    collapsed ? 'justify-center' : ''
                  } ${
                    active
                      ? 'bg-primary text-white shadow-lg shadow-primary/25'
                      : 'text-gray-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="shrink-0">{item.icon}</span>
                  {!collapsed && <span className="flex-1 text-left">{item.label}</span>}
                </button>
              )
            })}
          </nav>

          {/* Reader status */}
          {!collapsed && (
            <div className="px-4 py-3 border-t border-white/10">
              <ReaderBadge connected={readerConnected} />
            </div>
          )}

          {/* Logout */}
          <button
            onClick={() => setShowLogout(true)}
            className={`flex items-center gap-3 px-4 py-3 text-gray-300 hover:text-red-400 hover:bg-red-500/10 transition-colors text-sm border-t border-white/10 ${
              collapsed ? 'justify-center' : ''
            }`}
          >
            <IconLogout className="w-5 h-5 shrink-0" />
            {!collapsed && <span>Keluar</span>}
          </button>
        </aside>
      )}

      {/* Android: Bottom Navigation */}
      {isAndroid && (
        <BottomNav
          onOverflowToggle={toggleOverflow}
          overflowOpen={overflowOpen}
        />
      )}

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Topbar - only on desktop, Android uses bottom nav */}
        {!isAndroid && (
          <header className="h-16 bg-white border-b border-gray-200 flex items-center justify-between px-6 shrink-0">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-medium">
                <span className="relative flex h-2 w-2">
                  <span
                    className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                      readerConnected ? 'bg-emerald-400' : 'bg-red-400'
                    }`}
                  />
                  <span
                    className={`relative inline-flex rounded-full h-2 w-2 ${readerConnected ? 'bg-emerald-500' : 'bg-red-500'}`}
                  />
                </span>
                {readerConnected ? 'Terhubung' : 'Tidak Terhubung'}
              </div>
              <span className="text-xs text-gray-400 hidden md:block">Smart Laundry Management System</span>
            </div>

            {/* Profile */}
            <div className="relative" ref={profileRef}>
              <button
                onClick={() => setProfileOpen((o) => !o)}
                className="flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-gray-50 transition-colors"
              >
                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-primary to-emerald-400 text-white flex items-center justify-center font-semibold text-sm shadow-md shadow-primary/20">
                  {avatarUrl ? (
                    <img src={avatarUrl} alt="Foto profil" className="w-full h-full object-cover rounded-full" />
                  ) : (
                    initialLetter
                  )}
                </div>
                <div className="hidden md:block text-left">
                  <p className="text-sm font-medium text-gray-800 leading-tight">{user?.name || 'User'}</p>
                  <p className="text-xs text-gray-400 leading-tight">{getRoleLabel(user?.access)}</p>
                </div>
                <svg
                  className={`w-4 h-4 text-gray-400 transition-transform duration-200 ${profileOpen ? 'rotate-180' : ''}`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {profileOpen && (
                <div className="absolute right-0 top-full mt-2 w-64 bg-white rounded-xl shadow-menu border border-gray-100 overflow-hidden animate-fade-in-up z-50">
                  <div className="px-4 py-4 border-b border-gray-50">
                    <div className="flex items-center gap-3">
                      {avatarUrl ? (
                        <img src={avatarUrl} alt="Foto profil" className="w-10 h-10 object-cover rounded-full" />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary to-emerald-400 flex items-center justify-center font-bold text-sm">
                          {initialLetter}
                        </div>
                      )}
                      <div className="text-left">
                        <p className="font-semibold text-gray-800 text-sm">{user?.name || 'User'}</p>
                        <p className="text-xs text-gray-400 mt-0.5">{user?.email || ''}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 mt-2">
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-medium">
                        {getRoleLabel(user?.access)}
                      </span>
                      {user?.hospital && (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-500 font-medium">
                          {user.hospital}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setProfileOpen(false)
                      setShowLogout(true)
                    }}
                    className="w-full flex items-center gap-2 px-4 py-3 text-sm text-red-500 hover:bg-red-50 transition-colors"
                  >
                    <IconLogout className="w-4 h-4" />
                    Keluar
                  </button>
                </div>
              )}
            </div>
          </header>
        )}

        {/* Content */}
        <main className={`flex-1 overflow-y-auto ${isAndroid ? 'p-4 pb-[calc(56px+env(safe-area-inset-bottom))]' : 'p-6'}`}>
          <Outlet />
        </main>
      </div>

      {/* Logout confirm modal */}
      {showLogout && (
        <div className="fixed inset-0 z-[500] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm animate-fade-in" onClick={() => setShowLogout(false)} />
          <div className="relative bg-white rounded-2xl shadow-menu w-full max-w-sm p-6 animate-fade-in-up">
            <div className="w-12 h-12 rounded-xl bg-red-50 flex items-center justify-center mb-4">
              <IconLogout className="w-6 h-6 text-red-500" />
            </div>
            <h3 className="text-lg font-semibold text-gray-800">Keluar Aplikasi?</h3>
            <p className="text-sm text-gray-500 mt-1">Anda akan keluar dari sesi saat ini.</p>
            <div className="flex gap-3 mt-6">
              <button onClick={() => setShowLogout(false)} className="btn-secondary flex-1">
                Batal
              </button>
              <button onClick={handleLogout} className="btn-danger flex-1">
                Keluar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}