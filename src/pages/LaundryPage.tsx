import { useMemo, useState, useEffect } from 'react'
import { useParams } from 'react-router-dom'
import ScannerPanel, { TagRow } from '../components/scanner/ScannerPanel'
import { toast } from '../components/ui/toast'
import {
  doLaundryIn,
  doLaundryInVendor,
  doLaundryOut,
  doVendorComplete,
  doStorageIn,
  doStorageOut,
  getRooms,
} from '../services/rfidData'
import { useAuth } from '../store/auth'
import { useLaundryVendorName, useStatusLabel, useWarehouseStatuses } from '../store/appConfig'
import { isExcludedRoom } from '../config/config'
import OfficerPinSelect, { VerifiedOfficer } from '../components/ui/OfficerPinSelect'
import { usePrintPrompt } from '../store/printPrompt'
import { printItemsFromRows, printDateLabel, printMeta, metaEntry } from '../services/printData'

const MODE_COLORS: Record<string, string> = {
  kotor: '#d35400',
  Vendor: '#c0392b',
  bersih: '#8e44ad',
  ruangan: '#2980b9',
  lemari: '#27ae60',
}

interface ModeMeta {
  label: string
  desc: string
  color: string
}

/**
 * Label mode dibuat dari master data supaya nama status & vendor bisa diubah
 * admin tanpa membangun ulang aplikasi.
 */
function buildModes(statusLabel: (code: string, fallback?: string) => string, vendor: string) {
  const lk = statusLabel('LK', 'Laundry Kotor')
  const sn = statusLabel('SN', 'Proses')
  const lb = statusLabel('LB', 'Laundry Bersih')

  return {
    kotor: {
      label: `Masuk ${lk}`,
      desc: `Scan item yang akan dikirim ke ${lk}`,
      color: MODE_COLORS.kotor,
    },
    Vendor: {
      label: `Kirim ke ${vendor}`,
      desc: `Scan item ${lk} untuk dikirim ke ${vendor} (${sn})`,
      color: MODE_COLORS.Vendor,
    },
    bersih: {
      label: `Masuk ${lb}`,
      desc: `Scan item yang selesai ${sn} untuk masuk ${lb}`,
      color: MODE_COLORS.bersih,
    },
    ruangan: {
      label: 'Kirim Ruangan',
      desc: 'Scan item untuk didistribusikan ke ruangan tujuan',
      color: MODE_COLORS.ruangan,
    },
    lemari: {
      label: 'Simpan Lemari',
      desc: 'Scan item yang akan disimpan ke Lemari Penyimpanan',
      color: MODE_COLORS.lemari,
    },
  } as Record<string, ModeMeta>
}

