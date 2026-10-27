import { useState, useEffect, useRef, useCallback, useMemo, ReactNode } from 'react'
import { TagEvent } from '../../types/ipc'
import type { TagRow } from '../../types'
import RfidReaderService from '../../services/rfid'
import { checkTags } from '../../services/rfidData'
import { Spinner } from '../ui/badges'
import { toast } from '../ui/toast'
import { useScanDraft } from '../../store/scanDraft'

export type ScanMode = 'EPC' | 'TID' | 'FastID' | 'Mix'

export type { TagRow } from '../../types'

const SCAN_MODES: ScanMode[] = ['EPC', 'TID', 'FastID', 'Mix']

interface ScannerPanelProps {
  onTagsChange?: (tags: TagRow[]) => void
  onSelectionChange?: (selectedRows: TagRow[]) => void
  actionButtons?: (selectedRows: TagRow[], allRows: TagRow[]) => ReactNode
  filters?: ReactNode
  initialRows?: TagRow[]
  refreshKey?: number
}

export default function ScannerPanel({
  onTagsChange,
  onSelectionChange,
  actionButtons,
  filters,
  initialRows,
  refreshKey,
}: ScannerPanelProps) {
  const [mode, setMode] = useState<ScanMode>('EPC')
  const [scanning, setScanning] = useState(false)
  const [connected, setConnected] = useState(false)
  const [filter, setFilter] = useState<'all' | 'registered' | 'unregistered'>('all')
  const [roomFilter, setRoomFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [manualEpc, setManualEpc] = useState('')
  const [checking, setChecking] = useState(false)
  const [readerBusy, setReaderBusy] = useState(false)

  const rows = useScanDraft((s) => s.rows)
  const selectedEpc = useScanDraft((s) => s.selectedEpc)
  const addScannedTags = useScanDraft((s) => s.addScannedTags)
  const seedRows = useScanDraft((s) => s.seedRows)
  const applyCheckResult = useScanDraft((s) => s.applyCheckResult)
  const toggleSelected = useScanDraft((s) => s.toggleSelected)
  const setSelectedEpc = useScanDraft((s) => s.setSelectedEpc)
  const removeTags = useScanDraft((s) => s.removeTags)
  const resetScan = useScanDraft((s) => s.resetScan)
  const incrementScanCount = useScanDraft((s) => s.incrementScanCount)
  const getUncompletedTags = useScanDraft((s) => s.getUncompletedTags)
  const allTagsCompleted = useScanDraft((s) => s.allTagsCompleted)

  const selected = useMemo(() => new Set(selectedEpc), [selectedEpc])
  const counter = rows.length

  const checkTimerRef = useRef<any>(null)
  const pendingRef = useRef<string[]>([])
  const rowsRef = useRef<TagRow[]>(rows)
  rowsRef.current = rows
  const seededRef = useRef<string[]>([])
  // Status bunyi reader yang kita matikan sendiri saat semua tag sudah 2x.
  const beepMutedRef = useRef(false)
  const beepMuteConfirmedRef = useRef(false)
  const lastBeepMuteAttemptRef = useRef(0)

  const ensureBeepOn = useCallback(() => {
    if (!beepMutedRef.current) return
    beepMutedRef.current = false
    beepMuteConfirmedRef.current = false
    lastBeepMuteAttemptRef.current = 0
    RfidReaderService.setBeep(true).catch(() => undefined)
  }, [])

  const muteBeepIfNeeded = useCallback(() => {
    const now = Date.now()
    if (beepMutedRef.current && beepMuteConfirmedRef.current) return
    if (beepMutedRef.current && now - lastBeepMuteAttemptRef.current < 2000) return
    beepMutedRef.current = true
    lastBeepMuteAttemptRef.current = now
    RfidReaderService.setBeep(false)
      .then((res) => {
        beepMuteConfirmedRef.current = !!res?.ok
      })
      .catch(() => undefined)
  }, [])

  // Kembalikan bunyi reader saat komponen ditinggalkan supaya sesi berikutnya
  // tidak ikut senyap.
  useEffect(() => {
    return () => {
      if (beepMutedRef.current) RfidReaderService.setBeep(true).catch(() => undefined)
    }
  }, [])

  // Seed rows from database when initialRows provided (e.g. Laundry pages).
  // Data pre-loaded agar halaman tidak kosong; dibersihkan saat unmount.
  useEffect(() => {
    const initial = initialRows || []
    const desired = new Set(initial.map((r) => r.epc.toUpperCase()))
    const known = new Set(rowsRef.current.map((r) => r.epc.toUpperCase()))
    const toAdd = initial.filter((r) => r.epc && !known.has(r.epc.toUpperCase()))
    const toRemove = seededRef.current.filter((e) => !desired.has(e))
    const freshSeeds = toAdd.map((r) => r.epc.toUpperCase())
    seededRef.current = Array.from(new Set([...seededRef.current.filter((e) => desired.has(e)), ...freshSeeds]))
    if (toRemove.length > 0) {
      pendingRef.current = pendingRef.current.filter((e) => !toRemove.includes(e))
      removeTags(toRemove)
    }
    if (toAdd.length > 0) {
      seedRows(toAdd)
      pendingRef.current = pendingRef.current.filter((e) => !seededRef.current.includes(e))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRows])

  // Bersihkan row hasil pre-load saat halaman ditinggalkan
  useEffect(() => {
    return () => {
      if (seededRef.current.length > 0) {
        removeTags(seededRef.current)
        seededRef.current = []
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Wire reader events
  useEffect(() => {
    const offTag = RfidReaderService.onTag((tag: TagEvent) => {
      const epc = tag.epc
      if (!epc) return

      const existingRow = rowsRef.current.find((r) => r.epc.toUpperCase() === epc.toUpperCase())
      if (existingRow) {
        const currentCount = existingRow.scanCount || 0
        // Tag yang sudah ter-scan 2x diabaikan: tidak menambah hitungan dan
        // tidak memicu bunyi lagi. Scan tetap berjalan untuk tag lain.
        if (currentCount >= 2) return

        // Ada tag yang belum selesai -> pastikan bunyi reader kembali aktif.
        ensureBeepOn()

        incrementScanCount(epc)
        rowsRef.current = rowsRef.current.map((r) =>
          r.epc.toUpperCase() === epc.toUpperCase() ? { ...r, scanCount: currentCount + 1 } : r
        )

        // Semua tag yang dikenal sudah 2x -> matikan bunyi reader, TETAPI
        // jangan hentikan scan. Tombol tetap "Hentikan" sampai operator
        // menekannya sendiri.
        if (allTagsCompleted()) muteBeepIfNeeded()
        return
      }

      // Tag baru: bunyi harus aktif lagi (kalau sebelumnya kita matikan).
      ensureBeepOn()
      pendingRef.current.push(epc)
      addScannedTags([
        {
          epc,
          antenna: tag.antenna,
          rssi: tag.rssi,
          registered: undefined,
          scanCount: 1,
        },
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addScannedTags, incrementScanCount, allTagsCompleted])

  const checkNow = useCallback(async () => {
    if (pendingRef.current.length === 0) return
    setChecking(true)
    const batch = [...pendingRef.current]
    pendingRef.current = []
    try {
      const res = await checkTags(batch)
      if (res.ok && res.data) {
        const patches: Record<string, Partial<TagRow>> = {}
        for (const r of res.data.registered || []) {
          patches[r.tag_id.toUpperCase()] = {
            registered: true,
            item_name: r.item_name,
            part: r.part,
            size: r.size,
            number: r.number,
            status_code: r.statusItem_id,
            room_name: r.room_name,
            washing: r.washing,
          }
        }
        const unreg = batch.filter((e) => !patches[e.toUpperCase()])
        applyCheckResult(patches, unreg)
      } else {
        applyCheckResult({}, batch)
      }
    } finally {
      setChecking(false)
    }
  }, [applyCheckResult])

  useEffect(() => {
    checkTimerRef.current = setInterval(() => checkNow(), 1200)
    return () => clearInterval(checkTimerRef.current)
  }, [checkNow])

  // Re-check semua tag yang sudah tampil saat diminta refresh (mis. setelah
  // aksi sukses seperti masuk laundry) agar status/ruangan/cucian ter-update.
  useEffect(() => {
    if (refreshKey === undefined || refreshKey === 0) return
    const all = rowsRef.current.map((r) => r.epc)
    if (all.length === 0) return
    pendingRef.current = pendingRef.current.concat(all)
    setSelectedEpc([])
    checkNow()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey])

  // Re-check any draft tags that never got a registered status (e.g. navigated
  // away before the previous check finished).
  useEffect(() => {
    const unresolved = rowsRef.current
      .filter((r) => r.registered === undefined)
      .map((r) => r.epc)
    if (unresolved.length > 0) {
      pendingRef.current = pendingRef.current.concat(unresolved)
      checkNow()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Notify parent on rows change
  useEffect(() => {
    onTagsChange?.(rows)
  }, [rows, onTagsChange])

  // Notify parent on selection change
  useEffect(() => {
    onSelectionChange?.(rows.filter((r) => selected.has(r.epc)))
  }, [rows, selectedEpc, selected, onSelectionChange])

  const startScan = async () => {
    resetScan()
    pendingRef.current = []
    rowsRef.current = []
    beepMutedRef.current = false
    beepMuteConfirmedRef.current = false
    lastBeepMuteAttemptRef.current = 0
    setScanning(true)
    const res = await RfidReaderService.startScan()
    if (!res.ok) {
      toast.warning(res.message || 'Mode simulasi aktif (reader belum terhubung)')
    }
  }

  const stopScan = async () => {
    setScanning(false)
    // Operator yang mematikan scan: kembalikan bunyi reader untuk sesi
    // berikutnya, lalu hentikan pembacaan.
    ensureBeepOn()
    await RfidReaderService.stopScan()
    await checkNow()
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
      if (rowsRef.current.some((r) => r.epc.toUpperCase() === epc)) {
        skipped++
        continue
      }
      pendingRef.current.push(epc)
      addedEpcs.push(epc)
      added++
    }
    if (addedEpcs.length > 0) {
      addScannedTags(addedEpcs.map((epc) => ({ epc, registered: undefined })))
    }
    setManualEpc('')
    if (added === 0) toast.info('Semua EPC sudah ter-scan atau tidak valid')
    else if (skipped > 0) toast.info(`${added} tag ditambahkan, ${skipped} dilewati (duplikat/tidak valid)`)
  }

  const clearAll = () => {
    const targets = [...selected]
    if (targets.length === 0) return toast.info('Tidak ada tag terpilih')

    pendingRef.current = pendingRef.current.filter((epc) => !targets.includes(epc))
    removeTags(targets)
  }

  const toggleSelect = (epc: string) => {
    toggleSelected(epc)
  }

  const toggleAll = () => {
    const visible = visibleRows
    if (visible.length > 0 && visible.every((r) => selected.has(r.epc))) {
      setSelectedEpc([...selected].filter((e) => !visible.some((r) => r.epc === e)))
    } else {
      setSelectedEpc([...selected, ...visible.map((r) => r.epc)])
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
  }).filter((r) => {
    const term = search.trim().toLowerCase()
    if (!term) return true
    const haystack = [r.item_name, r.part, r.size, r.number, r.status_readable, r.room_name, r.epc]
      .filter((v): v is string => !!v)
      .join(' ')
      .toLowerCase()
    return haystack.includes(term)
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
  const completedCount = rows.filter((r) => (r.scanCount || 0) >= 2).length
  const allCompleted = rows.length > 0 && completedCount === rows.length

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

          {scanning && allCompleted && (
            <span className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1">
              Semua tag selesai — bunyi reader mati. Tekan Hentikan untuk berhenti.
            </span>
          )}

          <div className="ml-auto flex items-center gap-3">
            {unregisteredCount > 0 && (
              <span className="text-xs text-red-500 font-medium tabular-nums">
                {unregisteredCount} belum terdaftar
              </span>
            )}
            {rows.length > 0 && (
              <div className="flex items-baseline gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 leading-none">
                  Selesai
                </span>
                <span className="text-4xl font-bold leading-none text-emerald-700 tabular-nums tracking-tight">
                  {completedCount}
                </span>
                <span className="text-xs font-semibold text-emerald-700 leading-none">/ {counter} tag</span>
              </div>
            )}
            <div className="flex items-baseline gap-1.5 px-3 py-1.5 rounded-lg bg-primary/10 border border-primary/20">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-primary/80 leading-none">
                Total
              </span>
              <span className="text-4xl font-bold leading-none text-primary tabular-nums tracking-tight">
                {counter}
              </span>
              <span className="text-xs font-semibold text-primary/80 leading-none">tag</span>
            </div>
          </div>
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

        <div className="relative">
          <span className="absolute inset-y-0 left-3 flex items-center text-gray-400 pointer-events-none">
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
            </svg>
          </span>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama barang / RFID..."
            className="input !py-1.5 !pl-8 !text-xs w-52"
          />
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
                <th className="table-header text-center">Scan</th>
                <th className="table-header text-right">RSSI</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-14 text-center text-sm text-gray-400">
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
                  const scanCount = row.scanCount || 0
                  const scanComplete = scanCount >= 2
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
                      <td className="table-cell text-center tabular-nums">
                        <span className={scanComplete ? 'text-emerald-600 font-bold' : 'text-gray-500'}>
                          {scanCount} / 2
                        </span>
                      </td>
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
              <span className="font-medium text-emerald-700">{completedCount}</span> selesai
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