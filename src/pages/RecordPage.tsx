import { useCallback, useEffect, useState } from 'react'
import { EmptyState, Modal, Spinner } from '../components/ui/badges'
import { toast } from '../components/ui/toast'
import {
  exportReportExcel,
  getReportItemTags,
  getReportItems,
  getReportLaundry,
  getReportPemusnahan,
  getReportRoomUsing,
  getReportRooms,
  getReportRoomUsingDetail,
  getReportRoomUsingDetailTags,
  getReportStorage,
  ReportExportKind,
} from '../services/rfidData'
import RecordTable, { RecordColumn } from '../components/record/RecordTable'
import { BarTrend, CHART_COLORS, DonutChart } from '../components/record/RecordCharts'
import CompareView from '../components/record/CompareView'
import KartuKendaliView from '../components/record/KartuKendaliView'
import { useLaundryVendorName, useStatusLabel, useAppConfig } from '../store/appConfig'

const TABS = [
  { key: 'barang', label: 'Barang' },
  { key: 'ruangan', label: 'Ruangan' },
  { key: 'penyimpanan', label: 'Penyimpanan' },
  { key: 'pencucian', label: 'Pencucian' },
  { key: 'rekapanRuang', label: 'Rekapan Ruang' },
  { key: 'pemusnahan', label: 'Pemusnahan' },
  { key: 'compare', label: 'Kirim vs Kembali' },
] as const

type TabKey = (typeof TABS)[number]['key']

function todayISO(): string {
  return new Date().toISOString().slice(0, 10)
}

function dateDMY(d?: string): string {
  if (!d) return '-'
  const s = String(d).slice(0, 10)
  const [y, m, dd] = s.split('-')
  if (!y || !m || !dd) return s || '-'
  return `${dd}-${m}-${y}`
}

function jam(r: any): string {
  if (r && r.time_at) return String(r.time_at).slice(0, 8)
  if (r && r.created_at && String(r.created_at).length > 10) return String(r.created_at).slice(11, 19)
  return '-'
}

function tagLabel(r: any): string {
  const s = [r.part, r.readable, r.material, r.size].filter(Boolean)
  if (r.number) s.push(`No.${r.number}`)
  return s.join('-') || String(r.itemtagid_id || r.tag_id || 'Item')
}

function Card({ title, children, actions }: { title: string; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <h2 className="font-semibold text-gray-800">{title}</h2>
        {actions}
      </div>
      {children}
    </div>
  )
}

function ExportBtn({ busy, label, onClick }: { busy: boolean; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} disabled={busy} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-40 transition-colors">
      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 10v6m0 0l-3-3m3 3l3-3M4 19h16M6 4v5h5l2-2h5a1 1 0 0 1 1 1v10" />
      </svg>
      {busy ? 'Menyimpan...' : label}
    </button>
  )
}

interface ItemTagModalState {
  item: any
  tags: any[] | null
}

