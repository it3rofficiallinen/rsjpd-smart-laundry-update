import { useState } from 'react'
import ScannerPanel, { TagRow } from '../components/scanner/ScannerPanel'
import { lookupTags, saveToShadow } from '../services/rfidData'
import { Spinner, EmptyState } from '../components/ui/badges'
import { getStatusMeta } from '../config/config'
import { toast } from '../components/ui/toast'
import { usePrintPrompt } from '../store/printPrompt'
import { printItemsFromRows, printDateLabel, printMeta, metaEntry } from '../services/printData'
import { useAppConfig } from '../store/appConfig'

export default function TagLookupPage() {
  const [tags, setTags] = useState<TagRow[]>([])
  const [manualEpc, setManualEpc] = useState('')
  const [details, setDetails] = useState<Map<string, any>>(new Map())
  const [looking, setLooking] = useState(false)
  const requestPrint = usePrintPrompt((s) => s.request)
  const appConfig = useAppConfig()

  const look = async (epcs: string[]) => {
    if (epcs.length === 0) return
    setLooking(true)
    const res = await lookupTags(epcs)
    if (res.ok && res.data?.tags) {
      const map = new Map(details)
      for (const t of res.data.tags) map.set(t.tag_id.toUpperCase(), t)
      setDetails(map)
    }
    setLooking(false)
  }

  const handleTagChange = (rows: TagRow[]) => {
    setTags(rows)
  }

  const selectedEpcs = tags.filter((t) => t.registered === true).map((t) => t.epc)
  const selectedUnreg = tags.filter((t) => t.registered === false).map((t) => t.epc)

  const doLookup = () => {
    const epcs = [...new Set([...selectedEpcs, ...selectedUnreg])]
    look(epcs)
  }

  const doShadow = async () => {
    if (selectedEpcs.length === 0) return toast.warning('Tidak ada tag terdaftar yang dipilih')
    const res = await saveToShadow(selectedEpcs)
    if (res.ok) {
      toast.success(res.data?.message || 'Tag disimpan ke Shadow')
      requestPrint({
        title: 'Kirim ke Web',
        note: res.data?.message || 'Data berhasil dikirim ke web',
        meta: printMeta([metaEntry('Tanggal', printDateLabel())]),
        items: printItemsFromRows(tags.filter((t) => t.registered === true)),
      })
    } else toast.error(res.message || 'Gagal menyimpan ke shadow')
  }

  const addManual = () => {
    const epc = manualEpc.trim().toUpperCase()
    if (!epc) return
    if (!details.has(epc)) look([epc])
    setManualEpc('')
    toast.info(`Mencari tag ${epc}...`)
  }

  return (
    <div className="space-y-5 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-gray-800 tracking-tight">
          {appConfig.content('title_tag_lookup', 'Cari Tag')}
        </h1>
        <p className="text-sm text-gray-500 mt-1">
          {appConfig.content('subtitle_tag_lookup', 'Scan tag untuk melihat detail item, status, dan lokasi terkini.')}
        </p>
      </div>

      <ScannerPanel onTagsChange={handleTagChange} />

      <div className="card p-5">
        <div className="flex flex-wrap items-center gap-3">
          <input
            value={manualEpc}
            onChange={(e) => setManualEpc(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addManual()}
            placeholder="Epc manual untuk lookup..."
            className="input flex-1 !py-2 font-mono text-xs uppercase"
          />
          <button onClick={doLookup} className="btn-primary">
            {looking ? <Spinner size={16} color="#fff" /> : 'Cari Detail'}
          </button>
          <button onClick={doShadow} className="btn-secondary">
            Simpan ke Shadow
          </button>
        </div>
      </div>

      {details.size > 0 && (
        <div className="card overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
            <h2 className="font-semibold text-gray-800">
              Detail Tag <span className="text-xs font-normal text-gray-400 ml-1">({details.size} hasil)</span>
            </h2>
          </div>
          <div className="divide-y divide-gray-50">
            {Array.from(details.entries()).map(([epc, t]) => {
              const item = t.item || {}
              const status = getStatusMeta(t.status?.statusItem)
              return (
                <div key={epc} className="px-5 py-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-mono text-xs font-semibold text-gray-800">{epc.toLowerCase()}</p>
                    <p className="text-sm text-gray-700 mt-0.5 font-medium">
                      {item.readable || 'Barang tidak ditemukan'}
                      {item.part && <span className="text-gray-400 text-xs"> · {item.part}</span>}
                      {item.size && <span className="text-gray-400 text-xs"> · {item.size}</span>}
                    </p>
                    <p className="text-xs text-gray-400 mt-0.5">
                      {t.number && <>Number: <span className="font-medium">{t.number}</span> · </>}
                      {t.room?.room && <>Ruang: <span className="font-medium">{t.room.room}</span> · </>}
                      {t.washing !== undefined && <>Washing: <span className="font-medium">{t.washing}×</span></>}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="status-badge" style={{ backgroundColor: status.bg, color: status.color }}>
                      {t.status?.readable || status.label}
                    </span>
                    <button
                      onClick={() => setDetails((prev) => {
                        const next = new Map(prev)
                        next.delete(epc)
                        return next
                      })}
                      className="text-gray-300 hover:text-red-400 transition-colors"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {details.size === 0 && tags.length === 0 && (
        <div className="card">
          <EmptyState title="Belum ada pencarian" subtitle="Scan tag atau input EPC secara manual di atas" />
        </div>
      )}
    </div>
  )
}
