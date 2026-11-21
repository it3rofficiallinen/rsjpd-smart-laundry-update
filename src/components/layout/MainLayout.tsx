import { useState, useEffect, useRef, useMemo } from 'react'
import type { ComponentType } from 'react'
import { Outlet, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../../store/auth'
import { IconChevronLeft, IconLogout, IconServer } from '../icons'
import { ReaderBadge } from '../ui/badges'
import { getRoleLabel, logout } from '../../services/auth'
import { Config, normalizeAreaCode } from '../../config/config'
import { useAppConfig, useAppConfigSections } from '../../store/appConfig'
import { desktopMenuTarget } from '../../config/desktopMenu'
import RfidReaderService from '../../services/rfid'
import { toast } from '../ui/toast'
import logo from '../../assets/rsjpharkit.png'
import logoSq from '../../assets/rsjpharkit-square.png'
import { useIsAndroid, useAndroidClass } from '../../hooks/usePlatform'
import BottomNav from './BottomNav'

interface SidebarLink {
  key: string
  label: string
  path: string
  icon: ComponentType<{ className?: string }>
}

interface SidebarSection {
  label: string
  links: SidebarLink[]
}

/**
 * Susun menu sidebar HANYA dari section CMS (Master Data).
 *
 * Tidak ada daftar menu hardcode di sini: label, section, urutan, dan
 * tampil/tidaknya menu ditentukan admin di server. Desktop hanya memetakan
 * key CMS ke rute halaman yang tersedia (lihat config/desktopMenu.ts).
 */
function buildSidebarSections(
  sections: { label: string; items: { key: string; label: string; children?: { key: string; label: string }[] }[] }[],
): SidebarSection[] {
  return sections
    .map((section) => {
      const links: SidebarLink[] = []

      for (const item of section.items) {
        const target = desktopMenuTarget(item.key)
        if (target) {
          links.push({ key: item.key, label: item.label, path: target.path, icon: target.icon })
        }

        for (const child of item.children ?? []) {
          const childTarget = desktopMenuTarget(child.key)
          if (childTarget) {
            links.push({ key: child.key, label: child.label, path: childTarget.path, icon: childTarget.icon })
          }
        }
      }

      return { label: section.label, links }
    })
    .filter((section) => section.links.length > 0)
}

export default function MainLayout() {
  const isAndroid = useIsAndroid()
  useAndroidClass()

  const [collapsed, setCollapsed] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [readerConnected, setReaderConnected] = useState(false)
  const [showLogout, setShowLogout] = useState(false)
  const [overflowOpen, setOverflowOpen] = useState(false)
  const [areaOpen, setAreaOpen] = useState(false)
  const [areaDraft, setAreaDraft] = useState('')
  const profileRef = useRef<HTMLDivElement>(null)
  const navRef = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const location = useLocation()
  const { user } = useAuth()
  const appConfig = useAppConfig()
  const autoConnectReader = useAppConfig((s) => s.hasFeature('auto_connect_reader', true))
  const areaCodeAdminOnly = useAppConfig((s) => s.hasFeature('area_code_admin_only', true))
  const canEditAreaCode = !areaCodeAdminOnly || Number(user?.access) === 0
  const hasAreaCode = Boolean(Config.AreaCode)
  const { sections: cmsSections, ready: configReady, loading: configLoading } = useAppConfigSections()
  const configLoaded = useAppConfig((s) => s.loaded)

  const sidebarSections = useMemo(() => buildSidebarSections(cmsSections), [cmsSections])
  // Kode area lokal saja tidak cukup: menu harus benar-benar tersedia untuk
  // kode itu di Master Data. Kalau tidak, desktop tetap menampilkan pesan.
  const areaHasDesktopMenu = configReady && sidebarSections.length > 0
  const checkingArea = hasAreaCode && !configReady && (!configLoaded || configLoading)
  const showAppContent = hasAreaCode && areaHasDesktopMenu

  useEffect(() => {
    if (!navRef.current) return
    const active = navRef.current.querySelector<HTMLElement>('.bg-primary, .bg-primary\\/15')
    if (active) {
      active.scrollIntoView({ block: 'center', inline: 'nearest' })
    }
  }, [location.pathname])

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
    if (!autoConnectReader) return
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
  }, [autoConnectReader])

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

  const isActive = (path: string) =>
    path === '/' ? location.pathname === '/' : location.pathname === path || location.pathname.startsWith(`${path}/`)

  // Desktop sidebar toggle
  const toggleSidebar = () => setCollapsed((c) => !c)

  // Android drawer toggle
  const toggleOverflow = () => setOverflowOpen((o) => !o)

  const avatarUrl = user?.photo ? `${Config.ApiBaseUrl}/storage/${user.photo}` : null
  const initialLetter = (user?.name || '?').charAt(0).toUpperCase()

  function openMasterData() {
    const base = Config.ApiBaseUrl.replace(/\/api\/?$/i, '').replace(/\/+$/, '')
    const url = `${base}/master`

    if (window.electronApi?.app) {
      void window.electronApi.app.openExternal(url)
    } else {
      window.open(url, '_blank')
    }
  }

  return (
    <div className="flex h-full w-full bg-background overflow-hidden">
      {/* Desktop: Sidebar */}
      {!isAndroid && showAppContent && (
        <aside
          className={`h-full bg-[#0f172a] text-white flex flex-col shrink-0 transition-all duration-300 ease-in-out ${
            collapsed ? 'w-[72px]' : 'w-[250px]'
          }`}
        >
          {/* Logo */}
          <div className={`flex items-center justify-center px-4 h-16 border-b border-white/10 shrink-0 overflow-hidden`}>
            {collapsed ? (
              <img src={appConfig.config?.branding?.desktop_logo_mark || appConfig.config?.branding?.logo_mark || logoSq} alt={appConfig.config?.branding?.name || 'RSJPD Harapan Kita'} className="w-9 h-9 rounded-lg object-contain shrink-0" />
            ) : (
              <img src={appConfig.config?.branding?.desktop_logo || appConfig.config?.branding?.logo || logo} alt={appConfig.config?.branding?.name || 'RSJPD Harapan Kita'} className="h-8 w-auto max-w-[150px] object-contain shrink-0" />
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

          {/* Nav: 100% dari CMS Master Data */}
          <nav ref={navRef} className="flex-1 overflow-y-auto px-3 py-2 space-y-1">
            {sidebarSections.map((section) => (
              <div key={section.label} className="pb-1">
                {!collapsed && (
                  <p className="px-3 pt-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-gray-500">
                    {section.label}
                  </p>
                )}
                <div className="space-y-1">
                  {section.links.map((link) => {
                    const active = isActive(link.path)
                    const Icon = link.icon

                    return (
                      <button
                        key={link.key}
                        onClick={() => navigate(link.path)}
                        title={collapsed ? link.label : undefined}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-200 ${
                          collapsed ? 'justify-center' : ''
                        } ${
                          active
                            ? 'bg-primary text-white shadow-lg shadow-primary/25'
                            : 'text-gray-300 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <Icon className="w-5 h-5 shrink-0" />
                        {!collapsed && <span className="flex-1 text-left">{link.label}</span>}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}

            {sidebarSections.length === 0 && (
              <div className="px-3 py-4">
                {!collapsed && (
                  <p className="text-[11px] leading-relaxed text-gray-500">
                    {configLoading || !configReady
                      ? 'Memuat menu dari Master Data...'
                      : 'Belum ada menu desktop yang aktif di Master Data.'}
                  </p>
                )}
              </div>
            )}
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
      {isAndroid && showAppContent && (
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
              <span className="text-xs text-gray-400 hidden md:block truncate max-w-[420px]" title={appConfig.config?.branding?.navbar_tagline || 'Smart Laundry Management System'}>
                {appConfig.config?.branding?.navbar_tagline || 'Smart Laundry Management System'}
              </span>
            </div>

            {/* Kode Area — tersedia setelah login (Admin saat saklar admin-only aktif) */}
            {canEditAreaCode && (
              <button
                onClick={() => {
                  setAreaDraft(Config.AreaCode)
                  setAreaOpen(true)
                }}
                className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-xs text-gray-600 hover:border-primary hover:text-primary transition-colors"
                title="Atur kode area komputer ini"
              >
                <IconServer className="w-4 h-4" />
                Area: <span className="font-mono font-semibold">{Config.AreaCode || 'Semua'}</span>
              </button>
            )}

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
                  {canEditAreaCode && (
                    <button
                      onClick={() => {
                        setProfileOpen(false)
                        setAreaDraft(Config.AreaCode)
                        setAreaOpen(true)
                      }}
                      className="w-full flex items-center gap-2 px-4 py-3 text-sm text-gray-700 hover:bg-blue-50 transition-colors"
                    >
                      <IconServer className="w-4 h-4" />
                      Kode Area Perangkat
                    </button>
                  )}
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

        {/* Dialog kode area perangkat */}
        {areaOpen && (
          <div className="fixed inset-0 z-[500] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm" onClick={() => setAreaOpen(false)}>
            <div className="bg-white rounded-2xl shadow-menu w-full max-w-md p-6 relative" onClick={(e) => e.stopPropagation()}>
              <button onClick={() => setAreaOpen(false)} className="absolute top-4 right-4 text-gray-400 hover:text-gray-600">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
              <h3 className="text-lg font-semibold text-gray-800 mb-2 flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                  <IconServer className="w-5 h-5" />
                </div>
                Kode Area Perangkat
              </h3>
              <p className="text-sm text-gray-500 mb-4">
                Kode disimpan di komputer ini dan dikirim ke server saat mengambil menu. Kosongkan untuk menampilkan semua menu.
              </p>
              <input
                type="text"
                value={areaDraft}
                onChange={(e) => setAreaDraft(normalizeAreaCode(e.target.value))}
                placeholder="LB-001"
                className="input font-mono uppercase w-full"
              />
              <div className="mt-5 flex justify-end gap-2">
                <button onClick={() => setAreaOpen(false)} className="px-4 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">
                  Batal
                </button>
                <button
                  onClick={() => {
                    Config.setAreaCode(areaDraft)
                    setAreaOpen(false)
                    toast.success(Config.AreaCode ? `Kode area disimpan: ${Config.AreaCode}` : 'Kode area dihapus')
                    window.location.reload()
                  }}
                  className="px-4 py-2 rounded-lg bg-primary text-white text-sm font-medium hover:opacity-90"
                >
                  Simpan
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Content */}
        <main className={`flex-1 overflow-y-auto ${isAndroid ? 'p-4 pb-[calc(56px+env(safe-area-inset-bottom))]' : 'p-6'}`}>
          {checkingArea ? (
            <div className="h-full flex items-center justify-center">
              <p className="text-sm text-gray-500">Memeriksa kode area dan menu Master Data...</p>
            </div>
          ) : showAppContent ? (
            <Outlet />
          ) : (
            <div className="h-full flex items-center justify-center">
              <div className="max-w-lg w-full bg-white rounded-2xl shadow-menu border border-gray-100 p-10 text-center">
                <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mb-5">
                  <IconServer className="w-8 h-8" />
                </div>
                <h2 className="text-xl font-semibold text-gray-800 mb-3">
                  {hasAreaCode ? `Kode area ${Config.AreaCode} belum aktif` : 'Belum ada kode area'}
                </h2>
                <p className="text-sm leading-relaxed text-gray-500 mb-2">
                  Mohon Bantuan Ke Admin untuk melihat halaman ini dan menu di samping.
                </p>
                <p className="text-xs leading-relaxed text-gray-400">
                  {hasAreaCode
                    ? 'Kode area ini belum memiliki menu yang diizinkan di Master Data. Setelah Admin menambahkannya, halaman dan menu akan tampil kembali.'
                    : 'Kode area perangkat belum diisi. Setelah Admin mengisi kode area dan menu mendapat izin di Master Data, halaman dan menu akan tampil kembali.'}
                </p>
                <button
                  onClick={() => void appConfig.load(true)}
                  className="mt-5 px-4 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50"
                >
                  Muat Ulang
                </button>
                {canEditAreaCode && (
                  <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                    <button
                      onClick={() => {
                        setAreaDraft(Config.AreaCode)
                        setAreaOpen(true)
                      }}
                      className="px-4 py-2 rounded-lg bg-primary text-white text-sm font-medium hover:opacity-90"
                    >
                      Atur Kode Area
                    </button>
                    <button
                      onClick={openMasterData}
                      className="px-4 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50"
                    >
                      Buka Master Data
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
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
