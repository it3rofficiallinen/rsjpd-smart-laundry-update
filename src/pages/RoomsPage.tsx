import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { getRoomRecapAll } from '../services/rfidData'
import { Spinner, EmptyState } from '../components/ui/badges'
import { toast } from '../components/ui/toast'
import { formatDateTime } from '../services/auth'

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

export default function RoomsPage() {
  const [loading, setLoading] = useState(true)
  const [rooms, setRooms] = useState<any[]>([])
  const [query, setQuery] = useState('')
  const navigate = useNavigate()

  const load = useCallback(async () => {
    setLoading(true)
    const res = await getRoomRecapAll()
    if (res.ok && res.data?.rooms) {
      setRooms(res.data.rooms.filter((r: any) => !isExcludedRoom(r.room_name)))
    } else {
      toast.error(res.message || 'Gagal memuat daftar ruangan')
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const sorted = [...rooms].sort((a, b) => {
    const aActive = a.is_active ? 1 : 0
    const bActive = b.is_active ? 1 : 0
    if (aActive !== bActive) return bActive - aActive
    return String(a.room_name || '').localeCompare(String(b.room_name || ''), 'id')
  })

  const filtered = query.trim()
    ? sorted.filter((r) => String(r.room_name || '').toLowerCase().includes(query.trim().toLowerCase()))
    : sorted

  const usingCount = rooms.filter((r) => r.is_active).length

  return (
    <div className="space-y-5 animate-fade-in">
      <div>
        <button
          onClick={() => navigate('/')}
          className="text-xs text-gray-400 hover:text-gray-600 mb-2 inline-flex items-center gap-1 transition-colors"
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
          </svg>
          Dashboard
        </button>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-800 tracking-tight">Semua Ruangan</h1>
            <p className="text-sm text-gray-500 mt-1">Klik ruangan untuk melihat detail & rekapan penggunaan</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs px-3 py-1.5 rounded-full bg-red-50 text-red-600 font-medium">
              {usingCount} sedang digunakan
            </span>
            <span className="text-xs px-3 py-1.5 rounded-full bg-gray-100 text-gray-600 font-medium">
              {rooms.length} ruangan
            </span>
          </div>
        </div>
      </div>

      <div className="relative max-w-sm">
        <div className="pointer-events-none absolute inset-y-0 left-3 flex items-center">
          <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35m0 0A7.5 7.5 0 105.25 5.25a7.5 7.5 0 0011.4 11.4z" />
          </svg>
        </div>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari ruangan..."
          className="input pl-9"
        />
      </div>

      {loading ? (
        <div className="flex justify-center py-20">
          <Spinner size={32} />
        </div>
      ) : filtered.length === 0 ? (
        <div className="card py-14">
          <EmptyState
            title={query ? 'Ruangan tidak ditemukan' : 'Belum ada data ruangan'}
            subtitle={query ? 'Coba kata kunci lain.' : undefined}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((r, i) => {
            const active = !!r.is_active
            const inUse = Number(r.in_use_count) || 0
            const itemCount = Number(r.total) || 0
            return (
              <button
                key={r.id_room}
                onClick={() => navigate(`/rooms/${r.id_room}`)}
                className={`card p-5 text-left transition-all duration-200 hover:shadow-card-hover hover:-translate-y-0.5 animate-fade-in-up ${
                  active ? '!border-red-200 !bg-red-50/40' : ''
                }`}
                style={{ animationDelay: `${(i % 12) * 40}ms` }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                      active ? 'bg-red-100 text-red-500' : 'bg-blue-50 text-blue-500'
                    }`}
                  >
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M2.25 12l8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75"
                      />
                    </svg>
                  </div>
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                      active ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-500'
                    }`}
                  >
                    {active ? 'Sedang digunakan' : 'Kosong'}
                  </span>
                </div>
                <p className="text-sm font-semibold text-gray-800 mt-3 truncate">{r.room_name || '-'}</p>
                <div className="mt-3 space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-gray-500">
                    <span>Item di ruangan</span>
                    <span className={`font-semibold tabular-nums ${itemCount > 0 ? 'text-gray-800' : ''}`}>
                      {itemCount > 0 ? `${itemCount} item` : '-'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-gray-500">
                    <span>Tag aktif</span>
                    <span className={`font-semibold tabular-nums ${inUse > 0 ? 'text-red-500' : ''}`}>
                      {inUse > 0 ? `${inUse} tag` : '-'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-gray-500">
                    <span>Terakhir dipakai</span>
                    <span className="font-medium">{r.last_used ? formatDateTime(r.last_used) : '-'}</span>
                  </div>
                </div>
                <div
                  className={`mt-4 flex items-center justify-center gap-1 text-xs font-medium rounded-lg py-2 transition-colors ${
                    active ? 'text-red-600 bg-red-100/70 hover:bg-red-100' : 'text-primary bg-primary/5 hover:bg-primary/10'
                  }`}
                >
                  Detail ruangan
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                  </svg>
                </div>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}