import type { TagRow } from '../types'
import type { PrintItem, PrintMeta } from './print'
import { formatTanggalId, formatTanggalWaktuId } from '../utils/format'

// Mengubah baris hasil scan (TagRow) menjadi item yang siap dicetak.

export function printItemFromRow(row: TagRow): PrintItem {
  const name = [row.item_name].filter(Boolean).join(' ').trim()
  return {
    epc: row.epc,
    name: name || undefined,
    size: row.size || undefined,
    number: row.number,
    washing: row.washing,
    registered: row.registered,
    status: row.status_readable || row.status_code,
  }
}

export function printItemsFromRows(rows: TagRow[]): PrintItem[] {
  return rows.filter((r) => !!r.epc).map(printItemFromRow)
}

export function printDateLabel(iso?: string): string {
  // Tanpa tanggal eksplisit → pakai waktu sekarang (tanggal + jam).
  if (!iso) return formatTanggalWaktuId()
  const d = new Date(iso.length <= 10 ? `${iso}T00:00:00` : iso)
  if (Number.isNaN(d.getTime())) return iso || '-'
  return formatTanggalId(d)
}

export function printMeta(entries: (PrintMeta | null | undefined | false)[]): PrintMeta[] {
  return entries.filter((e): e is PrintMeta => !!e && !!e.value && e.value !== '-')
}

export function metaEntry(label: string, value?: string | number | null): PrintMeta | null {
  if (value === undefined || value === null) return null
  const text = String(value).trim()
  if (!text || text === '-') return null
  return { label, value: text }
}
