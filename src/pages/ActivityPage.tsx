import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  useActivityLog,
  clearActivity,
  ActivityEntry,
  ActivityLevel,
} from '../store/activityLog'
import { askAi, getAiConfig, setAiConfig, DEFAULT_AI_MODEL } from '../services/ai'
import { IconTerminal, IconSparkles } from '../components/icons'
import { useToast } from '../components/ui/toast'

interface ChatMsg {
  id: number
  role: 'user' | 'assistant' | 'system'
  text: string
  ts: number
  error?: boolean
}

const LEVEL_COLORS: Record<ActivityLevel, string> = {
  debug: 'text-gray-500',
  info: 'text-sky-300',
  success: 'text-emerald-300',
  warning: 'text-amber-300',
  error: 'text-red-400',
}

const LEVEL_TAG: Record<ActivityLevel, string> = {
  debug: 'bg-gray-700/40 text-gray-400',
  info: 'bg-sky-500/20 text-sky-300',
  success: 'bg-emerald-500/20 text-emerald-300',
  warning: 'bg-amber-500/20 text-amber-300',
  error: 'bg-red-500/20 text-red-300',
}

const FILTERS: { key: 'all' | ActivityLevel; label: string }[] = [
  { key: 'all', label: 'Semua' },
  { key: 'info', label: 'Info' },
  { key: 'success', label: 'Sukses' },
  { key: 'warning', label: 'Warning' },
  { key: 'error', label: 'Error' },
]

const fmtTime = (ts: number) =>
  new Date(ts).toLocaleTimeString('id-ID', { hour12: false }) + '.' + String(ts % 1000).padStart(3, '0')

const fmtEntry = (e: ActivityEntry) =>
  `[${fmtTime(e.ts)}] [${e.level.toUpperCase()}] [${e.source}] ${e.message}`

let msgId = 1

