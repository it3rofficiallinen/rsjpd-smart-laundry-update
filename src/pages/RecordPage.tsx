import { useState, useEffect, useCallback } from 'react'
import {
  getReportItems,
  getReportRoomUsing,
  getReportStorage,
  getReportLaundry,
  getReportPemusnahan,
} from '../services/rfidData'
import { Spinner, EmptyState } from '../components/ui/badges'
import { formatDateTime } from '../services/auth'

const TABS = [
  { key: 'barang', label: 'Barang' },
  { key: 'ruangan', label: 'Ruangan' },
  { key: 'penyimpanan', label: 'Penyimpanan' },
  { key: 'pencucian', label: 'Pencucian' },
  { key: 'pemusnahan', label: 'Pemusnahan' },
] as const

type TabKey = (typeof TABS)[number]['key']

const PAGE_SIZE = 10

function todayISO(): string {
  return new Date().toISOString().slice(0, 10)
}

function Pagination({
  page,
  pageCount,
  onPage,
  total,
}: {
  page: number
  pageCount: number
  onPage: (p: number) => void
  total: number
}) {
  if (pageCount <= 1) return null
  const pages = Array.from({ length: pageCount }, (_, i) => i + 1)
  return (
    <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100">
      <span className="text-xs text-gray-400">{total} data</span>
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => onPage(page - 1)}
          disabled={page <= 1}
          className="px-2.5 py-1 rounded-md text-xs text-slate-500 hover:bg-gray-100 disabled:opacity-30 transition-colors"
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
          className="px-2.5 py-1 rounded-md text-xs text-slate-500 hover:bg-gray-100 disabled:opacity-30 transition-colors"
        >
          ›
        </button>
      </div>
    </div>
  )
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="card p-5">
      <h2 className="font-semibold text-gray-800 mb-4">{title}</h2>
      {children}
    </div>
  )
}

