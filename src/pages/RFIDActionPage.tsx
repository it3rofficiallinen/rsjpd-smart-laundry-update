import { useState } from 'react'
import ScannerPanel, { TagRow } from '../components/scanner/ScannerPanel'
import { Modal } from '../components/ui/badges'
import { toast } from '../components/ui/toast'
import RegisterTagsModal from '../components/register/RegisterTagsModal'
import {
  doStorageIn,
  doStorageOut,
  doWarehouseTransfer,
  doLaundryIn,
  doLaundryOut,
  doRewash,
  doVendorComplete,
  doPemusnahan,
  getRooms,
  sendTagsToWeb,
} from '../services/rfidData'
import { useAuth } from '../store/auth'
import {
  useActionAllowed,
  useAppConfig,
  useLaundryVendorName,
  useStatusLabel,
  useWarehouseStatuses,
} from '../store/appConfig'
import { isExcludedRoom, isStatus } from '../config/config'
import OfficerPinSelect, { VerifiedOfficer } from '../components/ui/OfficerPinSelect'
import { usePrintPrompt } from '../store/printPrompt'
import { printItemsFromRows, printDateLabel, printMeta, metaEntry } from '../services/printData'

export default function RFIDActionPage() {
  const [tags, setTags] = useState<TagRow[]>([])
  const [actionModal, setActionModal] = useState<null | {
    type: string
    title: string
    color: string
    warehouseId?: number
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
  const [needWeight, setNeedWeight] = useState(false)
  const [danger, setDanger] = useState('Infeksius')
  const [reason, setReason] = useState('')

  const { user } = useAuth()
  const appConfig = useAppConfig()
  const isRewashMode = new URLSearchParams(window.location.search).get('mode') === 'rewash'
  const requestPrint = usePrintPrompt((s) => s.request)
  const statusLabel = useStatusLabel()
  const laundryVendor = useLaundryVendorName()
  const isActionAllowed = useActionAllowed()
  const warehouseStatuses = useWarehouseStatuses()
  const lkLabel = statusLabel('LK', 'Laundry Kotor')
  const snLabel = statusLabel('SN', 'Proses')
  const psLabel = statusLabel('PS', 'Pemusnahan')
  const cuLabel = statusLabel('CU', 'Cuci Ulang')

  // Tombol gudang sepenuhnya mengikuti Master Data: gudang aktif yang punya
  // menu_key dan menu tersebut tersedia untuk user ini. Urutan & label dari DB.
  const warehousePalette = ['#16a085', '#2980b9', '#8e44ad', '#fd7e14', '#0d6efd']
  const warehouseActions = (appConfig.config?.warehouses || [])
    .filter((w: any) => w.is_active && w.menu_key && appConfig.hasMenu(w.menu_key))
    .map((w: any, i: number) => ({
      menuKey: w.menu_key as string,
      warehouse: w,
      label: appConfig.menuLabel(w.menu_key, w.name),
      color: warehousePalette[i % warehousePalette.length],
    }))

  const openModal = async (type: string, title: string, color: string, warehouseId?: number) => {
    setActionModal({ type, title, color, warehouseId })
    setRoomId('')
    setRoomQuery('')
    setRoomOpen(false)
    setOfficer(null)
    setDate(todayISO())
    setWeight(type === 'laundry-out' ? '' : '0')
    setNeedWeight(false)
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
        case 'warehouse-transfer':
          if (!actionModal.warehouseId) return toast.warning('Gudang tujuan tidak tersedia')
          res = await doWarehouseTransfer(selected, {
            warehouse_id: actionModal.warehouseId,
            ...common,
          })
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
        case 'laundry-out': {
          const enteredWeight = weight !== '' && Number(weight) > 0 ? Number(weight) : undefined
          res = await doLaundryOut(selected, {
            officer: officer?.name || '',
            weight: enteredWeight,
            danger,
            reason: reason || undefined,
            date: date || undefined,
          })
          break
        }
        case 'rewash': {
          if (!reason) return toast.warning('Alasan cuci ulang wajib diisi')
          // Cuci ulang tidak memakai berat karena tidak menghitung biaya lagi.
          res = await doRewash(selected, {
            officer: officer?.name || '',
            reason,
            date: date || undefined,
          })
          break
        }
        case 'Vendor':
          res = await doVendorComplete(selected, officer?.name || '')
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
        const originMap: Record<string, number> = {}
        rowsToPrint.forEach((t) => {
          const key = t.room_name || 'Ruang Asal (Belum terisi)'
          originMap[key] = (originMap[key] || 0) + 1
        })
        const originText = Object.entries(originMap)
          .map(([room, n]) => `${room} (${n})`)
          .join(', ')
        requestPrint({
          title: actionModal.title,
          note: res.data?.message || 'Data berhasil diproses',
          meta: printMeta([
            metaEntry('Tanggal', printDateLabel(date)),
            officer ? metaEntry('Petugas', officer.name) : null,
            roomName ? metaEntry('Ruangan Tujuan', roomName) : null,
            actionModal.type === 'laundry-in' ? metaEntry('Status Awal', originText) : null,
            actionModal.type === 'laundry-in' ? metaEntry('Tujuan', lkLabel) : null,
            actionModal.type === 'laundry-out' ? metaEntry('Status Awal', originText) : null,
            actionModal.type === 'laundry-out' ? metaEntry('Tujuan', laundryVendor) : null,
            actionModal.type === 'laundry-in' || (actionModal.type === 'laundry-out' && Number(weight) > 0)
              ? metaEntry('Berat', `${Number(weight) || 0} kg`)
              : null,
            actionModal.type === 'laundry-in' || actionModal.type === 'laundry-out' ? metaEntry('Jenis', danger) : null,
            reason ? metaEntry('Keterangan', reason) : null,
          ]),
          items: printItemsFromRows(rowsToPrint),
        })
        setActionModal(null)
        setOfficer(null)
        setReason('')
        setRoomId('')
        setWeight('')
        setNeedWeight(false)
        setDate('')
      } else {
        const errorData = res?.errorData || res?.data
        if (actionModal.type === 'laundry-out' && res?.status === 422 && errorData?.need_weight) {
          setNeedWeight(true)
          toast.error(res?.message || 'Jumlah tag berbeda dengan batch Masuk Laundry Kotor. Isi berat untuk melanjutkan.')
          return
        }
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
    const allAllowed = (action: string) =>
      statuses.length > 0 && statuses.every((s) => isActionAllowed(action, s))

    const show = {
      simpanLemari: count > 0 && !anyApplied && allAllowed('storage-in'),
      kirimRuangan: count > 0 && !anyApplied && allAllowed('storage-out'),
      warehouseTransfer: count > 0 && !anyApplied && allAllowed('warehouse-transfer') && warehouseActions.length > 0,
      laundryKotor: count > 0 && !anyApplied && allAllowed('laundry-in'),
      kirimVendor: count > 0 && !anyApplied && allAllowed('laundry-out'),
      selesaiVendor: count > 0 && !anyApplied && allAllowed('vendor-complete'),
      rewash: count > 0 && !anyApplied && allAllowed('rewash'),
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
            Status campuran — hanya {psLabel} tersedia
          </span>
        )}
        {appConfig.hasFeature('register_tags') && (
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
        )}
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
        {warehouseActions.map((action) => (
          <button
            key={action.menuKey}
            onClick={() => openModal('warehouse-transfer', action.label, action.color, action.warehouse.id)}
            disabled={!show.warehouseTransfer || busy}
            className="btn !py-2 !px-4 text-xs text-white"
            style={{ backgroundColor: action.color, opacity: show.warehouseTransfer && !busy ? 1 : 0.5 }}
          >
            {action.label} ({count})
          </button>
        ))}
        {renderBtn('laundryKotor', lkLabel, '#d35400', show.laundryKotor, () =>
          openModal('laundry-in', `Masuk ${lkLabel}`, '#d35400')
        )}
        {appConfig.hasFeature('vendor_laundry') && renderBtn('kirimVendor', `Kirim ${laundryVendor}`, '#c0392b', show.kirimVendor, () =>
          openModal('laundry-out', `Kirim ke ${laundryVendor}`, '#c0392b')
        )}
        {appConfig.hasFeature('vendor_laundry') && renderBtn('selesaiVendor', `Selesai ${laundryVendor}`, '#8e44ad', show.selesaiVendor, () =>
          openModal('Vendor', `Terima dari ${laundryVendor}`, '#8e44ad')
        )}
        {appConfig.hasFeature('rewash') && renderBtn('rewash', cuLabel, '#0d6efd', show.rewash, () =>
          openModal('rewash', cuLabel, '#0d6efd')
        )}
        {appConfig.hasFeature('pemusnahan') && renderBtn('pemusnahan', psLabel, '#7f8c8d', show.pemusnahan, () =>
          openModal('pemusnahan', `${psLabel} (Hancurkan Barang)`, '#7f8c8d')
        )}
      </div>
    )
  }

  return (
    <div className="space-y-5 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-gray-800 tracking-tight">
          {appConfig.content(isRewashMode ? 'title_rewash' : 'title_rfid', isRewashMode ? 'Cuci Ulang' : 'Aksi RFID')}
        </h1>
        <p className="text-sm text-gray-500 mt-1">
          {appConfig.content(isRewashMode ? 'subtitle_rewash' : 'subtitle_rfid', isRewashMode ? 'Scan tag Laundry Bersih untuk dicuci ulang.' : `Scan tag untuk menjalankan aksi: penyimpanan, distribusi ruangan, ${lkLabel}, ${laundryVendor}, atau ${psLabel.toLowerCase()}.`)}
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

            {actionModal.type === 'warehouse-transfer' && (
              <>
                <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 px-3 py-2 text-sm text-emerald-800">
                  Gudang tujuan:{' '}
                  <span className="font-semibold">
                    {warehouseActions.find((a) => a.warehouse.id === actionModal.warehouseId)?.warehouse.name || '-'}
                  </span>
                  <div className="text-xs text-emerald-700/80 mt-0.5">
                    Status item setelah dipindah:{' '}
                    {warehouseActions.find((a) => a.warehouse.id === actionModal.warehouseId)?.warehouse.default_status || warehouseStatuses[0] || '-'}
                  </div>
                </div>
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
                {                  selectedRegisteredStatuses.length > 0 &&
                  selectedRegisteredStatuses.every((s) => warehouseStatuses.includes(s) || isStatus(s, 'laundry_bersih')) && (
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
              <>
                {needWeight ? (
                  <Field label="Berat Cucian (kg) *">
                    <input type="number" min="0.01" step="0.01" value={weight} onChange={(e) => setWeight(e.target.value)} className="input" placeholder="0.00" />
                    <p className="text-xs text-amber-700 mt-1">
                      Jumlah tag berbeda dengan batch Masuk Laundry Kotor. Isi berat untuk melanjutkan ke {laundryVendor}.
                    </p>
                  </Field>
                ) : (
                  <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 px-3 py-2 text-xs text-emerald-800">
                    Berat akan diambil otomatis dari batch Masuk Laundry Kotor bila jumlah tag sama.
                  </div>
                )}
                <Field label="Jenis">
                  <select value={danger} onChange={(e) => setDanger(e.target.value)} className="input">
                    <option value="Infeksius">Infeksius</option>
                    <option value="Not Infeksius">Not Infeksius</option>
                    <option value="Infeksius & Not Infeksius">Infeksius & Not Infeksius</option>
                  </select>
                </Field>
                <Field label="Petugas">
                  <OfficerPinSelect onVerified={(o) => setOfficer(o)} resetKey={actionModal.type} />
                </Field>
                <Field label="Tanggal">
                  <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input" disabled />
                </Field>
              </>
            )}

            {actionModal.type === 'rewash' && (
              <>
                <div className="rounded-xl border border-blue-100 bg-blue-50/60 px-3 py-2 text-xs text-blue-800">
                  Item akan dicuci ulang dan langsung masuk ke Proses {laundryVendor}. Cuci ulang tidak
                  dikenakan berat (kg) atau biaya lagi karena merupakan perbaikan dari proses sebelumnya.
                </div>
                <Field label="Petugas">
                  <OfficerPinSelect onVerified={(o) => setOfficer(o)} resetKey={actionModal.type} />
                </Field>
                <Field label="Alasan Cuci Ulang">
                  <input value={reason} onChange={(e) => setReason(e.target.value)} className="input" placeholder="Contoh: noda masih tersisa" />
                </Field>
                <Field label="Tanggal">
                  <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input" disabled />
                </Field>
              </>
            )}
            {(actionModal.type === 'storage-in' || actionModal.type === 'Vendor') && (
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
                disabled={
                  busy ||
                  (needOfficer(actionModal.type) && !officer) ||
                  (actionModal.type === 'laundry-out' && needWeight && !(Number(weight) > 0))
                }
                className="btn flex-1 text-white font-medium"
                style={{
                  backgroundColor: actionModal.color,
                  opacity:
                    busy ||
                    (needOfficer(actionModal.type) && !officer) ||
                    (actionModal.type === 'laundry-out' && needWeight && !(Number(weight) > 0))
                      ? 0.55
                      : 1,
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

function needOfficer(type: string): boolean {
  return type === 'storage-out' || type === 'storage-in' || type === 'warehouse-transfer' || type === 'laundry-in' || type === 'laundry-out' || type === 'Vendor' || type === 'pemusnahan' || type === 'rewash'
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
