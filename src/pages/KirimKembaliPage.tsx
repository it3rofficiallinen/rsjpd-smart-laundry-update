import CompareView from '../components/record/CompareView'

export default function KirimKembaliPage() {
  return (
    <div className="space-y-5 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-gray-800 tracking-tight">Perbandingan Kirim vs Kembali</h1>
        <p className="text-sm text-gray-500 mt-1">
          Data diurutkan menurut alur: Ruangan → Laundry Kotor (LK) → Sitanala → Laundry Bersih (LB) → Lemari/Ruangan.
          Klik tanggal untuk melihat detail tag; klik ikon jam untuk melihat perjalanan sebuah tag.
        </p>
      </div>

      <div id="print-area">
        <CompareView />
      </div>
    </div>
  )
}