import { useCallback, useEffect, useMemo, useState } from 'react'
import { Modal } from '../ui/badges'
import { toast } from '../ui/toast'
import {
  PRINT_PAPERS,
  buildEscPosText,
  connectBluetoothDevice,
  listPrinters,
  openWindowsSettings,
  pairBluetoothDevice,
  previewDocument,
  printBluetoothText,
  printDocument,
  scanBluetoothDevices,
  type PrintPaper,
} from '../../services/print'
import { usePrintPrompt } from '../../store/printPrompt'
import type { BluetoothDeviceInfo, PrinterInfo } from '../../types/electron'

type Device = 'usb' | 'bt'

const PREF_KEY = 'print_prefs_v1'

// Nama printer thermal umumnya mengandung 58/80/POS/struk/bluetooth.
function looksThermal(name: string): boolean {
  return /(58|80|thermal|pos\b|receipt|struk|bluetooth|\bbt\b)/i.test(name || '')
}

function prettyMac(mac?: string): string {
  const m = String(mac || '').replace(/[^0-9a-fA-F]/g, '').toUpperCase()
  if (m.length !== 12) return ''
  return m.match(/.{2}/g)?.join(':') || ''
}

interface Prefs {
  device: Device
  paperUsb: PrintPaper
  paperBt: PrintPaper
  printerUsb: string
  printerBt: string
}

function loadPrefs(): Prefs {
  const fallback: Prefs = {
    device: 'usb',
    paperUsb: 'A4',
    paperBt: '58',
    printerUsb: '',
    printerBt: '',
  }
  try {
    const raw = localStorage.getItem(PREF_KEY)
    if (!raw) return fallback
    const d = JSON.parse(raw)
    return {
      device: d.device === 'bt' ? 'bt' : 'usb',
      paperUsb: d.paperUsb === 'F4' ? 'F4' : 'A4',
      paperBt: d.paperBt === '80' ? '80' : '58',
      printerUsb: typeof d.printerUsb === 'string' ? d.printerUsb : '',
      printerBt: typeof d.printerBt === 'string' ? d.printerBt : '',
    }
  } catch {
    return fallback
  }
}

function savePrefs(p: Prefs) {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(p))
  } catch {
    /* localStorage tidak tersedia */
  }
}

const PRINTER_ICON = (
  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M6.72 13.829c-.24.03-.48.062-.72.096m.72-.096a42.415 42.415 0 0110.56 0m-10.56 0L6.34 18m10.94-4.171c.24.03.48.062.72.096m-.72-.096L17.66 18m0 0h.229a2.25 2.25 0 002.25-2.25v-1.5a2.25 2.25 0 00-2.25-2.25H6.75A2.25 2.25 0 004.5 14.25v1.5A2.25 2.25 0 006.75 18h.229M7.5 7.5V4.5A1.5 1.5 0 019 3h6a1.5 1.5 0 011.5 1.5v3M7.5 7.5h9"
    />
  </svg>
)

const USB_ICON = (
  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v12m0 0l-3-3m3 3l3-3M8 21h8M12 21v-3" />
  </svg>
)

const BT_ICON = (
  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M7 7l10 10-5 4V3l5 4L7 17" />
  </svg>
)

function deviceStatus(d: BluetoothDeviceInfo): { text: string; tone: 'ready' | 'paired' | 'new' } {
  if (d.paired && d.printer && !d.offline) {
    return { text: `Aktif · ${d.printer}${d.comPort ? ` (${d.comPort})` : ''}`, tone: 'ready' }
  }
  if (d.paired) {
    return {
      text: d.comPort ? `Tersandingkan · port ${d.comPort}` : 'Tersandingkan · port belum siap',
      tone: 'paired',
    }
  }
  return { text: 'Belum disandingkan · siap di-pair', tone: 'new' }
}

