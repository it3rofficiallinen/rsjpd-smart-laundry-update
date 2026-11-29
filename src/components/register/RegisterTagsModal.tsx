import { useEffect, useMemo, useState } from 'react'
import { Modal } from '../ui/badges'
import { toast } from '../ui/toast'
import { registerTags, searchItems, getNextNumber, getRooms } from '../../services/rfidData'
import { ItemInfo } from '../../types'
import { useStatusLabel, useWarehouseStatuses } from '../../store/appConfig'
import { getStatusCodeBySlug } from '../../config/config'

interface RegisterTagsModalProps {
  open: boolean
  tagIds: string[]
  onClose: () => void
  onRegistered?: () => void
}

export default function RegisterTagsModal({ open, tagIds, onClose, onRegistered }: RegisterTagsModalProps) {
  const statusLabel = useStatusLabel()
  const warehouseStatuses = useWarehouseStatuses()
  const defaultStatus = warehouseStatuses[0] || getStatusCodeBySlug('gudang_logistik') || 'GD'
  const defaultStatusLabel = statusLabel(defaultStatus, 'Gudang')
  const [item, setItem] = useState<ItemInfo | null>(null)
  const [itemQuery, setItemQuery] = useState('')
  const [itemResults, setItemResults] = useState<ItemInfo[]>([])
  const [searchingItem, setSearchingItem] = useState(false)
  const [showPicker, setShowPicker] = useState(false)
  const [number, setNumber] = useState('')
  const [roomId, setRoomId] = useState('1')
  const [rooms, setRooms] = useState<{ id_room: number; room: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [autoNumberChecked, setAutoNumberChecked] = useState(false)

  useEffect(() => {
    if (!open) return
    getRooms().then((res) => {
      if (res.ok) setRooms(Array.isArray(res.data) ? res.data : [])
    })
    getNextNumber().then((res) => {
      if (res.ok && res.data?.number) {
        setNumber(res.data.number)
        setAutoNumberChecked(true)
      }
    })
  }, [open])

  const selectedEpc = useMemo(() => tagIds.map((t) => t.toLowerCase()), [tagIds])

  const search = async (q: string) => {
    setItemQuery(q)
    if (!q.trim()) {
      setItemResults([])
      return
    }
    setSearchingItem(true)
    const res = await searchItems(q.trim())
    if (res.ok) setItemResults(res.data?.data || [])
    setSearchingItem(false)
  }

  const submit = async () => {
    if (selectedEpc.length === 0) return toast.warning('Tidak ada tag untuk didaftarkan')
    if (!item) return toast.warning('Pilih jenis barang terlebih dahulu')
    setBusy(true)
    try {
      const res = await registerTags({
        tag_ids: selectedEpc.join(','),
        itembyhospital_id: item.id_item,
        number: number.trim() || undefined,
        room_id: Number(roomId) || 1,
      })
      if (res.ok) {
        toast.success(res.data?.message || 'Tag berhasil didaftarkan')
        onRegistered?.()
        onClose()
        setItem(null)
        setNumber('')
      } else {
        toast.error(res.message || 'Gagal daftarkan tag')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Modal open={open} onClose={onClose} title={`Daftarkan Tag (${selectedEpc.length})`} width="max-w-xl">
        <div className="space-y-4 py-1">
          <div className="rounded-xl bg-gray-50 border border-gray-100 px-4 py-3">
            <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide">TAG yang dipilih</label>
            <div className="max-h-[90px] overflow-y-auto mt-1.5 flex flex-wrap gap-1.5">
              {selectedEpc.length === 0 ? (
                <span className="text-xs text-gray-400">Tidak ada tag</span>
              ) : (
                selectedEpc.map((epc, i) => (
                  <span key={`${epc}-${i}`} className="font-mono text-[11px] px-2 py-0.5 rounded-md bg-white border border-gray-200 text-gray-700">
                    {epc}
                  </span>
                ))
              )}
            </div>
          </div>

          <div>
            <label className="label">Jenis Barang</label>
            <button
              onClick={() => setShowPicker(true)}
              className="w-full input text-left flex items-center justify-between"
            >
              <span className={item ? 'text-gray-800' : 'text-gray-400'}>
                {item ? item.readable : 'Pilih jenis barang...'}
              </span>
              <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </button>
            {item && (
              <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                {[item.part, item.size].filter(Boolean).map((t) => (
                  <span key={t} className="text-[11px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 font-medium">
                    {t}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Nomor {autoNumberChecked && !number ? '(auto)' : ''}</label>
              <input value={number} onChange={(e) => setNumber(e.target.value)} className="input" placeholder="auto" />
            </div>
            <div>
              <label className="label">Ruangan</label>
              <select value={roomId} onChange={(e) => setRoomId(e.target.value)} className="input">
                {rooms.map((r) => (
                  <option key={r.id_room} value={r.id_room}>
                    {r.room}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-xl bg-amber-50 border border-amber-100 px-4 py-3">
            <p className="text-xs text-amber-700">Tag akan berstatus <span className="font-semibold">{defaultStatusLabel} ({defaultStatus})</span>.</p>
          </div>
        </div>

        <div className="flex justify-end gap-3 mt-5 pt-4 border-t border-gray-100">
          <button onClick={onClose} className="btn" disabled={busy}>
            Batal
          </button>
          <button
            onClick={submit}
            disabled={busy || selectedEpc.length === 0 || !item}
            className="btn-primary"
          >
            {busy ? 'Mendaftarkan...' : 'Daftarkan'}
          </button>
        </div>
      </Modal>

      <Modal open={showPicker} onClose={() => setShowPicker(false)} title="Pilih Jenis Barang" width="max-w-2xl">
        <div className="relative mb-4">
          <span className="absolute inset-y-0 left-3 flex items-center text-gray-400">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
            </svg>
          </span>
          <input
            value={itemQuery}
            onChange={(e) => search(e.target.value)}
            autoFocus
            placeholder="Cari barang... (nama / part / size)"
            className="input pl-9"
          />
          {searchingItem && <span className="absolute right-3 top-2.5 text-xs text-gray-400">Mencari...</span>}
        </div>

        <div className="max-h-[340px] overflow-y-auto border border-gray-100 rounded-xl divide-y divide-gray-50">
          {itemResults.length === 0 ? (
            <p className="text-center text-sm text-gray-400 py-10">Ketik untuk mencari barang</p>
          ) : (
            itemResults.map((it) => (
              <button
                key={it.id_item}
                onClick={() => {
                  setItem(it)
                  setShowPicker(false)
                }}
                className="w-full flex items-center justify-between px-4 py-3 hover:bg-emerald-50/50 transition-colors text-left"
              >
                <div>
                  <p className="text-sm font-medium text-gray-800">{it.readable}</p>
                  <p className="text-xs text-gray-400">
                    {it.part} · {it.size} {it.tag_count !== undefined && `· ${it.tag_count} tag`}
                  </p>
                </div>
                <span className="text-emerald-600 text-xs font-medium">Pilih →</span>
              </button>
            ))
          )}
        </div>
      </Modal>
    </>
  )
}
