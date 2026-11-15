import { useState, useEffect, useMemo, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  getStatusDetailGrouped,
  getStatusDetailCategory,
  getStatusDetailItem,
  getStatuses,
  getRooms,
  adminUpdateTag,
  doUpdateStatusBulk,
} from '../services/rfidData'
import { getStatusMeta } from '../config/config'
import { StatusBadge, Spinner, EmptyState } from '../components/ui/badges'
import { toast } from '../components/ui/toast'
import { useAuth } from '../store/auth'
import { formatDuration } from '../utils/format'

interface View {
  level: 'categories' | 'items' | 'tags'
  categoryId?: number
  categoryName?: string
  itemId?: number
  itemName?: string
}

const HOUR_FILTERS = [
  { key: 'all', label: 'Semua Lama' },
  { key: '24', label: '≥ 24 jam' },
  { key: '48', label: '≥ 48 jam' },
  { key: '72', label: '≥ 72 jam' },
  { key: '168', label: '≥ 7 hari' },
] as const

function SearchSelect({
  options,
  value,
  onChange,
  placeholder,
}: {
  options: { value: string; label: string }[]
  value: string
  onChange: (v: string) => void
  placeholder?: string
}) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])

  const filtered = q.trim() ? options.filter((o) => o.label.toLowerCase().includes(q.trim().toLowerCase())) : options
  const current = options.find((o) => o.value === value)

  return (
    <div className="relative" ref={ref}>
      <input
        value={open ? q : current ? current.label : ''}
        onChange={(e) => {
          setQ(e.target.value)
          setOpen(true)
        }}
        onFocus={() => {
          setOpen(true)
          setQ('')
        }}
        placeholder={placeholder || 'Cari & pilih...'}
        className="input !py-1.5 !text-xs w-56"
      />
      {open && (
        <div className="absolute z-50 mt-1 w-full max-h-56 overflow-y-auto bg-white rounded-lg border border-gray-200 shadow-lg">
          {filtered.length === 0 ? (
            <p className="px-3 py-2 text-xs text-gray-400">Tidak ada pilihan</p>
          ) : (
            filtered.map((o) => (
              <button
                key={o.value}
                onClick={() => {
                  onChange(o.value)
                  setOpen(false)
                  setQ('')
                }}
                className={`w-full text-left px-3 py-2 text-xs hover:bg-gray-50 ${o.value === value ? 'text-emerald-700 font-semibold bg-emerald-50/50' : 'text-gray-700'}`}
              >
                {o.label}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}

export default function StatusDetailPage() {
  const { statusCode } = useParams()
  const navigate = useNavigate()
  const { isAdmin } = useAuth()
  const admin = isAdmin()

  const [view, setView] = useState<View>({ level: 'categories' })
  const [categories, setCategories] = useState<any[]>([])
  const [items, setItems] = useState<any[]>([])
  const [tags, setTags] = useState<any[]>([])
  const [label, setLabel] = useState('')
  const [loading, setLoading] = useState(true)

  // option lists untuk aksi admin
  const [statusOpts, setStatusOpts] = useState<any[]>([])
  const [roomOpts, setRoomOpts] = useState<any[]>([])

  // search & filter — data barang (items)
  const [itemQuery, setItemQuery] = useState('')
  const [hourFilter, setHourFilter] = useState('all')

  // search & filter — detail barang / tag
  const [tagQuery, setTagQuery] = useState('')
  const [roomFilter, setRoomFilter] = useState('')

  // bulk update status & ruangan (admin)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [bulkStatus, setBulkStatus] = useState('')
  const [bulkRoom, setBulkRoom] = useState('')
  const [updating, setUpdating] = useState(false)

  const code = (statusCode || '').toUpperCase()
  const meta = getStatusMeta(code)

  useEffect(() => {
    if (!code) return
    setLoading(true)
    setView({ level: 'categories' })
    setItems([])
    setTags([])
    setItemQuery('')
    setHourFilter('all')
    setTagQuery('')
    setRoomFilter('')
    setSelected(new Set())
    setBulkStatus('')
    setBulkRoom('')
    getStatusDetailGrouped(code).then((res) => {
      if (res.ok && res.data) {
        setLabel(res.data.label || meta.label)
        setCategories(res.data.categories || [])
      } else {
        setLabel(meta.label)
        setCategories([])
      }
      setLoading(false)
    })
  }, [code])

  // opsi status & ruangan untuk aksi admin
  useEffect(() => {
    getStatuses().then((res) => {
      if (res.ok && res.data?.statuses) setStatusOpts(res.data.statuses)
    })
    getRooms().then((res) => {
      if (res.ok && Array.isArray(res.data)) setRoomOpts(res.data)
    })
  }, [])

  const openCategory = async (c: any) => {
    setLoading(true)
    setView({ level: 'items', categoryId: c.category_id, categoryName: c.category_name })
    setItemQuery('')
    setHourFilter('all')
    const res = await getStatusDetailCategory(code, c.category_id)
    setItems(res.ok && res.data?.items ? res.data.items : [])
    setLoading(false)
  }

  const openItem = async (it: any) => {
    if (!view.categoryId || !view.categoryName) return
    setLoading(true)
    setView({ level: 'tags', categoryId: view.categoryId, categoryName: view.categoryName, itemId: it.id_item, itemName: it.item_name })
    setTagQuery('')
    setRoomFilter('')
    setSelected(new Set())
    setBulkStatus('')
    setBulkRoom('')
    const res = await getStatusDetailItem(code, it.id_item)
    setTags(res.ok && res.data?.tags ? res.data.tags : [])
    setLoading(false)
  }

  const reloadTags = async () => {
    if (!view.itemId) return
    const res = await getStatusDetailItem(code, view.itemId)
    setTags(res.ok && res.data?.tags ? res.data.tags : [])
  }

  const back = () => {
    if (view.level === 'tags') {
      setView({ level: 'items', categoryId: view.categoryId, categoryName: view.categoryName })
      setTags([])
      setSelected(new Set())
      setBulkStatus('')
      setBulkRoom('')
    } else if (view.level === 'items') {
      setView({ level: 'categories' })
      setItems([])
    }
  }

  const breadcrumb = () => {
    const parts = [
      <button key="a" onClick={() => setView({ level: 'categories' })} className="text-gray-500 hover:text-gray-800 transition-colors">
        {label}
      </button>,
    ]
    if (view.level === 'items' || view.level === 'tags') {
      parts.push(
        <span key="b" className="text-gray-300">/</span>,
        <button key="c" onClick={() => openCategoryFromCrumb()} className="text-gray-500 hover:text-gray-800 transition-colors">
          {view.categoryName}
        </button>,
      )
    }
    if (view.level === 'tags') {
      parts.push(
        <span key="d" className="text-gray-300">/</span>,
        <span key="e" className="text-gray-800 font-medium">{view.itemName}</span>,
      )
    }
    return parts
  }

  const openCategoryFromCrumb = () => {
    const cat = categories.find((c) => c.category_id === view.categoryId)
    if (cat) openCategory(cat)
  }

  // Filtering data barang
  const filteredItems = useMemo(() => {
    const q = itemQuery.trim().toLowerCase()
    const minH = Number(hourFilter)
    return items.filter((it) => {
      const text = [it.item_name, it.part, it.size].filter(Boolean).join(' ').toLowerCase()
      if (q && !text.includes(q)) return false
      if (hourFilter !== 'all') {
        const h = Number(it.hours_in_area) || 0
        if (h < minH) return false
      }
      return true
    })
  }, [items, itemQuery, hourFilter])

  // Filtering tag
  const roomFilterOpts = useMemo(() => {
    const map = new Map<string, string>()
    tags.forEach((t) => {
      if (t.room_name) map.set(t.room_name, t.room_name)
    })
    return Array.from(map.values()).sort()
  }, [tags])

  const filteredTags = useMemo(() => {
    const q = tagQuery.trim().toLowerCase()
    return tags.filter((t) => {
      if (roomFilter && t.room_name !== roomFilter) return false
      if (!q) return true
      const text = [t.tag_id, t.number, t.room_name, t.item_name].filter(Boolean).join(' ').toLowerCase()
      return text.includes(q)
    })
  }, [tags, tagQuery, roomFilter])

  const allChecked = filteredTags.length > 0 && filteredTags.every((t) => selected.has(t.tag_id))
  const someChecked = filteredTags.some((t) => selected.has(t.tag_id))

  const toggleTag = (tagId: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(tagId)) next.delete(tagId)
      else next.add(tagId)
      return next
    })
  }

  const toggleAll = () => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (allChecked) {
        filteredTags.forEach((t) => next.delete(t.tag_id))
      } else {
        filteredTags.forEach((t) => next.add(t.tag_id))
      }
      return next
    })
  }

  const applyBulk = async () => {
    if (selected.size === 0) return
    if (!bulkStatus && !bulkRoom) {
      toast.warning('Pilih status atau ruangan baru terlebih dahulu')
      return
    }
    setUpdating(true)
    const tagIds = Array.from(selected)
    try {
      if (bulkStatus && !bulkRoom) {
        const res = await doUpdateStatusBulk(tagIds, bulkStatus)
        if (!res.ok) throw new Error(res.message || 'Gagal memperbarui status')
      } else {
        const data: { room_id?: number; statusItem_id?: string } = {
          ...(bulkStatus ? { statusItem_id: bulkStatus } : {}),
          ...(bulkRoom ? { room_id: Number(bulkRoom) } : {}),
        }
        for (const id of tagIds) {
          const res = await adminUpdateTag(id, data)
          if (!res.ok) throw new Error(res.message || `Gagal memperbarui tag ${id}`)
        }
      }
      toast.success(`${tagIds.length} tag berhasil diperbarui`)
      setSelected(new Set())
      setBulkStatus('')
      setBulkRoom('')
      await reloadTags()
    } catch (e: any) {
      toast.error(e?.message || 'Gagal memperbarui tag')
    } finally {
      setUpdating(false)
    }
  }

  return (
    <div className="space-y-5 animate-fade-in">
      <div>
        <button onClick={() => navigate('/')} className="text-xs text-gray-400 hover:text-gray-600 mb-2 inline-flex items-center gap-1 transition-colors">
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
          </svg>
          Dashboard
        </button>
        <div className="flex items-center gap-3">
          <StatusBadge code={code} label={label} />
          <h1 className="text-2xl font-bold text-gray-800 tracking-tight">{label}</h1>
        </div>
        <p className="text-sm text-gray-500 mt-2 text-sm breadcrumb flex items-center gap-1.5">{breadcrumb()}</p>
      </div>

      {loading ? (
        <div className="flex justify-center py-20"><Spinner size={32} /></div>
      ) : view.level === 'categories' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {categories.length === 0 ? (
            <div className="md:col-span-2 xl:col-span-3 card"><EmptyState title="Belum ada data pada status ini" /></div>
          ) : (
            categories.map((c, i) => (
              <button
                key={c.category_id}
                onClick={() => openCategory(c)}
                className="card p-5 text-left transition-all duration-200 hover:shadow-card-hover hover:-translate-y-0.5 animate-fade-in-up"
                style={{ animationDelay: `${i * 40}ms` }}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-gray-800">{c.category_name}</p>
                    <p className="text-xs text-gray-400 mt-0.5">Kategori produk</p>
                  </div>
                  <div
                    className="flex items-center justify-center w-14 h-14 rounded-xl text-xl font-bold"
                    style={{ backgroundColor: meta.bg, color: meta.color }}
                  >
                    {c.tag_count}
                  </div>
                </div>
                <div className="flex items-center justify-between mt-4">
                  <span className="text-xs text-gray-400">{c.tag_count} tag</span>
                  <span className="text-xs text-emerald-600 font-medium inline-flex items-center gap-1">
                    Lihat <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" /></svg>
                  </span>
                </div>
              </button>
            ))
          )}
        </div>
      ) : view.level === 'items' ? (
        <div className="card overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100 flex items-center gap-3">
            <button onClick={back} className="btn-secondary !py-1.5 !px-3 !text-xs">
              ← Kembali
            </button>
            <h2 className="font-semibold text-gray-800">Barang · {view.categoryName}</h2>
          </div>
          {/* Search & filter data barang */}
          <div className="flex flex-wrap items-center gap-2 px-5 py-3 border-b border-gray-100">
            <input
              value={itemQuery}
              onChange={(e) => setItemQuery(e.target.value)}
              placeholder="Cari nama barang / part / ukuran..."
              className="input !py-1.5 !text-xs w-60"
            />
            <select value={hourFilter} onChange={(e) => setHourFilter(e.target.value)} className="input !py-1.5 !text-xs w-auto">
              {HOUR_FILTERS.map((f) => (
                <option key={f.key} value={f.key}>{f.label}</option>
              ))}
            </select>
            <span className="text-xs text-gray-400 ml-auto">{filteredItems.length} barang</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200">
                  <th className="table-header">Barang</th>
                  <th className="table-header">Part</th>
                  <th className="table-header">Size</th>
                  <th className="table-header text-center">Jumlah Tag</th>
                  <th className="table-header">Lama di Area</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.length === 0 ? (
                  <tr><td colSpan={6} className="py-10 text-center text-sm text-gray-400">Tidak ada barang yang cocok</td></tr>
                ) : (
                  filteredItems.map((it) => (
                    <tr
                      key={it.id_item}
                      onClick={() => openItem(it)}
                      className="border-b border-gray-50 hover:bg-gray-50 transition-colors cursor-pointer"
                      title={`Buka detail tag ${it.item_name}`}
                    >
                      <td className="table-cell font-medium text-gray-800">{it.item_name}</td>
                      <td className="table-cell">{it.part || '-'}</td>
                      <td className="table-cell">{it.size || '-'}</td>
                      <td className="table-cell text-center text-sm font-semibold text-gray-800 tabular-nums">{it.tag_count}</td>
                      <td className="table-cell">{it.hours_in_area != null ? formatDuration(Number(it.hours_in_area)) : '-'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100 flex items-center gap-3">
            <button onClick={back} className="btn-secondary !py-1.5 !px-3 !text-xs">
              ← Kembali
            </button>
            <h2 className="font-semibold text-gray-800">Tag · {view.itemName}</h2>
            <span className="text-xs text-gray-400 ml-auto">{filteredTags.length} tag</span>
          </div>
          {/* Search & filter detail barang / tag */}
          <div className="flex flex-wrap items-center gap-2 px-5 py-3 border-b border-gray-100">
            <input
              value={tagQuery}
              onChange={(e) => setTagQuery(e.target.value)}
              placeholder="Cari tag ID / nomor / ruangan..."
              className="input !py-1.5 !text-xs w-64"
            />
            <select value={roomFilter} onChange={(e) => setRoomFilter(e.target.value)} className="input !py-1.5 !text-xs w-auto">
              <option value="">Semua Ruangan</option>
              {roomFilterOpts.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
          {/* Aksi bulk update (admin) */}
          {admin && (
            <div className="flex flex-wrap items-center gap-2 px-5 py-3 border-b border-gray-100 bg-emerald-50/50">
              <span className="text-xs font-semibold text-emerald-700">{selected.size} tag dipilih</span>
              <select value={bulkStatus} onChange={(e) => setBulkStatus(e.target.value)} className="input !py-1.5 !text-xs w-auto">
                <option value="">Status: biarkan</option>
                {statusOpts.map((s) => (
                  <option key={s.statusItem} value={s.statusItem}>{s.readable} ({s.statusItem})</option>
                ))}
              </select>
              <SearchSelect
                options={roomOpts.map((r) => ({ value: String(r.id_room), label: r.room }))}
                value={bulkRoom}
                onChange={(v) => setBulkRoom(v)}
                placeholder="Cari & pilih ruangan..."
              />
              {bulkRoom && (
                <button
                  onClick={() => setBulkRoom('')}
                  className="text-xs text-gray-400 hover:text-gray-600"
                  title="Biarkan ruangan tetap"
                >
                  ✕
                </button>
              )}
              <button onClick={applyBulk} disabled={updating || selected.size === 0} className="btn-primary !py-1.5 !px-3 !text-xs disabled:opacity-40">
                {updating ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
              <button
                onClick={() => { setSelected(new Set()); setBulkStatus(''); setBulkRoom('') }}
                className="btn-secondary !py-1.5 !px-3 !text-xs"
              >
                Batal
              </button>
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px]">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200">
                  <th className="table-header w-10">No</th>
                  {admin && (
                    <th className="table-header w-10 text-center">
                      <input
                        type="checkbox"
                        className="accent-emerald-600 cursor-pointer"
                        checked={allChecked}
                        ref={(el) => {
                          if (el) el.indeterminate = someChecked && !allChecked
                        }}
                        onChange={toggleAll}
                        title="Pilih semua"
                      />
                    </th>
                  )}
                  <th className="table-header">Tag ID (EPC)</th>
                  <th className="table-header">Number</th>
                  <th className="table-header">Room</th>
                  <th className="table-header text-center">Washing</th>
                  <th className="table-header">Lama di Area</th>
                </tr>
              </thead>
              <tbody>
                {filteredTags.length === 0 ? (
                  <tr><td colSpan={admin ? 7 : 6} className="py-10 text-center text-sm text-gray-400">Tidak ada tag</td></tr>
                ) : (
                  filteredTags.map((t, i) => (
                    <tr key={t.tag_id} className="border-b border-gray-50 hover:bg-gray-50 transition-colors">
                      <td className="table-cell">{i + 1}</td>
                      {admin && (
                        <td className="table-cell text-center">
                          <input
                            type="checkbox"
                            className="accent-emerald-600 cursor-pointer"
                            checked={selected.has(t.tag_id)}
                            onChange={() => toggleTag(t.tag_id)}
                          />
                        </td>
                      )}
                      <td className="table-cell font-mono text-xs">{t.tag_id.toLowerCase()}</td>
                      <td className="table-cell">{t.number || '-'}</td>
                      <td className="table-cell">{t.room_name || '-'}</td>
                      <td className="table-cell text-center tabular-nums">{t.washing ?? 0}×</td>
                      <td className="table-cell">{t.hours_in_area != null ? formatDuration(Number(t.hours_in_area)) : '-'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