export default function RecordPage() {
  const appConfig = useAppConfig()
  const [tab, setTab] = useState<TabKey>('barang')
  const [loading, setLoading] = useState(false)
  const statusLabel = useStatusLabel()
  const laundryVendor = useLaundryVendorName()
  const lkLabel = statusLabel('LK', 'Laundry Kotor')
  const lbLabel = statusLabel('LB', 'Laundry Bersih')
  const psLabel = statusLabel('PS', 'Pemusnahan')
  const tabs = TABS
    .filter((t) => {
      if (t.key === 'pemusnahan' && !appConfig.hasFeature('pemusnahan')) return false
      if (t.key === 'compare' && !appConfig.hasFeature('kirim_kembali')) return false
      return true
    })
    .map((t) => (t.key === 'pemusnahan' ? { ...t, label: psLabel } : t))

  const [items, setItems] = useState<any>(null)
  const [roomUsing, setRoomUsing] = useState<any>(null)
  const [storage, setStorage] = useState<any>(null)
  const [laundry, setLaundry] = useState<any>(null)
  const [pemusnahan, setPemusnahan] = useState<any>(null)
  const [rooms, setRooms] = useState<any[]>([])

  const [filterFrom, setFilterFrom] = useState(todayISO())
  const [filterTo, setFilterTo] = useState(todayISO())

  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [isExporting, setIsExporting] = useState<ReportExportKind | null>(null)

  const [tagsModal, setTagsModal] = useState<ItemTagModalState | null>(null)

  const [activeRoom, setActiveRoom] = useState<number | null>(null)
  const [roomDetails, setRoomDetails] = useState<Record<string, any[]>>({})
  const [activeRoomDate, setActiveRoomDate] = useState<string | null>(null)
  const [roomTagLists, setRoomTagLists] = useState<Record<string, any[] | null>>({})
  const [roomLoading, setRoomLoading] = useState(false)
  const [roomTagsLoading, setRoomTagsLoading] = useState(false)

  const loadItems = useCallback(async () => {
    setLoading(true)
    try {
      const res = await getReportItems()
      if (res.ok) setItems(res.data)
    } catch {
      setItems(null)
    } finally {
      setLoading(false)
    }
  }, [])

  const loadRoomUsing = useCallback(async () => {
    setLoading(true)
    try {
      const res = await getReportRoomUsing({ from: filterFrom, to: filterTo })
      if (res.ok) setRoomUsing(res.data)
    } catch {
      setRoomUsing(null)
    } finally {
      setLoading(false)
    }
  }, [filterFrom, filterTo])

  const loadStorage = useCallback(async () => {
    setLoading(true)
    try {
      const res = await getReportStorage({ from: filterFrom, to: filterTo })
      if (res.ok) setStorage(res.data)
    } catch {
      setStorage(null)
    } finally {
      setLoading(false)
    }
  }, [filterFrom, filterTo])

  const loadLaundry = useCallback(async () => {
    setLoading(true)
    try {
      const res = await getReportLaundry({ from: filterFrom, to: filterTo })
      if (res.ok) setLaundry(res.data)
    } catch {
      setLaundry(null)
    } finally {
      setLoading(false)
    }
  }, [filterFrom, filterTo])

  const loadPemusnahan = useCallback(async () => {
    setLoading(true)
    try {
      const res = await getReportPemusnahan({ from: filterFrom, to: filterTo })
      if (res.ok) setPemusnahan(res.data)
    } catch {
      setPemusnahan(null)
    } finally {
      setLoading(false)
    }
  }, [filterFrom, filterTo])

  const loadRooms = useCallback(async () => {
    try {
      const res = await getReportRooms()
      if (res.ok) setRooms(Array.isArray(res.data) ? res.data : [])
    } catch {
      setRooms([])
    }
  }, [])

  useEffect(() => {
    void loadItems()
    void loadRooms()
  }, [loadItems, loadRooms])

  const applyFilter = () => {
    if (tab === 'ruangan') void loadRoomUsing()
    if (tab === 'penyimpanan') void loadStorage()
    if (tab === 'pencucian') void loadLaundry()
    if (tab === 'pemusnahan') void loadPemusnahan()
  }

  const switchTab = (t: TabKey) => {
    setTab(t)
    if (t === 'ruangan' && !roomUsing) void loadRoomUsing()
    if (t === 'penyimpanan' && !storage) void loadStorage()
    if (t === 'pencucian' && !laundry) void loadLaundry()
    if (t === 'pemusnahan' && !pemusnahan) void loadPemusnahan()
  }

  const doExport = async (kind: ReportExportKind, params?: { from?: string; to?: string; ids?: (number | string)[] }) => {
    setIsExporting(kind)
    const out = await exportReportExcel(kind, params)
    setIsExporting(null)
    if (out.ok) toast.success('Laporan Excel tersimpan')
    else if (!out.canceled) toast.error(out.message || 'Gagal mengekspor')
  }

  const toggleSel = (id: number) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const openItemTags = async (item: any) => {
    setTagsModal({ item, tags: null })
    try {
      const res = await getReportItemTags(item.id_item)
      setTagsModal({ item, tags: res.ok ? res.data?.data ?? [] : [] })
    } catch {
      setTagsModal({ item, tags: [] })
    }
  }

  const openRoom = async (roomId: number) => {
    setActiveRoom(roomId)
    setActiveRoomDate(null)
    if (roomDetails[roomId]) return
    setRoomLoading(true)
    setRoomDetails((prev) => ({ ...prev, [roomId]: [] }))
    try {
      const res = await getReportRoomUsingDetail(roomId)
      if (res.ok) setRoomDetails((prev) => ({ ...prev, [roomId]: res.data ?? [] }))
    } catch {
      setRoomDetails((prev) => ({ ...prev, [roomId]: [] }))
    } finally {
      setRoomLoading(false)
    }
  }

  const openRoomDate = async (roomId: number, date: string) => {
    setActiveRoomDate(date)
    const key = `${roomId}:${date}`
    if (roomTagLists[key]) return
    setRoomTagsLoading(true)
    setRoomTagLists((prev) => ({ ...prev, [key]: null }))
    try {
      const res = await getReportRoomUsingDetailTags(roomId, date)
      setRoomTagLists((prev) => ({ ...prev, [key]: res.ok ? res.data ?? [] : [] }))
    } catch {
      setRoomTagLists((prev) => ({ ...prev, [key]: [] }))
    } finally {
      setRoomTagsLoading(false)
    }
  }

  const needsDateFilter = tab !== 'barang' && tab !== 'compare' && tab !== 'rekapanRuang'
  const tabLabel = tabs.find((t) => t.key === tab)?.label

  const tagColumns = (roomLabel: string): RecordColumn<any>[] => [
    { key: 'itemtagid_id', header: 'Tag ID', render: (r) => <span className="font-mono text-xs">{r.itemtagid_id || '-'}</span> },
    { key: 'readable', header: 'Nama Barang', render: (r) => tagLabel(r) },
    { key: 'room_from_name', header: roomLabel, render: (r) => r.room_from_name || '-' },
    { key: 'created_at', header: 'Tanggal', render: (r) => dateDMY(r.created_at) },
    { key: 'created_at', header: 'Jam', render: (r) => jam(r) },
  ]

  const renderBarang = () => {
    if (!items) return loading ? <Spinner /> : <EmptyState title="Tidak ada data" />
    const locTotal = (items.locations ?? []).reduce((a: number, l: any) => a + Number(l.total || 0), 0)
    const washTotal = (items.washing ?? []).reduce((a: number, w: any) => a + Number(w.total || 0), 0)
    const washSegments = (items.washing ?? []).map((w: any) => {
      const label = String(w.status_condition || 'Tidak diketahui')
      const washColor: Record<string, string> = {
        'Sangat Baik': '#0d6efd',
        Baik: '#198754',
        'Kurang Baik': '#ffc107',
        'Perlu Diganti': '#dc3545',
      }
      return {
        label,
        value: Number(w.total || 0),
        color: washColor[label] ?? '#64748b',
      }
    })
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card title="Distribusi Lokasi">
            <DonutChart
              segments={(items.locations ?? []).map((l: any, i: number) => ({
                label: String(l.location),
                value: Number(l.total || 0),
                color: CHART_COLORS[i % CHART_COLORS.length],
              }))}
              centerLabel="Barang"
              centerValue={locTotal}
            />
          </Card>
          <Card title="Kondisi Cuci">
            <DonutChart
              segments={washSegments}
              centerLabel="Barang"
              centerValue={washTotal}
            />
          </Card>
        </div>
        <Card
          title="Data Barang"
          actions={
            <ExportBtn
              busy={isExporting === 'barang'}
              label={selected.size ? `Excel (${selected.size})` : 'Excel'}
              onClick={() => {
                const params = selected.size ? { ids: Array.from(selected) } : undefined
                void doExport('barang', { from: filterFrom, to: filterTo, ...params })
              }}
            />
          }
        >
          {items.items?.length ? (
            <RecordTable
              rows={items.items}
              numbering
              searchPlaceholder="Cari part / nama / material / ukuran..."
              onRowClick={(it) => openItemTags(it)}
              rowTitle={(it) => `Lihat daftar tag ${it.readable || it.part || 'barang ini'}`}
              columns={[
                {
                  key: '__sel',
                  header: '',
                  searchable: false,
                  className: 'w-8',
                  render: (it) => (
                    <input
                      type="checkbox"
                      className="accent-emerald-600"
                      checked={selected.has(it.id_item)}
                      onChange={(e) => {
                        e.stopPropagation()
                        toggleSel(it.id_item)
                      }}
                    />
                  ),
                },
                { key: 'part', header: 'Part', render: (it) => <span className="text-gray-500">{it.part || '-'}</span> },
                {
                  key: 'readable',
                  header: 'Nama Barang',
                  render: (it) => (
                    <button
                      onClick={() => openItemTags(it)}
                      className="font-medium text-emerald-700 hover:underline text-left"
                      title="Lihat daftar tag barang ini"
                    >
                      {it.readable || '-'}
                    </button>
                  ),
                },
                { key: 'material', header: 'Material' },
                { key: 'size', header: 'Ukuran' },
                { key: 'beredar', header: 'Beredar', align: 'center', render: (it) => <span className="tabular-nums">{it.beredar ?? 0}</span> },
                { key: 'gudang', header: 'Gudang', align: 'center', render: (it) => <span className="tabular-nums">{it.gudang ?? 0}</span> },
              ]}
            />
          ) : (
            <EmptyState title="Tidak ada data barang" />
          )}
        </Card>
      </div>
    )
  }

  const renderRuangan = () => {
    if (!roomUsing && !rooms.length) return loading ? <Spinner /> : <EmptyState title="Tidak ada data" />
    const catCount = new Map<string, number>()
    rooms.forEach((r) => catCount.set(r.category_name || 'Lainnya', (catCount.get(r.category_name || 'Lainnya') || 0) + 1))
    const catSegments = Array.from(catCount.entries()).map(([label, value], i) => ({
      label,
      value,
      color: CHART_COLORS[i % CHART_COLORS.length],
    }))
    const roomBars = (roomUsing?.chart ?? []).map((c: any) => Number(c.total || 0))
    const roomLabels = (roomUsing?.chart ?? []).map((c: any) => String(c.room_name || '-'))
    const activeRows = (activeRoom != null ? roomDetails[activeRoom] ?? [] : []).filter(
      (r) => !filterFrom || !filterTo || (String(r.created_at).slice(0, 10) >= filterFrom && String(r.created_at).slice(0, 10) <= filterTo),
    )
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card title="Jumlah Kirim per Ruangan">
            <BarTrend labels={roomLabels} series={[{ dataKey: 'count', name: 'Jumlah Kirim', color: '#0d6efd', data: roomBars }]} />
          </Card>
          <Card title="Distribusi Kategori Ruangan">
            <DonutChart segments={catSegments} centerLabel="Ruangan" centerValue={rooms.length} />
          </Card>
        </div>

        <Card title="Daftar Ruangan" actions={roomLoading ? <Spinner size={16} /> : undefined}>
          {rooms.length ? (
            <RecordTable
              rows={rooms}
              numbering
              searchPlaceholder="Cari nama ruangan / kategori..."
              columns={[
                {
                  key: 'room',
                  header: 'Nama Ruangan',
                  render: (r) => (
                    <button
                      onClick={() => openRoom(r.id_room)}
                      className={`inline-flex items-center gap-2 text-left ${activeRoom === r.id_room ? 'text-emerald-700 font-semibold' : 'text-gray-700 hover:text-emerald-700'}`}
                    >
                      <span className={`w-2 h-2 rounded-full ${activeRoom === r.id_room ? 'bg-emerald-600' : 'bg-gray-300'}`} />
                      {r.room || '-'}
                    </button>
                  ),
                },
                { key: 'category_name', header: 'Kategori', render: (r) => <span className="text-gray-500">{r.category_name || '-'}</span> },
              ]}
            />
          ) : (
            <EmptyState title="Tidak ada ruangan" />
          )}
        </Card>

        {activeRoom != null && (
          <Card title={`Rekap Pengiriman — ${rooms.find((r) => r.id_room === activeRoom)?.room || `Ruangan #${activeRoom}`}`}>
            {activeRows.length ? (
              <RecordTable
                rows={activeRows}
                numbering
                searchPlaceholder="Cari petugas..."
                columns={[
                  { key: 'officer', header: 'Nama Petugas' },
                  { key: 'count', header: 'Jumlah Item', align: 'center', render: (r) => <span className="tabular-nums">{r.count ?? 0}</span> },
                  {
                    key: 'created_at',
                    header: 'Tanggal',
                    render: (r) => (
                      <button
                        onClick={() => openRoomDate(activeRoom, String(r.created_at).slice(0, 10))}
                        className="text-emerald-700 hover:underline"
                        title="Lihat daftar RFID yang dikirim"
                      >
                        {dateDMY(r.created_at)}
                      </button>
                    ),
                  },
                ]}
              />
            ) : (
              <EmptyState title="Belum ada pengiriman pada rentang terpilih" />
            )}

            {activeRoomDate && (
              <div className="mt-5 border-t border-gray-100 pt-4">
                <h3 className="text-sm font-semibold text-gray-700 mb-3">
                  RFID dikirim — {dateDMY(activeRoomDate)}
                  {roomTagsLoading && roomTagLists[`${activeRoom}:${activeRoomDate}`] == null ? (
                    <Spinner size={14} />
                  ) : (
                    <span className="ml-2 text-xs font-normal text-gray-400">
                      {roomTagLists[`${activeRoom}:${activeRoomDate}`]?.length ?? 0} tag
                    </span>
                  )}
                </h3>
                {roomTagsLoading && roomTagLists[`${activeRoom}:${activeRoomDate}`] == null ? (
                  <div className="flex justify-center py-6">
                    <Spinner size={20} />
                  </div>
                ) : (roomTagLists[`${activeRoom}:${activeRoomDate}`] ?? []).length ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm compact-table">
                      <thead>
                        <tr className="border-b border-gray-100">
                          <th className="table-header w-8 text-gray-400">No</th>
                          <th className="table-header">Tag ID</th>
                          <th className="table-header">Item</th>
                          <th className="table-header">Jam</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {(roomTagLists[`${activeRoom}:${activeRoomDate}`] ?? []).map((t: any, i: number) => (
                          <tr key={t.tag_id + i}>
                            <td className="table-cell text-gray-400 tabular-nums text-xs">{i + 1}</td>
                            <td className="table-cell font-mono text-xs">{t.tag_id || '-'}</td>
                            <td className="table-cell text-xs">{tagLabel(t)}</td>
                            <td className="table-cell text-xs tabular-nums">{jam(t)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <EmptyState title="Tidak ada tag pada tanggal tersebut" />
                )}
              </div>
            )}
          </Card>
          )}
        </div>
    )
  }

  const renderStorage = () => {
    if (!storage) return loading ? <Spinner /> : <EmptyState title="Tidak ada data" />
    const chart = storage.chart ?? {}
    const inRows = chart.in ?? []
    const outRows = chart.out ?? []
    const monthKeys = new Set<string>()
    ;[...inRows, ...outRows].forEach((r: any) => monthKeys.add(String(r.month)))
    const monthLabels = Array.from(monthKeys).sort()
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card title="Ringkasan Masuk / Keluar">
            <DonutChart
              segments={[
                { label: 'Masuk', value: chart.values?.[0] ?? 0, color: '#198754' },
                { label: 'Keluar', value: chart.values?.[1] ?? 0, color: '#0d6efd' },
              ]}
              centerLabel="Total"
              centerValue={chart.total ?? 0}
            />
          </Card>
          <Card title="Tren Bulanan">
            <BarTrend
              labels={monthLabels}
              series={[
                { dataKey: 'in', name: 'Masuk', color: '#198754', data: monthLabels.map((m) => Number((inRows.find((r: any) => r.month === m) as any)?.total || 0)) },
                { dataKey: 'out', name: 'Keluar', color: '#0d6efd', data: monthLabels.map((m) => Number((outRows.find((r: any) => r.month === m) as any)?.total || 0)) },
              ]}
            />
          </Card>
        </div>
        <Card
          title="Rekapan Pengiriman"
          actions={<ExportBtn busy={isExporting === 'room-using'} label="Excel Rekapan" onClick={() => void doExport('room-using', { from: filterFrom, to: filterTo })} />}
        >
          {roomUsing?.list?.length ? (
            <RecordTable
              rows={roomUsing.list}
              numbering
              searchPlaceholder="Cari petugas / ruangan..."
              columns={[
                { key: 'officer', header: 'Nama Petugas' },
                { key: 'count', header: 'Jumlah Item', align: 'center', render: (r) => <span className="tabular-nums">{r.count ?? 0}</span> },
                { key: 'room_name', header: 'Dikirim Ke Ruangan' },
                { key: 'created_at', header: 'Tanggal', render: (r) => dateDMY(r.created_at) },
                { key: 'created_at', header: 'Jam', render: (r) => jam(r) },
              ]}
            />
          ) : (
            <EmptyState title="Belum ada pengiriman" />
          )}
        </Card>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card
            title="Penyimpanan Masuk"
            actions={
              <ExportBtn busy={isExporting === 'storage'} label="Excel Penyimpanan" onClick={() => void doExport('storage', { from: filterFrom, to: filterTo })} />
            }
          >
            {storage.in?.length ? (
              <RecordTable rows={storage.in} numbering searchPlaceholder="Cari tag / barang / ruangan..." columns={tagColumns('Ruang Asal')} />
            ) : (
              <EmptyState title="Belum ada data masuk" />
            )}
          </Card>
          <Card title="Penyimpanan Keluar">
            {storage.out?.length ? (
              <RecordTable rows={storage.out} numbering searchPlaceholder="Cari tag / barang / ruangan..." columns={tagColumns('Ke Ruangan')} />
            ) : (
              <EmptyState title="Belum ada data keluar" />
            )}
          </Card>
        </div>
      </div>
    )
  }

  const renderLaundry = () => {
    if (!laundry) return loading ? <Spinner /> : <EmptyState title="Tidak ada data" />
    const chart = laundry.chart ?? {}
    const series = [
      { key: 'in', name: `Masuk ${lkLabel}`, color: '#6f42c1' },
      { key: 'Vendor', name: `Kirim ${laundryVendor}`, color: '#ffc107' },
      { key: 'bersih', name: `Masuk ${lbLabel}`, color: '#198754' },
    ]
    const monthKeys = new Set<string>()
    series.forEach((s) => (chart[s.key] ?? []).forEach((r: any) => monthKeys.add(String(r.month))))
    const monthLabels = Array.from(monthKeys).sort()
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card title="Ringkasan Pencucian">
            <DonutChart
              segments={series.map((s, i) => ({
                label: s.name,
                value: chart.values?.[i] ?? 0,
                color: s.color,
              }))}
              centerLabel="Total"
              centerValue={chart.total ?? 0}
            />
          </Card>
          <Card title="Tren Bulanan">
            <BarTrend
              labels={monthLabels}
              series={series.map((s) => ({
                dataKey: s.key,
                name: s.name,
                color: s.color,
                data: monthLabels.map((m) => Number((chart[s.key] ?? []).find((r: any) => r.month === m)?.total || 0)),
              }))}
            />
          </Card>
        </div>
        <Card
          title="Rekapan Laundry"
          actions={<ExportBtn busy={isExporting === 'laundry'} label="Excel (4 Sheet)" onClick={() => void doExport('laundry', { from: filterFrom, to: filterTo })} />}
        >
          {laundry.rekapan?.length ? (
            <RecordTable
              rows={laundry.rekapan}
              numbering
              searchPlaceholder="Cari petugas / ruangan / kategori..."
              columns={[
                { key: 'officer', header: 'Nama Petugas' },
                { key: 'count', header: 'Jumlah Item', align: 'center', render: (r) => <span className="tabular-nums">{r.count ?? 0}</span> },
                { key: 'weight', header: 'Berat (kg)', align: 'right', render: (r) => <span className="tabular-nums">{r.weight ?? 0}</span> },
                {
                  key: 'danger',
                  header: 'Kategori',
                  render: (r) => (
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium ${
                        String(r.danger).toLowerCase().includes('infeksi') ? 'bg-red-50 text-red-600' : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {r.danger || '-'}
                    </span>
                  ),
                },
                { key: 'room', header: 'Ruangan Tujuan' },
                { key: 'laundry_at', header: 'Tanggal', render: (r) => dateDMY(r.laundry_at) },
                { key: 'laundry_at', header: 'Jam', render: (r) => jam(r) },
              ]}
            />
          ) : (
            <EmptyState title="Belum ada rekapan laundry" />
          )}
        </Card>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <Card title={`Masuk ${lkLabel}`}>
            {laundry.in?.length ? (
              <RecordTable rows={laundry.in} numbering searchPlaceholder="Cari tag / barang..." columns={tagColumns('Ruang Asal')} />
            ) : (
              <EmptyState title="Belum ada data" />
            )}
          </Card>
          <Card title={`Kirim ke ${laundryVendor}`}>
            {laundry.Vendor?.length ? (
              <RecordTable rows={laundry.Vendor} numbering searchPlaceholder="Cari tag / barang..." columns={tagColumns('Asal')} />
            ) : (
              <EmptyState title="Belum ada data" />
            )}
          </Card>
          <Card title={`Masuk ${lbLabel}`}>
            {laundry.bersih?.length ? (
              <RecordTable rows={laundry.bersih} numbering searchPlaceholder="Cari tag / barang..." columns={tagColumns('Asal')} />
            ) : (
              <EmptyState title="Belum ada data" />
            )}
          </Card>
        </div>
        <Card title="Rekapan Cuci Ulang">
          {laundry.rewash?.length ? (
            <RecordTable
              rows={laundry.rewash}
              numbering
              searchPlaceholder="Cari petugas / ruangan / alasan..."
              columns={[
                { key: 'officer', header: 'Nama Petugas' },
                { key: 'count', header: 'Jumlah Item', align: 'center', render: (r) => <span className="tabular-nums">{r.count ?? 0}</span> },
                { key: 'reason', header: 'Alasan' },
                { key: 'room', header: 'Ruangan Asal' },
                { key: 'laundry_at', header: 'Tanggal', render: (r) => dateDMY(r.laundry_at) },
                { key: 'laundry_at', header: 'Jam', render: (r) => jam(r) },
              ]}
            />
          ) : (
            <EmptyState title="Belum ada rekapan cuci ulang" />
          )}
        </Card>
      </div>
    )
  }

  const renderPemusnahan = () => {
    if (!pemusnahan) return loading ? <Spinner /> : <EmptyState title="Tidak ada data" />
    const chart = pemusnahan.chart ?? {}
    const rekapRows = chart.rekapan ?? []
    const tagRows = chart.tag ?? []
    const monthKeys = new Set<string>()
    ;[...rekapRows, ...tagRows].forEach((r: any) => monthKeys.add(String(r.month)))
    const monthLabels = Array.from(monthKeys).sort()
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card title={`Ringkasan ${psLabel}`}>
            <DonutChart
              segments={[
                { label: 'Rekapan', value: chart.values?.[0] ?? 0, color: '#dc3545' },
                { label: 'Tag Dimusnahkan', value: chart.values?.[1] ?? 0, color: '#64748b' },
              ]}
              centerLabel="Total"
              centerValue={chart.total ?? 0}
            />
          </Card>
          <Card title="Tren Bulanan">
            <BarTrend
              labels={monthLabels}
              series={[
                { dataKey: 'rekap', name: 'Rekapan', color: '#dc3545', data: monthLabels.map((m) => Number(rekapRows.find((r: any) => r.month === m)?.total || 0)) },
                { dataKey: 'tag', name: 'Tag Dimusnahkan', color: '#64748b', data: monthLabels.map((m) => Number(tagRows.find((r: any) => r.month === m)?.total || 0)) },
              ]}
            />
          </Card>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card
            title={`Rekapan ${psLabel}`}
            actions={<ExportBtn busy={isExporting === 'pemusnahan'} label="Excel (2 Sheet)" onClick={() => void doExport('pemusnahan', { from: filterFrom, to: filterTo })} />}
          >
            {pemusnahan?.rekapan?.length ? (
              <RecordTable
                rows={pemusnahan.rekapan}
                numbering
                searchPlaceholder="Cari petugas / alasan..."
                columns={[
                  { key: 'officer', header: 'Nama Petugas' },
                  { key: 'count', header: 'Jumlah Item', align: 'center', render: (r) => <span className="tabular-nums">{r.count ?? 0}</span> },
                  { key: 'reason', header: 'Alasan' },
                  { key: 'pemusnahan_at', header: 'Tanggal', render: (r) => dateDMY(r.pemusnahan_at) },
                  { key: 'pemusnahan_at', header: 'Jam', render: (r) => jam(r) },
                ]}
              />
            ) : (
              <EmptyState title="Belum ada rekapan" />
            )}
          </Card>
          <Card title="Tag Dimusnahkan">
            {pemusnahan?.tags?.length ? (
              <RecordTable rows={pemusnahan.tags} numbering searchPlaceholder="Cari tag / barang..." columns={tagColumns('Ruang Terakhir')} />
            ) : (
              <EmptyState title="Belum ada tag" />
            )}
          </Card>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 tracking-tight">
            {appConfig.content('title_record', 'Record / Laporan')}
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            {appConfig.content('subtitle_record', 'Rekaman barang, ruangan, penyimpanan, pencucian, pemusnahan, dan perbandingan kirim vs kembali.')}
          </p>
        </div>
        {appConfig.hasFeature('print') && (
          <button onClick={() => window.print()} className="btn-primary print:hidden">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4H7v4a2 2 0 002 2zM7 9V5a2 2 0 012-2h6a2 2 0 012 2v4"
              />
            </svg>
            Cetak PDF
          </button>
        )}
      </div>

      <div id="print-area">
        <div className="hidden print:block mb-4 text-center">
          <p className="text-sm font-semibold text-gray-800">RSJPD Harapan Kita — Laporan {tabLabel}</p>
          {needsDateFilter && <p className="text-xs text-gray-500">Periode: {filterFrom} s.d. {filterTo}</p>}
        </div>

        <div className="print:hidden space-y-4">
          <div className="flex flex-wrap items-center gap-2 border-b border-gray-200">
            {tabs.map((t) => (
              <button
                key={t.key}
                onClick={() => switchTab(t.key)}
                className={`px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors ${
                  tab === t.key ? 'text-primary border-primary' : 'text-gray-500 border-transparent hover:text-gray-700'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {needsDateFilter && (
            <div className="flex flex-wrap items-end gap-3 bg-white rounded-xl border border-gray-100 p-4">
              <div>
                <label className="label">Dari</label>
                <input type="date" className="input w-auto" value={filterFrom} onChange={(e) => setFilterFrom(e.target.value)} />
              </div>
              <div>
                <label className="label">Sampai</label>
                <input type="date" className="input w-auto" value={filterTo} onChange={(e) => setFilterTo(e.target.value)} />
              </div>
              <button onClick={applyFilter} className="btn-primary">
                Terapkan
              </button>
            </div>
          )}
        </div>

        {tab === 'barang' && renderBarang()}
        {tab === 'ruangan' && renderRuangan()}
        {tab === 'penyimpanan' && renderStorage()}
        {tab === 'pencucian' && renderLaundry()}
        {tab === 'rekapanRuang' && <KartuKendaliView />}
        {tab === 'pemusnahan' && renderPemusnahan()}
        {tab === 'compare' && <CompareView />}
      </div>

      <Modal open={tagsModal != null} onClose={() => setTagsModal(null)} title={tagsModal?.item?.readable || 'Daftar Tag'} width="max-w-2xl">
        {!tagsModal?.tags ? (
          <div className="flex justify-center py-10">
            <Spinner size={24} />
          </div>
        ) : tagsModal.tags.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm compact-table">
              <thead>
                <tr className="border-b border-gray-100">
                  <th className="table-header w-8 text-gray-400">No</th>
                  <th className="table-header">Tag ID</th>
                  <th className="table-header">No. Item</th>
                  <th className="table-header">Status</th>
                  <th className="table-header">Ruangan</th>
                  <th className="table-header text-center">Cuci</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {tagsModal.tags.map((t: any, i: number) => (
                  <tr key={t.tag_id + i}>
                    <td className="table-cell text-gray-400 tabular-nums text-xs">{i + 1}</td>
                    <td className="table-cell font-mono text-xs">{t.tag_id || '-'}</td>
                    <td className="table-cell text-xs">{t.number || '-'}</td>
                    <td className="table-cell text-xs">
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-50 text-emerald-700">
                        {t.status_name || '-'}
                      </span>
                    </td>
                    <td className="table-cell text-xs">{t.room_name || '-'}</td>
                    <td className="table-cell text-center text-xs tabular-nums">{t.washing ?? 0}x</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="Tidak ada tag untuk barang ini" />
        )}
      </Modal>
    </div>
  )
}
