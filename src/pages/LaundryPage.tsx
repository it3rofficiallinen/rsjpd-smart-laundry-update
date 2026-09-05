import { useMemo, useState, useEffect } from 'react'
import { useParams } from 'react-router-dom'
import ScannerPanel, { TagRow } from '../components/scanner/ScannerPanel'
import { Modal } from '../components/ui/badges'
import { toast } from '../components/ui/toast'
import {
  doLaundryIn,
  doLaundryOut,
  doSitanalaComplete,
  doStorageIn,
  doStorageOut,
  getRooms,
} from '../services/rfidData'
import { useAuth } from '../store/auth'

const MODES: Record<string, { label: string; desc: string; color: string }> = {
  kotor: {
    label: 'Masuk Laundry Kotor',
    desc: 'Scan item yang akan dikirim ke Laundry Kotor',
    color: '#d35400',
  },
  sitanala: {
    label: 'Masuk Laundry Sitanala',
    desc: 'Scan item Laundry Kotor untuk dikirim ke Proses Sitanala',
    color: '#c0392b',
  },
  bersih: {
    label: 'Masuk Laundry Bersih',
    desc: 'Scan item yang selesai Sitanala untuk masuk Laundry Bersih',
    color: '#8e44ad',
  },
  ruangan: {
    label: 'Kirim Ruangan',
    desc: 'Scan item untuk didistribusikan ke ruangan tujuan',
    color: '#2980b9',
  },
  lemari: {
    label: 'Simpan Lemari',
    desc: 'Scan item yang akan disimpan ke Lemari Penyimpanan',
    color: '#27ae60',
  },
}

