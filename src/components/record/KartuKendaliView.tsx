import { useCallback, useEffect, useState } from 'react'
import { getReportRoomLaundryRecap, exportReportExcel } from '../../services/rfidData'
import { toast } from '../ui/toast'
import { Spinner, EmptyState } from '../ui/badges'
import { useStatusLabel } from '../../store/appConfig'

type RekonDay = { date: string; sent: number; to_laundry: number; balance: number }
type RekonRoom = {
  room_id: number
  room_name: string
  start_balance: number
  rows: RekonDay[]
  total_sent: number
  total_to_laundry: number
  balance_now: number
  dg_now: number
  status: 'sesuai' | 'beda' | 'periode'
}

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

function localISO(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function yesterdayISO(): string {
  const d = new Date()
  d.setDate(d.getDate() - 1)
  return localISO(d)
}

function todayISO(): string {
  return localISO(new Date())
}

function dateDMY(d?: string | null): string {
  if (!d) return '-'
  const [y, m, dd] = String(d).slice(0, 10).split('-')
  if (!y || !m || !dd) return String(d)
  return `${dd}-${m}-${y}`
}

function sign(n: number): string {
  return n > 0 ? `+${n}` : String(n)
}

function StatusBadge({ status }: { status: RekonRoom['status'] }) {
  if (status === 'beda') {
    return (
      <span
        className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap bg-red-50 text-red-500"
        title="Saldo catatan tidak sama dengan jumlah yang sedang dipakai. Kemungkinan ada linen belum turun ke laundry kotor / catatan kurang."
      >
        Beda
      </span>
    )
  }
  if (status === 'periode') {
    return (
      <span
        className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap bg-gray-100 text-gray-600"
        title="Rentang tidak mencakup seluruh riwayat saldo."
      >
        Periode
      </span>
    )
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap bg-emerald-50 text-emerald-700">Sesuai</span>
  )
}

function RoomCard({ r }: { r: RekonRoom }) {
  const [open, setOpen] = useState(false)
  const saldoTxt = r.balance_now < 0 ? String(r.balance_now) : `+${r.balance_now}`
  const saldoCls = r.balance_now < 0 ? 'text-red-500' : 'text-emerald-600'

  return (
    <div className="card p-5 border-gray-100 flex flex-col">
      <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          <h3 className="font-semibold text-gray-800">{r.room_name}</h3>
        </div>
        <StatusBadge status={r.status} />
      </div>

      <div className="grid grid-cols-4 gap-2 text-center mb-3">
        <div>
          <div className="text-lg font-bold text-sky-600 tabular-nums">{r.total_sent ?? 0}</div>
          <div className="text-[11px] text-gray-400">Kirim ke Ruangan</div>
        </div>
        <div>
          <div className="text-lg font-bold text-amber-500 tabular-nums">{r.total_to_laundry ?? 0}</div>
          <div className="text-[11px] text-gray-400">Kembali ke Laundry</div>
        </div>
        <div>
          <div className={`text-lg font-bold tabular-nums ${saldoCls}`}>{saldoTxt}</div>
          <div className="text-[11px] text-gray-400">Saldo</div>
        </div>
        <div>
          <div className="text-lg font-bold text-emerald-600 tabular-nums">{r.dg_now ?? 0}</div>
          <div className="text-[11px] text-gray-400">Sedang Dipakai</div>
        </div>
      </div>

      <button
        onClick={() => setOpen((o) => !o)}
        className="self-end inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:bg-emerald-50 rounded-lg px-2 py-1.5 transition-colors"
      >
        <svg
          className={`w-3 h-3 transition-transform ${open ? '' : '-rotate-90'}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" />
        </svg>
        {open ? 'Tutup Rincian' : 'Rincian per Tanggal'}
      </button>

      {open && (
        <div className="mt-2 border-t border-gray-100 pt-2">
          {r.start_balance !== 0 && (
            <div className="flex items-center justify-between py-2 border-b border-gray-50">
              <span className="text-xs font-semibold text-gray-600">Saldo awal periode</span>
              <span className="text-xs font-bold text-emerald-600 tabular-nums">{sign(r.start_balance)}</span>
            </div>
          )}
          {(r.rows ?? []).map((rw, i) => {
            const cls = rw.balance < 0 ? 'text-red-500' : 'text-emerald-600'
            return (
              <div key={rw.date + i} className="flex flex-wrap items-center justify-between gap-1 py-2 border-b border-gray-50">
                <span className="text-xs font-medium text-gray-700">{dateDMY(rw.date)}</span>
                <span className="text-xs text-gray-600 tabular-nums">
                  kirim <b className="text-sky-600">{rw.sent}</b> · kembali <b className="text-amber-500">{rw.to_laundry}</b> · saldo{' '}
                  <b className={cls}>{sign(rw.balance)}</b>
                </span>
              </div>
            )
          })}
          {(r.rows ?? []).length === 0 && <p className="text-xs text-gray-400 text-center py-2">Tidak ada data.</p>}
        </div>
      )}
    </div>
  )
}

export default function KartuKendaliView() {
  const statusLabel = useStatusLabel()
  const lkLabel = statusLabel('LK', 'Laundry Kotor')
  const [from, setFrom] = useState(yesterdayISO)
  const [to, setTo] = useState(todayISO)
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const [exporting, setExporting] = useState(false)

  const load = useCallback(async () => {
    setError(false)
    setLoading(true)
    try {
      const res = await getReportRoomLaundryRecap({ from, to, rk_from: from, rk_to: to })
      if (res.ok) setData(res.data)
      else setError(true)
    } catch {
      setError(true)
    } finally {
      setLoading(false)
    }
  }, [from, to])

  useEffect(() => {
    void load()
  }, [load])

  const doExcel = async () => {
    if (exporting) return
    setExporting(true)
    const out = await exportReportExcel('room-laundry-recap', { from, to, rk_from: from, rk_to: to })
    setExporting(false)
    if (out.ok) toast.success('Laporan Excel tersimpan')
    else if (!out.canceled) toast.error(out.message || 'Gagal mengekspor')
  }

  const rooms: RekonRoom[] = data?.rekon ?? []
  const hint = data ? `Periode: ${dateDMY(data.rekon_from)} s/d ${dateDMY(data.rekon_to)}` : ''

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 bg-white rounded-xl border border-gray-100 p-4">
        <div>
          <label className="label">Dari</label>
          <input type="date" className="input w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div>
          <label className="label">Sampai</label>
          <input type="date" className="input w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        <button onClick={() => void load()} className="btn-primary">
          Tampilkan
        </button>
        <button
          onClick={() => void doExcel()}
          disabled={exporting}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-emerald-600 border border-transparent rounded-lg hover:bg-emerald-50 transition-colors disabled:opacity-50 ml-auto"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />
          </svg>
          {exporting ? 'Menyimpan...' : 'Unduh Excel'}
        </button>
      </div>

      {hint && <p className="text-xs text-gray-500">{hint}</p>}

      <div className="flex items-start gap-2 bg-emerald-50/60 border border-emerald-100 rounded-xl px-4 py-3 text-xs text-gray-600">
        <span className="text-emerald-600 font-semibold">Cara pakai:</span>
        <span>
          Tiap kartu = satu ruangan. <b className="text-sky-600">Kirim</b> = linen yang dikirim ke ruangan,{' '}
          <b className="text-amber-500">Kembali</b> = linen yang sudah turun ke {lkLabel}. <b>Saldo</b> = selisihnya (kirim - kembali).
          Badge <b className="text-emerald-700">Sesuai</b> artinya semua aman; badge <b className="text-red-500">Beda</b> artinya ada linen yang belum
          turun ke {lkLabel} (atau catatan kurang). Klik Rincian untuk melihat detail per tanggal.
        </span>
      </div>

      {loading && !data ? (
        <div className="flex justify-center py-16">
          <Spinner size={28} />
        </div>
      ) : error ? (
        <EmptyState title="Gagal memuat data" />
      ) : data ? (
        rooms.length ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4">
            {rooms.map((r) => (
              <RoomCard key={r.room_id} r={r} />
            ))}
          </div>
        ) : (
          <EmptyState title="Tidak ada data pada rentang terpilih" subtitle="Coba ubah rentang tanggal." />
        )
      ) : null}
    </div>
  )
}
