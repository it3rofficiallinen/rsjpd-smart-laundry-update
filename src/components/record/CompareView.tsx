import { useState, useEffect, useCallback } from 'react'
import { getReportCompare, getCompareTimeline, getRooms, exportReportExcel } from '../../services/rfidData'
import { toast } from '../ui/toast'
import { Spinner, EmptyState, Modal } from '../ui/badges'
import { formatTanggalWaktuId } from '../../utils/format'

export type TagRow = {
  tag_id: string
  number?: string | null
  item_name?: string | null
  part?: string | null
  material?: string | null
  size?: string | null
  washing?: number
  date?: string
  time_at?: string | null
  returned_at?: string | null
  returned_time?: string | null
  current_status?: string | null
  current_room?: string | null
}

export type Group = {
  date: string
  sent_count: number
  returned_count: number
  still_count: number
  sent: TagRow[]
  returned: TagRow[]
  still: TagRow[]
}

export type NodeData = {
  room_id: number
  room_name: string
  node_type: string
  icon?: string
  cols: { sent: string; returned: string; still: string; short: [string, string, string] }
  current_count: number
  total_sent: number
  total_returned: number
  total_still: number
  groups: Group[]
}

export type TimelineEvent = {
  label: string
  created_at: string
  time_at?: string | null
  from?: string | null
  to?: string | null
  color?: string
}

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

function todayISO(): string {
  return new Date().toISOString().slice(0, 10)
}

function firstOfMonthISO(): string {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`
}

const COLORS: Record<string, string> = {
  success: '#198754',
  info: '#0dcaf0',
  warning: '#ffc107',
  primary: '#6f42c1',
  danger: '#dc3545',
}

const NODE_ICON: Record<string, string> = {
  room: '▣',
  lemari: '▤',
  laundry_kotor: '◑',
  sitanala: '↻',
  laundry_bersih: '◎',
}

function nodeColor(type: string): string {
  if (type === 'lemari') return COLORS.primary
  if (type === 'laundry_kotor' || type === 'laundry_bersih') return COLORS.info
  if (type === 'sitanala') return COLORS.warning
  return COLORS.success
}

function fmttime(s?: string | null): string {
  return s ? String(s).slice(0, 8) : ''
}

export function fmtCompareDate(d: string | null | undefined): string {
  if (!d) return '-'
  const [y, m, day] = String(d).slice(0, 10).split('-')
  if (!y || !m || !day) return String(d)
  return `${day}-${m}-${y}`
}

function itemLabel(t: TagRow): string {
  const s = [t.part, t.item_name, t.material, t.size].filter(Boolean)
  if (t.number) s.push(`No.${t.number}`)
  return s.join('-') || 'Item'
}

function duration(aDate?: string | null, aTime?: string | null, bDate?: string | null, bTime?: string | null): string {
  if (!aDate) return ''
  const a = new Date(`${aDate}T${aTime || '00:00:00'}`)
  const b = bDate ? new Date(`${bDate}T${bTime || '00:00:00'}`) : new Date()
  const ms = b.getTime() - a.getTime()
  if (Number.isNaN(ms) || ms < 0) return ''
  const days = Math.floor(ms / 86400000)
  const hours = Math.floor((ms % 86400000) / 3600000)
  let txt = ''
  if (days > 0) txt += `${days} hari `
  txt += `${hours} jam`
  return txt
}

function Icon({ path, className }: { path: string; className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d={path} />
    </svg>
  )
}

const ICONS = {
  filter: 'M3 4h18M6 12h12M10 20h4',
  reset: 'M1 4v6h6M3.51 15a9 9 0 1 0 2.13-9.36L1 10',
  printer: 'M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z',
  calendar: 'M3 4h18M5 2v4M19 2v4M3 8h18M4 20h16a1 1 0 0 0 1-1V8H3v11a1 1 0 0 0 1 1z',
  clock: 'M12 7v5l3 3M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
}

function SoftBadge({ bg, text, children }: { bg: string; text: string; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap ${bg} ${text}`}>
      {children}
    </span>
  )
}

