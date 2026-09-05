import { useState, useEffect, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { getRoomDetailFull, getRooms, adminUpdateTag, adminUpdateRoom } from '../services/rfidData'
import { Spinner, EmptyState } from '../components/ui/badges'
import { toast } from '../components/ui/toast'
import { useAuth } from '../store/auth'
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts'

const PALETTE = ['#198754', '#0dcaf0', '#ffc107', '#dc3545', '#0d6efd', '#6f42c1', '#fd7e14', '#20c997', '#d63384', '#6610f2']

function fmtDate(value: string | null | undefined): string {
  if (!value) return '-'
  try {
    const d = new Date(value)
    if (isNaN(d.getTime())) return value
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
  } catch {
    return String(value)
  }
}

function gbyDate(data: any[], field: string, countField: string): { date: string; total: number }[] {
  const map: Record<string, number> = {}
  data.forEach((x) => {
    const key = x[field] ? String(x[field]).split(' ')[0] : 'Unknown'
    map[key] = (map[key] || 0) + (parseInt(x[countField], 10) || 0)
  })
  return Object.keys(map)
    .sort()
    .map((k) => ({ date: k, total: map[k] }))
    .reverse()
}

export default function RoomDetailPage() {
  const { roomId } = useParams()
  const navigate = useNavigate()
  const id = Number(roomId)

  const [loading, setLoading] = useState(true)
  const [room, setRoom] = useState<any>(null)
  const [tags, setTags] = useState<any[]>([])
  const [itemByDate, setItemByDate] = useState<any[]>([])
  const [usings, setUsings] = useState<any[]>([])
  const [laundries, setLaundries] = useState<any[]>([])
  const [statuses, setStatuses] = useState<any[]>([])
  const [roomsOpt, setRoomsOpt] = useState<any[]>([])

  // Admin editing state
  const { isAdmin } = useAuth()
  const admin = isAdmin()
  const [editTag, setEditTag] = useState<any | null>(null)
  const [editRoom, setEditRoom] = useState(false)
  const [selStatus, setSelStatus] = useState('')
  const [selRoom, setSelRoom] = useState('')

  const load = useCallback(async () => {
    if (!id) return
    setLoading(true)
    const res = await getRoomDetailFull(id)
    if (res.ok && res.data) {
      setRoom(res.data.room || null)
      setTags(res.data.tags || [])
      setItemByDate(res.data.item_by_date || [])
      setUsings(res.data.usings || [])
      setLaundries(res.data.laundries || [])
      setStatuses(res.data.statuses || [])
    } else {
      toast.error(res.message || 'Gagal memuat detail ruangan')
    }
    setLoading(false)
  }, [id])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (!admin) return
    getRooms().then((res) => {
      if (res.ok) setRoomsOpt(Array.isArray(res.data) ? res.data : [])
    })
  }, [admin])

  const openEditTag = (t: any) => {
    setEditTag(t)
    setSelStatus(t.statusItem_id || '')
    setSelRoom(t.room_id ? String(t.room_id) : '')
  }

  const submitEditTag = async () => {
    if (!editTag) return
    const res = await adminUpdateTag(editTag.tag_id, {
      room_id: selRoom ? Number(selRoom) : undefined,
      statusItem_id: selStatus || undefined,
    })
    if (res.ok) {
      toast.success(res.data?.message || 'Tag diperbarui')
      setEditTag(null)
      load()
    } else {
      toast.error(res.message || 'Gagal memperbarui tag')
    }
  }

  const submitEditRoom = async () => {
    if (!room) return
    const res = await adminUpdateRoom({ room_id: room.id_room })
    if (res.ok) {
      toast.success(res.data?.message || 'Ruangan diperbarui')
      setEditRoom(false)
      load()
    } else {
      toast.error(res.message || 'Gagal memperbarui ruangan')
    }
  }

  const usingChartData = gbyDate(usings, 'created_at', 'count')
  const laundryChartData = gbyDate(laundries, 'laundry_at', 'count')
  const donutData = itemByDate.map((d: any) => ({ name: fmtDate(d.date), value: parseInt(d.total, 10) || 0 }))

  const totalUsing = usings.reduce((a, u) => a + (parseInt(u.count, 10) || 0), 0)
  const totalLaundry = laundries.reduce((a, l) => a + (parseInt(l.count, 10) || 0), 0)
  const totalWeight = laundries.reduce((a, l) => a + (parseFloat(l.weight) || 0), 0)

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
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-800 tracking-tight">{room?.room_name || 'Detail Ruangan'}</h1>
            <p className="text-sm text-gray-500 mt-1">Kamar Rawat / Ruangan — RFID & riwayat pengiriman/pengembalian</p>
          </div>
          {admin && (
            <button onClick={() => setEditRoom(true)} className="btn " style={{ borderColor: '#ced4da' }}>
              <svg className="w-4 h-4 mr-1.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z" />
              </svg>
              Admin
            </button>
          )}
        </div>
      </div>

      {/* Stat tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card p-4">
          <p className="text-[11px] uppercase tracking-wide font-semibold text-gray-400">Jumlah RFID</p>
          <p className="text-2xl font-bold text-gray-800 mt-1 tabular-nums">{tags.length}</p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] uppercase tracking-wide font-semibold text-gray-400">Total Pengiriman</p>
          <p className="text-2xl font-bold text-primary mt-1 tabular-nums">{totalUsing}</p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] uppercase tracking-wide font-semibold text-gray-400">Total Pengembalian</p>
          <p className="text-2xl font-bold text-emerald-600 mt-1 tabular-nums">{totalLaundry}</p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] uppercase tracking-wide font-semibold text-gray-400">Total Berat (kg)</p>
          <p className="text-2xl font-bold text-amber-600 mt-1 tabular-nums">{totalWeight ? totalWeight.toFixed(1) : 0}</p>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-20"><Spinner size={32} /></div>
      ) : (
        <>
          {/* Detail RFID */}
          <div className="card overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
              <h2 className="font-semibold text-gray-800">Detail RFID di Ruangan</h2>
              <span className="text-xs text-gray-400">{tags.length} tag</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px]">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200">
                    <th className="table-header">No</th>
                    <th className="table-header">TAG ID</th>
                    <th className="table-header">Nama Barang</th>
                    <th className="table-header text-center">Status</th>
                    <th className="table-header text-center">Washing</th>
                    <th className="table-header">Sent At</th>
                    {admin && <th className="table-header text-center">Aksi</th>}
                  </tr>
                </thead>
                <tbody>
                  {tags.length === 0 ? (
                    <tr><td colSpan={admin ? 7 : 6} className="py-10"><EmptyState title="Belum ada RFID di ruangan ini" /></td></tr>
                  ) : (
                    tags.map((t, i) => (
                      <tr key={t.tag_id} className="border-b border-gray-50 hover:bg-gray-50 transition-colors">
                        <td className="table-cell">{i + 1}</td>
                        <td className="table-cell font-mono text-xs">{t.tag_id?.toLowerCase()}</td>
                        <td className="table-cell">
                          <span className="font-medium text-gray-800">
                            {[t.item_name, t.part, t.size].filter(Boolean).join(' ') || '-'}
                          </span>
                          {t.number && <span className="text-gray-400 text-xs"> · No.{t.number}</span>}
                        </td>
                        <td className="table-cell text-center">
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 font-medium">
                            {t.status_readable || t.statusItem_id || '-'
                          }</span>
                        </td>
                        <td className="table-cell text-center tabular-nums">{t.washing ?? 0}×</td>
                        <td className="table-cell text-xs text-gray-500">{fmtDate(t.sent_at)}</td>
                        {admin && (
                          <td className="table-cell text-center">
                            <button
                              onClick={() => openEditTag(t)}
                              className="text-xs text-primary hover:underline font-medium"
                            >
                              Ubah
                            </button>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="card p-4">
              <h3 className="text-sm font-semibold text-gray-700 mb-3">Item per Tanggal</h3>
              <div className="h-56">
                {donutData.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-sm text-gray-400">Belum ada data</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={donutData} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="85%" paddingAngle={2}>
                        {donutData.map((_, idx) => (
                          <Cell key={idx} fill={PALETTE[idx % PALETTE.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
            <div className="card p-4">
              <h3 className="text-sm font-semibold text-gray-700 mb-3">Pengiriman per Tanggal</h3>
              <div className="h-56">
                {usingChartData.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-sm text-gray-400">Belum ada data</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={usingChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
                      <XAxis dataKey="date" tick={{ fontSize: 10 }} tickFormatter={fmtDate} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                      <Tooltip labelFormatter={() => ''} />
                      <Bar dataKey="total" fill="#0d6efd" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
            <div className="card p-4">
              <h3 className="text-sm font-semibold text-gray-700 mb-3">Pengembalian per Tanggal</h3>
              <div className="h-56">
                {laundryChartData.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-sm text-gray-400">Belum ada data</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={laundryChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
                      <XAxis dataKey="date" tick={{ fontSize: 10 }} tickFormatter={fmtDate} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                      <Tooltip labelFormatter={() => ''} />
                      <Bar dataKey="total" fill="#198754" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>

          {/* Data Pengiriman & Pengembalian */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="card overflow-hidden">
              <div className="px-5 py-4 border-b border-gray-100">
                <h3 className="font-semibold text-gray-800">Data Pengiriman</h3>
              </div>
              <div className="overflow-x-auto max-h-[320px] overflow-y-auto">
                <table className="w-full min-w-[420px]">
                  <thead className="sticky top-0 z-10">
                    <tr className="bg-gray-50 border-b border-gray-200">
                      <th className="table-header">Petugas</th>
                      <th className="table-header text-center">Jumlah</th>
                      <th className="table-header">Tanggal Pengiriman</th>
                    </tr>
                  </thead>
                  <tbody>
                    {usings.length === 0 ? (
                      <tr><td colSpan={3} className="py-10 text-center text-sm text-gray-400">Belum ada data pengiriman</td></tr>
                    ) : (
                      usings.map((u, i) => (
                        <tr key={i} className="border-b border-gray-50 hover:bg-gray-50">
                          <td className="table-cell">{(u as any).officer || '-'}</td>
                          <td className="table-cell text-center">
                            <span className="inline-flex items-center justify-center min-w-7 px-2 py-0.5 rounded-full bg-primary/10 text-primary text-sm font-semibold tabular-nums">
                              {(u as any).count || 0}
                            </span>
                          </td>
                          <td className="table-cell text-xs text-gray-500">{fmtDate((u as any).created_at)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card overflow-hidden">
              <div className="px-5 py-4 border-b border-gray-100">
                <h3 className="font-semibold text-gray-800">Data Pengembalian</h3>
              </div>
              <div className="overflow-x-auto max-h-[320px] overflow-y-auto">
                <table className="w-full min-w-[500px]">
                  <thead className="sticky top-0 z-10">
                    <tr className="bg-gray-50 border-b border-gray-200">
                      <th className="table-header">Petugas</th>
                      <th className="table-header text-center">Jumlah</th>
                      <th className="table-header text-center">Berat</th>
                      <th className="table-header">Jenis</th>
                      <th className="table-header">Tanggal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {laundries.length === 0 ? (
                      <tr><td colSpan={5} className="py-10 text-center text-sm text-gray-400">Belum ada data pengembalian</td></tr>
                    ) : (
                      laundries.map((l, i) => (
                        <tr key={i} className="border-b border-gray-50 hover:bg-gray-50">
                          <td className="table-cell">{(l as any).officer || '-'}</td>
                          <td className="table-cell text-center">
                            <span className="inline-flex items-center justify-center min-w-7 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 text-sm font-semibold tabular-nums">
                              {(l as any).count || 0}
                            </span>
                          </td>
                          <td className="table-cell text-center">
                            <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 text-xs font-semibold tabular-nums">
                              {(l as any).weight || 0} kg
                            </span>
                          </td>
                          <td className="table-cell text-xs">
                            <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-red-500/10 text-red-600 text-xs font-semibold">
                              {(l as any).danger || '-'}
                            </span>
                          </td>
                          <td className="table-cell text-xs text-gray-500">{fmtDate((l as any).laundry_at)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Modals (admin) */}
      {admin && editTag && (
        <div className="fixed inset-0 z-[500] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setEditTag(null)} />
          <div className="relative bg-white rounded-2xl shadow-menu w-full max-w-md p-6">
            <h3 className="text-lg font-semibold text-gray-800 mb-1">Ubah Tag RFID</h3>
            <p className="font-mono text-xs text-gray-500 mb-4">{String(editTag.tag_id).toLowerCase()}</p>
            <div className="space-y-4">
              <div>
                <label className="label">Status Item</label>
                <select value={selStatus} onChange={(e) => setSelStatus(e.target.value)} className="input">
                  <option value="">-- Pilih status --</option>
                  {statuses.map((s) => (
                    <option key={s.statusItem} value={s.statusItem}>
                      {s.readable} ({s.statusItem})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Ruangan</label>
                <select value={selRoom} onChange={(e) => setSelRoom(e.target.value)} className="input">
                  <option value="">-- Pilih ruangan --</option>
                  {roomsOpt.map((r) => (
                    <option key={r.id_room} value={r.id_room}>
                      {r.room}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex gap-3 mt-6">
              <button onClick={() => setEditTag(null)} className="btn-secondary flex-1">Batal</button>
              <button onClick={submitEditTag} className="btn flex-1 text-white font-medium" style={{ backgroundColor: '#0f172a' }}>
                Simpan
              </button>
            </div>
          </div>
        </div>
      )}

      {admin && editRoom && room && (
        <div className="fixed inset-0 z-[500] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setEditRoom(false)} />
          <div className="relative bg-white rounded-2xl shadow-menu w-full max-w-md p-6">
            <h3 className="text-lg font-semibold text-gray-800 mb-4">Kelola Ruangan</h3>
            <p className="text-sm text-gray-600 mb-4">
              Nama: <span className="font-semibold text-gray-800">{room.room_name}</span>
            </p>
            <div className="space-y-2 text-sm text-gray-600">
              <p>• Jumlah RFID aktif: <span className="font-semibold">{tags.length}</span></p>
              <p>• Total pengiriman: <span className="font-semibold">{totalUsing}</span></p>
              <p>• Total pengembalian: <span className="font-semibold">{totalLaundry}</span></p>
              <p className="text-xs text-gray-400">
                Ubah ruangan & status per tag dilakukan lewat tombol "Ubah" pada tabel Detail RFID di atas.
              </p>
            </div>
            <div className="flex gap-3 mt-6">
              <button onClick={() => setEditRoom(false)} className="btn-secondary flex-1">Tutup</button>
              <button onClick={submitEditRoom} className="btn flex-1 text-white font-medium" style={{ backgroundColor: '#0f172a' }}>
                Muat Ulang Data
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}