function TableShell({ headers, children }: { headers: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-100">
            {headers.map((h, i) => (
              <th key={i} className="table-header">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-50">{children}</tbody>
      </table>
    </div>
  )
}

function PagedTable({
  page,
  pageCount,
  onPage,
  total,
}: {
  page: number
  pageCount: number
  onPage: (p: number) => void
  total: number
}) {
  return <Pagination page={page} pageCount={pageCount} onPage={onPage} total={total} />
}

interface MiniStatProps {
  label: string
  value: number
  highlighted?: boolean
}

function MiniStat({ label, value, highlighted }: MiniStatProps) {
  return (
    <div
      className={`rounded-xl border p-4 ${
        highlighted ? 'bg-primary border-primary text-white' : 'border-gray-100 bg-white text-gray-800'
      }`}
    >
      <p className={`text-xs ${highlighted ? 'text-gray-200' : 'text-gray-500'}`}>{label}</p>
      <p className="text-2xl font-bold mt-1 tabular-nums">{value}</p>
    </div>
  )
}

export default function RecordPage() {
  const [tab, setTab] = useState<TabKey>('barang')
  const [loading, setLoading] = useState(false)
  const [page, setPage] = useState<Record<string, number>>({})

  const [items, setItems] = useState<any>(null)
  const [roomUsing, setRoomUsing] = useState<any>(null)
  const [storage, setStorage] = useState<any>(null)
  const [laundry, setLaundry] = useState<any>(null)
  const [pemusnahan, setPemusnahan] = useState<any>(null)

  const [filterFrom, setFilterFrom] = useState(todayISO())
  const [filterTo, setFilterTo] = useState(todayISO())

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

  useEffect(() => {
    void loadItems()
  }, [loadItems])

  const applyFilter = () => {
    setPage({})
    if (tab === 'ruangan') void loadRoomUsing()
    if (tab === 'penyimpanan') void loadStorage()
    if (tab === 'pencucian') void loadLaundry()
    if (tab === 'pemusnahan') void loadPemusnahan()
  }

  const switchTab = (t: TabKey) => {
    setTab(t)
    setPage({})
    if (t === 'ruangan' && !roomUsing) void loadRoomUsing()
    if (t === 'penyimpanan' && !storage) void loadStorage()
    if (t === 'pencucian' && !laundry) void loadLaundry()
    if (t === 'pemusnahan' && !pemusnahan) void loadPemusnahan()
  }

  const needsDateFilter = tab !== 'barang'

  const slice = (list: any[], key: string): any[] => {
    const arr = Array.isArray(list) ? list : []
    const p = page[key] || 1
    return arr.slice((p - 1) * PAGE_SIZE, (p - 1) * PAGE_SIZE + PAGE_SIZE)
  }

  const pageCount = (list: any[]): number => {
    const arr = Array.isArray(list) ? list : []
    return Math.max(1, Math.ceil(arr.length / PAGE_SIZE))
  }

  const tabLabel = TABS.find((t) => t.key === tab)?.label

  const renderBarang = () => {
    if (!items) return loading ? <Spinner /> : <EmptyState title="Tidak ada data" />
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card title="Distribusi Lokasi">
            {items.locations?.length ? (
              <div className="space-y-3">
                {items.locations.map((l: any) => (
                  <div key={l.location} className="flex items-center justify-between text-sm">
                    <span className="text-gray-600">{l.location}</span>
                    <span className="font-semibold text-gray-800 tabular-nums">{l.total}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-gray-400">Tidak ada data</p>
            )}
          </Card>
          <Card title="Kondisi Cuci">
            {items.washing?.length ? (
              <div className="space-y-3">
                {items.washing.map((w: any) => (
                  <div key={w.status_condition} className="flex items-center justify-between text-sm">
                    <span className="text-gray-600">{w.status_condition}</span>
                    <span className="font-semibold text-gray-800 tabular-nums">{w.total}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-gray-400">Tidak ada data</p>
            )}
          </Card>
        </div>
        <Card title="Data Barang">
          {items.items?.length ? (
            <TableShell headers={['Part', 'Nama Barang', 'Material', 'Ukuran', 'Beredar', 'Gudang']}>
              {slice(items.items, 'barang').map((it: any, i: number) => (
                <tr key={i}>
                  <td className="table-cell">{it.part || '-'}</td>
                  <td className="table-cell">{it.readable || '-'}</td>
                  <td className="table-cell">{it.material || '-'}</td>
                  <td className="table-cell">{it.size || '-'}</td>
                  <td className="table-cell text-center tabular-nums">{it.beredar ?? 0}</td>
                  <td className="table-cell text-center tabular-nums">{it.gudang ?? 0}</td>
                </tr>
              ))}
            </TableShell>
          ) : (
            <EmptyState title="Tidak ada data barang" />
          )}
          <PagedTable
            page={page['barang'] || 1}
            pageCount={pageCount(items.items)}
            total={items.items?.length ?? 0}
            onPage={(p) => setPage((prev) => ({ ...prev, barang: p }))}
          />
        </Card>
      </div>
    )
  }

  const renderRuangan = () => {
    if (!roomUsing) return loading ? <Spinner /> : <EmptyState title="Tidak ada data" />
    return (
      <div className="space-y-5">
        <Card title="Rekap Pengiriman per Ruangan">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {roomUsing.chart?.length ? (
              roomUsing.chart.map((c: any, i: number) => (
                <div key={i} className="rounded-xl border border-gray-100 bg-gray-50 p-3">
                  <p className="text-xs text-gray-500 truncate">{c.room_name}</p>
                  <p className="text-xl font-bold text-primary tabular-nums mt-1">{c.total}</p>
                </div>
              ))
            ) : (
              <p className="text-sm text-gray-400 col-span-full">Tidak ada data pada rentang tanggal terpilih</p>
            )}
          </div>
        </Card>
        <Card title="Rekapan Pengiriman">
          {roomUsing.list?.length ? (
            <TableShell headers={['No', 'Nama Petugas', 'Jumlah Item', 'Dikirim Ke Ruangan', 'Tanggal']}>
              {slice(roomUsing.list, 'ruangan').map((r: any, i: number) => (
                <tr key={i}>
                  <td className="table-cell">{((page['ruangan'] || 1) - 1) * PAGE_SIZE + i + 1}</td>
                  <td className="table-cell">{r.officer || '-'}</td>
                  <td className="table-cell text-center tabular-nums">{r.count ?? 0}</td>
                  <td className="table-cell">{r.room_name || '-'}</td>
                  <td className="table-cell">{r.created_at ? formatDateTime(r.created_at) : '-'}</td>
                </tr>
              ))}
            </TableShell>
          ) : (
            <EmptyState title="Belum ada pengiriman" />
          )}
          <PagedTable
            page={page['ruangan'] || 1}
            pageCount={pageCount(roomUsing.list)}
            total={roomUsing.list?.length ?? 0}
            onPage={(p) => setPage((prev) => ({ ...prev, ruangan: p }))}
          />
        </Card>
      </div>
    )
  }

  const renderStorage = () => {
    if (!storage) return loading ? <Spinner /> : <EmptyState title="Tidak ada data" />
    return (
      <div className="space-y-5">
        <Card title="Ringkasan Penyimpanan">
          <div className="grid grid-cols-3 gap-3">
            <MiniStat label="Masuk" value={storage.chart?.values?.[0] ?? 0} />
            <MiniStat label="Keluar" value={storage.chart?.values?.[1] ?? 0} />
            <MiniStat label="Total" value={storage.chart?.total ?? 0} highlighted />
          </div>
        </Card>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card title="Penyimpanan Masuk">
            {storage.in?.length ? (
              <TableShell headers={['Tag ID', 'Nama Barang', 'Asal']}>
                {slice(storage.in, 'storage-in').map((r: any, i: number) => (
                  <tr key={i}>
                    <td className="table-cell font-mono text-xs">{r.itemtagid_id || '-'}</td>
                    <td className="table-cell">{r.readable || '-'}</td>
                    <td className="table-cell">{r.room_from_name || '-'}</td>
                  </tr>
                ))}
              </TableShell>
            ) : (
              <EmptyState title="Belum ada data masuk" />
            )}
            <PagedTable
              page={page['storage-in'] || 1}
              pageCount={pageCount(storage.in)}
              total={storage.in?.length ?? 0}
              onPage={(p) => setPage((prev) => ({ ...prev, ['storage-in']: p }))}
            />
          </Card>
          <Card title="Penyimpanan Keluar">
            {storage.out?.length ? (
              <TableShell headers={['Tag ID', 'Nama Barang', 'Ke Ruangan']}>
                {slice(storage.out, 'storage-out').map((r: any, i: number) => (
                  <tr key={i}>
                    <td className="table-cell font-mono text-xs">{r.itemtagid_id || '-'}</td>
                    <td className="table-cell">{r.readable || '-'}</td>
                    <td className="table-cell">{r.room_from_name || '-'}</td>
                  </tr>
                ))}
              </TableShell>
            ) : (
              <EmptyState title="Belum ada data keluar" />
            )}
            <PagedTable
              page={page['storage-out'] || 1}
              pageCount={pageCount(storage.out)}
              total={storage.out?.length ?? 0}
              onPage={(p) => setPage((prev) => ({ ...prev, ['storage-out']: p }))}
            />
          </Card>
        </div>
      </div>
    )
  }

  const renderLaundry = () => {
    if (!laundry) return loading ? <Spinner /> : <EmptyState title="Tidak ada data" />
    return (
      <div className="space-y-5">
        <Card title="Ringkasan Pencucian">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <MiniStat label="Masuk Kotor" value={laundry.chart?.values?.[0] ?? 0} />
            <MiniStat label="Ke Sitanala" value={laundry.chart?.values?.[1] ?? 0} />
            <MiniStat label="Masuk Bersih" value={laundry.chart?.values?.[2] ?? 0} />
            <MiniStat label="Total" value={laundry.chart?.total ?? 0} highlighted />
          </div>
        </Card>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <Card title="Masuk Laundry Kotor">
            {laundry.in?.length ? (
              <TableShell headers={['Tag ID', 'Nama', 'Tanggal']}>
                {slice(laundry.in, 'laundry-in').map((r: any, i: number) => (
                  <tr key={i}>
                    <td className="table-cell font-mono text-xs">{r.itemtagid_id || '-'}</td>
                    <td className="table-cell">{r.readable || '-'}</td>
                    <td className="table-cell">{r.created_at ? formatDateTime(r.created_at) : '-'}</td>
                  </tr>
                ))}
              </TableShell>
            ) : (
              <EmptyState title="Belum ada data" />
            )}
            <PagedTable
              page={page['laundry-in'] || 1}
              pageCount={pageCount(laundry.in)}
              total={laundry.in?.length ?? 0}
              onPage={(p) => setPage((prev) => ({ ...prev, ['laundry-in']: p }))}
            />
          </Card>
          <Card title="Kirim ke Sitanala">
            {laundry.sitanala?.length ? (
              <TableShell headers={['Tag ID', 'Nama', 'Tanggal']}>
                {slice(laundry.sitanala, 'laundry-sitanala').map((r: any, i: number) => (
                  <tr key={i}>
                    <td className="table-cell font-mono text-xs">{r.itemtagid_id || '-'}</td>
                    <td className="table-cell">{r.readable || '-'}</td>
                    <td className="table-cell">{r.created_at ? formatDateTime(r.created_at) : '-'}</td>
                  </tr>
                ))}
              </TableShell>
            ) : (
              <EmptyState title="Belum ada data" />
            )}
            <PagedTable
              page={page['laundry-sitanala'] || 1}
              pageCount={pageCount(laundry.sitanala)}
              total={laundry.sitanala?.length ?? 0}
              onPage={(p) => setPage((prev) => ({ ...prev, ['laundry-sitanala']: p }))}
            />
          </Card>
          <Card title="Masuk Laundry Bersih">
            {laundry.bersih?.length ? (
              <TableShell headers={['Tag ID', 'Nama', 'Tanggal']}>
                {slice(laundry.bersih, 'laundry-bersih').map((r: any, i: number) => (
                  <tr key={i}>
                    <td className="table-cell font-mono text-xs">{r.itemtagid_id || '-'}</td>
                    <td className="table-cell">{r.readable || '-'}</td>
                    <td className="table-cell">{r.created_at ? formatDateTime(r.created_at) : '-'}</td>
                  </tr>
                ))}
              </TableShell>
            ) : (
              <EmptyState title="Belum ada data" />
            )}
            <PagedTable
              page={page['laundry-bersih'] || 1}
              pageCount={pageCount(laundry.bersih)}
              total={laundry.bersih?.length ?? 0}
              onPage={(p) => setPage((prev) => ({ ...prev, ['laundry-bersih']: p }))}
            />
          </Card>
        </div>
      </div>
    )
  }

  const renderPemusnahan = () => {
    if (!pemusnahan) return loading ? <Spinner /> : <EmptyState title="Tidak ada data" />
    return (
      <div className="space-y-5">
        <Card title="Ringkasan Pemusnahan">
          <div className="grid grid-cols-3 gap-3">
            <MiniStat label="Rekapan" value={pemusnahan.chart?.values?.[0] ?? 0} />
            <MiniStat label="Tag Dimusnahkan" value={pemusnahan.chart?.values?.[1] ?? 0} />
            <MiniStat label="Total" value={pemusnahan.chart?.total ?? 0} highlighted />
          </div>
        </Card>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card title="Rekapan Pemusnahan">
            {pemusnahan.rekapan?.length ? (
              <TableShell headers={['Petugas', 'Jumlah', 'Alasan', 'Tanggal']}>
                {slice(pemusnahan.rekapan, 'pemusnahan-rekapan').map((r: any, i: number) => (
                  <tr key={i}>
                    <td className="table-cell">{r.officer || '-'}</td>
                    <td className="table-cell text-center tabular-nums">{r.count ?? 0}</td>
                    <td className="table-cell">{r.reason || '-'}</td>
                    <td className="table-cell">{r.pemusnahan_at ? formatDateTime(r.pemusnahan_at) : '-'}</td>
                  </tr>
                ))}
              </TableShell>
            ) : (
              <EmptyState title="Belum ada rekapan" />
            )}
            <PagedTable
              page={page['pemusnahan-rekapan'] || 1}
              pageCount={pageCount(pemusnahan.rekapan)}
              total={pemusnahan.rekapan?.length ?? 0}
              onPage={(p) => setPage((prev) => ({ ...prev, ['pemusnahan-rekapan']: p }))}
            />
          </Card>
          <Card title="Tag Dimusnahkan">
            {pemusnahan.tags?.length ? (
              <TableShell headers={['Tag ID', 'Nama Barang', 'Tanggal']}>
                {slice(pemusnahan.tags, 'pemusnahan-tags').map((r: any, i: number) => (
                  <tr key={i}>
                    <td className="table-cell font-mono text-xs">{r.itemtagid_id || '-'}</td>
                    <td className="table-cell">{r.readable || '-'}</td>
                    <td className="table-cell">{r.created_at ? formatDateTime(r.created_at) : '-'}</td>
                  </tr>
                ))}
              </TableShell>
            ) : (
              <EmptyState title="Belum ada tag" />
            )}
            <PagedTable
              page={page['pemusnahan-tags'] || 1}
              pageCount={pageCount(pemusnahan.tags)}
              total={pemusnahan.tags?.length ?? 0}
              onPage={(p) => setPage((prev) => ({ ...prev, ['pemusnahan-tags']: p }))}
            />
          </Card>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 tracking-tight">Record / Laporan</h1>
          <p className="text-sm text-gray-500 mt-1">Rekaman barang, ruangan, penyimpanan, pencucian, dan pemusnahan.</p>
        </div>
        <button onClick={() => window.print()} className="btn-primary">
          <svg
            className="w-4 h-4"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4H7v4a2 2 0 002 2zM7 9V5a2 2 0 012-2h6a2 2 0 012 2v4"
            />
          </svg>
          Cetak PDF
        </button>
      </div>

      <div id="print-area">
        <div className="hidden print:block mb-4 text-center">
          <p className="text-sm font-semibold text-gray-800">RSJPD Harapan Kita — Laporan {tabLabel}</p>
          <p className="text-xs text-gray-500">Periode: {filterFrom} s.d. {filterTo}</p>
        </div>

        <div className="print:hidden space-y-4">
          <div className="flex flex-wrap items-center gap-2 border-b border-gray-200">
            {TABS.map((t) => (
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
        {tab === 'pemusnahan' && renderPemusnahan()}
      </div>
    </div>
  )
}