import type {
  BluetoothDeviceInfo,
  BluetoothPairResult,
  BluetoothPrinterResult,
  BluetoothScanResult,
  PrinterInfo,
} from '../types/electron'
import { formatTanggalWaktuId } from '../utils/format'

// ---------------------------------------------------------------------------
// Layanan cetak: membuat dokumen HTML (thermal 58/80 mm atau kertas A4/F4)
// lalu mengirimkannya ke main process Electron untuk dicetak langsung.
// ---------------------------------------------------------------------------

export type PrintPaper = 'A4' | 'F4' | '58' | '80'

export interface PrintItem {
  epc: string
  name?: string
  size?: string
  number?: string
  washing?: number | null
  registered?: boolean
  status?: string
}

export interface PrintMeta {
  label: string
  value: string
}

export interface PrintDoc {
  title: string
  note?: string
  meta?: PrintMeta[]
  items: PrintItem[]
}

export const PRINT_PAPERS: { key: PrintPaper; label: string; device: 'usb' | 'bt' }[] = [
  { key: 'A4', label: 'A4 (210 × 297 mm)', device: 'usb' },
  { key: 'F4', label: 'F4 / Folio (215 × 330 mm)', device: 'usb' },
  { key: '58', label: 'Thermal 58 mm', device: 'bt' },
  { key: '80', label: 'Thermal 80 mm', device: 'bt' },
]

const MM = {
  A4: { width: 210, height: 297 },
  F4: { width: 215, height: 330 },
  '58': { width: 58, height: 200 },
  '80': { width: 80, height: 180 },
}

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function isThermal(paper: PrintPaper): boolean {
  return paper === '58' || paper === '80'
}

/** Perkiraan panjang kertas thermal (mm) berdasarkan jumlah baris. */
export function estimatePrintHeight(doc: PrintDoc, paper: PrintPaper): number {
  if (!isThermal(paper)) return MM[paper].height
  // Perkiraan tinggi tinta + jarak antar baris; sengaja dilebihkan sedikit
  // supaya item terakhir tidak terpotong di printer thermal.
  const perItem = paper === '58' ? 11 : 9.5
  const metaHeight = (doc.meta?.length || 0) * 4.2 + 5
  // Sisa kertas dibuat mepet: cukup beberapa milimeter setelah teks terakhir.
  const base = 30 + metaHeight + doc.items.length * perItem + 8
  return Math.min(3000, Math.max(90, Math.round(base)))
}

function itemName(item: PrintItem): string {
  return [item.name].filter(Boolean).join(' ').trim()
}

function thermalLine(item: PrintItem, index: number): string {
  const parts: string[] = [`${index + 1}. ${item.epc}`]
  if (item.registered === false) {
    parts.push('belum terdaftar')
  } else {
    const name = itemName(item) || 'barang terdaftar'
    const number = item.number ? ` ${item.number}` : ''
    parts.push(`${name}${number}`)
    if (item.washing !== undefined && item.washing !== null) parts.push(`cucian ${item.washing}x`)
  }
  return parts.join(' - ')
}

