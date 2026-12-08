import { useState } from 'react'
import { useAppConfig, useLaundryVendorName } from '../store/appConfig'
import ScannerPanel from '../components/scanner/ScannerPanel'
import { TagRow } from '../types'
import { toast } from '../components/ui/toast'
import { doRewash } from '../services/rfidData'
import OfficerPinSelect, { VerifiedOfficer } from '../components/ui/OfficerPinSelect'
import { usePrintPrompt } from '../store/printPrompt'
import { printItemsFromRows, printDateLabel, printMeta, metaEntry } from '../services/printData'

export default function RewashPage() {
  const appConfig = useAppConfig()
  const [officer, setOfficer] = useState<VerifiedOfficer | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [selectedRows, setSelectedRows] = useState<TagRow[]>([])
  const [refreshKey, setRefreshKey] = useState(0)
  const laundryVendor = useLaundryVendorName()
  const requestPrint = usePrintPrompt((s) => s.request)

  const date = new Date().toISOString().slice(0, 10)

  const submit = async (rows: TagRow[]) => {
    const ids = rows.map((r) => r.epc)
    if (ids.length === 0) return toast.warning('Tidak ada tag yang dipilih')
    if (!officer) return toast.warning('Petugas wajib diverifikasi')
    if (!reason.trim()) return toast.warning('Alasan cuci ulang wajib diisi')
    setBusy(true)
    try {
      // Cuci ulang tidak menghitung biaya/berat (kg) karena merupakan
      // perbaikan dari proses sebelumnya, jadi berat tidak dikirim.
      const res = await doRewash(ids, { officer: officer.name, reason, date })
      if (res.ok) {
        toast.success(res.data?.message || 'Berhasil')
        requestPrint({
          title: appConfig.content('title_rewash', 'Cuci Ulang'),
          note: res.data?.message || 'Cuci ulang berhasil disimpan.',
          meta: printMeta([
            metaEntry('Tanggal', printDateLabel(date)),
            metaEntry('Petugas', officer.name),
            metaEntry('Jumlah Item', `${rows.length} item`),
            metaEntry('Tujuan', `Proses ${laundryVendor}`),
            metaEntry('Alasan', reason),
            metaEntry('Status', 'Berhasil'),
          ]),
          items: printItemsFromRows(rows),
        })
        setReason('')
        setOfficer(null)
        setRefreshKey((k) => k + 1)
      } else {
        toast.error(res.message || res.data?.message || 'Gagal')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-gray-800 tracking-tight">
          {appConfig.content('title_rewash', 'Cuci Ulang')}
        </h1>
        <p className="text-sm text-gray-500 mt-1">
          {appConfig.content('subtitle_rewash', `Scan tag Laundry Bersih untuk dicuci ulang dan dikirim ke Proses ${laundryVendor}`)}
        </p>
      </div>

      <div className="card p-4 space-y-3">
        <OfficerPinSelect onVerified={(o) => setOfficer(o)} resetKey="rewash" />
        <div>
          <label className="label">Alasan Cuci Ulang</label>
          <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Contoh: noda masih tersisa" />
        </div>
        <div>
          <label className="label">Tanggal</label>
          <input className="input" value={date} disabled />
        </div>
        <p className="text-xs text-gray-400">
          Cuci ulang tidak dikenakan berat (kg) atau biaya lagi karena merupakan perbaikan dari proses
          sebelumnya.
        </p>
        <button
          onClick={() => void submit(selectedRows)}
          disabled={busy || selectedRows.length === 0 || !officer || !reason.trim()}
          className="btn w-full !py-2.5 text-white font-semibold uppercase tracking-wide"
          style={{
            backgroundColor: '#0d6efd',
            opacity: busy || selectedRows.length === 0 || !officer || !reason.trim() ? 0.55 : 1,
          }}
        >
          {busy ? 'Memproses...' : `Konfirmasi Cuci Ulang (${selectedRows.length})`}
        </button>
        {selectedRows.length === 0 && <p className="text-xs text-gray-400">Pilih minimal satu tag terlebih dahulu.</p>}
      </div>

      <ScannerPanel onSelectionChange={(rows) => setSelectedRows(rows)} refreshKey={refreshKey} />
    </div>
  )
}
