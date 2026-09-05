import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { getStatusDetailGrouped, getStatusDetailCategory, getStatusDetailItem } from '../services/rfidData'
import { getStatusMeta } from '../config/config'
import { StatusBadge, Spinner, EmptyState } from '../components/ui/badges'
import { formatDateTime } from '../services/auth'
import { formatDuration } from '../utils/format'

interface View {
  level: 'categories' | 'items' | 'tags'
  categoryId?: number
  categoryName?: string
  itemId?: number
  itemName?: string
}

export default function StatusDetailPage() {
  const { statusCode } = useParams()
  const navigate = useNavigate()
  const [view, setView] = useState<View>({ level: 'categories' })
  const [categories, setCategories] = useState<any[]>([])
  const [items, setItems] = useState<any[]>([])
  const [tags, setTags] = useState<any[]>([])
  const [label, setLabel] = useState('')
  const [loading, setLoading] = useState(true)

  const code = (statusCode || '').toUpperCase()
  const meta = getStatusMeta(code)

  useEffect(() => {
    if (!code) return
    setLoading(true)
    setView({ level: 'categories' })
    setItems([])
    setTags([])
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

  const openCategory = async (c: any) => {
    setLoading(true)
    setView({ level: 'items', categoryId: c.category_id, categoryName: c.category_name })
    const res = await getStatusDetailCategory(code, c.category_id)
    setItems(res.ok && res.data?.items ? res.data.items : [])
    setLoading(false)
  }

  const openItem = async (it: any) => {
    if (!view.categoryId || !view.categoryName) return
    setLoading(true)
    setView({ level: 'tags', categoryId: view.categoryId, categoryName: view.categoryName, itemId: it.id_item, itemName: it.item_name })
    const res = await getStatusDetailItem(code, it.id_item)
    setTags(res.ok && res.data?.tags ? res.data.tags : [])
    setLoading(false)
  }

  const back = () => {
    if (view.level === 'tags') {
      setView({ level: 'items', categoryId: view.categoryId, categoryName: view.categoryName })
      setTags([])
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
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200">
                  <th className="table-header">Barang</th>
                  <th className="table-header">Part</th>
                  <th className="table-header">Size</th>
                  <th className="table-header text-center">Jumlah Tag</th>
                  <th className="table-header">Lama di Area</th>
                  <th className="table-header"></th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr><td colSpan={6} className="py-10 text-center text-sm text-gray-400">Tidak ada barang pada kategori ini</td></tr>
                ) : (
                  items.map((it) => (
                    <tr key={it.id_item} className="border-b border-gray-50 hover:bg-gray-50 transition-colors">
                      <td className="table-cell font-medium text-gray-800">{it.item_name}</td>
                      <td className="table-cell">{it.part || '-'}</td>
                      <td className="table-cell">{it.size || '-'}</td>
                      <td className="table-cell text-center text-sm font-semibold text-gray-800 tabular-nums">{it.tag_count}</td>
                      <td className="table-cell">{it.hours_in_area != null ? formatDuration(Number(it.hours_in_area)) : '-'}</td>
                      <td className="table-cell">
                        <button onClick={() => openItem(it)} className="text-xs text-emerald-600 font-medium hover:underline">
                          Lihat tag →
                        </button>
                      </td>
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
            <span className="text-xs text-gray-400 ml-auto">{tags.length} tag</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200">
                  <th className="table-header">No</th>
                  <th className="table-header">Tag ID (EPC)</th>
                  <th className="table-header">Number</th>
                  <th className="table-header">Room</th>
                  <th className="table-header text-center">Washing</th>
                  <th className="table-header">Lama di Area</th>
                </tr>
              </thead>
              <tbody>
                {tags.length === 0 ? (
                  <tr><td colSpan={6} className="py-10 text-center text-sm text-gray-400">Tidak ada tag</td></tr>
                ) : (
                  tags.map((t, i) => (
                    <tr key={t.tag_id} className="border-b border-gray-50 hover:bg-gray-50 transition-colors">
                      <td className="table-cell">{i + 1}</td>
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