function thermalHtml(doc: PrintDoc, paper: PrintPaper, preview: boolean): string {
  const width = paper === '58' ? 58 : 80
  const height = estimatePrintHeight(doc, paper)
  const fontSize = paper === '58' ? 9.5 : 10.5
  const meta = (doc.meta || [])
    .map(
      (m) =>
        `<div class="meta"><span>${esc(m.label)}</span><span class="val">${esc(m.value)}</span></div>`,
    )
    .join('')
  const items = doc.items
    .map((item, i) => `<div class="item${item.registered === false ? ' unreg' : ''}">${esc(thermalLine(item, i))}</div>`)
    .join('')

  return `<!doctype html>
<html lang="id"><head><meta charset="utf-8" />
<title>${esc(doc.title)}</title>
<style>
  @page { size: ${width}mm ${height}mm; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #fff; color: #000; }
  body {
    width: ${width}mm;
    padding: 3mm 2.5mm 2mm;
    font-family: "Consolas", "Courier New", monospace;
    font-size: ${fontSize}px;
    line-height: 1.38;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .center { text-align: center; }
  .brand { font-size: ${paper === '58' ? 12 : 13.5}px; font-weight: 700; letter-spacing: .4px; }
  .sub { font-size: ${fontSize - 0.5}px; letter-spacing: .5px; text-transform: uppercase; }
  .hr { border-top: 1px dashed #000; margin: 2.4mm 0; }
  .title { font-weight: 700; font-size: ${fontSize + 1.5}px; text-transform: uppercase; letter-spacing: .3px; }
  .note { font-size: ${fontSize - 0.5}px; margin-top: .6mm; }
  .meta { display: flex; justify-content: space-between; gap: 4mm; font-size: ${fontSize - 0.5}px; }
  .meta .val { text-align: right; font-weight: 600; }
  .items { margin-top: 1mm; }
  .item { margin: 0 0 1.6mm; padding-bottom: 1.4mm; border-bottom: 1px dotted #bbb; word-break: break-word; }
  .item:last-child { border-bottom: 0; }
  .item.unreg { font-weight: 700; }
  .total { display: flex; justify-content: space-between; font-weight: 700; font-size: ${fontSize + 1}px; }
  .thanks { text-align: center; font-size: ${fontSize - 1}px; margin-top: 1.5mm; }
  .no-print { display: none; }
  @media screen {
    html, body { background: #eef1f5; }
    body { margin: 8mm auto; box-shadow: 0 2px 14px rgba(0,0,0,.18); }
    .no-print {
      display: flex; gap: 8px; align-items: center; justify-content: center;
      position: sticky; top: 0; margin: 0 0 8mm; padding: 8px 10px;
      font-family: Arial, sans-serif; font-size: 12px; background: #1f2937; color: #fff;
    }
    .no-print button { padding: 6px 14px; border-radius: 6px; border: 0; background: #10b981; color: #fff; font-weight: 700; cursor: pointer; }
  }
  @media print { .no-print { display: none !important; } }
</style></head>
<body>
  ${preview ? '<div class="no-print"><button onclick="window.print()">Cetak</button><span>Pratinjau — pilih printer & ukuran kertas di dialog cetak</span></div>' : ''}
  <div class="center brand">RSJPD HARAPAN KITA</div>
  <div class="center sub">Smart Laundry</div>
  <div class="hr"></div>
  <div class="center title">${esc(doc.title)}</div>
  ${doc.note ? `<div class="center note">${esc(doc.note)}</div>` : ''}
  <div class="hr"></div>
  ${meta ? `<div>${meta}</div><div class="hr"></div>` : ''}
  <div class="items">${items || '<div class="center">Tidak ada item</div>'}</div>
  <div class="hr"></div>
  <div class="total"><span>TOTAL</span><span>${doc.items.length} item</span></div>
  <div class="thanks">Dicetak: ${esc(formatTanggalWaktuId())}</div>
</body></html>`
}

