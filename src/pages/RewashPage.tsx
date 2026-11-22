import { useState } from 'react'
import { useAppConfig, useLaundryVendorName } from '../store/appConfig'
import ScannerPanel from '../components/scanner/ScannerPanel'
import { TagRow } from '../types'
import { toast } from '../components/ui/toast'
import { doRewash } from '../services/rfidData'
import OfficerPinSelect, { VerifiedOfficer } from '../components/ui/OfficerPinSelect'

export default function RewashPage() {
  const appConfig = useAppConfig()
  const [officer, setOfficer] = useState<VerifiedOfficer | null>(null)
  const [reason, setReason] = useState('')
  const [weight, setWeight] = useState('')
  const [busy, setBusy] = useState(false)
  const [selectedRows, setSelectedRows] = useState<TagRow[]>([])
  const laundryVendor = useLaundryVendorName()

  const date = new Date().toISOString().slice(0, 10)

  const submit = async (rows: TagRow[]) => {
    const ids = rows.map((r) => r.epc)
    const rewashWeight = Number(weight)
    if (ids.length === 0) return toast.warning('Tidak ada tag yang dipilih')
    if (!officer) return toast.warning('Petugas wajib diverifikasi')
    if (!reason.trim()) return toast.warning('Alasan cuci ulang wajib diisi')
    if (!rewashWeight || rewashWeight <= 0) return toast.warning('Berat cuci ulang wajib diisi')
    setBusy(true)
    try {
      const res = await doRewash(ids, { officer: officer.name, reason, weight: rewashWeight, date })
      if (res.ok) {
        toast.success(res.data?.message || 'Berhasil')
        setReason('')
        setWeight('')
        setOfficer(null)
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
          <label className="label">Berat (kg) *</label>
          <input
            type="number"
            min="0.01"
            step="0.01"
            className="input"
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
            placeholder="0.00"
          />
        </div>
        <div>
          <label className="label">Alasan Cuci Ulang</label>
          <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Contoh: noda masih tersisa" />
        </div>
        <div>
          <label className="label">Tanggal</label>
          <input className="input" value={date} disabled />
        </div>
        <button
          onClick={() => void submit(selectedRows)}
          disabled={busy || selectedRows.length === 0 || !officer || !reason.trim() || !(Number(weight) > 0)}
          className="btn w-full !py-2.5 text-white font-semibold uppercase tracking-wide"
          style={{
            backgroundColor: '#0d6efd',
            opacity: busy || selectedRows.length === 0 || !officer || !reason.trim() || !(Number(weight) > 0) ? 0.55 : 1,
          }}
        >
          {busy ? 'Memproses...' : `Konfirmasi Cuci Ulang (${selectedRows.length})`}
        </button>
        {selectedRows.length === 0 && <p className="text-xs text-gray-400">Pilih minimal satu tag terlebih dahulu.</p>}
      </div>

      <ScannerPanel onSelectionChange={(rows) => setSelectedRows(rows)} />
    </div>
  )
}
