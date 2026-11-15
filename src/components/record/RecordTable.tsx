import { useMemo, useState } from 'react'
import { EmptyState } from '../ui/badges'

export interface RecordColumn<T = any> {
  key: string
  header: string
  align?: 'left' | 'center' | 'right'
  className?: string
  searchable?: boolean
  render?: (row: any, index: number) => React.ReactNode
}

interface RecordTableProps<T> {
  rows: T[]
  columns: RecordColumn<T>[]
  searchPlaceholder?: string
  emptyText?: string
  numbering?: boolean
  defaultPageSize?: number
  headerExtra?: React.ReactNode
  onRowClick?: (row: any, index: number) => void
  rowTitle?: (row: any) => string | undefined
}

const PAGE_SIZES = [5, 10, 25, 50, 100]

function alignClass(align?: string): string {
  if (align === 'center') return 'text-center'
  if (align === 'right') return 'text-right'
  return ''
}

export default function RecordTable<T>({
  rows,
  columns,
  searchPlaceholder = 'Cari...',
  emptyText = 'Tidak ada data',
  numbering = false,
  defaultPageSize = 5,
  headerExtra,
  onRowClick,
  rowTitle,
}: RecordTableProps<T>) {
  const [q, setQ] = useState('')
  const [size, setSize] = useState(defaultPageSize)
  const [page, setPage] = useState(1)

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase()
    if (!term) return rows
    return rows.filter((row) => {
      const haystack = columns
        .filter((col) => col.searchable !== false)
        .map((col) => (row as Record<string, unknown>)[col.key])
        .filter((v): v is string | number => v != null)
        .join(' ')
        .toLowerCase()
      return haystack.includes(term)
    })
  }, [rows, q, columns])

  const pageCount = Math.max(1, Math.ceil(filtered.length / size))
  const safePage = Math.min(page, pageCount)
  const slice = filtered.slice((safePage - 1) * size, (safePage - 1) * size + size)

  const rePage = (p: number) => setPage(Math.max(1, Math.min(p, pageCount)))

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3 print:hidden">
        <input
          className="input w-56"
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setPage(1)
          }}
          placeholder={searchPlaceholder}
        />
        <div className="flex items-center gap-2">
          {headerExtra}
          <select
            className="input w-auto"
            value={size}
            onChange={(e) => {
              setSize(Number(e.target.value))
              setPage(1)
            }}
          >
            {PAGE_SIZES.map((s) => (
              <option key={s} value={s}>
                {s} / halaman
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100">
              {numbering && <th className="table-header w-10 text-gray-400">No</th>}
              {columns.map((c) => (
                <th key={c.key} className={`table-header ${alignClass(c.align)} ${c.className || ''}`}>
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {slice.map((row, i) => (
              <tr
                key={i}
                onClick={
                  onRowClick
                    ? (e) => {
                        const t = (e.target as HTMLElement).closest('input, button, a, select, label, textarea')
                        if (t) return
                        onRowClick(row, i)
                      }
                    : undefined
                }
                title={rowTitle ? rowTitle(row) : undefined}
                className={`transition-colors ${onRowClick ? 'hover:bg-gray-50/60 cursor-pointer' : 'hover:bg-gray-50/60'}`}
              >
                {numbering && <td className="table-cell text-gray-400 tabular-nums">{(safePage - 1) * size + i + 1}</td>}
                {columns.map((c) => (
                  <td key={c.key} className={`table-cell ${alignClass(c.align)} ${c.className || ''}`}>
                    {c.render ? (
                      c.render(row, i)
                    ) : (row as Record<string, unknown>)[c.key] != null ? (
                      String((row as Record<string, unknown>)[c.key])
                    ) : (
                      '-'
                    )}
                  </td>
                ))}
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={columns.length + (numbering ? 1 : 0)}>
                  <EmptyState title={emptyText} />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100">
        <span className="text-xs text-gray-400 tabular-nums">{filtered.length} data</span>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => rePage(safePage - 1)}
            disabled={safePage <= 1}
            className="px-2.5 py-1 rounded-md text-xs text-slate-500 hover:bg-gray-100 disabled:opacity-30 transition-colors"
          >
            ‹
          </button>
          {Array.from({ length: Math.min(pageCount, 7) }, (_, i) => {
            const first = Math.max(1, Math.min(safePage - 3, pageCount - 6))
            return first + i
          }).map((p) => (
            <button
              key={p}
              onClick={() => rePage(p)}
              className={`w-7 h-7 rounded-md text-xs font-medium transition-colors ${
                p === safePage ? 'bg-primary text-white' : 'text-slate-500 hover:bg-gray-100'
              }`}
            >
              {p}
            </button>
          ))}
          <button
            onClick={() => rePage(safePage + 1)}
            disabled={safePage >= pageCount}
            className="px-2.5 py-1 rounded-md text-xs text-slate-500 hover:bg-gray-100 disabled:opacity-30 transition-colors"
          >
            ›
          </button>
        </div>
      </div>
    </div>
  )
}