function sheetHtml(doc: PrintDoc, paper: PrintPaper, preview: boolean): string {
  const size = paper === 'F4' ? '215mm 330mm' : '210mm 297mm'
  const meta = (doc.meta || [])
    .map((m) => `<div class="meta-item"><span class="meta-label">${esc(m.label)}</span><span class="meta-value">${esc(m.value)}</span></div>`)
    .join('')
  const rows = doc.items
    .map((item, i) => {
      const name = itemName(item) || (item.registered === false ? 'Belum terdaftar' : 'Barang terdaftar')
      const status = item.registered === false ? 'Belum terdaftar' : item.status || 'Terdaftar'
      return `<tr class="${item.registered === false ? 'unreg' : ''}">
        <td class="num">${i + 1}</td>
        <td class="mono">${esc(item.epc)}</td>
        <td>${esc(name)}</td>
        <td class="center">${esc(item.number || '-')}</td>
        <td class="center">${item.washing === undefined || item.washing === null ? '-' : `${esc(item.washing)}x`}</td>
        <td>${esc(status)}</td>
      </tr>`
    })
    .join('')

  return `<!doctype html>
<html lang="id"><head><meta charset="utf-8" />
<title>${esc(doc.title)}</title>
<style>
  @page { size: ${size}; margin: 12mm 12mm 14mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #fff; color: #111; }
  body {
    font-family: "Segoe UI", Arial, Helvetica, sans-serif;
    font-size: 11px;
    line-height: 1.45;
    padding: 12mm 12mm 14mm;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 20px; }
  .brand { font-size: 17px; font-weight: 800; letter-spacing: .4px; }
  .brand-sub { font-size: 10.5px; color: #555; margin-top: 2px; letter-spacing: .4px; text-transform: uppercase; }
  .doc-meta { text-align: right; font-size: 10px; color: #555; }
  .rule { border-top: 2px solid #111; margin: 8mm 0 5mm; }
  .title { font-size: 15px; font-weight: 800; text-transform: uppercase; letter-spacing: .5px; }
  .note { font-size: 11px; color: #444; margin-top: 2px; }
  .meta-grid { display: flex; flex-wrap: wrap; gap: 3mm 10mm; margin: 5mm 0; padding: 3mm 4mm; background: #f6f8fa; border: 1px solid #e5e7eb; border-radius: 2mm; }
  .meta-item { display: flex; gap: 2mm; font-size: 10.5px; }
  .meta-label { color: #555; }
  .meta-label::after { content: ":"; }
  .meta-value { font-weight: 600; }
  table.items { width: 100%; border-collapse: collapse; margin-top: 3mm; }
  table.items thead th {
    text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: .4px;
    color: #333; background: #f1f3f5; border-bottom: 1.5px solid #111; padding: 2.4mm 2mm;
  }
  table.items tbody td { padding: 2.2mm 2mm; border-bottom: 1px solid #e5e7eb; vertical-align: top; }
  table.items tbody tr:nth-child(even) td { background: #fafbfc; }
  table.items tbody tr.unreg td { color: #b91c1c; font-weight: 600; }
  table.items td.num, table.items th.num { width: 9mm; text-align: center; }
  table.items td.mono { font-family: "Consolas", "Courier New", monospace; font-size: 10px; white-space: nowrap; }
  table.items .center { text-align: center; }
  .summary { display: flex; justify-content: flex-end; gap: 12mm; margin-top: 5mm; font-size: 12px; }
  .summary b { font-size: 13px; }
  .foot { margin-top: 8mm; padding-top: 3mm; border-top: 1px solid #ddd; display: flex; justify-content: space-between; font-size: 9.5px; color: #666; }
  .no-print { display: none; }
  @media screen {
    html, body { background: #eef1f5; }
    body { max-width: ${paper === 'F4' ? 215 : 210}mm; margin: 0 auto; background: #fff; box-shadow: 0 2px 14px rgba(0,0,0,.18); }
    .no-print {
      display: flex; gap: 10px; align-items: center; justify-content: center;
      position: sticky; top: 0; margin: -12mm -12mm 8mm; padding: 10px; z-index: 5;
      font-family: Arial, sans-serif; font-size: 12px; background: #1f2937; color: #fff;
    }
    .no-print button { padding: 6px 14px; border-radius: 6px; border: 0; background: #10b981; color: #fff; font-weight: 700; cursor: pointer; }
  }
  @media print { .no-print { display: none !important; } }
</style></head>
<body>
  ${preview ? '<div class="no-print"><button onclick="window.print()">Cetak</button><span>Pratinjau — pilih printer & ukuran kertas di dialog cetak</span></div>' : ''}
  <div class="head">
    <div>
      <div class="brand">RSJPD HARAPAN KITA</div>
      <div class="brand-sub">Instalasi Laundry &amp; Linen · Smart Laundry</div>
    </div>
    <div class="doc-meta">
      <div>Dicetak: ${esc(formatTanggalWaktuId())}</div>
      <div>${esc(paper === 'F4' ? 'Kertas F4 / Folio' : 'Kertas A4')}</div>
    </div>
  </div>
  <div class="rule"></div>
  <div class="title">${esc(doc.title)}</div>
  ${doc.note ? `<div class="note">${esc(doc.note)}</div>` : ''}
  ${meta ? `<div class="meta-grid">${meta}</div>` : ''}
  <table class="items">
    <thead>
      <tr>
        <th class="num">No</th>
        <th>TAG ID</th>
        <th>Nama Barang</th>
        <th class="center">No</th>
        <th class="center">Cucian</th>
        <th>Status</th>
      </tr>
    </thead>
    <tbody>${rows || '<tr><td colspan="6" style="text-align:center;color:#888;padding:8mm">Tidak ada item</td></tr>'}</tbody>
  </table>
  <div class="summary"><span>Total item: <b>${doc.items.length}</b></span></div>
  <div class="foot">
    <span>Dokumen dibuat otomatis oleh aplikasi Smart Laundry RSJPD Harapan Kita.</span>
    <span>${esc(doc.title)}</span>
  </div>
</body></html>`
}

export function buildPrintHtml(doc: PrintDoc, paper: PrintPaper, opts?: { preview?: boolean }): string {
  const preview = !!opts?.preview
  return isThermal(paper) ? thermalHtml(doc, paper, preview) : sheetHtml(doc, paper, preview)
}

