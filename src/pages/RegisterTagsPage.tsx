import { useState, useEffect } from 'react'
import ScannerPanel, { TagRow } from '../components/scanner/ScannerPanel'
import { Modal } from '../components/ui/badges'
import { toast } from '../components/ui/toast'
import { registerTags, searchItems, getNextNumber, getRooms } from '../services/rfidData'
import { ItemInfo } from '../types'
import { useAppConfig, useStatusLabel, useWarehouseStatuses } from '../store/appConfig'
import { getStatusCodeBySlug } from '../config/config'

export default function RegisterTagsPage() {
  const appConfig = useAppConfig()
  const statusLabel = useStatusLabel()
  const warehouseStatuses = useWarehouseStatuses()
  const defaultStatus = warehouseStatuses[0] || getStatusCodeBySlug('gudang_logistik') || 'GD'
  const defaultStatusLabel = statusLabel(defaultStatus, 'Gudang')
  const [tags, setTags] = useState<TagRow[]>([])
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
    getRooms().then((res) => {
      if (res.ok) setRooms(Array.isArray(res.data) ? res.data : [])
    })
    getNextNumber().then((res) => {
      if (res.ok && res.data?.number) {
        setNumber(res.data.number)
        setAutoNumberChecked(true)
      }
    })
  }, [])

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

  const unregistered = tags.filter((t) => t.registered === false).map((t) => t.epc)

  const submit = async () => {
    if (unregistered.length === 0) return toast.warning('Tidak ada tag belum terdaftar')
    if (!item) return toast.warning('Pilih jenis barang terlebih dahulu')
    setBusy(true)
    try {
      const res = await registerTags({
        tag_ids: unregistered.join(','),
        itembyhospital_id: item.id_item,
        number: number.trim() || undefined,
        room_id: Number(roomId) || 1,
      })
      if (res.ok) {
        toast.success(res.data?.message || 'Tag berhasil didaftarkan')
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
    <div className="space-y-5 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-gray-800 tracking-tight">
          {appConfig.content('title_register_tags', 'Daftarkan Tag')}
        </h1>
        <p className="text-sm text-gray-500 mt-1">
          {appConfig.content('subtitle_register_tags', 'Scan tag baru (belum terdaftar), pilih jenis barang, lalu daftarkan ke sistem.')}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2">
          <ScannerPanel onTagsChange={setTags} />
        </div>

        {/* Register panel */}
        <div className="space-y-4">
          <div className="card p-5">
            <h2 className="font-semibold text-gray-800 mb-4">Form Pendaftaran</h2>

            {/* Item picker */}
            <div className="mb-4">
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
                  {item.part && <Badge text={item.part} />}
                  {item.size && <Badge text={item.size} />}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 mb-4">
              <div>
                <label className="label">
                  Nomor {autoNumberChecked && !number ? '(auto)' : ''}
                </label>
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

            <div className="rounded-xl bg-amber-50 border border-amber-100 px-4 py-3 mb-4">
              <p className="text-xs text-amber-700">
                <span className="font-semibold">{unregistered.length}</span> tag siap didaftarkan.
                {tags.length > 0 && (
                  <span className="text-amber-500"> ({tags.filter((t) => t.registered === true).length} sudah terdaftar)</span>
                )}
              </p>
            </div>

            <button onClick={submit} disabled={busy || unregistered.length === 0 || !item} className="btn-primary w-full">
              {busy ? 'Mendaftarkan...' : `Daftarkan Tag (${unregistered.length})`}
            </button>
          </div>

          <div className="card p-5">
            <h3 className="text-sm font-semibold text-gray-700 mb-3">Petunjuk</h3>
            <ul className="space-y-2 text-xs text-gray-500 list-disc pl-4">
              <li>Scan tag yang belum memiliki data barang (epc berwarna merah).</li>
              <li>Pilih jenis barang yang sesuai.</li>
              <li>Nomor otomatis terisi bila dikosongkan.</li>
              <li>Tag terdaftar akan berstatus <span className="text-gray-700 font-medium">{defaultStatusLabel} ({defaultStatus})</span>.</li>
            </ul>
          </div>
        </div>
      </div>

      {/* Item picker modal */}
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
    </div>
  )
}

function Badge({ text }: { text: string }) {
  return (
    <span className="text-[11px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 font-medium">{text}</span>
  )
}