export default function ActivityPage({ view = 'log' }: { view?: 'log' | 'ai' }) {
  const logs = useActivityLog()
  const toast = useToast()
  const navigate = useNavigate()

  const [filter, setFilter] = useState<'all' | ActivityLevel>('all')
  const [query, setQuery] = useState('')
  const [autoScroll, setAutoScroll] = useState(true)
  const [selected, setSelected] = useState<ActivityEntry[]>([])

  // AI state
  const [messages, setMessages] = useState<ChatMsg[]>([])
  const [busy, setBusy] = useState(false)
  const [input, setInput] = useState('')
  const [cfgOpen, setCfgOpen] = useState(false)
  const [apiKey, setApiKey] = useState('')
  const [model, setModel] = useState(DEFAULT_AI_MODEL)
  const [keyLoaded, setKeyLoaded] = useState(false)
  const [autoAnalyze, setAutoAnalyze] = useState(true)

  const scrollRef = useRef<HTMLDivElement>(null)
  const chatScrollRef = useRef<HTMLDivElement>(null)
  const lastAutoRef = useRef(0)
  const busyRef = useRef(false)
  busyRef.current = busy

  useEffect(() => {
    getAiConfig().then((c) => {
      setApiKey(c.apiKey)
      setModel(c.model || DEFAULT_AI_MODEL)
      setKeyLoaded(true)
    })
  }, [])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return logs.filter((e) => {
      if (filter !== 'all' && e.level !== filter) return false
      if (q && !e.message.toLowerCase().includes(q)) return false
      return true
    })
  }, [logs, filter, query])

  useEffect(() => {
    if (autoScroll && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [shown.length, autoScroll])

  useEffect(() => {
    if (chatScrollRef.current) chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight
  }, [messages, busy])

  const selectedIds = useMemo(() => new Set(selected.map((e) => e.id)), [selected])

  const toggleSelect = (e: ActivityEntry) => {
    setSelected((prev) => (selectedIds.has(e.id) ? prev.filter((x) => x.id !== e.id) : [...prev, e]))
  }

  const pushMsg = (role: ChatMsg['role'], text: string, error = false) => {
    setMessages((m) => [...m, { id: msgId++, role, text, ts: Date.now(), error }])
  }

  const buildContext = (extra: ActivityEntry[]) => {
    const merged = new Map<number, ActivityEntry>()
    logs.forEach((e) => merged.set(e.id, e))
    extra.forEach((e) => merged.set(e.id, e))
    const list = [...merged.values()]
      .sort((a, b) => a.ts - b.ts)
      .slice(-120)
      .map(fmtEntry)
    return list.join('\n')
  }

  const ask = async (rawPrompt: string, extra: ActivityEntry[], label?: string) => {
    const prompt = (label ? `${label}\n${rawPrompt}` : rawPrompt).trim()
    if (!prompt) return
    if (!apiKey) {
      toast.warning('Atur API key Gemini dulu melalui tombol gerigi di panel AI.')
      setCfgOpen(true)
      return
    }
    setMessages((m) => [...m, { id: msgId++, role: 'user', text: label ? rawPrompt : prompt, ts: Date.now() }])
    setBusy(true)
    const res = await askAi(label ? rawPrompt : prompt, buildContext(extra))
    pushMsg('assistant', res.ok && res.text ? res.text : res.error || 'Gagal memanggil AI.', !res.ok)
    setBusy(false)
  }

  const sendManual = () => {
    if (!input.trim() || busy) return
    const q = input.trim()
    setInput('')
    ask(q, selected)
  }

  // Auto-analyze: setiap error baru otomatis dikirim ke AI (jika diaktifkan)
  useEffect(() => {
    if (!keyLoaded) return
    const errorIds = logs.filter((e) => e.level === 'error').map((e) => e.id)
    const maxErrorId = errorIds.length ? Math.max(...errorIds) : 0
    if (!autoAnalyze || !apiKey) {
      if (maxErrorId > lastAutoRef.current) lastAutoRef.current = maxErrorId
      return
    }
    if (busyRef.current) return
    const pending = errorIds.filter((id) => id > lastAutoRef.current).sort((a, b) => a - b)
    if (!pending.length) return
    const target = logs.find((e) => e.id === pending[pending.length - 1])
    if (!target) return
    lastAutoRef.current = target.id
    const recent = logs
      .filter((e) => e.id > target.id - 60 && e.id <= target.id)
      .map(fmtEntry)
      .join('\n')
    const q = `Error baru terdeteksi di aplikasi. Analisa penyebab & saran perbaikannya.\n\nERROR: ${target.message}\n\nLOG TERBARU SEBELUMNYA:\n${recent}`
    pushMsg('system', `Auto-analisa error: ${target.message}`)
    setBusy(true)
    askAi(q, buildContext([])).then((res) => {
      pushMsg('assistant', res.ok && res.text ? res.text : res.error || 'Gagal memanggil AI.', !res.ok)
      setBusy(false)
    })
  }, [logs, autoAnalyze, apiKey, keyLoaded])

  const saveConfig = async () => {
    const res = await setAiConfig({ apiKey: apiKey.trim(), model: model.trim() || DEFAULT_AI_MODEL })
    if (res.ok) {
      setModel(model.trim() || DEFAULT_AI_MODEL)
      setCfgOpen(false)
      toast.success('Pengaturan AI disimpan')
    } else {
      toast.error('Gagal menyimpan pengaturan AI')
    }
  }

  const copyLogs = async () => {
    const text = shown.map(fmtEntry).join('\n')
    try {
      await navigator.clipboard.writeText(text)
      toast.success(`${shown.length} baris log disalin`)
    } catch {
      toast.error('Gagal menyalin log')
    }
  }

  return (
    <div className="h-full flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-xl font-semibold text-gray-800 flex items-center gap-2">
            {view === 'ai' ? (
              <>
                <IconSparkles className="w-6 h-6 text-primary" />
                Sistem AI
              </>
            ) : (
              <>
                <IconTerminal className="w-6 h-6 text-primary" />
                Aktivitas Log
              </>
            )}
          </h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {view === 'ai'
              ? 'Asisten AI untuk menganalisa error dan aktivitas aplikasi'
              : 'Terminal aktivitas aplikasi — semua catatan reader, scan, dan sistem'}
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <button
            onClick={() => navigate(view === 'ai' ? '/activity' : '/ai')}
            className="btn-secondary !px-3 !py-1.5 text-xs flex items-center gap-1.5"
          >
            {view === 'ai' ? (
              <>
                <IconTerminal className="w-3.5 h-3.5" /> Log
              </>
            ) : (
              <>
                <IconSparkles className="w-3.5 h-3.5" /> Sistem AI
              </>
            )}
          </button>
          {view === 'log' && (
            <span className="px-2.5 py-1 rounded-full bg-gray-100 text-gray-500 font-medium">
              {logs.length} catatan
            </span>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-1 gap-4">
        {/* ---------- Terminal ---------- */}
        {view === 'log' && (
        <section className="card min-h-0 flex flex-col overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-2.5 bg-[#1e2430] border-b border-black/40">
            <span className="w-3 h-3 rounded-full bg-red-400" />
            <span className="w-3 h-3 rounded-full bg-amber-400" />
            <span className="w-3 h-3 rounded-full bg-emerald-400" />
            <span className="ml-2 text-xs font-mono text-gray-300">aktivitas.log — semua aktivitas aplikasi</span>
            <span className="ml-auto flex items-center gap-1.5 text-[11px] text-gray-400">
              Auto-scroll
              <button
                onClick={() => setAutoScroll((v) => !v)}
                className={`w-8 h-4 rounded-full transition-colors ${autoScroll ? 'bg-primary' : 'bg-gray-600'}`}
                title={autoScroll ? 'Gulir otomatis aktif' : 'Gulir otomatis mati'}
              >
                <span
                  className={`block w-3 h-3 rounded-full bg-white transition-transform ${autoScroll ? 'translate-x-4' : 'translate-x-0.5'}`}
                />
              </button>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 px-3 py-2 bg-[#141a24] border-b border-white/5">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                onClick={() => setFilter(f.key)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                  filter === f.key ? 'bg-primary text-white' : 'bg-white/5 text-gray-400 hover:bg-white/10'
                }`}
              >
                {f.label}
              </button>
            ))}
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari kata..."
              className="ml-auto w-40 px-2.5 py-1 rounded-md bg-white/5 border border-white/10 text-[11px] font-mono text-gray-200 placeholder-gray-500 focus:outline-none focus:border-primary/60"
            />
            <button
              onClick={copyLogs}
              className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-white/5 text-gray-400 hover:bg-white/10"
            >
              Salin
            </button>
            <button
              onClick={() => clearActivity()}
              className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-white/5 text-red-300 hover:bg-red-500/20"
            >
              Bersihkan
            </button>
          </div>

          <div ref={scrollRef} className="flex-1 overflow-y-auto bg-[#0b0f17] py-1">
            {shown.length === 0 ? (
              <div className="px-4 py-6 text-sm font-mono text-gray-500">
                $ menunggu aktivitas... (klik baris error untuk kirim ke AI)
              </div>
            ) : (
              shown.map((e) => (
                <button
                  key={e.id}
                  onClick={() => toggleSelect(e)}
                  className={`w-full text-left flex items-start gap-2 px-3 py-[3px] font-mono text-[12px] leading-5 transition-colors ${
                    selectedIds.has(e.id)
                      ? 'bg-primary/20 text-white'
                      : e.level === 'error'
                        ? 'bg-red-500/5 hover:bg-white/5'
                        : 'hover:bg-white/5'
                  }`}
                  title={e.level === 'error' ? 'Klik untuk kirim ke AI' : `Klik untuk tambah ke konteks AI — ${e.message}`}
                >
                  <span className="text-gray-600 shrink-0">{fmtTime(e.ts)}</span>
                  <span className={`shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded ${LEVEL_TAG[e.level]}`}>
                    {e.level.toUpperCase()}
                  </span>
                  <span className="text-gray-500 w-14 shrink-0">{e.source}</span>
                  <span className={`break-all ${selectedIds.has(e.id) ? 'text-white' : LEVEL_COLORS[e.level]}`}>
                    {e.message}
                  </span>
                </button>
              ))
            )}
          </div>
        </section>
        )}

        {/* ---------- AI Chat ---------- */}
        {view === 'ai' && (
        <section className="card min-h-0 flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-primary to-emerald-400 flex items-center justify-center shadow-lg shadow-primary/20">
                <IconSparkles className="w-5 h-5 text-white" />
              </div>
              <div>
                <p className="text-sm font-semibold text-gray-800 flex items-center gap-2">
                  Asisten AI
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-gray-100 text-gray-500">{model}</span>
                </p>
                <p className={`text-[11px] ${apiKey ? 'text-emerald-600' : 'text-amber-600'}`}>
                  {apiKey ? 'Siap membantu analisa' : 'API key belum diatur'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1.5 text-[11px] text-gray-500 cursor-pointer select-none">
                <button
                  onClick={() => setAutoAnalyze((v) => !v)}
                  className={`w-8 h-4 rounded-full transition-colors ${autoAnalyze ? 'bg-primary' : 'bg-gray-300'}`}
                  title="Analisa error baru otomatis"
                >
                  <span
                    className={`block w-3 h-3 rounded-full bg-white transition-transform ${autoAnalyze ? 'translate-x-4' : 'translate-x-0.5'}`}
                  />
                </button>
                Auto
              </label>
              <button
                onClick={() => setCfgOpen(true)}
                className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500 transition-colors"
                title="Pengaturan Gemini"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.324.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 011.37.49l1.296 2.247a1.125 1.125 0 01-.26 1.431l-1.003.827c-.293.24-.438.613-.431.992a6.759 6.759 0 010 .255c-.007.378.138.75.43.99l1.005.828c.424.35.534.954.26 1.43l-1.298 2.247a1.125 1.125 0 01-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.57 6.57 0 01-.22.128c-.331.183-.581.495-.644.869l-.213 1.28c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 01-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 01-1.369-.49l-1.297-2.247a1.125 1.125 0 01.26-1.431l1.004-.827c.292-.24.437-.613.43-.992a6.932 6.932 0 010-.255c.007-.378-.138-.75-.43-.99l-1.004-.828a1.125 1.125 0 01-.26-1.43l1.297-2.247a1.125 1.125 0 011.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.087.22-.128.332-.183.582-.495.644-.869l.214-1.28zM15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </button>
            </div>
          </div>

          <div ref={chatScrollRef} className="flex-1 overflow-y-auto p-4 bg-gray-50 space-y-3">
            {messages.length === 0 && (
              <div className="text-center pt-8 pb-4">
                <IconSparkles className="w-10 h-10 text-gray-200 mx-auto mb-2" />
                <p className="text-sm text-gray-400 font-medium">Minta AI menganalisa aktivitas aplikasi</p>
                <p className="text-xs text-gray-300 mt-1 max-w-xs mx-auto">
                  Klik baris error di terminal untuk ditambahkan ke konteks, lalu tanyakan penyebab & solusinya. Aktifkan
                  <span className="text-gray-400 font-medium"> Auto</span> agar error baru otomatis dianalisa.
                </p>
              </div>
            )}
            {messages.map((m) => (
              <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm break-words ${
                    m.role === 'user'
                      ? 'bg-primary text-white rounded-br-md'
                      : m.role === 'system'
                        ? 'bg-amber-50 text-amber-800 border border-amber-200 rounded-bl-md font-medium'
                        : m.error
                          ? 'bg-red-50 text-red-700 border border-red-200 rounded-bl-md'
                          : 'bg-white text-gray-700 border border-gray-200 rounded-bl-md font-[14px] leading-relaxed'
                  } ${m.role === 'system' ? 'font-mono text-xs' : ''}`}
                >
                  {m.text}
                </div>
              </div>
            ))}
            {busy && (
              <div className="flex justify-start">
                <div className="bg-white border border-gray-200 rounded-2xl rounded-bl-md px-4 py-2.5 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 bg-primary rounded-full animate-bounce" />
                  <span className="w-1.5 h-1.5 bg-primary rounded-full animate-bounce [animation-delay:150ms]" />
                  <span className="w-1.5 h-1.5 bg-primary rounded-full animate-bounce [animation-delay:300ms]" />
                </div>
              </div>
            )}
          </div>

          <div className="px-4 py-3 border-t border-gray-100 bg-white">
            {selected.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-1.5">
                {selected
                  .slice()
                  .sort((a, b) => a.ts - b.ts)
                  .map((s) => (
                    <span
                      key={s.id}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-primary/10 text-primary text-[11px] font-medium"
                    >
                      {s.level.toUpperCase()}: {s.message.slice(0, 40)}
                      <button onClick={() => toggleSelect(s)} className="hover:text-red-500 font-bold">
                        ×
                      </button>
                    </span>
                  ))}
              </div>
            )}
            <div className="flex items-end gap-2">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    sendManual()
                  }
                }}
                rows={2}
                placeholder={
                  selected.length
                    ? 'Analisa log yang dipilih...'
                    : 'Contoh: kenapa reader tidak mendeteksi tag? / analisa error terakhir'
                }
                className="flex-1 input resize-none"
              />
              <button onClick={sendManual} disabled={busy || !input.trim()} className="btn-primary shrink-0">
                <IconSparkles className="w-4 h-4" />
                Tanya AI
              </button>
            </div>
            <p className="text-[11px] text-gray-400 mt-1.5">Enter kirim · Shift+Enter baris baru</p>
          </div>
        </section>
        )}
      </div>

      {/* ---------- Settings modal ---------- */}
      {cfgOpen && (
        <div className="fixed inset-0 z-[600] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm animate-fade-in" onClick={() => setCfgOpen(false)} />
          <div className="relative bg-white rounded-2xl shadow-menu w-full max-w-md p-6 animate-fade-in-up">
            <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center mb-4">
              <IconSparkles className="w-6 h-6 text-primary" />
            </div>
            <h3 className="text-lg font-semibold text-gray-800">Pengaturan Asisten AI</h3>
            <p className="text-sm text-gray-500 mt-1">
              Masukkan API key Google Gemini (gratis di aistudio.google.com → Get API key). Key hanya disimpan lokal di
              komputer ini.
            </p>

            <div className="mt-5 space-y-4">
              <div>
                <label className="label">API Key Gemini</label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="AIza..."
                  className="input font-mono"
                  autoFocus
                />
              </div>
              <div>
                <label className="label">Model</label>
                <input
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder={DEFAULT_AI_MODEL}
                  className="input font-mono"
                />
                <p className="text-[11px] text-gray-400 mt-1">
                  Default: {DEFAULT_AI_MODEL}. Perlu internet saat bertanya ke AI.
                </p>
              </div>
            </div>

            <div className="flex gap-3 mt-6">
              <button onClick={() => setCfgOpen(false)} className="btn-secondary flex-1">
                Batal
              </button>
              <button onClick={saveConfig} className="btn-primary flex-1">
                Simpan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