function todayISO(date?: Date): string {
  const d = date || new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export default function LaundryPage() {
  const { mode } = useParams()
  const [tags, setTags] = useState<TagRow[]>([])
  const [selectedTags, setSelectedTags] = useState<TagRow[]>([])
  const [busy, setBusy] = useState(false)
  const [roomId, setRoomId] = useState('')
  const [roomQuery, setRoomQuery] = useState('')
  const [roomOpen, setRoomOpen] = useState(false)
  const [officer, setOfficer] = useState<VerifiedOfficer | null>(null)
  const [date, setDate] = useState(todayISO())
  const [weight, setWeight] = useState('0')
  const [danger, setDanger] = useState('Infeksius')
  const [reason, setReason] = useState('')
  const [rooms, setRooms] = useState<{ id_room: number; room: string }[]>([])
  const [refreshKey, setRefreshKey] = useState(0)
  const { user } = useAuth()
  const requestPrint = usePrintPrompt((s) => s.request)
  const requestPrints = usePrintPrompt((s) => s.requestMany)
  const statusLabel = useStatusLabel()
  const laundryVendor = useLaundryVendorName()
  const warehouseStatuses = useWarehouseStatuses()
  const modes = buildModes(statusLabel, laundryVendor)
  const lkLabel = statusLabel('LK', 'Laundry Kotor')
  const snLabel = statusLabel('SN', 'Proses')
  const lbLabel = statusLabel('LB', 'Laundry Bersih')

  const meta = modes[mode || 'kotor'] || modes.kotor
  const needsForm = mode === 'kotor' || mode === 'ruangan' || mode === 'Vendor' || mode === 'bersih' || mode === 'lemari'

  // Reset form + muat ruangan tujuan utk mode ruangan
  useEffect(() => {
    setOfficer(null)
    setDate(todayISO())
    setWeight('0')
    setReason('')
    setRoomId('')
    if (mode === 'ruangan') {
      getRooms().then((res) => {
        if (res.ok) setRooms(Array.isArray(res.data) ? res.data : [])
      })
    }
  }, [mode, user])

  const validTags = useMemo(() => selectedTags.filter((t) => t.registered !== false), [selectedTags])
  const allGDorLB = useMemo(
    () =>
      validTags.length > 0 &&
      validTags.every((t) => !!t.status_code && (warehouseStatuses.includes(t.status_code) || t.status_code === 'LB')),
    [validTags, warehouseStatuses],
  )
  const roomSummary = useMemo(() => {
    const map: Record<string, number> = {}
    validTags.forEach((t) => {
      const key = t.room_name || 'Ruang Asal (Belum terisi)'
      map[key] = (map[key] || 0) + 1
    })
    return Object.entries(map).sort((a, b) => b[1] - a[1])
  }, [validTags])
  const roomCount = roomSummary.length
  const validCount = validTags.length

  const destinationRooms = rooms.filter((r) => !isExcludedRoom(r.room))
  const filteredDestinationRooms = roomQuery
    ? destinationRooms.filter((r) => r.room.toLowerCase().includes(roomQuery.trim().toLowerCase()))
    : destinationRooms

  // Form baru dianggap lengkap & tombol bisa diklik
  const formValid =
    mode === 'kotor'
      ? (Number(weight) || 0) > 0 && officer != null
      : mode === 'ruangan'
        ? roomId !== '' && officer != null
        : mode === 'Vendor'
          ? (Number(weight) || 0) > 0 && officer != null
          : mode === 'bersih' || mode === 'lemari'
            ? officer != null
            : true

  // Ringkasan ruang asal (status awal) untuk struk Masuk Laundry Kotor.
  const originText = roomSummary.length
    ? roomSummary.map(([room, n]) => `${room} (${n})`).join(', ')
    : ''

  // Dokumen struk alur laundry: menampilkan status awal dan tujuan agar
  // perpindahan ruangan -> Laundry Kotor -> Vendor tercatat jelas.
  const buildLaundryDoc = (title: string, note: string, origin: string, destination: string) => ({
    title,
    note,
    meta: printMeta([
      metaEntry('Tanggal', printDateLabel(date)),
      officer ? metaEntry('Petugas', officer.name) : null,
      metaEntry('Status Awal', origin),
      metaEntry('Tujuan', destination),
      metaEntry('Berat', `${Number(weight) || 0} kg`),
      metaEntry('Jenis', danger),
    ]),
    items: printItemsFromRows(validTags),
  })

  // Susun dokumen cetak dari tag yang baru dikirim. Dipanggil sebelum form
  // direset supaya tanggal/petugas/berat masih terbaca.
  const showPrintPrompt = (title: string, note?: string) => {
    if (mode === 'kotor') {
      requestPrint(buildLaundryDoc(title, note || `Dikirim ke ${lkLabel}`, originText, lkLabel))
      return
    }
    if (mode === 'Vendor') {
      // Status awal mengikuti ruangan barang saat ini (mis. Gudang -> Vendor),
      // bukan selalu Laundry Kotor.
      requestPrint(buildLaundryDoc(title, note || 'Dari status awal', originText, laundryVendor))
      return
    }

    const roomName = destinationRooms.find((r) => r.id_room === Number(roomId))?.room
    requestPrint({
      title,
      note,
      meta: printMeta([
        metaEntry('Tanggal', printDateLabel(date)),
        metaEntry('Mode', meta.label),
        officer ? metaEntry('Petugas', officer.name) : null,
        mode === 'ruangan' && roomName ? metaEntry('Ruangan Tujuan', roomName) : null,
        mode === 'bersih' ? metaEntry('Status Awal', snLabel) : null,
        mode === 'bersih' ? metaEntry('Tujuan', lbLabel) : null,
      ]),
      items: printItemsFromRows(validTags),
    })
  }

  const execute = async () => {
    const selected = validTags.map((t) => t.epc)
    if (selected.length === 0) return toast.warning('Tidak ada tag yang valid')
    if (!formValid) return toast.warning('Lengkapi form terlebih dahulu')
    setBusy(true)
    try {
      let res: any = null
      if (mode === 'kotor') {
        res = await doLaundryIn(selected, {
          weight: Number(weight) || 0,
          danger,
          officer: officer?.name || '',
          reason: reason || undefined,
          date: date || undefined,
        })
      } else if (mode === 'ruangan') {
        res = await doStorageOut(selected, {
          room_id: Number(roomId),
          officer: officer?.name || '',
          date: date || undefined,
        })
      } else if (mode === 'Vendor') {
        res = await doLaundryOut(selected, {
          weight: Number(weight) || 0,
          danger,
          officer: officer?.name || '',
          reason: reason || undefined,
          date: date || undefined,
        })
      } else if (mode === 'bersih') {
        res = await doVendorComplete(selected, officer?.name || '')
      } else if (mode === 'lemari') {
        res = await doStorageIn(selected, officer?.name || '')
      }
      if (res?.ok) {
        toast.success(res.data?.message || 'Berhasil')
        const titleMap: Record<string, { title: string; note: string }> = {
          kotor: { title: `Masuk ${lkLabel}`, note: `Dikirim ke ${lkLabel}` },
          ruangan: {
            title: 'Kirim Ruangan',
            note: `Ruangan tujuan: ${destinationRooms.find((r) => r.id_room === Number(roomId))?.room || '-'}`,
          },
          Vendor: { title: `Kirim ke ${laundryVendor}`, note: 'Dari status awal' },
          bersih: { title: `Masuk ${lbLabel}`, note: `Selesai ${snLabel}` },
          lemari: { title: 'Simpan Lemari', note: 'Disimpan ke Lemari Penyimpanan' },
        }
        const info = titleMap[mode || 'kotor'] || { title: meta.label, note: '' }
        showPrintPrompt(info.title, info.note)
        setWeight('0')
        setReason('')
        setRoomId('')
        setOfficer(null)
        setRefreshKey((k) => k + 1)
      } else {
        toast.error(res?.message || 'Gagal')
      }
    } finally {
      setBusy(false)
    }
  }

  const executeInVendor = async () => {
    const selected = validTags.map((t) => t.epc)
    if (selected.length === 0) return toast.warning('Tidak ada tag yang valid')
    if (!formValid) return toast.warning('Lengkapi form terlebih dahulu')
    setBusy(true)
    try {
      const res = await doLaundryInVendor(selected, {
        weight: Number(weight) || 0,
        danger,
        officer: officer?.name || '',
        reason: reason || undefined,
        date: date || undefined,
      })
      if (res?.ok) {
        toast.success(res.data?.message || 'Berhasil')
        // Aksi gabungan = dua perpindahan: status awal -> Laundry Kotor,
        // lalu Laundry Kotor -> Vendor. Cetak dua struk terpisah.
        requestPrints([
          buildLaundryDoc(`Masuk ${lkLabel}`, `Dari status awal ke ${lkLabel}`, originText, lkLabel),
          buildLaundryDoc(
            `Kirim ke ${laundryVendor}`,
            `Dari ${lkLabel} ke ${laundryVendor}`,
            lkLabel,
            laundryVendor,
          ),
        ])
        setWeight('0')
        setReason('')
        setRoomId('')
        setOfficer(null)
        setRefreshKey((k) => k + 1)
      } else {
        toast.error(res?.message || 'Gagal')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 tracking-tight">{meta.label}</h1>
          <p className="text-sm text-gray-500 mt-1">{meta.desc}</p>
        </div>
        <span
          className="text-[11px] font-semibold px-2.5 py-1 rounded-full text-white uppercase tracking-wide"
          style={{ backgroundColor: meta.color }}
        >
          {mode}
        </span>
      </div>

      {needsForm && (
        <div className="card p-4 space-y-4">
          {mode === 'kotor' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Berat (kg) *</label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={weight}
                    onChange={(e) => setWeight(e.target.value)}
                    className="input"
                    placeholder="0"
                  />
                </div>
                <div>
                  <label className="label">Jenis</label>
                  <select value={danger} onChange={(e) => setDanger(e.target.value)} className="input">
                    <option value="Infeksius">Infeksius</option>
                    <option value="Not Infeksius">Not Infeksius</option>
                    <option value="Infeksius & Not Infeksius">Infeksius & Not Infeksius</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="label">Petugas *</label>
                <OfficerPinSelect onVerified={(o) => setOfficer(o)} resetKey={mode} />
              </div>
              {allGDorLB && (
                <div>
                  <label className="label">Keterangan</label>
                  <input value={reason} onChange={(e) => setReason(e.target.value)} className="input" placeholder="Catatan" />
                </div>
              )}
            </>
          )}

          {mode === 'ruangan' && (
            <>
              <div>
                <label className="label">Ruangan Tujuan *</label>
                {destinationRooms.length === 0 ? (
                  <div className="input">Tidak ada ruangan tujuan</div>
                ) : (
                  <div className="relative">
                    <div className="flex items-center gap-2">
                      <input
                        value={
                          roomId
                            ? destinationRooms.find((r) => r.id_room === Number(roomId))?.room || roomId
                            : roomQuery
                        }
                        onChange={(e) => {
                          setRoomQuery(e.target.value)
                          setRoomId('')
                        }}
                        onFocus={() => setRoomOpen(true)}
                        onBlur={() => setTimeout(() => setRoomOpen(false), 150)}
                        placeholder="Cari / pilih ruangan tujuan..."
                        className="input pr-9"
                      />
                      <svg
                        className="absolute right-3 top-2.5 w-4 h-4 text-gray-400 pointer-events-none"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                      </svg>
                    </div>
                    {roomOpen && (
                      <div className="absolute z-20 mt-1 w-full bg-white border border-gray-200 rounded-xl shadow-menu overflow-hidden">
                        <div className="max-h-48 overflow-y-auto">
                          {filteredDestinationRooms.map((r) => (
                            <button
                              key={r.id_room}
                              type="button"
                              onClick={() => {
                                setRoomId(String(r.id_room))
                                setRoomQuery(r.room)
                                setRoomOpen(false)
                              }}
                              className="w-full text-left px-3 py-2 text-sm text-gray-700 hover:bg-emerald-50/60 transition-colors"
                            >
                              {r.room}
                            </button>
                          ))}
                        </div>
                        {filteredDestinationRooms.length === 0 && (
                          <p className="text-xs text-gray-400 px-3 py-2">Tidak ditemukan</p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div>
                <label className="label">Petugas *</label>
                <OfficerPinSelect onVerified={(o) => setOfficer(o)} resetKey={mode} />
              </div>
            </>
          )}
          {mode === 'Vendor' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Berat (kg) *</label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={weight}
                    onChange={(e) => setWeight(e.target.value)}
                    className="input"
                    placeholder="0"
                  />
                </div>
                <div>
                  <label className="label">Jenis</label>
                  <select value={danger} onChange={(e) => setDanger(e.target.value)} className="input">
                    <option value="Infeksius">Infeksius</option>
                    <option value="Not Infeksius">Not Infeksius</option>
                    <option value="Infeksius & Not Infeksius">Infeksius & Not Infeksius</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="label">Petugas *</label>
                <OfficerPinSelect onVerified={(o) => setOfficer(o)} resetKey={mode} />
              </div>
            </>
          )}
          {((mode as string) === 'bersih' || (mode as string) === 'lemari') && (
            <div>
              <label className="label">Petugas *</label>
              <OfficerPinSelect onVerified={(o) => setOfficer(o)} resetKey={mode} />
            </div>
          )}

          <div>
            <label className="label">Tanggal</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input" disabled />
          </div>

          {validTags.length > 0 && (
            <div className="rounded-xl border border-gray-100 bg-gray-50 p-3">
              <p className="text-[11px] uppercase tracking-wide font-semibold text-gray-400 mb-2">
                Ruang Asal ({roomCount})
              </p>
              <div className="space-y-1 max-h-32 overflow-y-auto">
                {roomSummary.map(([room, n], i) => (
                  <div key={i} className="flex items-center justify-between text-sm">
                    <span className="text-gray-600 truncate">{room}</span>
                    <span className="font-semibold text-gray-800 tabular-nums">{n}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <button
            onClick={execute}
            disabled={!formValid || validCount === 0 || busy}
            className="btn w-full !py-2.5 text-white font-semibold uppercase tracking-wide"
            style={{ backgroundColor: meta.color, opacity: formValid && validCount > 0 && !busy ? 1 : 0.55 }}
          >
            {busy ? 'Memproses...' : `Konfirmasi ${meta.label}${validCount > 0 ? ` (${validCount})` : ''}`}
          </button>
          {mode === 'kotor' && (
            <button
              onClick={executeInVendor}
              disabled={!formValid || validCount === 0 || busy}
              className="btn w-full !py-2.5 text-white font-semibold uppercase tracking-wide"
              style={{
                backgroundColor: '#8b5cf6',
                opacity: formValid && validCount > 0 && !busy ? 1 : 0.55,
              }}
            >
              {busy
                ? 'Memproses...'
                : `Kirim ${lkLabel} lalu ${laundryVendor}${validCount > 0 ? ` (${validCount})` : ''}`}
            </button>
          )}
          {validCount === 0 && <p className="text-xs text-gray-400">Pilih minimal satu tag terlebih dahulu.</p>}
        </div>
      )}

      <ScannerPanel
        onTagsChange={setTags}
        onSelectionChange={setSelectedTags}
        refreshKey={refreshKey}
        actionButtons={(selectedRows, allRows) => {
          const unregSelected = selectedRows.filter((r) => r.registered === false).length
          const canAct = selectedRows.length > 0 && unregSelected === 0
          return (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-gray-400 tabular-nums">
                {validCount} / {allRows.length} valid
              </span>
              {unregSelected > 0 && (
                <span className="text-xs text-amber-600 font-medium rounded-lg bg-amber-50 px-2.5 py-1">
                  Daftarkan tag terlebih dahulu sebelum proses
                </span>
              )}
              {!needsForm && (
                <button
                  onClick={execute}
                  disabled={!canAct || busy}
                  className="btn !py-2 !px-5 text-xs text-white font-semibold uppercase tracking-wide"
                  style={{ backgroundColor: meta.color }}
                >
                  {busy ? 'Memproses...' : `${meta.label} (${validCount})`}
                </button>
              )}
            </div>
          )
        }}
      />
    </div>
  )
}
