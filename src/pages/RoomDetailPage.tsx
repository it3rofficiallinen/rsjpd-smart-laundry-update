import { useState, useEffect, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { getRoomDetailFull, adminUpdateRoom, doLaundryIn, getReportCompare } from '../services/rfidData'
import { Spinner, EmptyState } from '../components/ui/badges'
import { toast } from '../components/ui/toast'
import { useAuth } from '../store/auth'
import { useStatusLabel, useWarehouseStatuses } from '../store/appConfig'
import { isStatus } from '../config/config'
import { formatDate, formatDateTime } from '../services/auth'
import OfficerPinSelect, { VerifiedOfficer } from '../components/ui/OfficerPinSelect'
import { usePrintPrompt } from '../store/printPrompt'
import { printItemsFromRows, printDateLabel, printMeta, metaEntry } from '../services/printData'
import { formatItemLabel } from '../utils/format'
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
  return formatDate(value)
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

function reconStatusOf(sent: number, returned: number) {
  if (!sent) return { key: 'secondary', label: '—' }
  if (returned >= sent) return { key: 'success', label: 'Lunas' }
  if (returned > 0) return { key: 'warning', label: 'Sebagian' }
  return { key: 'danger', label: 'Menunggu' }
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
  const [recon, setRecon] = useState<any>(null)

  // Admin state
  const { isAdmin } = useAuth()
  const admin = isAdmin()
  const [editRoom, setEditRoom] = useState(false)
  const requestPrint = usePrintPrompt((s) => s.request)
  const statusLabel = useStatusLabel()
  const warehouseStatuses = useWarehouseStatuses()
  const lkLabel = statusLabel('LK', 'Laundry Kotor')

  // Kirim ke Laundry Kotor
  const [selTags, setSelTags] = useState<Set<string>>(new Set())
  const [selAll, setSelAll] = useState(false)
  const [laundryOpen, setLaundryOpen] = useState(false)
  const [laundryWeight, setLaundryWeight] = useState('')
  const [laundryDanger, setLaundryDanger] = useState('Not Infeksius')
  const [laundryOfficer, setLaundryOfficer] = useState<VerifiedOfficer | null>(null)
  const [laundryDate, setLaundryDate] = useState(todayISO())
  const [laundryBusy, setLaundryBusy] = useState(false)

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

      const reconTo = new Date().toISOString().slice(0, 10)
      const reconFrom = new Date(Date.now() - (30 * 24 * 60 * 60 * 1000)).toISOString().slice(0, 10)
      const reconRes = await getReportCompare({ from: reconFrom, to: reconTo, room_id: id })
      setRecon(reconRes.ok ? reconRes.data?.data?.[0] ?? null : null)
    } else {
      toast.error(res.message || 'Gagal memuat detail ruangan')
    }
    setSelTags(new Set())
    setSelAll(false)
    setLoading(false)
  }, [id])

  useEffect(() => {
    load()
  }, [load])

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

  // --- Kirim ke Laundry Kotor ---
  const canLaundry = (t: any) => isStatus(t?.statusItem_id, 'sedang_digunakan') || warehouseStatuses.includes(t?.statusItem_id)
  const selectableTags = tags.filter(canLaundry)
  const selectedTags = selectableTags.filter((t) => selTags.has(t.tag_id))
  const allSelected = selectableTags.length > 0 && selectableTags.every((t) => selTags.has(t.tag_id))

  const toggleTag = (tagId: string) => {
    const next = new Set(selTags)
    if (next.has(tagId)) next.delete(tagId)
    else next.add(tagId)
    setSelTags(next)
  }

  const applySelAll = (check: boolean) => {
    const next = new Set(selTags)
    selectableTags.forEach((t) => {
      if (check) next.add(t.tag_id)
      else next.delete(t.tag_id)
    })
    setSelTags(next)
    setSelAll(check)
  }

  const openLaundry = () => {
    if (selectedTags.length === 0) return
    setLaundryOpen(true)
    setLaundryWeight('')
    setLaundryDanger('Not Infeksius')
    setLaundryOfficer(null)
    setLaundryDate(todayISO())
  }

  const submitLaundry = async () => {
    const weight = parseFloat(laundryWeight)
    if (!(weight > 0)) return toast.warning('Isi berat cucian (kg) terlebih dahulu')
    if (!laundryOfficer?.name.trim()) return toast.warning('Verifikasi petugas terlebih dahulu')
    setLaundryBusy(true)
    try {
      const res = await doLaundryIn(selectedTags.map((t) => t.tag_id), {
        weight,
        danger: laundryDanger,
        officer: laundryOfficer.name,
        date: laundryDate || undefined,
        room_id: id,
      })
      if (res.ok) {
        toast.success(res.data?.message || `Berhasil dikirim ke ${lkLabel}`)
        const rowsToPrint = selectedTags.map((t) => ({
          epc: t.tag_id,
          item_name: t.item_name,
          part: t.part,
          size: t.size,
          number: t.number,
          washing: t.washing,
          registered: true,
          status_readable: t.status_readable,
          status_code: t.statusItem_id,
        }))
        requestPrint({
          title: `Masuk ${lkLabel}`,
          note: `Dikirim dari ruangan ${room?.room || '-'}`,
          meta: printMeta([
            metaEntry('Tanggal', printDateLabel(laundryDate)),
            metaEntry('Petugas', laundryOfficer.name),
            metaEntry('Berat', `${weight} kg`),
            metaEntry('Jenis', laundryDanger),
            metaEntry('Ruangan Asal', room?.room),
          ]),
          items: printItemsFromRows(rowsToPrint),
        })
        setLaundryOpen(false)
        setLaundryOfficer(null)
        setSelTags(new Set())
        setSelAll(false)
        load()
      } else {
        toast.error(res.message || 'Gagal mengirim ke laundry')
      }
    } catch (e: any) {
      toast.error(e?.message || 'Terjadi kesalahan')
    } finally {
      setLaundryBusy(false)
    }
  }

  const usingChartData = gbyDate(usings, 'created_at', 'count')
  const laundryChartData = gbyDate(laundries, 'laundry_at', 'count')
  const donutData = itemByDate.map((d: any) => ({ name: fmtDate(d.date), value: parseInt(d.total, 10) || 0 }))

  const totalUsing = usings.reduce((a, u) => a + (parseInt(u.count, 10) || 0), 0)
  const totalLaundry = laundries.reduce((a, l) => a + (parseInt(l.count, 10) || 0), 0)
  const totalWeight = laundries.reduce((a, l) => a + (parseFloat(l.weight) || 0), 0)
  const reconGroups = recon?.groups ?? []
  const reconSentTotal = (recon?.total_sent as number) || 0
  const reconReturnedTotal = (recon?.total_returned as number) || 0
  const reconStillTotal = (recon?.total_still as number) || 0
  const reconInUseCount = (recon?.current_count as number) || 0

  const printReconBatch = (g: any) => {
    const rows = (g?.sent ?? []).map((t: any) => ({
      epc: t.tag_id,
      item_name: t.item_name,
      part: t.part,
      size: t.size,
      number: t.number,
      washing: t.washing,
      registered: true,
      status_readable: t.status_readable,
      status_code: t.statusItem_id,
    }))
    requestPrint({
      title: 'Rekonsiliasi Kirim / Kembali',
      note: `Tanggal: ${fmtDate(g?.date)}`,
      meta: printMeta([
        metaEntry('Tanggal', g?.date),
        metaEntry('Dikirim', g?.sent_count),
        metaEntry('Kembali', g?.returned_count),
        metaEntry('Sisa', g?.still_count),
      ]),
      items: printItemsFromRows(rows),
    })
  }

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
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-3">
                <h2 className="font-semibold text-gray-800">Detail RFID di Ruangan</h2>
                <span className="text-xs text-gray-400">{tags.length} tag</span>
              </div>
              <div className="flex items-center gap-2">
                {selectedTags.length > 0 && (
                  <span className="text-xs font-medium text-red-600 bg-red-50 rounded-lg px-2.5 py-1">
                    {selectedTags.length} dipilih
                  </span>
                )}
                <button
                  onClick={openLaundry}
                  disabled={selectedTags.length === 0}
                  className="btn !py-2 !px-4 text-xs text-white"
                  style={{ backgroundColor: '#d35400', opacity: selectedTags.length === 0 ? 0.5 : 1 }}
                >
                  <svg className="w-4 h-4 mr-1.5 inline-block" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5M9 11.25h6M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z" />
                  </svg>
                  Kirim {lkLabel} ({selectedTags.length})
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px]">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200">
                    <th className="table-header text-center w-10">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={(e) => applySelAll(e.target.checked)}
                        className="accent-gray-800"
                        title="Pilih semua (hanya status DG / GD / GP / GT)"
                      />
                    </th>
                    <th className="table-header">No</th>
                    <th className="table-header">TAG ID</th>
                    <th className="table-header">Nama Barang</th>
                    <th className="table-header text-center">Status</th>
                    <th className="table-header text-center">Washing</th>
                    <th className="table-header">Sent At</th>
                  </tr>
                </thead>
                <tbody>
                  {tags.length === 0 ? (
                    <tr><td colSpan={7} className="py-10"><EmptyState title="Belum ada RFID di ruangan ini" /></td></tr>
                  ) : (
                    tags.map((t, i) => (
                      <tr key={t.tag_id} className="border-b border-gray-50 hover:bg-gray-50 transition-colors">
                        <td className="table-cell text-center">
                          {canLaundry(t) ? (
                            <input
                              type="checkbox"
                              checked={selTags.has(t.tag_id)}
                              onChange={() => toggleTag(t.tag_id)}
                              className="accent-gray-800"
                            />
                          ) : (
                            <span className="inline-flex" title="Status tidak bisa dikirim ke laundry">
                              <svg className="w-3.5 h-3.5 mx-auto text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
                              </svg>
                            </span>
                          )}
                        </td>
                        <td className="table-cell">{i + 1}</td>
                        <td className="table-cell font-mono text-xs">{t.tag_id?.toLowerCase()}</td>
                        <td className="table-cell">
                          <span className="font-medium text-gray-800">
                            {formatItemLabel(t) || '-'}
                          </span>
                        </td>
                        <td className="table-cell text-center">
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 font-medium">
                            {t.status_readable || t.statusItem_id || '-'
                          }</span>
                        </td>
                        <td className="table-cell text-center tabular-nums">{t.washing ?? 0}×</td>
                        <td className="table-cell text-xs text-gray-500">{fmtDate(t.sent_at)}</td>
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
          {/* Rekonsiliasi Kirim / Kembali */}
          <div className="card overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between gap-3 flex-wrap">
              <h3 className="font-semibold text-gray-800 flex items-center">
                <i className="bi bi-arrow-left-right me-2 text-success"></i> Rekonsiliasi Kirim / Kembali
                <span className="badge bg-light text-dark border ms-2">30 hari terakhir</span>
              </h3>
            </div>
            <div className="p-4">
              {!recon || reconGroups.length === 0 ? (
                <div className="text-center text-sm text-gray-400 py-8">Belum ada pengiriman ke ruangan ini dalam 30 hari terakhir.</div>
              ) : (
                <>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
                    <div className="p-3 rounded-xl bg-gray-50 border border-gray-100">
                      <p className="text-[11px] uppercase tracking-wide font-semibold text-gray-400">Dikirim</p>
                      <p className="text-2xl font-bold text-gray-800 mt-1 tabular-nums">{reconSentTotal}</p>
                    </div>
                    <div className="p-3 rounded-xl bg-gray-50 border border-gray-100">
                      <p className="text-[11px] uppercase tracking-wide font-semibold text-gray-400">Kembali</p>
                      <p className="text-2xl font-bold text-emerald-600 mt-1 tabular-nums">{reconReturnedTotal}</p>
                    </div>
                    <div className="p-3 rounded-xl bg-gray-50 border border-gray-100">
                      <p className="text-[11px] uppercase tracking-wide font-semibold text-gray-400">Sisa / Dipakai</p>
                      <p className="text-2xl font-bold text-red-600 mt-1 tabular-nums">{reconStillTotal}</p>
                    </div>
                    <div className="p-3 rounded-xl bg-gray-50 border border-gray-100">
                      <p className="text-[11px] uppercase tracking-wide font-semibold text-gray-400">Sedang di Ruangan</p>
                      <p className="text-2xl font-bold text-primary mt-1 tabular-nums">{reconInUseCount}</p>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[720px]">
                      <thead>
                        <tr className="bg-gray-50 border-b border-gray-200">
                          <th className="table-header">Tanggal Kirim</th>
                          <th className="table-header text-center">Dikirim</th>
                          <th className="table-header text-center">Kembali</th>
                          <th className="table-header text-center">Sisa</th>
                          <th className="table-header text-center">Status</th>
                          <th className="table-header text-center">Cetak</th>
                        </tr>
                      </thead>
                      <tbody>
                        {reconGroups.map((g: any, i: number) => {
                          const st = reconStatusOf((g?.sent_count as number) || 0, (g?.returned_count as number) || 0)
                          return (
                            <tr key={i} className="border-b border-gray-50 hover:bg-gray-50 transition-colors">
                              <td className="table-cell">{fmtDate(g?.date)}</td>
                              <td className="table-cell text-center">{(g?.sent_count as number) || 0}</td>
                              <td className="table-cell text-center text-emerald-600">{(g?.returned_count as number) || 0}</td>
                              <td className="table-cell text-center text-red-600">{(g?.still_count as number) || 0}</td>
                              <td className="table-cell text-center">
                                <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${st.key === 'success' ? 'bg-emerald-50 text-emerald-600' : st.key === 'warning' ? 'bg-amber-50 text-amber-600' : st.key === 'danger' ? 'bg-red-50 text-red-600' : 'bg-gray-100 text-gray-600'}`}>{st.label}</span>
                              </td>
                              <td className="table-cell text-center">
                                <button onClick={() => printReconBatch(g)} className="btn btn-sm btn-outline-secondary">Cetak</button>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </div>
        </>
      )}

      {/* Modal Kirim ke Laundry Kotor */}
      {laundryOpen && (
        <div className="fixed inset-0 z-[500] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setLaundryOpen(false)} />
          <div className="relative bg-white rounded-2xl shadow-menu w-full max-w-md p-6">
            <h3 className="text-lg font-semibold text-gray-800 mb-1">Kirim ke {lkLabel}</h3>
            <p className="text-xs text-gray-500 mb-4">
              {selectedTags.length} item dipilih · {room?.room_name || 'Ruangan'}
            </p>
            <div className="space-y-4">
              <Field label="Jumlah Item">
                <input value={`${selectedTags.length} Item`} readOnly className="input bg-gray-50 text-gray-500" />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Berat Total (kg)">
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={laundryWeight}
                    onChange={(e) => setLaundryWeight(e.target.value)}
                    className="input"
                    placeholder="0"
                  />
                </Field>
                <Field label="Jenis">
                  <select value={laundryDanger} onChange={(e) => setLaundryDanger(e.target.value)} className="input">
                    <option value="Infeksius">Infeksius</option>
                    <option value="Not Infeksius">Not Infeksius</option>
                    <option value="Infeksius & Not Infeksius">Infeksius & Not Infeksius</option>
                  </select>
                </Field>
              </div>
              <Field label="Petugas">
                <OfficerPinSelect onVerified={(o) => setLaundryOfficer(o)} />
              </Field>
              <Field label="Tanggal">
                <input type="date" value={laundryDate} onChange={(e) => setLaundryDate(e.target.value)} className="input" />
              </Field>
            </div>
            <div className="flex gap-3 mt-6">
              <button onClick={() => setLaundryOpen(false)} className="btn-secondary flex-1">Batal</button>
              <button
                onClick={submitLaundry}
                disabled={laundryBusy || !laundryOfficer}
                className="btn flex-1 text-white font-medium"
                style={{ backgroundColor: '#d35400', opacity: laundryBusy || !laundryOfficer ? 0.55 : 1 }}
              >
                {laundryBusy ? 'Mengirim...' : `Kirim ${lkLabel}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal admin */}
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

function todayISO(date?: Date): string {
  const d = date || new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="label">{label}</label>
      {children}
    </div>
  )
}
