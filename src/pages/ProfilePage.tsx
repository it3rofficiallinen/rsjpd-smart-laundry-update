import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/store/auth'
import { useAppConfig } from '@/store/appConfig'
import { Config, normalizeAreaCode } from '@/config/config'
import { apiGet, apiPut } from '@/services/api'
import { getRoleLabel, logout } from '@/services/auth'
import { ReaderBadge } from '@/components/ui/badges'
import RfidReaderService from '@/services/rfid'
import { useToast } from '@/components/ui/toast'
import {
  IconLogout,
  IconLock,
  IconUser,
  IconInfo,
  IconSettings,
  IconServer,
  IconX,
  IconSparkles,
  IconBox,
} from '@/components/icons'
import { useIsAndroid } from '@/hooks/usePlatform'

export default function ProfilePage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const areaCodeAdminOnly = useAppConfig((s) => s.hasFeature('area_code_admin_only', true))
  const isAndroid = useIsAndroid()
  const toast = useToast()

  const canEditAreaCode = !areaCodeAdminOnly || Number(user?.access) === 0

  const [profile, setProfile] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState<string | null>(null)
  const [form, setForm] = useState({ name: '', password: '', confirmPassword: '' })
  const [areaCode, setAreaCode] = useState(Config.AreaCode)
  const [saving, setSaving] = useState(false)
  const [readerConnected, setReaderConnected] = useState(false)
  const [readerInfo, setReaderInfo] = useState<any>(null)

  useEffect(() => {
    const loadProfile = async () => {
      try {
        const res = await apiGet<{ status: string; data: { user: any } }>('/api/users/me')
        if (res.ok && res.data?.data?.user) setProfile(res.data.data.user)
      } catch {
        /* ignore */
      }
      setLoading(false)
    }
    loadProfile()

    // Reader status
    const refreshReader = async () => {
      try {
        const s = await RfidReaderService.getStatus()
        setReaderConnected(!!s?.connected)
        setReaderInfo(s)
      } catch {
        setReaderConnected(false)
      }
    }
    refreshReader()
    const off = RfidReaderService.onConnection((info: any) => {
      if (info.connected !== undefined) setReaderConnected(info.connected)
    })
    const timer = setInterval(refreshReader, 5000)
    return () => {
      clearInterval(timer)
      off()
    }
  }, [])

  function openChangePassword() {
    setForm({ name: profile?.name || '', password: '', confirmPassword: '' })
    setModal('password')
  }

  function openAreaSettings() {
    setAreaCode(Config.AreaCode)
    setModal('area')
  }

  function saveAreaCode() {
    if (!canEditAreaCode) return
    Config.setAreaCode(areaCode)
    setAreaCode(Config.AreaCode)
    toast.success(Config.AreaCode ? `Kode area disimpan: ${Config.AreaCode}` : 'Kode area dihapus')
    setModal(null)
    window.location.reload()
  }

  function openLogout() {
    setModal('logout')
  }

  async function submitPassword() {
    if (form.password !== form.confirmPassword) {
      toast.error('Password tidak cocok')
      return
    }
    if (form.password.length < 6) {
      toast.error('Password minimal 6 karakter')
      return
    }
    const id = profile?.id_user || user?.id_user
    if (!id) {
      toast.error('Data pengguna tidak ditemukan')
      return
    }

    setSaving(true)
    try {
      const res = await apiPut(`/api/auth/profile/${id}`, {
        name: form.name,
        password: form.password,
      })
      if (!res.ok) throw new Error(res.message || 'Gagal mengubah password')

      toast.success('Password diperbarui. Silakan login ulang.')
      setModal(null)
      // Server mencabut semua token setelah password berubah.
      useAuth.getState().clear()
      navigate('/login')
    } catch (e: any) {
      toast.error(e.message || 'Gagal mengubah password')
    } finally {
      setSaving(false)
    }
  }

  async function doLogout() {
    await logout()
    navigate('/login')
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-spin rounded-full h-8 w-8 border-3 border-primary border-t-transparent" />
      </div>
    )
  }

  return (
    <div className={`space-y-4 ${isAndroid ? 'p-4' : 'p-6'}`}>
      {/* Header user */}
      <div className="card text-center py-6">
        <div className="w-20 h-20 rounded-full bg-gradient-to-br from-primary to-emerald-400 text-white flex items-center justify-center text-2xl font-bold mx-auto mb-4 shadow-lg shadow-primary/20">
          {((profile?.name || user?.name || 'U').split(' ').map((s: string) => s[0]).slice(0, 2).join('').toUpperCase())}
        </div>
        <h2 className="text-xl font-semibold text-gray-800">{profile?.name || user?.name || 'User'}</h2>
        <p className="text-gray-500 mt-1">{profile?.email || user?.email || '—'}</p>
        <div className="inline-flex items-center gap-2 mt-3 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-medium">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 bg-emerald-400" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
          </span>
          {getRoleLabel(user?.access)}
        </div>
      </div>

      {/* Reader status */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-gray-800 flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
              <IconServer className="w-4 h-4" />
            </div>
            Status Reader
          </h3>
          <ReaderBadge connected={readerConnected} />
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between p-3 rounded-lg bg-gray-50">
            <div className="flex items-center gap-3 text-gray-600">
              <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center">
                <IconServer className="w-4 h-4 text-gray-400" />
              </div>
              <span>Koneksi</span>
            </div>
            <ReaderBadge connected={readerConnected} />
          </div>
          {readerConnected && readerInfo && (
            <>
              <div className="flex items-center justify-between p-3 rounded-lg bg-gray-50">
                <div className="flex items-center gap-3 text-gray-600">
                  <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center">
                    <IconServer className="w-4 h-4 text-gray-400" />
                  </div>
                  <span>Mode</span>
                </div>
                <span className="font-medium text-gray-800">{readerInfo.tcp ? 'TCP/IP' : readerInfo.comPort ? `COM${readerInfo.comPort}` : '—'}</span>
              </div>
              <div className="flex items-center justify-between p-3 rounded-lg bg-gray-50">
                <div className="flex items-center gap-3 text-gray-600">
                  <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center">
                    <IconServer className="w-4 h-4 text-gray-400" />
                  </div>
                  <span>Alamat</span>
                </div>
                <span className="font-medium text-gray-800 font-mono text-sm flex items-center gap-2">
                  {readerInfo.tcp ? `${readerInfo.ip}:${readerInfo.tcpPort}` : readerInfo.comPort ? `@ ${readerInfo.baud} baud` : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between p-3 rounded-lg bg-gray-50">
                <div className="flex items-center gap-3 text-gray-600">
                  <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center">
                    <IconSparkles className="w-4 h-4 text-gray-400" />
                  </div>
                  <span>Serial</span>
                </div>
                <span className="font-medium text-gray-800 font-mono text-sm">{readerInfo.serial || '—'}</span>
              </div>
              <div className="flex items-center justify-between p-3 rounded-lg bg-gray-50">
                <div className="flex items-center gap-3 text-gray-600">
                  <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center">
                    <IconInfo className="w-4 h-4 text-gray-400" />
                  </div>
                  <span>Versi Firmware</span>
                </div>
                <span className="font-medium text-gray-800 font-mono text-sm">{readerInfo.moduleVersion || '—'}</span>
              </div>
            </>
          )}
        </div>
      </div>

      {/* App info */}
      <div className="card">
        <h3 className="font-semibold text-gray-800 mb-4 flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
            <IconInfo className="w-4 h-4" />
          </div>
          Tentang Aplikasi
        </h3>
        <div className="space-y-2">
          <div className="flex items-center justify-between p-3 rounded-lg bg-gray-50">
            <div className="flex items-center gap-3 text-gray-600">
              <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center">
                <IconSparkles className="w-4 h-4 text-gray-400" />
              </div>
              <span>Versi</span>
            </div>
            <span className="font-medium text-gray-800 font-mono">1.0.0</span>
          </div>
          <div className="flex items-center justify-between p-3 rounded-lg bg-gray-50">
            <div className="flex items-center gap-3 text-gray-600">
              <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center">
                <IconBox className="w-4 h-4 text-gray-400" />
              </div>
              <span>Platform</span>
            </div>
            <span className="text-gray-800">{typeof window !== 'undefined' && window.Capacitor?.getPlatform ? window.Capacitor.getPlatform() : 'Web'}</span>
          </div>
          <div className="flex items-center justify-between p-3 rounded-lg bg-gray-50">
            <div className="flex items-center gap-3 text-gray-600">
              <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center">
                <IconServer className="w-4 h-4 text-gray-400" />
              </div>
              <span>Reader SDK</span>
            </div>
            <span className="font-medium text-gray-800">CReader_Uhf (TCP)</span>
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="card">
        <h3 className="font-semibold text-gray-800 mb-4 flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
            <IconSettings className="w-4 h-4" />
          </div>
          Pengaturan Akun
        </h3>
        <div className="space-y-2">
          {canEditAreaCode && (
            <button onClick={openAreaSettings} className="w-full flex items-center gap-3 px-4 py-3 rounded-xl hover:bg-gray-50 transition-colors text-left">
              <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                <IconServer className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <p className="font-medium text-gray-800">Kode Area Perangkat</p>
                <p className="text-xs text-gray-400">{Config.AreaCode ? `Saat ini: ${Config.AreaCode}` : 'Atur menu sesuai area komputer ini'}</p>
              </div>
              <IconSettings className="w-5 h-5 text-gray-300" />
            </button>
          )}
          <button onClick={openChangePassword} className="w-full flex items-center gap-3 px-4 py-3 rounded-xl hover:bg-gray-50 transition-colors text-left">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <IconLock className="w-5 h-5" />
            </div>
            <div className="flex-1">
              <p className="font-medium text-gray-800">Ubah Password</p>
              <p className="text-xs text-gray-400">Ganti password login aplikasi</p>
            </div>
            <IconX className="w-5 h-5 text-gray-300" />
          </button>
          <button onClick={openLogout} className="w-full flex items-center gap-3 px-4 py-3 rounded-xl hover:bg-red-50 transition-colors text-left">
            <div className="w-10 h-10 rounded-lg bg-red-50 text-red-600 flex items-center justify-center">
              <IconLogout className="w-5 h-5" />
            </div>
            <div className="flex-1">
              <p className="font-medium text-red-600">Keluar</p>
              <p className="text-xs text-gray-400">Keluar dari akun ini</p>
            </div>
            <IconX className="w-5 h-5 text-gray-300" />
          </button>
        </div>
      </div>

      {/* Modals */}
      {canEditAreaCode && modal === 'area' && (
        <div className="fixed inset-0 z-[500] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm" onClick={() => setModal(null)}>
          <div className="bg-white rounded-2xl shadow-menu w-full max-w-md p-6 relative" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => setModal(null)} className="absolute top-4 right-4 text-gray-400 hover:text-gray-600">
              <IconX className="w-6 h-6" />
            </button>
            <h3 className="text-lg font-semibold text-gray-800 mb-2 flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                <IconServer className="w-5 h-5" />
              </div>
              Kode Area Perangkat
            </h3>
            <p className="text-sm text-gray-500 mb-4">
              Kode disimpan di komputer ini dan dikirim ke server saat mengambil menu. Contoh: <span className="font-mono">LB-001</span>.
            </p>
            <input
              className="input font-mono uppercase"
              value={areaCode}
              onChange={(e) => setAreaCode(normalizeAreaCode(e.target.value))}
              placeholder="LB-001"
              autoFocus
            />
            <p className="text-xs text-gray-400 mt-2">
              Kosongkan agar semua menu tampil. Perubahan akan memuat ulang aplikasi.
            </p>
            <div className="flex gap-3 mt-6">
              <button onClick={() => setModal(null)} className="btn-secondary flex-1">Batal</button>
              <button onClick={saveAreaCode} className="btn-primary flex-1">Simpan</button>
            </div>
          </div>
        </div>
      )}

      {modal === 'password' && (
        <div className="fixed inset-0 z-[500] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm" onClick={() => setModal(null)}>
          <div className="bg-white rounded-2xl shadow-menu w-full max-w-md p-6 relative" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => setModal(null)} className="absolute top-4 right-4 text-gray-400 hover:text-gray-600">
              <IconX className="w-6 h-6" />
            </button>
            <h3 className="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <IconLock className="w-5 h-5" />
              </div>
              Ubah Password
            </h3>
            <div className="space-y-4">
              <div>
                <label className="label">Nama</label>
                <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} disabled />
              </div>
              <div>
                <label className="label">Password Baru</label>
                <input className="input" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Minimal 6 karakter" autoFocus />
              </div>
              <div>
                <label className="label">Konfirmasi Password</label>
                <input className="input" type="password" value={form.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} placeholder="Ulangi password" />
              </div>
            </div>
            <div className="flex gap-3 mt-6">
              <button onClick={() => setModal(null)} className="btn-secondary flex-1">Batal</button>
              <button onClick={submitPassword} disabled={saving} className="btn-primary flex-1">{saving ? 'Menyimpan...' : 'Simpan'}</button>
            </div>
          </div>
        </div>
      )}

      {modal === 'logout' && (
        <div className="fixed inset-0 z-[500] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm" onClick={() => setModal(null)}>
          <div className="bg-white rounded-2xl shadow-menu w-full max-w-md p-6 relative" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => setModal(null)} className="absolute top-4 right-4 text-gray-400 hover:text-gray-600">
              <IconX className="w-6 h-6" />
            </button>
            <h3 className="text-lg font-semibold text-gray-800 mb-2 flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-red-50 text-red-600 flex items-center justify-center">
                <IconLogout className="w-5 h-5" />
              </div>
              Keluar Aplikasi?
            </h3>
            <p className="text-gray-600 mb-1">Yakin ingin keluar dari akun ini?</p>
            <p className="text-sm text-gray-400 mb-6">Anda akan kembali ke halaman login.</p>
            <div className="flex gap-3">
              <button onClick={() => setModal(null)} className="btn-secondary flex-1">Batal</button>
              <button onClick={doLogout} className="btn-danger flex-1">Keluar</button>
            </div>
          </div>
        </div>
      )}

      {/* Version footer */}
      <div className="text-center text-xs text-gray-400 py-4">
        Smart Laundry RSJPD v1.0.0 &copy; 2025
      </div>
    </div>
  )
}
