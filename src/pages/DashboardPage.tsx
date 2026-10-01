import { useState, useEffect, useCallback, useRef, ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { getDashboard, getRoomRecapAll, getStatusDetail } from '../services/rfidData'
import { DASHBOARD_CARDS } from '../config/config'
import { Spinner } from '../components/ui/badges'
import { toast } from '../components/ui/toast'
import RfidReaderService from '../services/rfid'
import { useAuth } from '../store/auth'
import { formatDateTime } from '../services/auth'
import { formatDuration } from '../utils/format'

const EXCLUDED_ROOM_KEYWORDS = [
  'gudang pusat',
  'pemusnahan',
  'lemari penyimpanan',
  'laundry bersih',
  'laundry kotor',
  'pencucian',
  'sitanala',
]

function isExcludedRoom(name: string): boolean {
  const n = (name || '').toLowerCase()
  return EXCLUDED_ROOM_KEYWORDS.some((k) => n === k || n.includes(k))
}

function Pagination({
  page,
  pageCount,
  onPage,
}: {
  page: number
  pageCount: number
  onPage: (p: number) => void
}) {
  if (pageCount <= 1) return null
  const pages = Array.from({ length: pageCount }, (_, i) => i + 1)
  return (
    <div className="flex items-center justify-center gap-1.5 px-4 py-3 border-t border-gray-100">
      <button
        onClick={() => onPage(page - 1)}
        disabled={page <= 1}
        className="px-2.5 py-1 rounded-md text-xs text-slate-500 hover:bg-gray-100 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
      >
        ‹
      </button>
      {pages.map((p) => (
        <button
          key={p}
          onClick={() => onPage(p)}
          className={`w-7 h-7 rounded-md text-xs font-medium transition-colors ${
            p === page ? 'bg-primary text-white' : 'text-slate-500 hover:bg-gray-100'
          }`}
        >
          {p}
        </button>
      ))}
      <button
        onClick={() => onPage(page + 1)}
        disabled={page >= pageCount}
        className="px-2.5 py-1 rounded-md text-xs text-slate-500 hover:bg-gray-100 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
      >
        ›
      </button>
    </div>
  )
}

interface Activity {
  id: number
  level: 'success' | 'warning' | 'error' | 'info'
  message: string
  time: Date
}

interface LongestGroup {
  name: string
  subtitle: string
  hours: number
  code: string
  label: string
  warn: boolean
  roomId: number
  roomName: string
  count: number
}

const WARN_HOURS: Record<string, number> = { DG: 72, LK: 48, SN: 168, LB: 72 }
const STATUS_LABELS: Record<string, string> = {
  GD: 'Gudang Baru',
  TS: 'Tersimpan',
  DG: 'Sedang Digunakan',
  LK: 'Laundry Kotor',
  SN: 'Proses Sitanala',
  LB: 'Laundry Bersih',
  PS: 'Pemusnahan',
}

function buildLongest(responses: { ok: boolean; data?: any }[]): LongestGroup[] {
  const codes = ['DG', 'LK', 'SN', 'LB']
  const items: LongestGroup[] = []
  responses.forEach((res, idx) => {
    const code = codes[idx]
    if (!res.ok || !res.data?.items) return
    for (const it of res.data.items) {
      const hours = Number(it.hours_in_area) || 0
      if (hours <= 0) continue
      const sub = [it.part, it.size].filter(Boolean).join(' - ')
      items.push({
        name: it.item_name || '-',
        subtitle: sub,
        hours,
        code,
        label: STATUS_LABELS[code] || code,
        warn: hours > (WARN_HOURS[code] ?? 0),
        roomId: it.room_id ? Number(it.room_id) : 0,
        roomName: it.room_name || '',
        count: 1,
      })
    }
  })

  const grouped: Record<string, LongestGroup> = {}
  for (const it of items) {
    const key = `${it.roomId}|${it.name}|${it.subtitle}`
    const g = grouped[key]
    if (g) {
      g.hours = Math.max(g.hours, it.hours)
      g.warn = g.warn || it.warn
      g.count += 1
      g.label = it.label
    } else {
      grouped[key] = { ...it }
    }
  }
  return Object.values(grouped).sort((a, b) => b.hours - a.hours).slice(0, 8)
}

export default function DashboardPage() {
  const [stats, setStats] = useState<Record<string, number>>({})
  const [label, setLabel] = useState<Record<string, string>>({})
  const [rooms, setRooms] = useState<any[]>([])
  const [longest, setLongest] = useState<LongestGroup[]>([])
  const [longestLoading, setLongestLoading] = useState(true)
  const [roomsPage, setRoomsPage] = useState(1)
  const [longestPage, setLongestPage] = useState(1)
  const [longestUnit, setLongestUnit] = useState<'hours' | 'days' | 'custom'>('hours')
  const [longestValue, setLongestValue] = useState(3)
  const [customFrom, setCustomFrom] = useState(24)
  const [customTo, setCustomTo] = useState(72)
  const [loading, setLoading] = useState(true)
  const [activities, setActivities] = useState<Activity[]>([])
  const [readerInfo, setReaderInfo] = useState<any>(null)
  const [clock, setClock] = useState(new Date())
  const navigate = useNavigate()
  const { user } = useAuth()
  const longestLoadedRef = useRef(false)
  const prevLongestLenRef = useRef(0)
  const prevRoomsLenRef = useRef(0)

  const fetchData = useCallback(async () => {
    const [dashRes, roomsRes] = await Promise.all([getDashboard(), getRoomRecapAll()])
    if (dashRes.ok && dashRes.data) {
      const { labels, ...rest } = dashRes.data
      // Backend mengembalikan key lowercase (gd, ts, dg...) -> ubah ke uppercase agar cocok dengan DASHBOARD_CARDS
      const normalized: Record<string, number> = {}
      for (const [k, v] of Object.entries(rest)) normalized[k.toUpperCase()] = Number(v) || 0
      setStats(normalized)
      if (labels) setLabel(labels)
    } else {
      toast.warning(dashRes.message || 'Gagal memuat dashboard')
    }
    if (roomsRes.ok && roomsRes.data?.rooms) {
      const list = roomsRes.data.rooms.filter((r) => !isExcludedRoom(r.room_name))
      setRooms(list)
      if (list.length !== prevRoomsLenRef.current) {
        prevRoomsLenRef.current = list.length
        setRoomsPage(1)
      }
    }
  }, [])

  // "Barang Terlama di Area" dimuat terpisah (tidak memblokir tampilan utama).
  // Hanya ambil top-N terlama per status agar payload ringan.
  const fetchLongest = useCallback(async () => {
    if (!longestLoadedRef.current) setLongestLoading(true)
    const [dg, lk, sn, lb] = await Promise.all([
      getStatusDetail('DG', { limit: 100, sort: 'hours' }),
      getStatusDetail('LK', { limit: 100, sort: 'hours' }),
      getStatusDetail('SN', { limit: 100, sort: 'hours' }),
      getStatusDetail('LB', { limit: 100, sort: 'hours' }),
    ])
    const rows = buildLongest([dg, lk, sn, lb])
    setLongest(rows)
    if (rows.length !== prevLongestLenRef.current) {
      prevLongestLenRef.current = rows.length
      setLongestPage(1)
    }
    longestLoadedRef.current = true
    setLongestLoading(false)
  }, [])

  useEffect(() => {
    fetchData().finally(() => setLoading(false))
    fetchLongest()

    // Auto-refresh agar dashboard terasa realtime:
    // - statistik & rekap ruangan tiap 20s
    // - barang terlama tiap 60s (payload lebih berat)
    // - fresh ulang saat jendela kembali fokus
    const dataTimer = setInterval(fetchData, 20_000)
    const longestTimer = setInterval(fetchLongest, 60_000)
    const onFocus = () => {
      fetchData()
      fetchLongest()
    }
    window.addEventListener('focus', onFocus)
    return () => {
      clearInterval(dataTimer)
      clearInterval(longestTimer)
      window.removeEventListener('focus', onFocus)
    }
  }, [fetchData, fetchLongest])

  useEffect(() => {
    const c = setInterval(() => setClock(new Date()), 1000)
    return () => clearInterval(c)
  }, [])

  useEffect(() => {
    const readerSync = async () => {
      const s = await RfidReaderService.getStatus().catch(() => null)
      if (s) setReaderInfo(s)
    }
    readerSync()
    const timer = setInterval(readerSync, 8000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    const off = RfidReaderService.onLog((msg) => {
      const level: Activity['level'] = /gagal|error/i.test(msg)
        ? 'error'
        : /dihentikan|terputus/i.test(msg)
          ? 'warning'
          : /scan/i.test(msg)
            ? 'info'
            : 'success'
      setActivities((prev) => [{ id: Date.now() + Math.random(), level, message: msg, time: new Date() }, ...prev].slice(0, 50))
    })
    return () => {
      off()
    }
  }, [])

  const total = Object.values(stats).reduce((a, b) => a + (Number(b) || 0), 0)
  const now = clock.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const time = clock.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

  const ROOMS_PAGE_SIZE = 5
  const roomPageCount = Math.max(1, Math.ceil(rooms.length / ROOMS_PAGE_SIZE))
  const safeRoomsPage = Math.min(roomsPage, roomPageCount)
  const roomsPageItems = rooms.slice((safeRoomsPage - 1) * ROOMS_PAGE_SIZE, safeRoomsPage * ROOMS_PAGE_SIZE)

  const filteredLongest = longest.filter((g) => {
    if (longestUnit === 'custom') return g.hours >= customFrom && g.hours <= customTo
    const factor = longestUnit === 'days' ? 24 : 1
    return g.hours >= longestValue * factor
  })
  const LONGEST_PAGE_SIZE = 5
  const longestPageCount = Math.max(1, Math.ceil(filteredLongest.length / LONGEST_PAGE_SIZE))
  const safeLongestPage = Math.min(longestPage, longestPageCount)
  const longestPageItems = filteredLongest.slice((safeLongestPage - 1) * LONGEST_PAGE_SIZE, safeLongestPage * LONGEST_PAGE_SIZE)

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 tracking-tight">Dashboard</h1>
          <p className="text-sm text-gray-500 mt-1">
            Selamat datang, <span className="font-medium text-gray-700">{user?.name || 'Petugas'}</span>. Berikut status
            inventori linen saat ini.
          </p>
        </div>
        <div className="text-right">
          <p className="text-sm font-medium text-gray-700">{now}</p>
          <p className="text-xs text-gray-400 tabular-nums">{time}</p>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-20">
          <Spinner size={32} />
        </div>
      ) : (
        <>
          {/* Stats cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
            {DASHBOARD_CARDS.map((card, i) => (
              <div
                key={card.code}
                onClick={() => navigate(card.code === 'DG' ? '/rooms' : `/status/${card.code}`)}
                className="card p-5 cursor-pointer transition-all duration-200 hover:shadow-card-hover hover:-translate-y-0.5 animate-fade-in-up"
                style={{ animationDelay: `${i * 50}ms`, borderLeft: `4px solid ${card.bg}` }}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-500">{label[card.code] || card.label}</p>
                    <p className="text-3xl font-bold text-gray-800 mt-1 tabular-nums">{stats[card.code] ?? 0}</p>
                  </div>
                  <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0" style={{ backgroundColor: `${card.bg}18`, color: card.bg }}>
                    <IconSwatch code={card.code} />
                  </div>
                </div>
              </div>
            ))}
            <div className="card p-5 bg-gradient-to-br from-[#0f172a] to-slate-800 text-white border-0 animate-fade-in-up" style={{ animationDelay: '350ms' }}>
              <p className="text-sm font-medium text-slate-300">Total Item</p>
              <p className="text-3xl font-bold mt-1 tabular-nums">{total}</p>
              <p className="text-xs text-slate-400 mt-1">Semua status dikelompokkan</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
            {/* Room usage / Rekap per Ruangan */}
            <div className="lg:col-span-3 card overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
                <div>
                  <h2 className="font-semibold text-gray-800">Rekap per Ruangan</h2>
                  <p className="text-xs text-gray-400 mt-0.5">Semua ruangan; merah bila sedang dipakai (klik untuk detail)</p>
                </div>
                <span className="text-xs px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 font-medium">
                  {rooms.length} ruangan
                </span>
              </div>
              <div>
                {rooms.length === 0 ? (
                  <p className="text-center text-sm text-gray-400 py-12">Belum ada data ruangan</p>
                ) : (
                  roomsPageItems.map((r) => {
                    const active = !!r.is_active
                    const inUse = Number(r.in_use_count) || 0
                    return (
                      <button
                        key={r.id_room}
                        onClick={() => navigate(`/rooms/${r.id_room}`)}
                        className={`w-full flex items-center justify-between px-5 py-3.5 transition-colors border-b border-gray-50 last:border-0 text-left ${
                          active ? 'bg-red-50/50 hover:bg-red-50' : 'hover:bg-gray-50'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                              active ? 'bg-red-100 text-red-500' : 'bg-blue-50 text-blue-500'
                            }`}
                          >
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12l8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75" />
                            </svg>
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-gray-700 truncate">{r.room_name}</p>
                            <p className="text-xs text-gray-400">
                              {active ? 'Sedang digunakan' : 'Kosong'}
                              {inUse > 0 && <span className="text-red-500 font-medium"> · {inUse} tag aktif</span>}
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className={`text-sm font-semibold tabular-nums ${active ? 'text-red-600' : 'text-gray-700'}`}>
                            {Number(r.total) > 0 ? `${Number(r.total)} item` : '-'}
                          </p>
                          <p className="text-xs text-gray-400">
                            {r.last_used ? `Dipakai: ${formatDateTime(r.last_used)}` : '-'}
                          </p>
                        </div>
                      </button>
                    )
                  })
                )}
              </div>
              <Pagination page={safeRoomsPage} pageCount={roomPageCount} onPage={setRoomsPage} />
            </div>

            <div className="lg:col-span-2 space-y-6">
              <div className="card p-5">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="font-semibold text-gray-800">Status Reader</h2>
                </div>
                {readerInfo ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-gray-500">Koneksi</span>
                      <span
                        className={`font-medium ${readerInfo.connected ? 'text-emerald-600' : 'text-red-500'}`}
                      >
                        {readerInfo.connected ? 'Terhubung' : 'Tidak Terhubung'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-gray-500">Alamat</span>
                      <span className="font-medium text-gray-700 font-mono text-xs">
                        {readerInfo.comPort > 0 ? `COM${readerInfo.comPort}` : `${readerInfo.ip}:${readerInfo.port}`}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-gray-500">Scan</span>
                      <span className={`font-medium ${readerInfo.scanning ? 'text-amber-500' : 'text-gray-500'}`}>
                        {readerInfo.scanning ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-gray-500">Antena</span>
                      <span className="font-medium text-gray-700">
                        {Array.from({ length: readerInfo.antennaNum || 4 }, (_, i) => i).filter(
                          (i) => readerInfo.settings?.antennas?.[i],
                        ).length}{' '}
                        dari {readerInfo.antennaNum || 4}
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-gray-400">Reader belum diinisialisasi.</p>
                )}
                <button onClick={() => navigate('/reader-settings')} className="btn-secondary w-full mt-4 !py-2 text-xs">
                  Kelola Reader
                </button>
              </div>

              <div className="card overflow-hidden">
                <div className="px-5 py-4 border-b border-gray-100">
                  <h2 className="font-semibold text-gray-800">Aktivitas Reader</h2>
                </div>
                <div className="max-h-[240px] overflow-y-auto px-5 py-2">
                  {activities.length === 0 ? (
                    <p className="text-sm text-gray-400 text-center py-6">Belum ada aktivitas.</p>
                  ) : (
                    <ul className="space-y-2.5">
                      {activities.map((a) => (
                        <li key={a.id} className="flex items-start gap-2.5 text-xs animate-fade-in">
                          <span
                            className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${
                              a.level === 'success'
                                ? 'bg-emerald-500'
                                : a.level === 'warning'
                                  ? 'bg-amber-500'
                                  : a.level === 'error'
                                    ? 'bg-red-500'
                                    : 'bg-blue-500'
                            }`}
                          />
                          <div>
                            <p className="text-gray-600 leading-snug">{a.message}</p>
                            <p className="text-gray-300 mt-0.5">{a.time.toLocaleTimeString('id-ID')}</p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Barang Terlama di Area */}
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
              <div>
                <h2 className="font-semibold text-gray-800">Barang Terlama di Area</h2>
                <p className="text-xs text-gray-400 mt-0.5">Lama linen berada di area; merah = melebihi batas hari</p>
              </div>
              <span className="text-xs px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 font-medium">
                {filteredLongest.length} kelompok terlama
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 px-5 py-3 border-b border-gray-100">
              <div className="flex items-center gap-1 bg-gray-50 rounded-lg p-1">
                {(['hours', 'days', 'custom'] as const).map((u) => (
                  <button
                    key={u}
                    onClick={() => {
                      setLongestUnit(u)
                      setLongestPage(1)
                    }}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-all ${
                      longestUnit === u ? 'bg-white shadow-sm text-primary' : 'text-gray-500 hover:text-gray-700'
                    }`}
                  >
                    {u === 'hours' ? 'Per Jam' : u === 'days' ? 'Per Hari' : 'Custom'}
                  </button>
                ))}
              </div>
              {longestUnit !== 'custom' && (
                <div className="flex items-center gap-2">
                  <label className="text-xs text-gray-500">≥</label>
                  <input
                    type="number"
                    min="1"
                    value={longestValue}
                    onChange={(e) => {
                      setLongestValue(Number(e.target.value) || 1)
                      setLongestPage(1)
                    }}
                    className="input !py-1 !w-20 !text-xs"
                  />
                  <span className="text-xs text-gray-500">{longestUnit === 'days' ? 'hari' : 'jam'}</span>
                </div>
              )}
              {longestUnit === 'custom' && (
                <div className="flex items-center gap-2">
                  <label className="text-xs text-gray-500">Dari</label>
                  <input
                    type="number"
                    min="0"
                    value={customFrom}
                    onChange={(e) => {
                      setCustomFrom(Number(e.target.value) || 0)
                      setLongestPage(1)
                    }}
                    className="input !py-1 !w-20 !text-xs"
                  />
                  <span className="text-xs text-gray-500">≤ jam ≤</span>
                  <input
                    type="number"
                    min="0"
                    value={customTo}
                    onChange={(e) => {
                      setCustomTo(Number(e.target.value) || 0)
                      setLongestPage(1)
                    }}
                    className="input !py-1 !w-20 !text-xs"
                  />
                  <span className="text-xs text-gray-500">jam</span>
                </div>
              )}
            </div>
            <div>
              {longestLoading ? (
                <div className="flex items-center justify-center gap-2 py-10 text-sm text-gray-400">
                  <Spinner size={20} /> Memuat barang terlama...
                </div>
              ) : filteredLongest.length === 0 ? (
                <p className="text-center text-sm text-gray-400 py-12">Tidak ada barang yang cocok dengan filter</p>
              ) : (
                longestPageItems.map((g) => (
                  <button
                    key={`${g.roomId}|${g.name}|${g.subtitle}`}
                    onClick={() =>
                      g.roomId > 0 ? navigate(`/rooms/${g.roomId}`) : navigate(`/status/${g.code}`)
                    }
                    className={`w-full flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-gray-50 transition-colors border-b border-gray-50 last:border-0 text-left ${
                      g.warn ? 'bg-red-50/40' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-gray-800 truncate">
                        {g.name}
                        <span className={`ml-2 text-[11px] px-2 py-0.5 rounded-full font-medium ${g.warn ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'}`}>
                          {g.label}
                        </span>
                      </p>
                      <p className="text-xs text-gray-400 truncate">{g.subtitle || '-'}</p>
                    </div>
                    <div className="flex items-center gap-4 shrink-0">
                      <div className="hidden md:block text-right">
                        <p className="text-xs font-medium text-blue-700 bg-blue-50 rounded-lg px-2.5 py-1">{g.roomName || 'Tanpa ruangan'}</p>
                      </div>
                      <div className="text-right">
                        <p className={`text-sm font-bold tabular-nums ${g.warn ? 'text-red-600' : 'text-green-700'}`}>
                          {formatDuration(g.hours)}
                        </p>
                        {g.warn && <p className="text-[11px] text-red-500 font-medium">Melebihi batas</p>}
                      </div>
                      {g.count > 1 && (
                        <span className="text-xs text-teal-700 bg-teal-50 rounded-lg px-2.5 py-1 whitespace-nowrap">{g.count} tag</span>
                      )}
                    </div>
                  </button>
                ))
              )}
            </div>
            <Pagination page={safeLongestPage} pageCount={longestPageCount} onPage={setLongestPage} />
          </div>
        </>
      )}
    </div>
  )
}

function IconSwatch({ code }: { code: string }) {
  switch (code) {
    case 'GD':
      return (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5M9 11.25h6M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z" />
        </svg>
      )
    case 'TS':
      return (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10" />
        </svg>
      )
    case 'DG':
      return (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 8a4 4 0 100 8 4 4 0 000-8z" />
        </svg>
      )
    case 'LK':
      return (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9.75 11L9.75 21m0 0L5.25 16.5M9.75 21L14.25 16.5M11.25 3h-.375c-.621 0-1.125.504-1.125 1.125v2.25H4.5v-2.25c0-.621.504-1.125 1.125-1.125h2.25m5.75 0h.375c.621 0 1.125.504 1.125 1.125v2.25H19.5V3.75c0-.621-.504-1.125-1.125-1.125h-1.125M12 4.5V3" />
        </svg>
      )
    case 'SN':
      return (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v2.25m6.364.386l-1.591 1.591M21 12h-2.25m-.386 6.364l-1.591-1.591M12 18.75V21m-4.773-4.227l-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636" />
          <circle cx="12" cy="12" r="4" />
        </svg>
      )
    case 'LB':
      return (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
        </svg>
      )
    case 'PS':
      return (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25" />
        </svg>
      )
    default:
      return null
  }
}