export default function LaundryPage() {
  const { mode } = useParams()
  const [tags, setTags] = useState<TagRow[]>([])
  const [busy, setBusy] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [roomId, setRoomId] = useState('')
  const [officer, setOfficer] = useState('')
  const [date, setDate] = useState('')
  const [weight, setWeight] = useState('0')
  const [danger, setDanger] = useState('Infeksius')
  const [reason, setReason] = useState('')
  const [rooms, setRooms] = useState<{ id_room: number; room: string }[]>([])
  const { user } = useAuth()

  useEffect(() => {
    setDate(todayISO())
    setOfficer(user?.name || '')
  }, [user])

  const todayISO = () => new Date().toISOString().slice(0, 10)

  const validTags = useMemo(() => tags.filter((t) => t.registered !== false), [tags])
  const allGDorLB = useMemo(
    () => validTags.length > 0 && validTags.every((t) => t.status_code === 'GD' || t.status_code === 'LB'),
    [validTags],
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

  const meta = MODES[mode || 'kotor'] || MODES.kotor
  const validCount = tags.filter((t) => t.registered !== false).length

  // Only kotor & ruangan need an extra form; simpel action for others
  const needsForm = mode === 'kotor' || mode === 'ruangan'

  const openForm = async () => {
    setShowForm(true)
    if (rooms.length === 0) {
      const res = await getRooms()
      if (res.ok) setRooms(Array.isArray(res.data) ? res.data : [])
    }
  }

  const execute = async () => {
    const selected = tags.filter((t) => t.registered !== false).map((t) => t.epc)
    if (selected.length === 0) return toast.warning('Tidak ada tag yang valid')
    setBusy(true)
    try {
      let res: any = null
      if (mode === 'kotor') {
        res = await doLaundryIn(selected, {
          weight: Number(weight) || 0,
          danger,
          officer: officer || user?.name || '',
          reason: reason || undefined,
          date: date || undefined,
        })
      } else if (mode === 'ruangan') {
        if (!roomId) return toast.warning('Pilih ruangan tujuan')
        res = await doStorageOut(selected, {
          room_id: Number(roomId),
          officer: officer || user?.name || '',
          date: date || undefined,
        })
      } else if (mode === 'sitanala') {
        res = await doLaundryOut(selected)
      } else if (mode === 'bersih') {
        res = await doSitanalaComplete(selected)
      } else if (mode === 'lemari') {
        res = await doStorageIn(selected)
      }
      if (res?.ok) {
        toast.success(res.data?.message || 'Berhasil')
        setShowForm(false)
        setRoomId('')
        setOfficer('')
        setDate('')
        setWeight('')
        setReason('')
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

      <ScannerPanel
        onTagsChange={setTags}
        actionButtons={(selectedRows, allRows) => {
          const unregSelected = selectedRows.filter((r) => r.registered === false).length
          const canAct = selectedRows.length > 0 && unregSelected === 0
          const label = canAct && validCount > 0 ? `${meta.label} (${validCount})` : meta.label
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
              {needsForm ? (
                <button
                  onClick={openForm}
                  disabled={!canAct || busy}
                  className="btn !py-2 !px-5 text-xs text-white font-semibold uppercase tracking-wide"
                  style={{ backgroundColor: meta.color }}
                >
                  {label}
                </button>
              ) : (
                <button
                  onClick={execute}
                  disabled={!canAct || busy}
                  className="btn !py-2 !px-5 text-xs text-white font-semibold uppercase tracking-wide"
                  style={{ backgroundColor: meta.color }}
                >
                  {busy ? 'Memproses...' : label}
                </button>
              )}
            </div>
          )
        }}
      />

      <Modal open={showForm} onClose={() => setShowForm(false)} title={meta.label}>
        <div className="space-y-4">
          {mode === 'kotor' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Berat (kg)</label>
                  <input type="number" min="0" step="0.1" value={weight} onChange={(e) => setWeight(e.target.value)} className="input" placeholder="0" />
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
                <label className="label">Petugas</label>
                <input value={officer} onChange={(e) => setOfficer(e.target.value)} className="input" placeholder="Nama petugas" />
              </div>
              {allGDorLB && (
                <div>
                  <label className="label">Keterangan (opsional)</label>
                  <input value={reason} onChange={(e) => setReason(e.target.value)} className="input" placeholder="Catatan" />
                </div>
              )}
            </>
          )}

          {mode === 'ruangan' && (
            <>
              <div>
                <label className="label">Ruangan Tujuan</label>
                <select value={roomId} onChange={(e) => setRoomId(e.target.value)} className="input">
                  <option value="">Pilih ruangan...</option>
                  {rooms.map((r) => (
                    <option key={r.id_room} value={r.id_room}>
                      {r.room}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Petugas</label>
                <input value={officer} onChange={(e) => setOfficer(e.target.value)} className="input" placeholder="Nama petugas" />
              </div>
            </>
          )}

          <div>
            <label className="label">Tanggal (opsional)</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input" />
          </div>

          <div className="rounded-xl border border-gray-100 bg-gray-50 p-3">
            <p className="text-[11px] uppercase tracking-wide font-semibold text-gray-400 mb-2">
              Ruang Asal ({roomCount})
            </p>
            {roomSummary.length === 0 ? (
              <p className="text-sm text-gray-400">Tidak ada tag valid</p>
            ) : (
              <div className="space-y-1 max-h-32 overflow-y-auto">
                {roomSummary.map(([room, n], i) => (
                  <div key={i} className="flex items-center justify-between text-sm">
                    <span className="text-gray-600 truncate">{room}</span>
                    <span className="font-semibold text-gray-800 tabular-nums">{n}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <p className="text-sm text-gray-500">
            Akan diproses <span className="font-semibold text-gray-800">{validCount}</span> tag.
          </p>

          <div className="flex gap-3 pt-2">
            <button onClick={() => setShowForm(false)} className="btn-secondary flex-1">
              Batal
            </button>
            <button onClick={execute} disabled={busy} className="btn flex-1 text-white font-medium" style={{ backgroundColor: meta.color }}>
              {busy ? 'Memproses...' : 'Konfirmasi'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}