import CompareView from '../components/record/CompareView'
import { useLaundryVendorName, useStatusLabel, useAppConfig } from '../store/appConfig'

export default function KirimKembaliPage() {
  const statusLabel = useStatusLabel()
  const laundryVendor = useLaundryVendorName()
  const appConfig = useAppConfig()
  const lkLabel = statusLabel('LK', 'Laundry Kotor')
  const lbLabel = statusLabel('LB', 'Laundry Bersih')

  return (
    <div className="space-y-5 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-gray-800 tracking-tight">
          {appConfig.content('title_kirim_kembali', 'Perbandingan Kirim vs Kembali')}
        </h1>
        <p className="text-sm text-gray-500 mt-1">
          {appConfig.content(
            'subtitle_kirim_kembali',
            `Data diurutkan menurut alur: Ruangan → ${lkLabel} (LK) → ${laundryVendor} → ${lbLabel} (LB) → Lemari/Ruangan. Klik tanggal untuk melihat detail tag; klik ikon jam untuk melihat perjalanan sebuah tag.`,
          )}
        </p>
      </div>

      <div id="print-area">
        <CompareView />
      </div>
    </div>
  )
}