export async function listPrinters(): Promise<{ ok: boolean; printers: PrinterInfo[]; message?: string }> {
  const api = typeof window !== 'undefined' ? window.electronApi : undefined
  if (!api?.print) return { ok: false, printers: [], message: 'Daftar printer hanya tersedia di aplikasi desktop' }
  return api.print.listPrinters()
}

/** Cari printer thermal/POS + perangkat Bluetooth yang sudah tersandingkan di Windows. */
export async function scanBluetoothPrinters(): Promise<BluetoothPrinterResult> {
  const api = typeof window !== 'undefined' ? window.electronApi : undefined
  if (!api?.print?.bluetooth) {
    return {
      ok: false,
      message: 'Pencarian printer Bluetooth hanya tersedia di aplikasi desktop',
      thermalPrinters: [],
      allPrinters: [],
      devices: [],
      ports: [],
      bluetoothPorts: [],
    }
  }
  return api.print.bluetooth()
}

/** Cek apakah printer siap/tersambung (status antrean cetak Windows). */
export async function connectPrinter(
  printer: string,
): Promise<{ ok: boolean; status?: string; message?: string }> {
  const api = typeof window !== 'undefined' ? window.electronApi : undefined
  if (!api?.print?.connect) {
    return { ok: false, message: 'Pengecekan printer hanya tersedia di aplikasi desktop' }
  }
  return api.print.connect({ printer })
}

/** Cari perangkat Bluetooth di sekitar + yang sudah tersandingkan (langsung dari aplikasi). */
export async function scanBluetoothDevices(quick = false): Promise<BluetoothScanResult> {
  const api = typeof window !== 'undefined' ? window.electronApi : undefined
  if (!api?.print?.btScan) {
    return { ok: false, message: 'Pencarian Bluetooth hanya tersedia di aplikasi desktop', devices: [] }
  }
  return api.print.btScan({ quick })
}

/** Sandingkan (pair) perangkat Bluetooth ke komputer. */
export async function pairBluetoothDevice(
  device: Pick<BluetoothDeviceInfo, 'id' | 'mac'>,
  pin?: string,
): Promise<BluetoothPairResult> {
  const api = typeof window !== 'undefined' ? window.electronApi : undefined
  if (!api?.print?.btPair) {
    return { ok: false, message: 'Sandingkan Bluetooth hanya tersedia di aplikasi desktop' }
  }
  return api.print.btPair({ deviceId: device.id, mac: device.mac, pin })
}

/** Pastikan perangkat Bluetooth benar-benar aktif dan siap dicetak. */
export async function connectBluetoothDevice(
  device: Pick<BluetoothDeviceInfo, 'mac' | 'comPort' | 'printer'>,
): Promise<{ ok: boolean; status?: string; message?: string }> {
  const api = typeof window !== 'undefined' ? window.electronApi : undefined
  if (!api?.print?.btConnect) {
    return { ok: false, message: 'Koneksi Bluetooth hanya tersedia di aplikasi desktop' }
  }
  return api.print.btConnect({
    mac: device.mac,
    comPort: device.comPort || '',
    printer: device.printer || '',
  })
}

/** Cetak teks ESC/POS langsung ke port serial Bluetooth (tanpa driver printer). */
export async function printBluetoothText(
  text: string,
  comPort: string,
  paper: PrintPaper,
): Promise<{ ok: boolean; message?: string }> {
  const api = typeof window !== 'undefined' ? window.electronApi : undefined
  if (!api?.print?.btPrint) {
    return { ok: false, message: 'Cetak Bluetooth hanya tersedia di aplikasi desktop' }
  }
  return api.print.btPrint({ text, comPort, paper })
}

// ---------------------------------------------------------------------------
// Teks ESC/POS untuk printer thermal Bluetooth (58 mm = 32 kolom, 80 mm = 48).
// ---------------------------------------------------------------------------

function centerText(text: string, width: number): string {
  const s = String(text || '').slice(0, width)
  const pad = Math.max(0, Math.floor((width - s.length) / 2))
  return ' '.repeat(pad) + s
}

