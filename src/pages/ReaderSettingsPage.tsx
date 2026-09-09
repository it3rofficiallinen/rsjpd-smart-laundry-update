import { useState, useEffect } from 'react'
import RfidReaderService from '../services/rfid'
import { ReaderBadge } from '../components/ui/badges'
import { toast } from '../components/ui/toast'

export default function ReaderSettingsPage() {
  const [ip, setIp] = useState('192.168.0.250')
  const [port, setPort] = useState('27011')
  const [useCom, setUseCom] = useState(false)
  const [comPort, setComPort] = useState('1')
  const [baud, setBaud] = useState('57600')
  const [connected, setConnected] = useState(false)
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [antennas, setAntennas] = useState<boolean[]>(Array(16).fill(false))
  const [power, setPower] = useState(30)
  const [session, setSession] = useState(0)
  const [qValue, setQValue] = useState(4)
  const [target, setTarget] = useState(0)
  const [scanTime, setScanTime] = useState(10)
  const [beep, setBeep] = useState(true)
  const [status, setStatus] = useState<any>(null)

  const refresh = async () => {
    const s = await RfidReaderService.getStatus().catch(() => null)
    if (s) {
      setStatus(s)
      setConnected(!!s.connected)
      if (s.connected) {
        if (s.comPort > 0) {
          setUseCom(true)
          setComPort(String(s.comPort))
        } else {
          setUseCom(false)
          setIp(s.ip)
          setPort(String(s.port))
        }
        if (s.settings) {
          setAntennas([...s.settings.antennas])
          setPower(s.settings.power)
          setSession(s.settings.session)
          setQValue(s.settings.qValue)
          setTarget(s.settings.target)
          setScanTime(s.settings.scanTime)
          setBeep(s.settings.beep)
        }
      }
    }
  }

  useEffect(() => {
    refresh()
    const off = RfidReaderService.onConnection((i: any) => {
      if (i.connected !== undefined) setConnected(i.connected)
      if (i.connected) refresh()
    })
    return () => {
      off()
    }
  }, [])

  const connect = async () => {
    setBusy(true)
    try {
      const res = await RfidReaderService.connect(
        useCom
          ? { useCom: true, comPort: Number(comPort), baud: Number(baud) }
          : { useCom: false, ip, port: Number(port) },
      )
      if (res.ok) {
        toast.success(res.message || 'Reader terhubung')
        await RfidReaderService.updateSettings({
          power,
          session,
          qValue,
          target,
          scanTime,
          antennas,
          beep,
        })
      } else {
        toast.error(res.message || 'Gagal terhubung')
      }
      refresh()
    } finally {
      setBusy(false)
    }
  }

  const disconnect = async () => {
    await RfidReaderService.disconnect()
    toast.info('Reader terputus')
    refresh()
  }

  const save = async () => {
    setSaving(true)
    try {
      await RfidReaderService.updateSettings({ power, session, qValue, target, scanTime, antennas, beep })
      toast.success('Pengaturan reader disimpan')
    } finally {
      setSaving(false)
    }
  }

  const toggleAntenna = (i: number) => {
    setAntennas((prev) => prev.map((v, idx) => (idx === i ? !v : v)))
  }

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 tracking-tight">Pengaturan Reader</h1>
          <p className="text-sm text-gray-500 mt-1">Konfigurasi koneksi & parameter RFID reader.</p>
        </div>
        <ReaderBadge connected={connected} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Connection */}
        <div className="card p-5">
          <h2 className="font-semibold text-gray-800 mb-4">Koneksi</h2>
          <div className="space-y-3">
            <div className="flex gap-3">
              <button
                onClick={() => setUseCom(false)}
                className={`flex-1 px-3 py-2 rounded-lg border text-sm font-medium transition-all ${
                  !useCom
                    ? 'border-primary bg-emerald-50 text-primary'
                    : 'border-gray-200 text-gray-500 hover:border-gray-300'
                }`}
              >
                TCP / IP
              </button>
              <button
                onClick={() => setUseCom(true)}
                className={`flex-1 px-3 py-2 rounded-lg border text-sm font-medium transition-all ${
                  useCom
                    ? 'border-primary bg-emerald-50 text-primary'
                    : 'border-gray-200 text-gray-500 hover:border-gray-300'
                }`}
              >
                Serial (COM)
              </button>
            </div>

            {useCom ? (
              <>
                <div>
                  <label className="label">Port COM</label>
                  <input value={comPort} onChange={(e) => setComPort(e.target.value)} className="input" />
                </div>
                <div>
                  <label className="label">Baud Rate</label>
                  <input value={baud} onChange={(e) => setBaud(e.target.value)} className="input" />
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="label">Alamat IP</label>
                  <input value={ip} onChange={(e) => setIp(e.target.value)} className="input font-mono text-xs" />
                </div>
                <div>
                  <label className="label">Port</label>
                  <input value={port} onChange={(e) => setPort(e.target.value)} className="input" />
                </div>
              </>
            )}

            {connected ? (
              <button onClick={disconnect} className="btn-danger w-full">
                Putuskan
              </button>
            ) : (
              <button onClick={connect} disabled={busy} className="btn-primary w-full">
                {busy ? 'Menghubungkan...' : 'Hubungkan Reader'}
              </button>
            )}
          </div>

          {status && (
            <div className="mt-4 rounded-xl bg-gray-50 border border-gray-100 px-4 py-3 text-xs space-y-1.5">
              <p className="text-gray-700">
                PortHandle: <span className="font-mono font-medium">{status.portHandle}</span>
              </p>
              <p className="text-gray-700">
                ComAddr: <span className="font-mono font-medium">{status.comAddr}</span>
              </p>
              <p className="text-gray-700">
                Scan: <span className="font-medium">{status.scanning ? 'Aktif' : 'Nonaktif'}</span>
              </p>
            </div>
          )}
        </div>

        {/* Inventory params */}
        <div className="lg:col-span-2 space-y-5">
          {/* Antennas */}
          <div className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold text-gray-800">Antena</h2>
              <div className="flex gap-2">
                <button onClick={() => setAntennas(Array(16).fill(true))} className="text-xs text-emerald-600 font-medium hover:underline">
                  Semua
                </button>
                <button onClick={() => setAntennas(Array(16).fill(false))} className="text-xs text-gray-400 font-medium hover:underline">
                  Kosong
                </button>
              </div>
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
              {antennas.map((on, i) => (
                <button
                  key={i}
                  onClick={() => toggleAntenna(i)}
                  className={`relative flex items-center justify-center aspect-square rounded-lg border text-xs font-semibold transition-all ${
                    on
                      ? 'border-primary bg-emerald-50 text-primary shadow-sm'
                      : 'border-gray-200 text-gray-400 hover:border-gray-300'
                  }`}
                >
                  ANT {i + 1}
                  {on && (
                    <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Params */}
          <div className="card p-5">
            <h2 className="font-semibold text-gray-800 mb-4">Parameter Inventori</h2>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              <Slider label="Power (dBm)" value={power} min={0} max={33} onChange={setPower} />
              <Param label="Q Value" value={qValue} min={0} max={15} onChange={setQValue} />
              <Param label="Scan Time (s)" value={scanTime} min={1} max={60} onChange={setScanTime} />
              <div>
                <label className="label">Session</label>
                <select value={session} onChange={(e) => setSession(Number(e.target.value))} className="input">
                  <option value={0}>S0</option>
                  <option value={1}>S1</option>
                  <option value={2}>S2</option>
                  <option value={3}>S3</option>
                </select>
              </div>
              <div>
                <label className="label">Target</label>
                <select value={target} onChange={(e) => setTarget(Number(e.target.value))} className="input">
                  <option value={0}>A</option>
                  <option value={1}>B</option>
                  <option value={2}>AB</option>
                  <option value={3}>B A</option>
                </select>
              </div>
              <div>
                <label className="label">Bunyi Beep</label>
                <button
                  onClick={() => setBeep((b) => !b)}
                  className={`w-full px-3 py-2.5 rounded-lg text-sm font-medium border transition-all ${
                    beep ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-gray-50 border-gray-200 text-gray-500'
                  }`}
                >
                  {beep ? 'Aktif' : 'Mati'}
                </button>
              </div>
            </div>
          </div>

          {/* Save */}
          <button onClick={save} disabled={saving} className="btn-primary">
            {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
          </button>
        </div>
      </div>
    </div>
  )
}

function Slider({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  onChange: (v: number) => void
}) {
  return (
    <div>
      <label className="label">
        {label}: <span className="font-semibold text-gray-800">{value}</span>
      </label>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-emerald-600"
      />
    </div>
  )
}

function Param({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  onChange: (v: number) => void
}) {
  return (
    <div>
      <label className="label">{label}</label>
      <input
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="input"
      />
    </div>
  )
}