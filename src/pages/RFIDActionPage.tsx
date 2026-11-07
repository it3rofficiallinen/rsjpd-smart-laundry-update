import { useState } from 'react'
import ScannerPanel, { TagRow } from '../components/scanner/ScannerPanel'
import { Modal } from '../components/ui/badges'
import { toast } from '../components/ui/toast'
import RegisterTagsModal from '../components/register/RegisterTagsModal'
import {
  doStorageIn,
  doStorageOut,
  doLaundryIn,
  doLaundryOut,
  doSitanalaComplete,
  doPemusnahan,
  getRooms,
  sendTagsToWeb,
} from '../services/rfidData'
import { useAuth } from '../store/auth'
import OfficerPinSelect, { VerifiedOfficer } from '../components/ui/OfficerPinSelect'
import { usePrintPrompt } from '../store/printPrompt'
import { printItemsFromRows, printDateLabel, printMeta, metaEntry } from '../services/printData'

export default function RFIDActionPage() {
  const [tags, setTags] = useState<TagRow[]>([])
  const [actionModal, setActionModal] = useState<null | {
    type: string
    title: string
    color: string
  }>(null)
  const [rooms, setRooms] = useState<{ id_room: number; room: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [registerOpen, setRegisterOpen] = useState(false)
  const [registerTagIds, setRegisterTagIds] = useState<string[]>([])

  const [roomId, setRoomId] = useState('')
  const [roomQuery, setRoomQuery] = useState('')
  const [roomOpen, setRoomOpen] = useState(false)
  const [officer, setOfficer] = useState<VerifiedOfficer | null>(null)
  const [date, setDate] = useState(todayISO())
  const [weight, setWeight] = useState('0')
  const [danger, setDanger] = useState('Infeksius')
  const [reason, setReason] = useState('')

  const { user } = useAuth()
  const requestPrint = usePrintPrompt((s) => s.request)

  const openModal = async (type: string, title: string, color: string) => {
    setActionModal({ type, title, color })
    setRoomId('')
    setRoomQuery('')
    setRoomOpen(false)
    setOfficer(null)
    setDate(todayISO())
    setWeight('0')
    if ((type === 'storage-out' || type === 'laundry-in')) {
      const res = await getRooms()
      if (res.ok) setRooms(Array.isArray(res.data) ? res.data : [])
    }
  }

  const execute = async () => {
    if (!actionModal) return
    const selected = tags.filter((t) => t.epc && t.registered !== false).map((t) => t.epc)
    if (selected.length === 0) return toast.warning('Tidak ada tag yang valid')
    if (needOfficer(actionModal.type) && !officer) return toast.warning('Verifikasi petugas terlebih dahulu')
    setBusy(true)
    try {
      const common = { officer: officer?.name || '', date: date || undefined }
      let res: any = null
      switch (actionModal.type) {
        case 'storage-in':
          res = await doStorageIn(selected, officer?.name || '')
          break
        case 'storage-out':
          if (!roomId) return toast.warning('Pilih ruangan tujuan')
          res = await doStorageOut(selected, { room_id: Number(roomId), ...common })
          break
        case 'laundry-in':
          res = await doLaundryIn(selected, {
            weight: Number(weight) || 0,
            danger,
            officer: common.officer,
            reason: reason || undefined,
            date: date || undefined,
          })
          break
        case 'laundry-out':
          res = await doLaundryOut(selected)
          break
        case 'sitanala':
          res = await doSitanalaComplete(selected, officer?.name || '')
          break
        case 'pemusnahan':
          res = await doPemusnahan(selected, {
            officer: common.officer,
            reason: reason || undefined,
            date: date || undefined,
          })
          break
      }
      if (res?.ok) {
        toast.success(res.data?.message || 'Berhasil')
        const rowsToPrint = tags.filter((t) => t.epc && t.registered !== false)
        const roomName = destinationRooms.find((r) => r.id_room === Number(roomId))?.room
        requestPrint({
          title: actionModal.title,
          note: res.data?.message || 'Data berhasil diproses',
          meta: printMeta([
            metaEntry('Tanggal', printDateLabel(date)),
            officer ? metaEntry('Petugas', officer.name) : null,
            roomName ? metaEntry('Ruangan Tujuan', roomName) : null,
            actionModal.type === 'laundry-in' ? metaEntry('Berat', `${Number(weight) || 0} kg`) : null,
            actionModal.type === 'laundry-in' ? metaEntry('Jenis', danger) : null,
            reason ? metaEntry('Keterangan', reason) : null,
          ]),
          items: printItemsFromRows(rowsToPrint),
        })
        setActionModal(null)
        setOfficer(null)
        setReason('')
        setRoomId('')
        setWeight('')
        setDate('')
      } else {
        toast.error(res?.message || 'Gagal melakukan aksi')
      }
    } catch (e: any) {
      toast.error(e?.message || 'Terjadi kesalahan')
    } finally {
      setBusy(false)
    }
  }

  // Ruangan tujuan untuk 'Kirim ke Ruangan' (filter ruangan internal keluar)
  const destinationRooms = rooms.filter((r) => !isExcludedRoom(r.room))
  const filteredDestinationRooms = roomQuery
    ? destinationRooms.filter((r) => r.room.toLowerCase().includes(roomQuery.trim().toLowerCase()))
    : destinationRooms

  // Status tag terdaftar yang sedang dipilih (untuk sembunyikan field Keterangan)
  const selectedRegisteredStatuses = tags
    .filter((t) => t.registered === true)
    .map((t) => (t.status_code || '').toUpperCase())
    .filter(Boolean)

  const actionButtons = (selectedRows: TagRow[], allRows: TagRow[]) => {
    const unreg = allRows.filter((r) => r.registered === false).length
    const selectedUnreg = selectedRows.filter((r) => r.registered === false).length
    const hasUnregisteredSelected = selectedUnreg > 0
    // Hanya tag terdaftar yang ikut aksi perubahan status
    const selectedReg = selectedRows.filter((r) => r.registered === true)
    const count = selectedReg.length

    // Status-based enable (meniru UpdateToolbarState C#)
    const statuses = Array.from(new Set(selectedReg.map((r) => (r.status_code || '').toUpperCase()).filter(Boolean)))
    const anyApplied = hasUnregisteredSelected
    const canKirimWeb = selectedRows.length > 0
    const canDaftar = selectedUnreg > 0
    const all = (code: string) => statuses.length > 0 && statuses.every((s) => s === code)

    const show = {
      simpanLemari: count > 0 && !anyApplied && (all('GD') || all('LB')),
      kirimRuangan: count > 0 && !anyApplied && (all('GD') || all('TS') || all('LB')),
      laundryKotor: count > 0 && !anyApplied && (all('GD') || all('TS') || all('DG') || all('LB')),
      kirimSitanala: count > 0 && !anyApplied && all('LK'),
      selesaiSitanala: count > 0 && !anyApplied && all('SN'),
      pemusnahan: count > 0 && !hasUnregisteredSelected,
    }
    const isMixed = statuses.length > 1

    const sendWeb = async () => {
      const epcs = selectedRows.map((r) => r.epc)
      if (epcs.length === 0) return
      setBusy(true)
      try {
        const res = await sendTagsToWeb(epcs, user?.id_user)
        if (res.ok) {
          toast.success(res.data?.message || 'Berhasil dikirim ke web')
          requestPrint({
            title: 'Kirim ke Web',
            note: res.data?.message || 'Data berhasil dikirim ke web',
            meta: printMeta([
              metaEntry('Tanggal', printDateLabel()),
              metaEntry('Petugas', user?.name),
            ]),
            items: printItemsFromRows(selectedRows),
          })
        } else toast.error(res.message || 'Gagal mengirim ke web')
      } catch (e: any) {
        toast.error(e?.message || 'Terjadi kesalahan')
      } finally {
        setBusy(false)
      }
    }

    const renderBtn = (
      key: keyof typeof show,
      label: string,
      color: string,
      enabled: boolean,
      onClick: () => void
    ) =>
      show[key] && (
        <button
          onClick={onClick}
          disabled={!enabled || busy}
          className="btn !py-2 !px-4 text-xs text-white"
          style={{ backgroundColor: color, opacity: enabled && !busy ? 1 : 0.5 }}
        >
          {label} ({count})
        </button>
      )

    return (
      <div className="flex flex-wrap items-center gap-2">
        {unreg > 0 && !hasUnregisteredSelected && (
          <span className="text-xs text-red-500 font-medium rounded-lg bg-red-50 px-2.5 py-1">
            {unreg} tag belum terdaftar
          </span>
        )}
        {hasUnregisteredSelected && selectedUnreg > 0 && (
          <span className="text-xs text-amber-600 font-medium rounded-lg bg-amber-50 px-2.5 py-1">
            {selectedUnreg} tag belum terdaftar dipilih
          </span>
        )}
        {isMixed && (
          <span className="text-xs text-gray-500 font-medium rounded-lg bg-gray-100 px-2.5 py-1">
            Status campuran — hanya Pemusnahan tersedia
          </span>
        )}
        <button
          onClick={() => {
            setRegisterTagIds(selectedUnreg === 0 ? [] : selectedRows.filter((r) => r.registered === false).map((r) => r.epc))
            setRegisterOpen(true)
          }}
          disabled={!canDaftar || busy}
          className="btn !py-2 !px-4 text-xs text-white"
          style={{ backgroundColor: '#8e44ad', opacity: canDaftar && !busy ? 1 : 0.5 }}
        >
          {canDaftar ? `Daftarkan Tag (${selectedUnreg})` : 'Daftarkan Tag'}
        </button>
        <button
          onClick={sendWeb}
          disabled={!canKirimWeb || busy}
          className="btn !py-2 !px-4 text-xs text-white"
          style={{ backgroundColor: '#1e90ff', opacity: canKirimWeb && !busy ? 1 : 0.5 }}
        >
          Kirim Ke Web ({selectedRows.length})
        </button>
        {renderBtn('simpanLemari', 'Simpan Lemari', '#27ae60', show.simpanLemari, () =>
          openModal('storage-in', 'Penyimpanan Masuk (Approve)', '#27ae60')
        )}
        {renderBtn('kirimRuangan', 'Kirim Ruangan', '#2980b9', show.kirimRuangan, () =>
          openModal('storage-out', 'Kirim Ke Ruangan', '#2980b9')
        )}
        {renderBtn('laundryKotor', 'Laundry Kotor', '#d35400', show.laundryKotor, () =>
          openModal('laundry-in', 'Laundry Masuk (Kotor)', '#d35400')
        )}
        {renderBtn('kirimSitanala', 'Kirim Sitanala', '#c0392b', show.kirimSitanala, () =>
          openModal('laundry-out', 'Kirim ke Sitanala', '#c0392b')
        )}
        {renderBtn('selesaiSitanala', 'Selesai Sitanala', '#8e44ad', show.selesaiSitanala, () =>
          openModal('sitanala', 'Selesai Sitanala', '#8e44ad')
        )}
        {renderBtn('pemusnahan', 'Pemusnahan', '#7f8c8d', show.pemusnahan, () =>
          openModal('pemusnahan', 'Pemusnahan (Hancurkan Barang)', '#7f8c8d')
        )}
      </div>
    )
  }

  return (
    <div className="space-y-5 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-gray-800 tracking-tight">Aksi RFID</h1>
        <p className="text-sm text-gray-500 mt-1">
          Scan tag untuk menjalankan aksi: penyimpanan, distribusi ruangan, laundry, sitanala, atau pemusnahan.
        </p>
      </div>

      <ScannerPanel onTagsChange={setTags} actionButtons={(s, a) => actionButtons(s, a)} />

      <RegisterTagsModal
        open={registerOpen}
        tagIds={registerTagIds}
        onClose={() => setRegisterOpen(false)}
      />

      {/* Action modal */}
      <Modal open={!!actionModal} onClose={() => setActionModal(null)} title={actionModal?.title}>
        {actionModal && (
          <div className="space-y-4">
            <p className="text-sm text-gray-500">
              Akan diterapkan ke{' '}
              <span className="font-semibold text-gray-800">{tags.filter((t) => t.registered !== false).length}</span> tag
              yang dipilih.
            </p>

            {actionModal.type === 'storage-out' && (
              <>
                <Field label="Ruangan Tujuan">
                  {filteredDestinationRooms.length === 0 ? (
                    <div className="input">Tidak ada ruangan tujuan</div>
                  ) : (
                    <div className="relative">
                      <div className="flex items-center gap-2">
                        <input
                          value={roomId ? destinationRooms.find((r) => r.id_room === Number(roomId))?.room || roomId : roomQuery}
                          onChange={(e) => {
                            setRoomQuery(e.target.value)
                            setRoomId('')
                          }}
                          onFocus={() => setRoomOpen(true)}
                          onBlur={() => setTimeout(() => setRoomOpen(false), 150)}
                          placeholder="Cari / pilih ruangan tujuan..."
                          className="input pr-9"
                        />
                        <svg className="absolute right-3 top-2.5 w-4 h-4 text-gray-400 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor">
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
                </Field>
                <Field label="Petugas">
                  <OfficerPinSelect onVerified={(o) => setOfficer(o)} resetKey={actionModal.type} />
                </Field>
                <Field label="Tanggal">
                  <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input" disabled />
                </Field>
              </>
            )}

            {actionModal.type === 'laundry-in' && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Berat (kg)">
                    <input type="number" min="0" step="0.1" value={weight} onChange={(e) => setWeight(e.target.value)} className="input" placeholder="0" />
                  </Field>
                  <Field label="Jenis">
                    <select value={danger} onChange={(e) => setDanger(e.target.value)} className="input">
                      <option value="Infeksius">Infeksius</option>
                      <option value="Not Infeksius">Not Infeksius</option>
                      <option value="Infeksius & Not Infeksius">Infeksius & Not Infeksius</option>
                    </select>
                  </Field>
                </div>
                <Field label="Petugas">
                  <OfficerPinSelect onVerified={(o) => setOfficer(o)} resetKey={actionModal.type} />
                </Field>
                <Field label="Tanggal">
                  <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input" disabled />
                </Field>
                {selectedRegisteredStatuses.length > 0 &&
                  selectedRegisteredStatuses.every((s) => s === 'GD' || s === 'LB') && (
                    <Field label="Keterangan">
                      <input value={reason} onChange={(e) => setReason(e.target.value)} className="input" placeholder="Catatan laundry" />
                    </Field>
                  )}
              </>
            )}

            {actionModal.type === 'pemusnahan' && (
              <>
                <Field label="Petugas">
                  <OfficerPinSelect onVerified={(o) => setOfficer(o)} resetKey={actionModal.type} />
                </Field>
                <Field label="Alasan Pemusnahan">
                  <input value={reason} onChange={(e) => setReason(e.target.value)} className="input" placeholder="Alasan pemusnahan" />
                </Field>
                <Field label="Tanggal">
                  <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input" disabled />
                </Field>
              </>
            )}

            {(actionModal.type === 'laundry-out') && (
              <p className="text-sm text-emerald-600 bg-emerald-50 rounded-lg px-3 py-2">
                Aksi ini tidak memerlukan data tambahan.
              </p>
            )}
            {(actionModal.type === 'storage-in' || actionModal.type === 'sitanala') && (
              <Field label="Petugas">
                <OfficerPinSelect onVerified={(o) => setOfficer(o)} resetKey={actionModal.type} />
              </Field>
            )}

            <div className="flex gap-3 pt-2">
              <button onClick={() => setActionModal(null)} className="btn-secondary flex-1">
                Batal
              </button>
              <button
                onClick={execute}
                disabled={busy || (needOfficer(actionModal.type) && !officer)}
                className="btn flex-1 text-white font-medium"
                style={{
                  backgroundColor: actionModal.color,
                  opacity: busy || (needOfficer(actionModal.type) && !officer) ? 0.55 : 1,
                }}
              >
                {busy ? 'Memproses...' : 'Konfirmasi'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}

const EXCLUDED_ROOM_KEYWORDS = [
  'gudang pusat',
  'pemusnahan',
  'lemari penyimpanan',
  'laundry bersih',
  'laundry kotor',
  'pencucian',
  'sitanala',
]

function isExcludedRoom(name: string): boolean {
  const n = (name || '').toLowerCase()
  return EXCLUDED_ROOM_KEYWORDS.some((k) => n === k || n.includes(k))
}

function needOfficer(type: string): boolean {
  return type === 'storage-out' || type === 'storage-in' || type === 'laundry-in' || type === 'sitanala' || type === 'pemusnahan'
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