function GroupHeaderBadges({ g, short }: { g: Group; short: [string, string, string] }) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <SoftBadge bg="bg-emerald-50" text="text-emerald-700">
        {short[0]} {g.sent_count}
      </SoftBadge>
      <SoftBadge bg="bg-sky-50" text="text-sky-700">
        {short[1]} {g.returned_count}
      </SoftBadge>
      {g.still_count > 0 ? (
        <SoftBadge bg="bg-amber-50" text="text-amber-700">
          {short[2]} {g.still_count}
        </SoftBadge>
      ) : (
        <SoftBadge bg="bg-gray-100" text="text-gray-600">
          Lengkap
        </SoftBadge>
      )}
    </span>
  )
}

function SubTableHead({ mode }: { mode: 'sent' | 'returned' | 'still' }) {
  return (
    <tr className="border-b border-gray-100 bg-gray-50/60">
      <th className="table-header w-8 text-gray-400">No</th>
      <th className="table-header">Tag</th>
      <th className="table-header">Item</th>
      <th className="table-header">Cuci</th>
      {mode === 'returned' && <th className="table-header">Kembali</th>}
      {mode === 'still' && <th className="table-header">Kondisi</th>}
      <th className="table-header w-10"></th>
    </tr>
  )
}

function SubTable({
  title,
  color,
  rows,
  mode,
  onTimeline,
}: {
  title: string
  color: string
  rows: TagRow[]
  mode: 'sent' | 'returned' | 'still'
  onTimeline: (tag: string) => void
}) {
  return (
    <div className="md:col-span-1">
      <small className={`text-xs font-semibold ${color}`}>
        {title} ({rows.length})
      </small>
      <div className="mt-1 overflow-y-auto" style={{ maxHeight: 220 }}>
        <table className="w-full compact-table">
          <thead>
            <SubTableHead mode={mode} />
          </thead>
          <tbody className="divide-y divide-gray-50">
            {rows.map((r, i) => (
              <tr key={r.tag_id + i}>
                <td className="table-cell text-gray-400 text-xs tabular-nums">{i + 1}</td>
                <td className="table-cell">
                  <code className="text-xs text-gray-700">{r.tag_id}</code>
                </td>
                <td className="table-cell text-xs font-medium text-gray-800">{itemLabel(r)}</td>
                <td className="table-cell text-xs text-gray-500 tabular-nums">{r.washing ?? 0}x</td>
                {mode === 'returned' && (
                  <td className="table-cell text-xs whitespace-nowrap">
                    <span className="text-gray-500 tabular-nums">
                      {fmtCompareDate(r.returned_at)}
                      {r.returned_time ? ` ${fmttime(r.returned_time)}` : ''}
                    </span>
                    <div className="text-[11px] text-emerald-600">{duration(r.date, r.time_at, r.returned_at, r.returned_time)} di node ini</div>
                  </td>
                )}
                {mode === 'still' && (
                  <td className="table-cell text-xs">
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-amber-50 text-amber-700">
                      {r.current_status || '-'}
                    </span>
                    {r.current_room && <span className="ml-1 text-gray-500">{r.current_room}</span>}
                    <div className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-red-50 text-red-500 mt-1">
                      {duration(r.date, r.time_at)} di sini
                    </div>
                  </td>
                )}
                <td className="table-cell text-center">
                  <button
                    onClick={() => onTimeline(r.tag_id)}
                    title="Lihat alur tag"
                    className="inline-flex items-center justify-center p-1.5 text-emerald-600 rounded-lg hover:bg-emerald-50 transition-colors"
                  >
                    <Icon path={ICONS.clock} className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={mode === 'sent' ? 5 : 6} className="table-cell text-center text-xs text-gray-400 py-4">
                  Tidak ada data
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function GroupBlock({
  g,
  cols,
  forceOpen,
  onTimeline,
}: {
  g: Group
  cols: NodeData['cols']
  forceOpen: boolean
  onTimeline: (tag: string) => void
}) {
  const [open, setOpen] = useState(false)
  const isOpen = forceOpen || open

  return (
    <div className="border border-gray-100 rounded-lg overflow-hidden mb-2">
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 cursor-pointer select-none hover:bg-gray-50"
        onClick={() => setOpen((o) => !o)}
      >
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-gray-700">
            <Icon path={ICONS.calendar} className="w-3.5 h-3.5 inline -mt-0.5 text-gray-400 mr-1" />
            {fmtCompareDate(g.date)}
          </span>
          <GroupHeaderBadges g={g} short={cols.short} />
        </span>
        <Icon path="M5 15l7-7 7 7" className={`w-3.5 h-3.5 text-gray-400 transition-transform ${isOpen ? '' : '-rotate-90'}`} />
      </div>
      {isOpen && (
        <div className="px-3 py-3 border-t border-gray-100" style={{ background: '#fcfcfc' }}>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <SubTable title={cols.sent} color="text-emerald-600" rows={g.sent} mode="sent" onTimeline={onTimeline} />
            <SubTable title={cols.returned} color="text-sky-600" rows={g.returned} mode="returned" onTimeline={onTimeline} />
            <SubTable title={cols.still} color="text-amber-600" rows={g.still} mode="still" onTimeline={onTimeline} />
          </div>
        </div>
      )}
    </div>
  )
}

function NodeCard({
  n,
  forceOpen,
  printRoom,
  onTimeline,
  onPrintRoom,
}: {
  n: NodeData
  forceOpen: boolean
  printRoom: number | null
  onTimeline: (tag: string) => void
  onPrintRoom: (roomId: number) => void
}) {
  const color = nodeColor(n.node_type)
  const typeLabel = ['lemari', 'laundry_kotor', 'sitanala', 'laundry_bersih'].includes(n.node_type)
    ? n.node_type.replace('_', ' ').toUpperCase()
    : 'DG'

  return (
    <div
      className={`card p-0 overflow-hidden border-gray-100 compare-node ${printRoom === n.room_id ? 'print-target' : ''}`}
      style={{ borderLeft: `4px solid ${color}` }}
    >
      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5">
        <span
          className="flex items-center justify-center w-7 h-7 rounded-lg text-sm font-bold"
          style={{ backgroundColor: `${color}1a`, color }}
        >
          {NODE_ICON[n.node_type] || '▣'}
        </span>
        <span className="text-sm font-semibold text-gray-800">{n.room_name}</span>
        <span className="text-[10px] font-semibold tracking-wider px-1.5 py-0.5 rounded bg-gray-100 text-gray-500">{typeLabel}</span>
        <span className="ml-auto flex flex-wrap items-center gap-1.5 text-xs">
          <SoftBadge bg="bg-emerald-50" text="text-emerald-700">
            {n.cols.short[0]} {n.total_sent}
          </SoftBadge>
          <SoftBadge bg="bg-sky-50" text="text-sky-700">
            {n.cols.short[1]} {n.total_returned}
          </SoftBadge>
          <SoftBadge bg="bg-amber-50" text="text-amber-700">
            {n.cols.short[2]} {n.total_still}
          </SoftBadge>
          <SoftBadge bg="bg-gray-100" text="text-gray-700">
            Saat ini {n.current_count}
          </SoftBadge>
          <button
            onClick={() => onPrintRoom(n.room_id)}
            title="Cetak node ini saja"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-emerald-600 border border-emerald-200 hover:bg-emerald-50 transition-colors print:hidden"
          >
            <Icon path={ICONS.printer} className="w-3 h-3" />
            Cetak Ruangan
          </button>
        </span>
      </div>
      <div className="px-4 pb-4">
        {n.groups.map((g) => (
          <GroupBlock key={g.date} g={g} cols={n.cols} forceOpen={forceOpen} onTimeline={onTimeline} />
        ))}
        {n.groups.length === 0 && (
          <p className="text-xs text-gray-400 text-center py-4">Tidak ada data grup pada rentang ini.</p>
        )}
      </div>
    </div>
  )
}

function TimelineContent({ title, tag, events }: { title: string; tag?: any; events: TimelineEvent[] }) {
  return (
    <div>
      {tag?.tag_id && (
        <div className="flex flex-wrap gap-2 mb-5">
          <SoftBadge bg="bg-emerald-50" text="text-emerald-700">
            {tag.status || '-'}
          </SoftBadge>
          <SoftBadge bg="bg-sky-50" text="text-sky-700">
            {tag.room || '-'}
          </SoftBadge>
          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-200 text-gray-700">
            Cuci {tag.washing ?? 0}x
          </span>
        </div>
      )}
      {events.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-6">Belum ada riwayat perpindahan untuk tag {title}.</p>
      ) : (
        <div style={{ paddingLeft: 24 }}>
          {events.map((e, i) => {
            const c = COLORS[e.color || ''] || COLORS.success
            return (
              <div key={i} className="relative mb-4">
                <span
                  className="absolute w-3 h-3 rounded-full border-2 border-white"
                  style={{ left: -24, top: 4, backgroundColor: c, boxShadow: `0 0 0 1px ${c}` }}
                />
                {i < events.length - 1 && <span className="absolute w-px bg-gray-200" style={{ left: -19, top: 18, bottom: -16 }} />}
                <div className="text-sm font-semibold text-gray-800">{e.label}</div>
                <div className="text-xs text-gray-500 tabular-nums">
                  {fmtCompareDate(e.created_at)}
                  {e.time_at ? ` ${fmttime(e.time_at)}` : ''}
                </div>
                {e.from || e.to ? (
                  <div className="text-xs text-gray-600">
                    {e.from || '-'} → {e.to || '-'}
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default function CompareView() {
  const [from, setFrom] = useState(firstOfMonthISO)
  const [to, setTo] = useState(todayISO)
  const [room, setRoom] = useState<number | ''>('')
  const [rooms, setRooms] = useState<any[]>([])
  const [data, setData] = useState<NodeData[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const [printAll, setPrintAll] = useState(false)
  const [printRoom, setPrintRoom] = useState<number | null>(null)
  const [printMeta, setPrintMeta] = useState('')
  const [exporting, setExporting] = useState(false)

  const [timelineOpen, setTimelineOpen] = useState(false)
  const [timeline, setTimeline] = useState<{ tag?: any; events: TimelineEvent[] } | null>(null)
  const [timelineTag, setTimelineTag] = useState('')

  useEffect(() => {
    getRooms().then((res) => {
      if (res.ok) setRooms(Array.isArray(res.data) ? res.data : [])
    })
  }, [])

  const load = useCallback(async () => {
    setError(false)
    setLoading(true)
    try {
      const res = await getReportCompare({ from, to, room_id: room === '' ? undefined : room })
      if (res.ok) setData(res.data?.data ?? [])
      else setError(true)
    } catch {
      setError(true)
    } finally {
      setLoading(false)
    }
  }, [from, to, room])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!printAll) return
    document.body.classList.toggle('print-single-room', printRoom != null)
    const restore = () => {
      setPrintAll(false)
      setPrintRoom(null)
      document.body.classList.remove('print-single-room')
    }
    window.addEventListener('afterprint', restore)
    return () => {
      window.removeEventListener('afterprint', restore)
      document.body.classList.remove('print-single-room')
    }
  }, [printAll, printRoom])

  const triggerPrint = (roomId?: number) => {
    const roomN = roomId ?? null
    const roomLabel = roomN != null ? rooms.find((r) => r.id_room === roomN)?.room : undefined
    let meta = `Periode: ${from} s.d. ${to}`
    meta += roomLabel ? ` · Ruangan: ${roomLabel}` : ' · Semua Ruangan'
    meta += ` · Dicetak ${formatTanggalWaktuId()}`
    if (roomN != null && (room === '' || room !== roomN)) meta += ` · Node: ${roomLabel || roomN}`
    setPrintMeta(meta)
    setPrintRoom(roomN)
    setPrintAll(true)
    setTimeout(() => window.print(), 60)
  }

  const openTimeline = async (tag: string) => {
    setTimelineTag(tag)
    setTimeline(null)
    setTimelineOpen(true)
    try {
      const res = await getCompareTimeline(tag)
      if (res.ok) setTimeline({ tag: res.data?.tag, events: res.data?.data ?? [] })
      else setTimeline({ tag: undefined, events: [] })
    } catch {
      setTimeline({ tag: undefined, events: [] })
    }
  }

  const reset = () => {
    setFrom(firstOfMonthISO())
    setTo(todayISO())
    setRoom('')
  }

  const doExcel = async () => {
    if (exporting) return
    setExporting(true)
    const out = await exportReportExcel('compare', { from, to, room_id: room === '' ? undefined : room })
    setExporting(false)
    if (out.ok) toast.success('Laporan Excel tersimpan')
    else if (!out.canceled) toast.error(out.message || 'Gagal mengekspor')
  }

  const nodes = data ?? []

  return (
    <>
      <div className="hidden print:block text-center mb-6">
        <h4 className="text-lg font-bold text-gray-800">Perbandingan Kirim vs Kembali</h4>
        <p className="text-xs text-gray-500 mt-1">{printMeta}</p>
        <div className="w-3/4 mx-auto my-3 border-t-2 border-emerald-700" />
      </div>

      <div className="print:hidden flex flex-wrap items-end gap-3 bg-white rounded-xl border border-gray-100 p-4">
        <div>
          <label className="label">Ruangan</label>
          <select
            className="input w-auto"
            style={{ width: 200 }}
            value={room}
            onChange={(e) => setRoom(e.target.value ? Number(e.target.value) : '')}
          >
            <option value="">Semua Ruangan</option>
            {rooms.map((r) => (
              <option key={r.id_room} value={r.id_room}>
                {r.room}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Dari</label>
          <input type="date" className="input w-auto" style={{ width: 155 }} value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div>
          <label className="label">Sampai</label>
          <input type="date" className="input w-auto" style={{ width: 155 }} value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        <button onClick={() => void load()} className="btn-primary inline-flex items-center gap-1.5">
          <Icon path={ICONS.filter} className="w-3.5 h-3.5" />
          Tampilkan
        </button>
        <button
          onClick={reset}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-red-600 border border-transparent rounded-lg hover:bg-red-50 transition-colors"
        >
          <Icon path={ICONS.reset} className="w-3.5 h-3.5" />
          Reset
        </button>
        <button
          onClick={() => void doExcel()}
          disabled={exporting}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-emerald-600 border border-transparent rounded-lg hover:bg-emerald-50 transition-colors disabled:opacity-50 ml-auto"
        >
          <Icon path={ICONS.download} className="w-3.5 h-3.5" />
          {exporting ? 'Menyimpan…' : 'Excel'}
        </button>
        <button
          onClick={() => triggerPrint()}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-emerald-600 border border-transparent rounded-lg hover:bg-emerald-50 transition-colors"
        >
          <Icon path={ICONS.printer} className="w-3.5 h-3.5" />
          Cetak PDF
        </button>
      </div>

      <div className="print:hidden mt-3 text-xs text-gray-500 flex items-center gap-1.5">
        <Icon
          path="M12 8a2 2 0 1 0 2 2 2 2 0 0 0-2-2zm0-4a6 6 0 0 0-6 6c0 5 6 11 6 11s6-6 6-11a6 6 0 0 0-6-6z"
          className="w-3.5 h-3.5 text-emerald-600"
        />
        Filter node: pada mode Semua Ruangan hanya node yang sedang digunakan atau punya data pada rentang yang ditampilkan.
      </div>

      {loading && !data ? (
        <div className="flex justify-center py-16">
          <Spinner size={28} />
        </div>
      ) : error ? (
        <EmptyState title="Gagal memuat data" />
      ) : data ? (
        nodes.length ? (
          <div className="space-y-4">
            {nodes.map((n) => (
              <NodeCard
                key={n.room_id}
                n={n}
                forceOpen={printAll}
                printRoom={printRoom}
                onTimeline={openTimeline}
                onPrintRoom={(rid) => triggerPrint(rid)}
              />
            ))}
          </div>
        ) : (
          <EmptyState title="Tidak ada data pada rentang terpilih" subtitle="Coba ubah rentang tanggal atau ruangan." />
        )
      ) : null}

      <Modal open={timelineOpen} onClose={() => setTimelineOpen(false)} title={`Alur Tag ${timelineTag}`} width="max-w-2xl">
        {timeline ? (
          <TimelineContent title={timelineTag} tag={timeline.tag} events={timeline.events} />
        ) : (
          <div className="flex justify-center py-10">
            <Spinner size={24} />
          </div>
        )}
      </Modal>
    </>
  )
}