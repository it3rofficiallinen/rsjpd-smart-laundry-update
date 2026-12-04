export function formatDuration(hours: number): string {
  if (!hours || hours <= 0) return '-'
  // Aturan: >= 48 jam tampil dalam hari (X hari Y jam), di bawah itu dalam jam
  if (hours >= 48) {
    const days = Math.floor(hours / 24)
    const rem = Math.round(hours - days * 24)
    if (rem <= 0) return `${days} hari`
    return `${days} hari ${rem} jam`
  }
  const hrs = Math.round(hours)
  if (hrs < 1) return '< 1 jam'
  return `${hrs} jam`
}

const BULAN_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
]

function toDateSafe(input?: string | number | Date): Date | null {
  if (input === undefined || input === null || input === '') return new Date()
  // Tanggal tanpa jam (YYYY-MM-DD) dibaca sebagai waktu lokal, bukan UTC.
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)) {
    const d = new Date(`${input}T00:00:00`)
    return Number.isNaN(d.getTime()) ? null : d
  }
  const d = input instanceof Date ? input : new Date(input)
  return Number.isNaN(d.getTime()) ? null : d
}

/** Tanggal Indonesia tanpa jam, contoh: "27 Oktober 2026". */
export function formatTanggalId(input?: string | number | Date): string {
  const d = toDateSafe(input)
  if (!d) return typeof input === 'string' ? input : '-'
  return `${d.getDate()} ${BULAN_ID[d.getMonth()]} ${d.getFullYear()}`
}

/** Tanggal + jam Indonesia, contoh: "27 Oktober 2026 16:05". */
export function formatTanggalWaktuId(input?: string | number | Date): string {
  const d = toDateSafe(input)
  if (!d) return typeof input === 'string' ? input : '-'
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${formatTanggalId(d)} ${hh}:${mm}`
}

/**
 * Label nama barang untuk baris/tag RFID.
 * Urutan: part, readable (nama barang), size, number.
 * `number` diambil dari tagid_itemtagid.number pada respons API.
 */
export function formatItemLabel(item: {
  part?: string | null
  readable?: string | null
  item_name?: string | null
  size?: string | null
  number?: string | number | null
}): string {
  return [item.part, item.readable ?? item.item_name, item.size, item.number]
    .map((v) => (v === undefined || v === null ? '' : String(v).trim()))
    .filter(Boolean)
    .join(' ')
}