export default function PrintPrompt() {
  const docs = usePrintPrompt((s) => s.docs)
  const index = usePrintPrompt((s) => s.index)
  const advance = usePrintPrompt((s) => s.advance)
  const close = usePrintPrompt((s) => s.close)

  const open = docs.length > 0
  const total = docs.length
  const doc = docs[index] ?? null

  const [printers, setPrinters] = useState<PrinterInfo[]>([])
  const [printerError, setPrinterError] = useState('')
  const [loadingPrinters, setLoadingPrinters] = useState(false)
  const [device, setDevice] = useState<Device>('usb')
  const [paperUsb, setPaperUsb] = useState<PrintPaper>('A4')
  const [paperBt, setPaperBt] = useState<PrintPaper>('58')
  const [printerUsb, setPrinterUsb] = useState('')

  // Bluetooth: perangkat ditemukan dari aplikasi (bukan daftar printer Windows).
  const [btDevices, setBtDevices] = useState<BluetoothDeviceInfo[]>([])
  const [btSelected, setBtSelected] = useState('') // MAC perangkat terpilih
  const [btConnected, setBtConnected] = useState('') // MAC yang sudah tersambung
  const [btScanning, setBtScanning] = useState(false)
  const [btScanned, setBtScanned] = useState(false)
  const [btMessage, setBtMessage] = useState('')
  const [btQuery, setBtQuery] = useState('')
  const [btBusy, setBtBusy] = useState('') // MAC yang sedang diproses

  const [busy, setBusy] = useState(false)
  // Setelah dokumen berhasil dikirim ke printer, tampilkan konfirmasi apakah
  // struk benar-benar tercetak. Belum tercetak → bisa pilih printer & cetak lagi.
  const [confirming, setConfirming] = useState(false)

  const paper = device === 'usb' ? paperUsb : paperBt
  const printerName = device === 'usb' ? printerUsb : ''

  const refreshPrinters = useCallback(async () => {
    setLoadingPrinters(true)
    const res = await listPrinters()
    setLoadingPrinters(false)
    if (!res.ok) {
      setPrinters([])
      setPrinterError(res.message || 'Gagal memuat daftar printer')
      return
    }
    setPrinterError('')
    const list = [...res.printers].sort((a, b) => Number(!!b.isDefault) - Number(!!a.isDefault))
    setPrinters(list)
    const fallback = list.find((p) => p.isDefault)?.name || list[0]?.name || ''
    setPrinterUsb((prev) => (prev && list.some((p) => p.name === prev) ? prev : fallback))
  }, [])

  // Cari printer Bluetooth di sekitar + yang sudah tersandingkan.
  const scanBt = useCallback(async () => {
    setBtScanning(true)
    setBtMessage('')
    const res = await scanBluetoothDevices(true)
    setBtScanning(false)
    setBtScanned(true)
    setBtDevices(res.devices)
    if (!res.ok) {
      setBtMessage(res.message || 'Gagal memindai Bluetooth')
      return
    }
    if (res.devices.length === 0) {
      setBtMessage(res.message || 'Tidak ada printer Bluetooth ditemukan.')
    }
    setBtSelected((prev) => (prev && res.devices.some((d) => d.mac === prev) ? prev : ''))
  }, [])

  const handleConnect = useCallback(async (d: BluetoothDeviceInfo, silent = false) => {
    if (!d) return false
    setBtBusy(d.mac)
    const res = await connectBluetoothDevice(d)
    setBtBusy('')
    if (res.ok) {
      setBtConnected(d.mac)
      if (!silent) toast.success(res.message || `Tersambung ke ${d.name}`)
      return true
    }
    setBtConnected('')
    if (!silent) toast.error(res.message || `${d.name} belum tersambung`)
    return false
  }, [])

  // Sandingkan perangkat baru, lalu langsung sambungkan bila port-nya siap.
  const handlePair = async (d: BluetoothDeviceInfo) => {
    setBtBusy(d.mac)
    const res = await pairBluetoothDevice(d)
    if (!res.ok) {
      setBtBusy('')
      toast.error(res.message || `Gagal menyandingkan ${d.name}`)
      return
    }
    toast.success(res.message || `${d.name} berhasil disandingkan`)

    // Tunggu Windows menyelesaikan pemasangan port serial (biasanya 1–5 detik).
    let fresh: BluetoothDeviceInfo | null = null
    for (let i = 0; i < 4; i += 1) {
      const scan = await scanBluetoothDevices(true)
      setBtDevices(scan.devices)
      fresh = scan.devices.find((x) => x.mac && x.mac === d.mac) || null
      if (fresh) break
      await new Promise((r) => setTimeout(r, 1400))
    }
    setBtBusy('')
    if (fresh) {
      setBtSelected(fresh.mac || d.mac)
      if (fresh.comPort || fresh.printer) await handleConnect(fresh, true)
    } else {
      toast.warning(
        'Perangkat sudah disandingkan, tetapi port cetak belum muncul. Tunggu sebentar lalu klik Cari Ulang.',
      )
    }
  }

  // Pilih perangkat: kalau sudah tersandingkan, cek sambungan otomatis.
  const selectBtDevice = async (d: BluetoothDeviceInfo) => {
    setBtSelected(d.mac || d.name)
    if (btConnected && btConnected !== d.mac) setBtConnected('')
    if (d.paired) await handleConnect(d, true)
  }

  // Saat mode Bluetooth dipilih, cari perangkat sekali otomatis.
  useEffect(() => {
    if (!open || device !== 'bt') return
    if (btScanned || btScanning) return
    scanBt()
  }, [open, device, btScanned, btScanning, scanBt])

  const openSettings = async (target: 'bluetooth' | 'printers') => {
    const res = await openWindowsSettings(target)
    if (!res.ok) toast.warning(res.message || 'Gagal membuka pengaturan Windows')
  }

  useEffect(() => {
    if (!open) return
    const p = loadPrefs()
    setDevice(p.device)
    setPaperUsb(p.paperUsb)
    setPaperBt(p.paperBt)
    setPrinterUsb(p.printerUsb)
    setBusy(false)
    setBtDevices([])
    setBtSelected(p.printerBt)
    setBtConnected('')
    setBtScanning(false)
    setBtScanned(false)
    setBtMessage('')
    setBtQuery('')
    setConfirming(false)
    refreshPrinters()
  }, [open, refreshPrinters])

  // Simpan pilihan operator supaya tidak perlu diatur ulang tiap kali cetak.
  useEffect(() => {
    if (!open) return
    savePrefs({ device, paperUsb, paperBt, printerUsb, printerBt: btSelected })
  }, [open, device, paperUsb, paperBt, printerUsb, btSelected])

  const changeDevice = (next: Device) => {
    setDevice(next)
    if (next === 'bt') setBtConnected('')
  }

  const selectedBt = useMemo(
    () => btDevices.find((d) => d.mac === btSelected) || null,
    [btDevices, btSelected],
  )

  const filteredBt = useMemo(() => {
    const q = btQuery.trim().toLowerCase()
    if (!q) return btDevices
    return btDevices.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.printer.toLowerCase().includes(q) ||
        d.mac.toLowerCase().includes(q),
    )
  }, [btDevices, btQuery])

  const canPrint =
    device === 'usb'
      ? !!printerUsb
      : !!selectedBt && !!selectedBt.mac && btConnected === selectedBt.mac

  const handlePrint = async () => {
    if (!doc) return
    if (device === 'usb' && !printerUsb) {
      toast.warning('Printer USB belum dipilih.')
      return
    }
    if (device === 'bt') {
      if (!selectedBt) {
        toast.warning('Cari dan pilih printer Bluetooth dulu.')
        return
      }
      if (btConnected !== selectedBt.mac) {
        toast.warning('Sambungkan dulu ke printer Bluetooth, baru bisa mencetak.')
        return
      }
    }

    setBusy(true)
    let ok = false
    let message = ''

    if (device === 'bt' && selectedBt) {
      // Utamakan cetak langsung ESC/POS lewat port Bluetooth (tanpa driver).
      if (selectedBt.comPort) {
        const text = buildEscPosText(doc, paperBt)
        const raw = await printBluetoothText(text, selectedBt.comPort, paperBt)
        ok = raw.ok
        message = raw.message || ''
      }
      // Kalau port belum ada, pakai antrean printer Windows yang sudah terpasang.
      if (!ok && selectedBt.printer) {
        const res = await printDocument(doc, { paper: paperBt, printer: selectedBt.printer })
        ok = res.ok
        message = res.message || message
      }
      if (!ok && !selectedBt.comPort && !selectedBt.printer) {
        message = 'Perangkat ini belum punya port cetak. Sandingkan ulang printer.'
      }
    } else {
      const res = await printDocument(doc, { paper: paperUsb, printer: printerUsb })
      ok = res.ok
      message = res.message || ''
    }

    setBusy(false)
    if (ok) {
      toast.success(`Dokumen dikirim ke printer (${doc.items.length} item · ${paper})`)
      // Jangan langsung menutup dialog: pastikan dulu struk benar-benar tercetak.
      setConfirming(true)
    } else {
      toast.error(`Gagal mencetak: ${message || 'periksa printer lalu coba lagi'}`)
    }
  }

  // Operator sudah memastikan struk tercetak → lanjut struk berikutnya / tutup.
  const handleConfirmed = () => {
    setConfirming(false)
    if (index < total - 1) {
      advance()
    } else {
      close()
    }
  }

  // Struk belum tercetak → kembali ke form cetak (printer bisa dipilih ulang).
  const handlePrintAgain = () => {
    setConfirming(false)
  }

  const handlePreview = async () => {
    if (!doc) return
    const res = await previewDocument(doc, paper)
    if (!res.ok) toast.error(`Gagal membuka pratinjau: ${res.message || 'coba lagi'}`)
  }

  const papers = PRINT_PAPERS.filter((p) => p.device === device)
  const sortedPrinters = [...printers].sort((a, b) => {
    const at = looksThermal(a.displayName || a.name) ? 1 : 0
    const bt = looksThermal(b.displayName || b.name) ? 1 : 0
    if (at !== bt) return at - bt
    return Number(!!b.isDefault) - Number(!!a.isDefault)
  })

  const previewItems = doc ? doc.items.slice(0, 4) : []
  const remaining = doc ? Math.max(0, doc.items.length - previewItems.length) : 0

  const selectedStatus = selectedBt ? deviceStatus(selectedBt) : null
  const selectedConnected = !!selectedBt && btConnected === selectedBt.mac

  return (
    <Modal
      open={open}
      onClose={close}
      title={
        confirming
          ? 'Konfirmasi Hasil Cetak'
          : total > 1
            ? `Cetak Data (Struk ${index + 1} dari ${total})?`
            : 'Cetak Data?'
      }
      width="max-w-xl"
    >
      {doc && confirming ? (
        <div className="space-y-5">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 text-emerald-600">{PRINTER_ICON}</span>
              <div>
                <p className="text-sm font-semibold text-emerald-800">Apakah struk sudah tercetak?</p>
                <p className="text-xs text-emerald-700 mt-0.5">
                  {doc.title} · {doc.items.length} item
                  {total > 1 ? ` · Struk ${index + 1} dari ${total}` : ''}. Pastikan kertas struk keluar
                  dengan benar sebelum menutup dialog.
                </p>
              </div>
            </div>
          </div>

          <p className="text-xs text-gray-500">
            Pilih <span className="font-semibold">Sudah Tercetak</span> untuk menutup dialog. Jika belum
            tercetak, pilih <span className="font-semibold">Cetak Lagi</span> untuk memilih printer dan
            mencetak ulang.
          </p>

          <div className="flex flex-wrap gap-2.5 pt-1">
            <button type="button" onClick={handlePrintAgain} className="btn-secondary flex-1 min-w-[120px]">
              Cetak Lagi
            </button>
            <button type="button" onClick={handleConfirmed} className="btn-primary flex-1 min-w-[140px]">
              {index < total - 1 ? 'Sudah, Lanjut' : 'Sudah Tercetak'}
            </button>
          </div>
        </div>
      ) : doc && (
        <div className="space-y-5">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 text-emerald-600">{PRINTER_ICON}</span>
              <div>
                <p className="text-sm font-semibold text-emerald-800">
                  {doc.note || 'Data berhasil disimpan.'}
                </p>
                <p className="text-xs text-emerald-700 mt-0.5">
                  {total > 1 ? `Struk ${index + 1} dari ${total} · ` : ''}
                  {doc.title} · {doc.items.length} item — mau dicetak sekarang?
                </p>
              </div>
            </div>
          </div>

          {/* Ringkasan item */}
          <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400 mb-2">
              Data yang akan dicetak
            </p>
            <div className="space-y-1.5 max-h-32 overflow-y-auto">
              {previewItems.map((item, i) => (
                <div key={item.epc + i} className="text-xs leading-snug">
                  <span className="font-mono text-gray-700">
                    {i + 1}. {item.epc}
                  </span>
                  <span
                    className={`ml-1.5 ${
                      item.registered === false ? 'text-red-600 font-semibold' : 'text-gray-500'
                    }`}
                  >
                    {item.registered === false
                      ? '· belum terdaftar'
                      : `· ${[item.name, item.number].filter(Boolean).join(' ') || 'barang terdaftar'}${
                          item.washing !== undefined && item.washing !== null
                            ? ` · cucian ${item.washing}x`
                            : ''
                        }`}
                  </span>
                </div>
              ))}
              {remaining > 0 && (
                <p className="text-[11px] text-gray-400">… dan {remaining} item lainnya</p>
              )}
            </div>
          </div>

          {/* Jenis koneksi */}
          <div>
            <label className="label">Cetak via</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => changeDevice('usb')}
                className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-3 text-left transition-colors ${
                  device === 'usb'
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
                    : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                }`}
              >
                <span className={device === 'usb' ? 'text-emerald-600' : 'text-gray-400'}>{USB_ICON}</span>
                <span>
                  <span className="block text-sm font-semibold leading-tight">Printer USB</span>
                  <span className="block text-[11px] text-gray-500">Kertas A4 / F4</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => changeDevice('bt')}
                className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-3 text-left transition-colors ${
                  device === 'bt'
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
                    : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                }`}
              >
                <span className={device === 'bt' ? 'text-emerald-600' : 'text-gray-400'}>{BT_ICON}</span>
                <span>
                  <span className="block text-sm font-semibold leading-tight">Printer Bluetooth</span>
                  <span className="block text-[11px] text-gray-500">Thermal 58 / 80 mm</span>
                </span>
              </button>
            </div>
          </div>

          {/* Ukuran kertas */}
          <div>
            <label className="label">Ukuran kertas</label>
            <div className="grid grid-cols-2 gap-2">
              {papers.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => (device === 'usb' ? setPaperUsb(p.key) : setPaperBt(p.key))}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                    paper === p.key
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                      : 'border-gray-200 bg-white text-gray-500 hover:bg-gray-50'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Printer */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <label className="label !mb-0">
                {device === 'bt' ? 'Cari & sandingkan printer' : 'Printer USB'}
              </label>
              <div className="flex items-center gap-3">
                {device === 'bt' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => openSettings('bluetooth')}
                      className="text-[11px] font-medium text-gray-500 hover:text-gray-700"
                    >
                      Bluetooth Windows
                    </button>
                    <button
                      type="button"
                      onClick={scanBt}
                      disabled={btScanning}
                      className="text-[11px] font-medium text-emerald-600 hover:text-emerald-700 disabled:text-gray-300"
                    >
                      {btScanning ? 'Memindai…' : '↻ Cari Ulang'}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={refreshPrinters}
                    disabled={loadingPrinters}
                    className="text-[11px] font-medium text-emerald-600 hover:text-emerald-700 disabled:text-gray-300"
                  >
                    {loadingPrinters ? 'Memuat…' : '↻ Muat ulang'}
                  </button>
                )}
              </div>
            </div>

            {device === 'bt' ? (
              <div className="mt-1 space-y-2">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <svg
                      className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2}
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M21 21l-4.35-4.35M17 10.5a6.5 6.5 0 11-13 0 6.5 6.5 0 0113 0z"
                      />
                    </svg>
                    <input
                      value={btQuery}
                      onChange={(e) => setBtQuery(e.target.value)}
                      placeholder="Cari nama printer Bluetooth…"
                      className="input !py-1.5 !pl-8 !text-xs"
                      disabled={btScanning}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={scanBt}
                    disabled={btScanning}
                    className="shrink-0 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {btScanning ? 'Mencari…' : 'Cari Printer'}
                  </button>
                </div>

                {btScanning && (
                  <div className="flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-[11px] text-gray-500">
                    <span className="h-3 w-3 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
                    Memindai printer Bluetooth di sekitar (±10 detik)…
                  </div>
                )}

                {!btScanning && filteredBt.length > 0 && (
                  <div className="max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
                    {filteredBt.map((d) => {
                      const status = deviceStatus(d)
                      const active = btSelected === d.mac
                      const connected = btConnected === d.mac
                      const working = btBusy === d.mac
                      return (
                        <div
                          key={d.id || d.mac || d.name}
                          role="button"
                          tabIndex={0}
                          onClick={() => selectBtDevice(d)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') selectBtDevice(d)
                          }}
                          className={`flex w-full cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-left transition-colors ${
                            active
                              ? 'border-emerald-300 bg-emerald-50 ring-1 ring-emerald-200'
                              : 'border-gray-200 bg-white hover:bg-gray-50'
                          }`}
                        >
                          <span className={status.tone === 'ready' ? 'text-emerald-600' : 'text-gray-400'}>
                            {BT_ICON}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5">
                              <span className="truncate text-sm font-semibold text-gray-800">{d.name}</span>
                              {d.paired && (
                                <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-gray-500">
                                  tersanding
                                </span>
                              )}
                            </span>
                            <span
                              className={`block truncate text-[11px] ${
                                status.tone === 'ready'
                                  ? 'font-medium text-emerald-700'
                                  : status.tone === 'paired'
                                    ? 'text-amber-700'
                                    : 'text-gray-500'
                              }`}
                            >
                              {status.text}
                              {prettyMac(d.mac) ? ` · ${prettyMac(d.mac)}` : ''}
                            </span>
                          </span>

                          {working ? (
                            <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
                          ) : connected ? (
                            <span className="shrink-0 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                              TERSAMBUNG
                            </span>
                          ) : !d.paired ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                handlePair(d)
                              }}
                              className="shrink-0 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                            >
                              Sandingkan
                            </button>
                          ) : (
                            <span className="shrink-0 rounded-md border border-emerald-200 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                              Pilih
                            </span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}

                {!btScanning && btScanned && filteredBt.length === 0 && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] text-amber-800">
                    <p className="font-semibold">
                      {btQuery
                        ? `Tidak ada perangkat yang cocok dengan “${btQuery}”.`
                        : 'Belum ada printer Bluetooth ditemukan.'}
                    </p>
                    {!btQuery && (
                      <ol className="list-decimal ml-4 mt-1 space-y-0.5">
                        <li>Nyalakan printer POS dan aktifkan Bluetooth-nya.</li>
                        <li>
                          Tekan & tahan tombol <b>FEED</b> (atau POWER) sampai lampu berkedip — printer masuk
                          mode pairing.
                        </li>
                        <li>
                          Dekatkan printer ke komputer, lalu klik <b>Cari Ulang</b>.
                        </li>
                      </ol>
                    )}
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={scanBt}
                        disabled={btScanning}
                        className="rounded-md border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-800 hover:bg-amber-100"
                      >
                        Cari Ulang
                      </button>
                      <button
                        type="button"
                        onClick={() => openSettings('bluetooth')}
                        className="rounded-md border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-800 hover:bg-amber-100"
                      >
                        Buka Bluetooth
                      </button>
                    </div>
                  </div>
                )}

                {btMessage && !btScanning && filteredBt.length > 0 && (
                  <p className="text-[11px] text-gray-500">{btMessage}</p>
                )}

                {/* Kartu printer terpilih + status sambungan */}
                {selectedBt && (
                  <div
                    className={`rounded-xl border px-3 py-2.5 ${
                      selectedConnected
                        ? 'border-emerald-200 bg-emerald-50'
                        : 'border-gray-200 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">
                          Printer dipilih
                        </p>
                        <p className="truncate text-sm font-semibold text-gray-800">{selectedBt.name}</p>
                        <p
                          className={`text-[11px] ${
                            selectedConnected ? 'font-semibold text-emerald-700' : 'text-gray-500'
                          }`}
                        >
                          {selectedConnected
                            ? `Tersambung${selectedBt.comPort ? ` (${selectedBt.comPort})` : ''} — siap mencetak`
                            : selectedStatus?.text || 'Belum tersambung'}
                        </p>
                      </div>

                      <div className="shrink-0">
                        {btBusy === selectedBt.mac ? (
                          <span className="flex items-center gap-1.5 rounded-lg bg-gray-100 px-3 py-2 text-xs font-semibold text-gray-500">
                            <span className="h-3 w-3 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
                            Proses…
                          </span>
                        ) : !selectedBt.paired ? (
                          <button
                            type="button"
                            onClick={() => handlePair(selectedBt)}
                            className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            Sandingkan
                          </button>
                        ) : selectedConnected ? (
                          <button
                            type="button"
                            onClick={() => handleConnect(selectedBt)}
                            className="rounded-lg bg-gray-500 px-3 py-2 text-xs font-semibold text-white hover:bg-gray-600"
                          >
                            Cek Lagi
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleConnect(selectedBt)}
                            className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            Hubungkan
                          </button>
                        )}
                      </div>
                    </div>

                    {!selectedConnected && (
                      <p className="mt-2 rounded-lg bg-gray-50 px-2.5 py-1.5 text-[11px] text-gray-500">
                        Tombol <b>Cetak Sekarang</b> aktif setelah printer berstatus <b>TERSAMBUNG</b>. Kalau
                        gagal, pastikan printer menyala dan berada dekat komputer.
                      </p>
                    )}
                  </div>
                )}

                <p className="text-[11px] text-gray-400">
                  Printer dicari dan disandingkan langsung dari aplikasi — tidak perlu memilih dari daftar
                  printer Windows.
                </p>
              </div>
            ) : (
              <>
                <select
                  value={printerUsb}
                  onChange={(e) => setPrinterUsb(e.target.value)}
                  className="input mt-1"
                  disabled={printers.length === 0}
                >
                  {printers.length === 0 && <option value="">Tidak ada printer terdeteksi</option>}
                  {sortedPrinters.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.displayName || p.name}
                      {p.isDefault ? ' (default)' : ''}
                    </option>
                  ))}
                </select>
                {printerError && <p className="text-[11px] text-red-500 mt-1">{printerError}</p>}
                <p className="text-[11px] text-gray-400 mt-1.5">
                  Setelah klik <span className="font-semibold text-gray-500">Cetak Sekarang</span>, dokumen
                  langsung dikirim ke printer tanpa dialog. Gunakan{' '}
                  <span className="font-semibold text-gray-500">Pratinjau</span> untuk melihat hasil sebelum
                  mencetak.
                </p>
              </>
            )}
          </div>

          <div className="flex flex-wrap gap-2.5 pt-1">
            <button type="button" onClick={close} className="btn-secondary flex-1 min-w-[100px]">
              Tidak
            </button>
            <button type="button" onClick={handlePreview} className="btn-secondary flex-1 min-w-[100px]">
              Pratinjau
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={busy || !canPrint}
              className="btn-primary flex-1 min-w-[140px]"
            >
              {busy ? 'Mencetak…' : 'Cetak Sekarang'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  )
}