function wrapText(text: string, width: number, indent = ''): string[] {
  const clean = String(text || '').replace(/\s+/g, ' ').trim()
  if (!clean) return []
  const avail = Math.max(8, width - indent.length)
  const words = clean.split(' ')
  const out: string[] = []
  let cur = ''
  for (const word of words) {
    let w = word
    while (w.length > avail) {
      if (cur) {
        out.push(cur)
        cur = ''
      }
      out.push(w.slice(0, avail))
      w = w.slice(avail)
    }
    const next = cur ? `${cur} ${w}` : w
    if (next.length > avail) {
      if (cur) out.push(cur)
      cur = w
    } else {
      cur = next
    }
  }
  if (cur) out.push(cur)
  // Baris pertama tanpa indentasi, baris lanjutan menjorok sesuai indent.
  return out.map((l, i) => (i === 0 ? l : indent + l))
}

export function buildEscPosText(doc: PrintDoc, paper: PrintPaper): string {
  const width = paper === '80' ? 48 : 32
  const rule = '-'.repeat(width)
  const lines: string[] = []

  lines.push(centerText('RSJPD HARAPAN KITA', width))
  lines.push(centerText('SMART LAUNDRY', width))
  lines.push(rule)
  lines.push(centerText(doc.title.toUpperCase(), width))
  if (doc.note) wrapText(doc.note, width).forEach((l) => lines.push(centerText(l.trim(), width)))
  lines.push(rule)

  for (const m of doc.meta || []) {
    const label = `${m.label}:`
    const oneLine = `${label} ${m.value}`
    if (oneLine.length <= width) {
      lines.push(oneLine)
    } else {
      lines.push(label)
      wrapText(m.value, width - 2).forEach((l) => lines.push(`  ${l}`))
    }
  }
  if (doc.meta && doc.meta.length > 0) lines.push(rule)

  if (doc.items.length === 0) {
    lines.push(centerText('Tidak ada item', width))
  }

  doc.items.forEach((item, i) => {
    const head = `${i + 1}. ${item.epc}`
    if (item.registered === false) {
      const line = `${head} - belum terdaftar`
      wrapText(line, width, '   ').forEach((l) => lines.push(l))
      return
    }
    // Tag ID di baris sendiri, detail di baris berikutnya agar rapi.
    lines.push(head)
    const readable = [item.name || 'barang terdaftar', item.number].filter(Boolean).join(' ')
    lines.push(`    ${readable}`)
    const sizeWash = [item.size, item.washing !== undefined && item.washing !== null ? `Cucian ${item.washing}x` : ''].filter(Boolean).join(' ')
    if (sizeWash) lines.push(`    ${sizeWash}`)
  })

  lines.push(rule)
  const totalLabel = 'TOTAL'
  const totalValue = `${doc.items.length} item`
  const spaces = Math.max(1, width - totalLabel.length - totalValue.length)
  lines.push(`${totalLabel}${' '.repeat(spaces)}${totalValue}`)
  lines.push(centerText(`Dicetak: ${formatTanggalWaktuId()}`, width))
  lines.push(centerText('Terima kasih', width))
  return lines.join('\n')
}

/** Buka halaman pengaturan Windows (Bluetooth / Printer) untuk menyandingkan perangkat. */
export async function openWindowsSettings(
  target: 'bluetooth' | 'printers',
): Promise<{ ok: boolean; message?: string }> {
  const api = typeof window !== 'undefined' ? window.electronApi : undefined
  if (!api?.print?.openSettings) {
    return { ok: false, message: 'Hanya tersedia di aplikasi desktop' }
  }
  return api.print.openSettings(target)
}

export async function printDocument(
  doc: PrintDoc,
  opts: { paper: PrintPaper; printer?: string },
): Promise<{ ok: boolean; message?: string }> {
  const api = typeof window !== 'undefined' ? window.electronApi : undefined
  if (!api?.print) return { ok: false, message: 'Cetak hanya tersedia di aplikasi desktop' }
  return api.print.html({
    html: buildPrintHtml(doc, opts.paper),
    deviceName: opts.printer || undefined,
    paper: opts.paper,
    heightMm: estimatePrintHeight(doc, opts.paper),
  })
}

export async function previewDocument(
  doc: PrintDoc,
  paper: PrintPaper,
): Promise<{ ok: boolean; message?: string }> {
  const api = typeof window !== 'undefined' ? window.electronApi : undefined
  if (!api?.print) return { ok: false, message: 'Pratinjau cetak hanya tersedia di aplikasi desktop' }
  return api.print.preview({
    html: buildPrintHtml(doc, paper, { preview: true }),
    title: `Pratinjau — ${doc.title}`,
  })
}
