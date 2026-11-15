import { useEffect, useMemo, useRef, useState } from 'react'
import { getOfficers, verifyOfficerPin, OfficerInfo } from '../../services/rfidData'
import { toast } from './toast'

export interface VerifiedOfficer {
  id_user: number
  name: string
  email: string
  access: number
}

interface OfficerPinSelectProps {
  onVerified: (o: VerifiedOfficer) => void
  resetKey?: string | number
}

const KEYPAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫']

export default function OfficerPinSelect({ onVerified, resetKey }: OfficerPinSelectProps) {
  const [officers, setOfficers] = useState<OfficerInfo[]>([])
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<OfficerInfo | null>(null)
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [verified, setVerified] = useState<VerifiedOfficer | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let active = true
    getOfficers().then((res) => {
      if (!active) return
      if (res.ok) setOfficers(res.data || [])
      else toast.error(res.message || 'Gagal memuat daftar petugas')
    })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    setSelected(null)
    setQuery('')
    setPin('')
    setVerified(null)
    setOpen(false)
  }, [resetKey])

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return officers
    return officers.filter((o) => (o.name || '').toLowerCase().includes(q) || (o.email || '').toLowerCase().includes(q))
  }, [officers, query])

  const pick = (o: OfficerInfo) => {
    if (verified?.id_user === o.id_user) return
    setSelected(o)
    setQuery(o.name)
    setOpen(false)
    setPin('')
    setVerified(null)
  }

  const appendDigit = (d: string) => setPin((p) => (p + d).slice(0, 6))
  const backspace = () => setPin((p) => p.slice(0, -1))
  const clearPin = () => setPin('')

  const cancelPin = () => {
    setSelected(null)
    setQuery('')
    setPin('')
    setOpen(false)
  }

  const confirmVerify = async () => {
    if (!selected) return
    if (pin.length < 4) return toast.warning('PIN minimal 4 digit')
    setBusy(true)
    const res = await verifyOfficerPin({ email: selected.email, pin })
    setBusy(false)
    if (!res.ok) {
      toast.error(res.message || 'Verifikasi PIN gagal')
      setPin('')
      return
    }
    const u = res.data?.user
    if (!u) return toast.error('Petugas tidak valid')
    const v: VerifiedOfficer = { id_user: u.id_user, name: u.name, email: u.email, access: u.access }
    setVerified(v)
    setPin('')
    onVerified(v)
  }

  const reset = () => {
    setVerified(null)
    setSelected(null)
    setQuery('')
    setPin('')
  }

  if (verified) {
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white shrink-0">
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
            </svg>
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-emerald-800 truncate">{verified.name}</p>
            <p className="text-[11px] text-emerald-600">PIN terverifikasi</p>
          </div>
          <button
            type="button"
            onClick={reset}
            className="text-xs text-gray-400 hover:text-gray-600 font-medium shrink-0 transition-colors"
          >
            Ganti
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-2" ref={boxRef}>
      <div className="relative">
        <input
          value={selected ? (selected.name || '') : query}
          onChange={(e) => {
            setQuery(e.target.value)
            setSelected(null)
          }}
          onFocus={() => setOpen(true)}
          placeholder="Cari / pilih petugas..."
          className="input pr-9"
        />
        <svg
          className="absolute right-3 top-2.5 w-4 h-4 text-gray-400 pointer-events-none"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
        {open && (
          <div className="absolute z-30 mt-1 w-full bg-white border border-gray-200 rounded-xl shadow-menu overflow-hidden">
            <div className="max-h-48 overflow-y-auto">
              {filtered.map((o) => (
                <button
                  key={o.id_user}
                  type="button"
                  onClick={() => pick(o)}
                  className="w-full text-left px-3 py-2 text-sm text-gray-700 hover:bg-emerald-50/60 transition-colors flex items-center justify-between gap-2"
                >
                  <span className="truncate">{o.name || o.email}</span>
                  {o.has_pin ? (
                    <span className="text-[10px] font-medium uppercase tracking-wide text-emerald-600 bg-emerald-50 rounded-full px-2 py-0.5 shrink-0">
                      PIN
                    </span>
                  ) : (
                    <span className="text-[10px] font-medium uppercase tracking-wide text-amber-600 bg-amber-50 rounded-full px-2 py-0.5 shrink-0">
                      No PIN
                    </span>
                  )}
                </button>
              ))}
              {filtered.length === 0 && (
                <p className="text-xs text-gray-400 px-3 py-2">Tidak ditemukan</p>
              )}
            </div>
          </div>
        )}
      </div>

      {selected && !verified && (
        <div className="fixed inset-0 z-[600] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={cancelPin} />
          <div className="relative bg-white rounded-2xl shadow-menu w-full max-w-xs p-5 select-none">
            <div className="flex items-start justify-between gap-3 mb-1">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-gray-800">Masukkan PIN</h3>
                <p className="text-xs text-gray-500 truncate">{selected.name}</p>
              </div>
              <button
                type="button"
                onClick={cancelPin}
                className="text-gray-400 hover:text-gray-600 transition-colors shrink-0"
                title="Tutup"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {!selected.has_pin && (
              <p className="text-[11px] text-amber-600 mb-1">PIN petugas belum diatur oleh admin</p>
            )}

            <div className="flex justify-center gap-3 py-4">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <span
                  key={i}
                  className={`h-4 w-4 rounded-full border-2 transition-colors ${
                    i < pin.length ? 'bg-gray-800 border-gray-800' : 'border-gray-300 bg-white'
                  }`}
                />
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {KEYPAD.map((k) =>
                k === 'C' ? (
                  <button
                    key={k}
                    type="button"
                    onClick={clearPin}
                    className="rounded-xl py-3.5 text-base font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 active:scale-95 transition-all"
                  >
                    {k}
                  </button>
                ) : k === '⌫' ? (
                  <button
                    key={k}
                    type="button"
                    onClick={backspace}
                    className="rounded-xl py-3.5 text-base font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 active:scale-95 transition-all"
                  >
                    {k}
                  </button>
                ) : (
                  <button
                    key={k}
                    type="button"
                    onClick={() => appendDigit(k)}
                    className="rounded-xl py-3.5 text-lg font-bold text-gray-800 bg-gray-100 hover:bg-gray-200 active:scale-95 active:bg-emerald-100 transition-all"
                  >
                    {k}
                  </button>
                ),
              )}
            </div>

            <button
              type="button"
              onClick={confirmVerify}
              disabled={busy || pin.length < 4}
              className="btn w-full mt-3 !py-2.5 text-white font-semibold uppercase tracking-wide"
              style={{ backgroundColor: '#16a34a', opacity: busy || pin.length < 4 ? 0.55 : 1 }}
            >
              {busy ? 'Memverifikasi...' : 'Verifikasi'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
