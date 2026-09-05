import { useState, useEffect, useRef, useCallback, ReactNode } from 'react'
import { TagEvent } from '../../types/ipc'
import { ScannedTag } from '../../types'
import RfidReaderService from '../../services/rfid'
import { checkTags } from '../../services/rfidData'
import { Spinner } from '../ui/badges'
import { toast } from '../ui/toast'

export type ScanMode = 'EPC' | 'TID' | 'FastID' | 'Mix'

export interface TagRow {
  epc: string
  number?: string
  item_name?: string
  part?: string
  size?: string
  room_name?: string
  status?: string
  status_code?: string
  status_readable?: string
  washing?: number
  antenna?: number
  rssi?: number
  registered?: boolean
}

const SCAN_MODES: ScanMode[] = ['EPC', 'TID', 'FastID', 'Mix']

interface ScannerPanelProps {
  onTagsChange?: (tags: TagRow[]) => void
  actionButtons?: (selectedRows: TagRow[], allRows: TagRow[]) => ReactNode
  filters?: ReactNode
}

export default function ScannerPanel({ onTagsChange, actionButtons, filters }: ScannerPanelProps) {
  const [mode, setMode] = useState<ScanMode>('EPC')
  const [scanning, setScanning] = useState(false)
  const [connected, setConnected] = useState(false)
  const [rows, setRows] = useState<TagRow[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [counter, setCounter] = useState(0)
  const [filter, setFilter] = useState<'all' | 'registered' | 'unregistered'>('all')
  const [roomFilter, setRoomFilter] = useState('all')
  const [manualEpc, setManualEpc] = useState('')
  const [checking, setChecking] = useState(false)
  const [readerBusy, setReaderBusy] = useState(false)

  const epcSetRef = useRef<Set<string>>(new Set())
  const checkTimerRef = useRef<any>(null)
  const pendingRef = useRef<string[]>([])

  // Wire reader events
  useEffect(() => {
    const offTag = RfidReaderService.onTag((tag: TagEvent) => {
      const epc = tag.epc
      if (!epc || epcSetRef.current.has(epc)) return
      epcSetRef.current.add(epc)
      pendingRef.current.push(epc)
      setCounter(epcSetRef.current.size)
      setSelected((prev) => new Set(prev).add(epc))
      setRows((prev) => [
        {
          epc,
          antenna: tag.antenna,
          rssi: tag.rssi,
          registered: undefined,
        },
        ...prev,
      ])
    })
    const offConn = RfidReaderService.onConnection((info: any) => {
      if (info.connected !== undefined) setConnected(info.connected)
      if (info.scanning !== undefined) setScanning(info.scanning)
    })
    return () => {
      offTag()
      offConn()
    }
  }, [])

  const checkNow = useCallback(async () => {
    if (pendingRef.current.length === 0) return
    setChecking(true)
    const batch = [...pendingRef.current]
    pendingRef.current = []
    const batchSet = new Set(batch.map((e) => e.toUpperCase()))
    try {
      const res = await checkTags(batch)
      if (res.ok && res.data) {
        const regMap = new Map((res.data.registered || []).map((r) => [r.tag_id.toUpperCase(), r]))
        setRows((prev) =>
          prev.map((row) => {
            // Hanya proses EPC yang ada di batch ini; jangan timpa status EPC lain
            if (!batchSet.has(row.epc.toUpperCase())) return row
            const reg = regMap.get(row.epc.toUpperCase())
            if (reg) {
              return {
                ...row,
                registered: true,
                item_name: reg.item_name,
                part: reg.part,
                size: reg.size,
                number: reg.number,
                status_code: reg.statusItem_id,
                room_name: reg.room_name,
                washing: reg.washing,
              }
            }
            return { ...row, registered: false }
          }),
        )
      } else {
        setRows((prev) =>
          prev.map((row) =>
            batchSet.has(row.epc.toUpperCase())
              ? { ...row, registered: false }
              : row,
          ),
        )
      }
    } finally {
      setChecking(false)
    }
  }, [])

  useEffect(() => {
    checkTimerRef.current = setInterval(() => checkNow(), 1200)
    return () => clearInterval(checkTimerRef.current)
  }, [checkNow])

  // Notify parent on rows change
  useEffect(() => {
    onTagsChange?.(rows)
  }, [rows])

  const startScan = async () => {
    setScanning(true)
    const res = await RfidReaderService.startScan()
    if (!res.ok) {
      toast.warning(res.message || 'Mode simulasi aktif (reader belum terhubung)')
    }
  }

  const stopScan = async () => {
    setScanning(false)
    await checkNow()
    await RfidReaderService.stopScan()
  }

  const addManual = () => {
    const candidates = manualEpc
      .toUpperCase()
      .split(/[\s,;\n\r]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0)
    if (candidates.length === 0) return toast.warning('Input EPC tidak boleh kosong')

    let skipped = 0,
      added = 0
    const addedEpcs: string[] = []
    for (const epc of candidates) {
      if (epc.length < 4) {
        skipped++
        continue
      }
      if (epcSetRef.current.has(epc)) {
        skipped++
        continue
      }
      epcSetRef.current.add(epc)
      pendingRef.current.push(epc)
      addedEpcs.push(epc)
      added++
    }
    if (addedEpcs.length > 0) {
      setCounter(epcSetRef.current.size)
      setSelected((prev) => {
        const next = new Set(prev)
        addedEpcs.forEach((e) => next.add(e))
        return next
      })
      setRows((prev) => [...addedEpcs.map((epc) => ({ epc, registered: undefined })), ...prev])
    }
    setManualEpc('')
    if (added === 0) toast.info('Semua EPC sudah ter-scan atau tidak valid')
    else if (skipped > 0) toast.info(`${added} tag ditambahkan, ${skipped} dilewati (duplikat/tidak valid)`)
  }

  const clearAll = () => {
    const targets = [...selected]
    if (targets.length === 0) return toast.info('Tidak ada tag terpilih')

    targets.forEach((epc) => epcSetRef.current.delete(epc))
    pendingRef.current = pendingRef.current.filter((epc) => !targets.includes(epc))
    setRows((prev) => prev.filter((r) => !targets.includes(r.epc)))
    setSelected(new Set())
    setCounter(epcSetRef.current.size)
  }

  const toggleSelect = (epc: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(epc)) next.delete(epc)
      else next.add(epc)
      return next
    })
  }

  const toggleAll = () => {
    const visible = visibleRows
    if (visible.length > 0 && visible.every((r) => selected.has(r.epc))) {
      setSelected(new Set([...selected].filter((e) => !visible.some((r) => r.epc === e))))
    } else {
      setSelected(new Set([...selected, ...visible.map((r) => r.epc)]))
    }
  }

  const visibleRows = rows.filter((r) => {
    if (filter === 'registered') return r.registered === true
    if (filter === 'unregistered') return r.registered === false
    return true
  }).filter((r) => {
    if (roomFilter === 'all') return true
    if (roomFilter === 'ungrouped') return !r.room_name
    return r.room_name === roomFilter
  })

  // Daftar ruangan dari tag yang tampil (pakai room_name hasil checkTags)
  const roomNames = Array.from(
    new Set(
      rows
        .map((r) => r.room_name)
        .filter((n): n is string => !!n)
        .sort(),
    ),
  )

  const selectedRows = rows.filter((r) => selected.has(r.epc))
  const unregisteredCount = rows.filter((r) => r.registered === false).length

  return (
    <div className="space-y-4">
      {/* Scan controls */}
      <div className="card p-4">
        <div className="flex flex-wrap items-center gap-3">
          {/* Mode */}
          <div className="flex items-center gap-1 bg-gray-50 rounded-lg p-1">
            {SCAN_MODES.map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                  mode === m ? 'bg-white shadow-sm text-primary' : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <div className="w-px h-8 bg-gray-200" />

          {/* Scan / Stop */}
          {scanning ? (
            <button onClick={stopScan} className="btn-danger !px-5">
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                <rect x="6" y="6" width="12" height="12" rx="2" />
              </svg>
              Hentikan
            </button>
          ) : (
            <button onClick={startScan} className="btn-primary !px-5">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-4v5m0 0l-2-2m2 2l2-2" />
              </svg>
              Mulai Scan
            </button>
          )}

          {checking && <Spinner size={16} />}

          <span className={`text-xs font-medium ${scanning ? 'text-red-500' : connected ? 'text-emerald-600' : 'text-gray-400'}`}>
            <span className="relative inline-block w-2 h-2 rounded-full bg-current mr-1.5" />
            {scanning ? 'Meng-scan...' : connected ? 'Reader terhubung' : 'Simulasi'}
          </span>

          <span className="text-xs text-gray-500 ml-auto tabular-nums">
            <span className="font-semibold text-gray-800">{counter}</span> tag ter-scan
            {unregisteredCount > 0 && (
              <span className="text-red-500 font-medium"> · {unregisteredCount} belum terdaftar</span>
            )}
          </span>
        </div>

        {/* Manual EPC entry */}
        <div className="flex items-center gap-2 mt-3">
          <input
            value={manualEpc}
            onChange={(e) => setManualEpc(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addManual()}
            placeholder="Input EPC manual (hex)... bisa banyak, pisah spasi/koma/Enter"
            className="input flex-1 !py-2 font-mono text-xs uppercase"
          />
          <button onClick={addManual} className="btn-secondary !py-2 text-xs shrink-0">
            Tambah
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 card p-3">
        <div className="flex items-center gap-1 bg-gray-50 rounded-lg p-1">
          {(['all', 'registered', 'unregistered'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-medium capitalize transition-all ${
                filter === f ? 'bg-white shadow-sm text-primary' : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              {f === 'all' ? 'Semua' : f === 'registered' ? 'Terdaftar' : 'Belum Terdaftar'}
            </button>
          ))}
        </div>

        <button onClick={clearAll} className="ml-auto text-xs text-gray-400 hover:text-red-500 transition-colors font-medium">
          × Bersihkan ({selected.size})
        </button>

        <select
          value={roomFilter}
          onChange={(e) => setRoomFilter(e.target.value)}
          className="input !py-1.5 !pl-2.5 !pr-7 !text-xs w-auto"
          title="Filter ruangan"
        >
          <option value="all">Semua Ruangan</option>
          <option value="ungrouped">Belum terdaftar / tanpa ruangan</option>
          {roomNames.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>

        {filters}
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto max-h-[480px] overflow-y-auto">
<table className="w-full min-w-[760px]">
            <thead className="sticky top-0 z-10">
              <tr className="bg-gray-50 border-b border-gray-200">
                <th className="table-header w-10 pr-2">
                  <input
                    type="checkbox"
                    checked={visibleRows.length > 0 && visibleRows.every((r) => selected.has(r.epc))}
                    onChange={toggleAll}
                    className="accent-emerald-600"
                  />
                </th>
                <th className="table-header">No</th>
                <th className="table-header">TAG ID</th>
                <th className="table-header">Nama Barang</th>
                <th className="table-header">Ruangan Saat Ini</th>
                <th className="table-header text-center">Jml Cuci</th>
                <th className="table-header text-center">Ant</th>
                <th className="table-header text-right">RSSI</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-14 text-center text-sm text-gray-400">
                    Belum ada tag. Mulai scan atau input EPC manual.
                  </td>
                </tr>
              ) : (
                visibleRows.map((row, i) => {
                  const itemLabel =
                    [row.item_name, row.part, row.size].filter(Boolean).join(' ') ||
                    (row.registered === true ? 'Barang terdaftar' : 'Belum terdaftar')
                  const roomLabel = row.room_name || (row.registered === false ? 'Belum terdaftar' : '-')
                  const antennaLabel = row.antenna ? `Ant ${row.antenna}` : '-'
                  return (
                    <tr
                      key={row.epc}
                      className={`border-b border-gray-50 transition-colors ${
                        selected.has(row.epc) ? 'bg-emerald-50/70' : row.registered === false ? 'bg-red-50/40' : ''
                      } hover:bg-gray-50 ${
                        row.registered === false ? 'text-gray-400' : row.registered === true ? 'text-gray-700' : ''
                      }`}
                    >
                      <td className="table-cell pr-2">
                        <input
                          type="checkbox"
                          checked={selected.has(row.epc)}
                          onChange={() => toggleSelect(row.epc)}
                          className="accent-emerald-600"
                        />
                      </td>
                      <td className="table-cell">{i + 1}</td>
                      <td className="table-cell font-mono text-xs font-medium">
                        {row.registered === false && (
                          <span className="text-red-500 mr-1.5 font-sans font-semibold" title="Belum terdaftar">!</span>
                        )}
                        {row.epc.toLowerCase()}
                      </td>
                      <td className="table-cell">{itemLabel}</td>
                      <td className="table-cell">{roomLabel}</td>
                      <td className="table-cell text-center tabular-nums">{row.washing ?? 0}×</td>
                      <td className="table-cell text-center">{antennaLabel}</td>
                      <td className="table-cell text-right tabular-nums text-gray-500">{row.rssi ?? '-'}</td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-gray-100 bg-gray-50/50">
          <div className="flex items-center gap-4 text-xs text-gray-500">
            <span>
              <span className="font-medium text-gray-700">{rows.length}</span> total
            </span>
            <span>
              <span className="font-medium text-emerald-600">{rows.filter((r) => r.registered === true).length}</span> terdaftar
            </span>
            <span>
              <span className="font-medium text-red-500">{unregisteredCount}</span> belum
            </span>
            <span>
              <span className="font-medium text-gray-700">{selected.size}</span> dipilih
            </span>
          </div>
          {actionButtons && actionButtons(selectedRows, rows)}
        </div>
      </div>
    </div>
  )
}

export function useTagScan() {
  return {
    RfidReaderService,
    toast,
  }
}