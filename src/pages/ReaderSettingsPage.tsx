import { useState, useEffect } from 'react'
import RfidReaderService from '../services/rfid'
import { loadReaderProfile, saveReaderProfile } from '../services/readerProfile'
import { ReaderBadge } from '../components/ui/badges'
import { toast } from '../components/ui/toast'
import { TagEvent } from '../types/ipc'

const REGION_PRESETS = [
  { band: 8, label: 'Cina Band 1 (920–925 MHz)' },
  { band: 1, label: 'Cina Band 2 (902–908 MHz)' },
  { band: 2, label: 'US (902–928 MHz)' },
  { band: 3, label: 'Korea (917–926 MHz)' },
  { band: 9, label: 'EU (865–868 MHz)' },
  { band: 17, label: 'Taiwan (922–928 MHz)' },
]

const MEM_BANKS = [
  { value: 0, label: 'Reserved' },
  { value: 1, label: 'EPC' },
  { value: 2, label: 'TID' },
  { value: 3, label: 'User' },
]

const LOCK_SELECTS = [
  { value: 0, label: 'Kill password' },
  { value: 1, label: 'Access password' },
  { value: 2, label: 'EPC bank' },
  { value: 3, label: 'TID bank' },
  { value: 4, label: 'User bank' },
]

const LOCK_PROTECT = [
  { value: 0, label: 'Tanpa proteksi (buka kunci)' },
  { value: 2, label: 'Kunci' },
  { value: 1, label: 'Buka kunci selamanya' },
  { value: 3, label: 'Kunci selamanya' },
]

function hexValid(s: string): boolean {
  return /^[0-9a-fA-F]*$/.test(s) && s.length % 2 === 0
}

// Jumlah port dibatasi 16 (batas MAX_ANTENNAS di SDK) tapi tampilannya
// mengikuti hasil deteksi ReaderType.ini / GetReaderInformation.
const MAX_PORTS = 16

export default function ReaderSettingsPage() {
  const [ip, setIp] = useState('192.168.1.190')
  const [port, setPort] = useState('6000')
  const [useCom, setUseCom] = useState(false)
  const [comPort, setComPort] = useState('1')
  const [baud, setBaud] = useState('57600')
  const [connected, setConnected] = useState(false)
  const [busy, setBusy] = useState(false)
  const [profileSavedAtBusy, setProfileSavedAtBusy] = useState(false)
  const [profileSavedAt, setProfileSavedAt] = useState('')
  const [saving, setSaving] = useState(false)
  const [antennaCount, setAntennaCount] = useState(4)
  const [antennaCountDetected, setAntennaCountDetected] = useState(false)
  // Default: hanya Antena 1 aktif (match RS UMUM)
  const [antennas, setAntennas] = useState<boolean[]>([true, false, false, false])
  // Power default 33 dBm (fallback, akan diupdate dari reader saat konek)
  const [power, setPower] = useState<number[]>([33, 33, 33, 33])
  // Match RS UMUM: Q=4, scanTime=10, target=0, session=0
  const [session, setSession] = useState(0)
  const [qValue, setQValue] = useState(4)
  const [target, setTarget] = useState(0)
  const [fastFlag, setFastFlag] = useState(0)
  const [scanTime, setScanTime] = useState(10)
  const [beep, setBeep] = useState(true)
  const [status, setStatus] = useState<any>(null)

  const [regionBand, setRegionBand] = useState('')
  const [regionMinIdx, setRegionMinIdx] = useState('0')
  const [regionMaxIdx, setRegionMaxIdx] = useState('0')
  const [regionCustomBand, setRegionCustomBand] = useState('17')
  const [workMode, setWorkMode] = useState('')
  const [drm, setDrm] = useState('')
  const [retryTimes, setRetryTimes] = useState('')
  const [intervalMs, setIntervalMs] = useState('')
  const [dwellFcc, setDwellFcc] = useState('')
  const [dwellS1, setDwellS1] = useState('10')
  const [maskOn, setMaskOn] = useState(false)
  const [maskMem, setMaskMem] = useState(1)
  const [maskAddr, setMaskAddr] = useState('0000')
  const [maskLen, setMaskLen] = useState('04')
  const [maskData, setMaskData] = useState('')
  const [tidRead, setTidRead] = useState(false)
  const [tidAdr, setTidAdr] = useState('0')
  const [tidLen, setTidLen] = useState('6')

  const [info, setInfo] = useState<any>(null)
  const [identity, setIdentity] = useState<any>(null)
  const [antPower, setAntPower] = useState<number[]>([])
  const [infoBusy, setInfoBusy] = useState(false)
  const [flashBusy, setFlashBusy] = useState(false)
  const [applyBusy, setApplyBusy] = useState(false)
  const [rlFreq, setRlFreq] = useState('920.125')
  const [rlResults, setRlResults] = useState<any[] | null>(null)
  const [rlBusy, setRlBusy] = useState(false)

  const [opEpc, setOpEpc] = useState('')
  const [opPwd, setOpPwd] = useState('00000000')
  const [opMem, setOpMem] = useState(1)
  const [opWordPtr, setOpWordPtr] = useState('0000')
  const [opNum, setOpNum] = useState('4')
  const [opData, setOpData] = useState('')
  const [opResult, setOpResult] = useState('')
  const [opBusy, setOpBusy] = useState(false)
  const [opLockSelect, setOpLockSelect] = useState(2)
  const [opLockProtect, setOpLockProtect] = useState(2)
  const [lastTag, setLastTag] = useState('')

  // Samakan panjang array UI dengan jumlah port yang terdeteksi supaya
  // tidak pernah mengirim antena/daya lebih banyak dari yang dimiliki reader.
  const fitLength = <T,>(arr: T[], len: number, fill: T): T[] => {
    const next = arr.slice(0, len)
    while (next.length < len) next.push(fill)
    return next
  }

  const buildSettingsPayload = () => {
    const count = Math.max(1, Math.min(MAX_PORTS, antennaCount))
    const payload: any = {
      power: fitLength(power, count, 33),
      session,
      qValue,
      target,
      fastFlag,
      scanTime,
      antennas: fitLength(antennas, count, false),
      beep,
    }
    if (regionBand === 'custom' && regionCustomBand.trim() !== '') {
      payload.region = { band: Number(regionCustomBand), minIdx: Number(regionMinIdx), maxIdx: Number(regionMaxIdx) }
    } else if (regionBand !== '' && REGION_PRESETS.some((p) => p.band === Number(regionBand))) {
      payload.region = { band: Number(regionBand), minIdx: Number(regionMinIdx), maxIdx: Number(regionMaxIdx) }
    } else {
      payload.region = null
    }
    payload.workMode = workMode === '' ? null : Number(workMode)
    payload.retryTimes = retryTimes === '' ? null : Number(retryTimes)
    payload.drm = drm === '' ? null : Number(drm)
    payload.intervalMs = intervalMs === '' ? null : Number(intervalMs)
    payload.dwell = dwellFcc === '' ? null : { fccOnTime: Number(dwellFcc), s1Time: Number(dwellS1) }
    payload.mask = maskOn
      ? { on: true, mem: maskMem, addr: maskAddr, len: maskLen, data: maskData }
      : { on: false }
    payload.tid = { read: tidRead, adr: Number(tidAdr) || 0, len: Number(tidLen) || 6 }
    return payload
  }

  const refresh = async () => {
    const s = await RfidReaderService.getStatus().catch(() => null)
    if (!s) return
    setStatus(s)
    setConnected(!!s.connected)

    // Core mengirim `antennaNum` (jumlah port asli dari ReaderType.ini).
    // `settings.antennas` SELALU panjang 16 karena itu ukuran buffer
    // maksimum, bukan jumlah port - jadi tidak boleh dipakai di sini.
    const detected = s.antennaNum || s.antennaCount || 4
    setAntennaCount(Math.max(1, Math.min(MAX_PORTS, detected)))
    setAntennaCountDetected(!!s.antennaNumDetected)

    if (!s.connected) return

    if (s.comPort > 0) {
      setUseCom(true)
      setComPort(String(s.comPort))
    } else {
      setUseCom(false)
      setIp(s.ip)
      setPort(String(s.port))
    }

    const cfg = s.settings || {}
    setAntennas(fitLength(cfg.antennas || [], detected, false))
    const pw = Array.isArray(cfg.power) ? cfg.power : [cfg.power ?? 33]
    setPower(fitLength(pw, detected, pw[0] ?? 33))
    setSession(cfg.session ?? 0)
    setQValue(cfg.qValue ?? 4)
    setTarget(cfg.target ?? 0)
    setFastFlag(cfg.fastFlag ?? 0)
    setScanTime(cfg.scanTime ?? 10)
    setBeep(!!cfg.beep)
    if (cfg.region && typeof cfg.region.band === 'number') setRegionBand(String(cfg.region.band))
    if (typeof cfg.workMode === 'number') setWorkMode(String(cfg.workMode))
    if (typeof cfg.retryTimes === 'number') setRetryTimes(String(cfg.retryTimes))
    if (typeof cfg.drm === 'number') setDrm(String(cfg.drm))
    if (typeof cfg.intervalMs === 'number') setIntervalMs(String(cfg.intervalMs))
  }

  useEffect(() => {
    // Isi form dari default tersimpan supaya tidak perlu ketik ulang.
    const saved = loadReaderProfile()
    if (saved) {
      setIp(saved.ip)
      setPort(String(saved.port))
      setUseCom(saved.useCom)
      setComPort(String(saved.comPort))
      setBaud(String(saved.baud))
      setAntennas(fitLength(saved.antennas, Math.max(antennaCount, saved.antennas.length), false))
      setPower(fitLength(saved.power, Math.max(antennaCount, saved.power.length), 33))
      setBeep(saved.beep)
      setProfileSavedAt(saved.savedAt)
    }
    refresh()
    const offConnection = RfidReaderService.onConnection((i: any) => {
      if (i.connected !== undefined) setConnected(i.connected)
      if (i.connected) refresh()
    })
    const offTag = RfidReaderService.onTag((t: TagEvent) => {
      if (t.epc) setLastTag(t.epc)
    })
    const offAntennas = (RfidReaderService as any).onAntennas?.(() => {
      refresh()
    })
    return () => {
      offConnection()
      offTag()
      offAntennas?.()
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
        await RfidReaderService.updateSettings(buildSettingsPayload())
      } else {
        toast.error(res.message || 'Gagal terhubung')
      }
      await refresh()
      if (res.ok) await readInfo()
    } finally {
      setBusy(false)
    }
  }

  const disconnect = async () => {
    await RfidReaderService.disconnect()
    toast.info('Reader terputus')
    setIdentity(null)
    await refresh()
  }

  // Simpan koneksi + status antena sebagai default. Setelah ini aplikasi
  // connect otomatis dan menyalakan antena yang sama tiap kali dibuka.
  const saveAsDefault = async () => {
    setProfileSavedAtBusy(true)
    try {
      const profile = saveReaderProfile({
        ip: ip.trim(),
        port: Number(port) || 6000,
        useCom,
        comPort: Number(comPort) || 1,
        baud: Number(baud) || 57600,
        antennas: fitLength(antennas, antennaCount, false),
        power: fitLength(power, antennaCount, 33),
        beep,
      })
      setProfileSavedAt(profile.savedAt)

      // Kalau reader sudah terhubung, langsung terapkan agar sama persis.
      if (connected) {
        await RfidReaderService.updateSettings({
          antennas: profile.antennas,
          power: profile.power,
          beep: profile.beep,
        })
        if (profile.beep) await RfidReaderService.beep().catch(() => undefined)
      }
      toast.success('Default tersimpan. Selanjutnya connect & antena otomatis.')
    } finally {
      setProfileSavedAtBusy(false)
    }
  }

  const save = async () => {
    setSaving(true)
    try {
      const res = await RfidReaderService.updateSettings(buildSettingsPayload())
      if (!res.ok) toast.error(res.message || 'Reader menolak sebagian parameter')
      else if (res.message) toast.success(res.message)
      else toast.success('Pengaturan reader disimpan')
      await refresh()
    } finally {
      setSaving(false)
    }
  }

  // Kirim seluruh parameter ke modul reader dalam satu waktu (versi ini
  // memanggil SetOnce sehingga setting tidak bolak-balik seperti dulu).
  const applyToReader = async () => {
    setApplyBusy(true)
    try {
      const res = await RfidReaderService.applySettings()
      if (res.ok) toast.success(res.message || 'Parameter diterapkan ke reader')
      else toast.error(res.message || 'Gagal menerapkan parameter')
      await refresh()
    } finally {
      setApplyBusy(false)
    }
  }

  const toggleAntenna = (i: number) => {
    setAntennas((prev) => prev.map((v, idx) => (idx === i ? !v : v)))
  }

  const setPortPower = (i: number, value: number) => {
    setPower((prev) => {
      const next = prev.slice()
      next[i] = value
      return next
    })
  }

  const setAllPower = (value: number) => {
    setPower((prev) => prev.map(() => value))
  }

  const readInfo = async () => {
    setInfoBusy(true)
    try {
      const [res, id] = await Promise.all([
        RfidReaderService.getReaderInfo(),
        RfidReaderService.getReaderIdentity(),
      ])
      setInfo(res.ok ? res : null)
      setIdentity(id.ok ? id : null)
      if (res.ok) {
        if (res.antennaNum) {
          setAntennaCount(Math.max(1, Math.min(MAX_PORTS, res.antennaNum)))
          setAntennaCountDetected(!!res.antennaNumDetected)
        }
        if (typeof res.scanTime === 'number' && res.scanTime > 0) setScanTime(res.scanTime)
        if (typeof res.beep === 'boolean') setBeep(res.beep)
        if (Array.isArray(res.powerPerPort) && res.powerPerPort.length) {
          setAntPower(res.powerPerPort)
          const count = res.antennaNum || antennaCount
          setPower(fitLength(res.powerPerPort, count, 27))
        }
      } else {
        toast.error(res.message || 'Gagal baca info reader')
      }
    } finally {
      setInfoBusy(false)
    }
  }

  const readAntPower = async () => {
    const res = await RfidReaderService.readAntennaPower()
    if (res.ok) {
      setAntPower(res.power || [])
      // Daya nyata per port ikutsinkron ke form supaya tidak menebak.
      const count = res.antennaNum || antennaCount
      const read = fitLength(res.power || [], count, 0)
      setPower((prev) => fitLength(prev, count, 27).map((v, i) => (read[i] > 0 ? read[i] : v)))
      toast.success(`Daya ${count} port antena terbaca`)
    } else {
      toast.error(res.message || 'Gagal baca daya antena')
    }
  }

  const testReturnLoss = async () => {
    setRlBusy(true)
    try {
      const res = await RfidReaderService.measureReturnLoss(Number(rlFreq) || 920.125)
      setRlResults(res.ok ? res.results || [] : null)
      if (res.ok) {
        const best = (res.results || [])
          .filter((r: any) => r.loss !== null && r.loss > 1)
          .sort((a: any, b: any) => b.loss - a.loss)[0]
        if (best) toast.success(`Antena terpasang dideteksi di ANT ${best.ant} (loss ${best.loss}dB)`)
        else toast.warning('Tidak ada port yang menunjukkan antena terpasang (semua 0 dB)')
      } else {
        toast.error(res.message || 'Gagal mengukur antena')
      }
    } finally {
      setRlBusy(false)
    }
  }

  const detectAndEnableAntennas = async () => {
    setRlBusy(true)
    try {
      const res = await RfidReaderService.detectAntennas()
      if (!res.ok) {
        toast.error(res.message || 'Gagal mendeteksi antena')
        setRlResults(null)
        return
      }
      const activeP = res.active || []
      if (!activeP.length) {
        toast.warning('Tidak ada port antena yang diakui reader. Cek kabel antena.')
        return
      }
      const count = Math.max(1, Math.min(MAX_PORTS, res.antennaNum || antennaCount))
      setAntennaCount(count)
      const next = Array(count).fill(false)
      activeP.forEach((i: number) => {
        if (i >= 0 && i < count) next[i] = true
      })
      setAntennas(next)
      setPower((prev) => fitLength(prev, count, 27))
      await RfidReaderService.updateSettings({ antennas: next })
      toast.success(`Antena aktif: ${activeP.map((i: number) => `ANT ${i + 1}`).join(', ')}`)
    } finally {
      setRlBusy(false)
    }
  }

  const saveFlash = async () => {
    if (!window.confirm('Simpan seluruh pengaturan ke flash reader? Perubahan akan permanen setelah restart daya.')) return
    setFlashBusy(true)
    try {
      const res = await RfidReaderService.saveToFlash()
      if (res.ok) toast.success('Pengaturan tersimpan ke flash')
      else toast.error(res.message || 'Gagal simpan ke flash')
    } finally {
      setFlashBusy(false)
    }
  }

  const opValid = () => {
    if (!hexValid(opEpc)) {
      toast.error('EPC harus berupa hex (jumlah karakter genap)')
      return false
    }
    return true
  }

  const opRun = async (fn: () => Promise<any>, successMsg: string) => {
    if (!opValid()) return
    setOpBusy(true)
    setOpResult('')
    try {
      const res = await fn()
      if (res.ok) {
        setOpResult(res.data ? `Berhasil: ${res.data}` : successMsg)
        toast.success(successMsg)
      } else {
        setOpResult('Gagal: ' + (res.message || 'unknown'))
        toast.error(res.message || 'Operasi gagal')
      }
    } finally {
      setOpBusy(false)
    }
  }

  const doRead = () => {
    opRun(
      () =>
        RfidReaderService.readTag({
          epc: opEpc,
          password: opPwd,
          mem: opMem,
          wordPtr: opWordPtr,
          num: Number(opNum) || 1,
        }),
      'Baca data tag berhasil',
    )
  }

  const doWrite = () => {
    if (!opData || !hexValid(opData)) {
      toast.error('Data tulis harus berupa hex (jumlah karakter genap)')
      return
    }
    opRun(
      () =>
        RfidReaderService.writeTag({
          epc: opEpc,
          password: opPwd,
          mem: opMem,
          wordPtr: opWordPtr,
          data: opData,
        }),
      'Tulis data tag berhasil',
    )
  }

  const doWriteEpc = () => {
    if (!hexValid(opEpc) || opEpc.length === 0) {
      toast.error('EPC baru harus berupa hex (jumlah karakter genap)')
      return
    }
    opRun(() => RfidReaderService.writeEpc({ epc: opEpc, password: opPwd }), 'Tulis EPC berhasil')
  }

  const doKill = () => {
    if (!window.confirm('Kill tag akan MEMATIKAN tag secara permanen. Lanjutkan?')) return
    opRun(() => RfidReaderService.killTag({ epc: opEpc, password: opPwd }), 'Kill tag berhasil')
  }

  const doLock = () => {
    const forever = opLockProtect === 1 || opLockProtect === 3
    if (forever && !window.confirm('Pengaturan lock permanen tidak dapat dibalik. Lanjutkan?')) return
    opRun(
      () =>
        RfidReaderService.lockTag({
          epc: opEpc,
          password: opPwd,
          select: opLockSelect,
          setprotect: opLockProtect,
        }),
      'Lock tag berhasil',
    )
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

      {status?.dllPath && (
        <div className="rounded-lg border border-gray-200 bg-white px-4 py-2.5 text-xs text-gray-500">
          <p>
            SDK: <span className="font-mono text-gray-700">{status.dllPath}</span>
          </p>
          {Array.isArray(status.missingFunctions) && status.missingFunctions.length > 0 && (
            <p className="mt-1 text-amber-600">
              Fungsi tidak tersedia di SDK ini (dilewati): {status.missingFunctions.join(', ')}
            </p>
          )}
        </div>
      )}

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

            <button onClick={saveAsDefault} disabled={profileSavedAtBusy} className="btn-ghost w-full">
              {profileSavedAtBusy ? 'Menyimpan...' : 'Simpan sebagai default (auto-connect)'}
            </button>
            <p className="text-[11px] text-gray-400 leading-relaxed">
              Simpan sekali di sini, selanjutnya aplikasi otomatis connect ke reader ini dan
              menyalakan antena yang aktif — tidak perlu connect atau cek antena lagi.
              {profileSavedAt && <span className="block mt-1 text-gray-300">Terakhir disimpan: {profileSavedAt}</span>}
            </p>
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

          <div className="mt-4 space-y-2">
            <button onClick={readInfo} disabled={!connected || infoBusy} className="btn-secondary w-full text-sm">
              {infoBusy ? 'Membaca...' : 'Baca Info Reader'}
            </button>
            <button
              onClick={detectAndEnableAntennas}
              disabled={!connected || rlBusy}
              className="btn-primary w-full text-sm"
            >
              {rlBusy ? 'Mendeteksi...' : 'Baca Antena & Aktifkan'}
            </button>
            <button onClick={readAntPower} disabled={!connected} className="btn-secondary w-full text-sm">
              Baca Daya Antena
            </button>
            <div className="flex gap-2">
              <input
                value={rlFreq}
                onChange={(e) => setRlFreq(e.target.value.replace(/[^0-9.]/g, ''))}
                className="input w-24 text-xs"
                placeholder="Freq MHz"
                disabled={!connected}
              />
              <button onClick={testReturnLoss} disabled={!connected || rlBusy} className="btn-secondary flex-1 text-sm">
                {rlBusy ? 'Mengukur...' : 'Tes Antena (Return Loss)'}
              </button>
            </div>
            <button onClick={saveFlash} disabled={!connected || flashBusy} className="btn-primary w-full">
              {flashBusy ? 'Menyimpan...' : 'Simpan ke Flash Reader'}
            </button>
          </div>

          {info && (
            <div className="mt-4 rounded-xl bg-gray-50 border border-gray-100 px-4 py-3 text-xs space-y-1.5">
              <p className="text-gray-700">
                Versi: <span className="font-mono font-medium">{info.version || '-'}</span>
                {info.rdVersion ? ` (${info.rdVersion})` : ''}
              </p>
              <p className="text-gray-700">
                Tipe: <span className="font-mono font-medium">{info.readerType}</span>
                {info.readerTypeName ? ` · ${info.readerTypeName}` : ''} · Protokol:{' '}
                <span className="font-mono font-medium">{info.protocol}</span>
              </p>
              <p className="text-gray-700">
                Frekuensi: <span className="font-mono font-medium">{info.dminfre}</span>–{info.dmaxfre} · Daya:{' '}
                <span className="font-mono font-medium">{info.power}</span> dBm
              </p>
              <p className="text-gray-700">
                Scan:{' '}
                <span className="font-mono font-medium">
                  {info.scanTime}s
                </span>{' '}
                · Ant:{' '}
                <span className="font-mono font-medium">{info.antenna}</span> · Beep: {info.beep ? 'Aktif' : 'Mati'}
              </p>
              <p className="text-gray-700 pt-1 border-t border-gray-200/70">
                Port antena:{' '}
                <span className="font-mono font-medium">{info.antennaNum}</span>{' '}
                {info.antennaNumDetected ? (
                  <span className="text-emerald-600">(terdeteksi otomatis)</span>
                ) : (
                  <span className="text-amber-600">(default, tipe reader tidak ada di ReaderType.ini)</span>
                )}
              </p>
              {info.chipType && (
                <p className="text-gray-700">
                  Chip: <span className="font-mono font-medium">{info.chipType}</span>
                </p>
              )}
            </div>
          )}

          {identity && (
            <div className="mt-3 rounded-xl bg-white border border-gray-200 px-4 py-3 text-xs space-y-1.5">
              <p className="text-gray-700 font-semibold">Identitas Perangkat</p>
              <p className="text-gray-600">
                Serial: <span className="font-mono text-gray-800">{identity.serial || '-'}</span>
              </p>
              <p className="text-gray-600">
                MAC modul: <span className="font-mono text-gray-800">{identity.mac || '-'}</span>
              </p>
              <p className="text-gray-600">
                MAC RJ45: <span className="font-mono text-gray-800">{identity.rj45Mac || '-'}</span>
              </p>
              <p className="text-gray-600">
                Versi modul: <span className="font-mono text-gray-800">{identity.moduleVersion || '-'}</span>
              </p>
              <p className="text-gray-600">
                Suhu: <span className="font-mono text-gray-800">{identity.temperature ?? '-'}</span>
                {identity.temperature !== null && identity.temperature !== undefined ? ' °C' : ''}
              </p>
            </div>
          )}

          {antPower.length > 0 && (
            <div className="mt-3 rounded-xl bg-emerald-50 border border-emerald-100 px-4 py-3 text-xs">
              <p className="text-gray-700 font-semibold mb-1">Daya antena saat ini</p>
              <div className="flex flex-wrap gap-2">
                {antPower.map((p, i) => (
                  <span key={i} className="px-2 py-1 rounded bg-white border border-emerald-100 font-mono">
                    ANT{i + 1}: {p} dBm
                  </span>
                ))}
              </div>
            </div>
          )}

          {rlResults && rlResults.length > 0 && (
            <div className="mt-3 rounded-xl bg-gray-50 border border-gray-100 px-4 py-3 text-xs">
              <p className="text-gray-700 font-semibold mb-2">Hasil tes antena @ {rlFreq} MHz</p>
              <div className="space-y-1">
                {rlResults.map((r, i) => (
                  <div key={i} className="flex items-center justify-between">
                    <span className="text-gray-600 font-medium">ANT {r.ant}</span>
                    <span
                      className={`font-mono px-2 py-0.5 rounded ${
                        r.loss === null
                          ? 'bg-red-50 text-red-600'
                          : 'bg-white border border-gray-100 text-gray-700'
                      }`}
                    >
                      {r.loss === null ? `ERR 0x${(r.ret || 0).toString(16).padStart(2, '0')}` : `${r.loss} dB`}
                    </span>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-gray-400 mt-2">
                Port dengan nilai loss tertinggi (&gt;1 dB) = antena terpasang (daya terserap, refleksi kecil).
                Port 0 dB = kosong / tidak ada antena. Port yang terdeteksi otomatis dicentang di grid Antena.
              </p>
            </div>
          )}
        </div>

        {/* Right column */}
        <div className="lg:col-span-2 space-y-5">
          {/* Antennas */}
          <div className="card p-5">
            <div className="flex items-center justify-between mb-1">
              <h2 className="font-semibold text-gray-800">Antena</h2>
              <div className="flex gap-2">
                <button
                  onClick={() => setAntennas(Array(antennaCount).fill(true))}
                  className="text-xs text-emerald-600 font-medium hover:underline"
                >
                  Semua
                </button>
                <button
                  onClick={() => setAntennas(Array(antennaCount).fill(false))}
                  className="text-xs text-gray-400 font-medium hover:underline"
                >
                  Kosong
                </button>
              </div>
            </div>
            <p className="text-xs text-gray-400 mb-4">
              {antennaCountDetected
                ? `Jumlah port terdeteksi otomatis dari tipe reader: ${antennaCount} port.`
                : `Tipe reader belum terbaca, memakai default ${antennaCount} port. Tekan "Info Reader" setelah terhubung.`}
            </p>
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
              {antennas.slice(0, antennaCount).map((on, i) => (
                <button
                  key={i}
                  onClick={() => toggleAntenna(i)}
                  className={`relative flex flex-col items-center justify-center aspect-square rounded-lg border text-xs font-semibold transition-all ${
                    on
                      ? 'border-primary bg-emerald-50 text-primary shadow-sm'
                      : 'border-gray-200 text-gray-400 hover:border-gray-300'
                  }`}
                >
                  ANT {i + 1}
                  {on && <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-emerald-500" />}
                </button>
              ))}
            </div>
          </div>

          {/* Daya per port */}
          <div className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold text-gray-800">Daya per Antena (dBm)</h2>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setAllPower(Number((document.getElementById('bulk-power') as HTMLInputElement)?.value ?? 20))}
                  className="text-xs text-emerald-600 font-medium hover:underline"
                >
                  Terapkan semua
                </button>
                <input
                  id="bulk-power"
                  type="number"
                  min={0}
                  max={33}
                  defaultValue={33}
                  className="input w-20 text-xs py-1"
                  title="Nilai untuk semua port"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {power.slice(0, antennaCount).map((p, i) => (
                <div key={i} className={`rounded-lg border p-3 ${antennas[i] ? 'border-emerald-200 bg-emerald-50/40' : 'border-gray-200'}`}>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-semibold text-gray-600">ANT {i + 1}</span>
                    {antPower[i] !== undefined && (
                      <span className="text-[10px] text-gray-400">terbaca: {antPower[i]} dBm</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={0}
                      max={33}
                      value={p}
                      onChange={(e) => setPortPower(i, Number(e.target.value))}
                      className="flex-1 accent-primary"
                    />
                    <span className="text-sm font-mono w-8 text-right">{p}</span>
                  </div>
                </div>
              ))}
            </div>
            <p className="text-xs text-amber-600 mt-3">Maks 33 dBm (batas hardware reader ini). Daya 0 = port dimatikan.</p>
          </div>

          {/* Params */}
          <div className="card p-5">
            <h2 className="font-semibold text-gray-800 mb-4">Parameter Inventori</h2>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              <Param label="Q Value" value={qValue} min={0} max={15} onChange={setQValue} />
              <Param label="Scan Time (s)" value={scanTime} min={1} max={60} onChange={setScanTime} />
              <div>
                <label className="label">Session</label>
                <select value={session} onChange={(e) => setSession(Number(e.target.value))} className="input">
                  <option value={0}>S0 - app putar tiap port</option>
                  <option value={1}>S1 - app putar tiap port</option>
                  <option value={2}>S2 - app putar tiap port</option>
                  <option value={3}>S3 - app putar tiap port</option>
                  <option value={255}>255 - reader putar semua port</option>
                  <option value={254}>254 - mode cepat (profile)</option>
                  <option value={253}>253 - mode cepat (profile)</option>
                </select>
                <p className="text-xs text-gray-500 mt-1">
                  S0-S3: aplikasi mengirim perintah per port (otomatis). 253/254/255: reader yang
                  meng-cycle sendiri, nomor port dari frame data.
                </p>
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
                <label className="label">Mode Fast Inventory</label>
                <select value={fastFlag} onChange={(e) => setFastFlag(Number(e.target.value))} className="input">
                  <option value={0}>Normal (lambat, stabil)</option>
                  <option value={1}>Fast (lebih cepat)</option>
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
            <div className="flex items-center gap-3 mt-4 pt-4 border-t border-gray-100">
              <button
                onClick={applyToReader}
                disabled={!connected || applyBusy}
                className="btn-secondary text-sm disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {applyBusy ? 'Menerapkan...' : 'Terapkan ke reader (SetOnce)'}
              </button>
              <p className="text-xs text-gray-400">
                Mengirim ulang seluruh parameter sekaligus; inventory lama di reader dihentikan lebih dulu.
              </p>
            </div>
          </div>

          {/* RF & module */}
          <div className="card p-5">
            <h2 className="font-semibold text-gray-800 mb-4">RF & Modul</h2>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              <div>
                <label className="label">Region / Frekuensi</label>
                <select value={regionBand} onChange={(e) => setRegionBand(e.target.value)} className="input">
                  <option value="">Tidak diubah</option>
                  {REGION_PRESETS.map((p) => (
                    <option key={p.band} value={p.band}>
                      {p.label}
                    </option>
                  ))}
                  <option value="custom">Kustom (band manual)</option>
                </select>
                {regionBand !== '' && (
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    <div>
                      <label className="label">F min</label>
                      <input
                        value={regionMinIdx}
                        onChange={(e) => setRegionMinIdx(e.target.value)}
                        className="input"
                        placeholder="0-63"
                      />
                    </div>
                    <div>
                      <label className="label">F max</label>
                      <input
                        value={regionMaxIdx}
                        onChange={(e) => setRegionMaxIdx(e.target.value)}
                        className="input"
                        placeholder="0-63"
                      />
                    </div>
                    {regionBand === 'custom' && (
                      <div>
                        <label className="label">Band</label>
                        <input
                          value={regionCustomBand}
                          onChange={(e) => setRegionCustomBand(e.target.value)}
                          className="input"
                          placeholder="1-31"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div>
                <label className="label">Work Mode</label>
                <select value={workMode} onChange={(e) => setWorkMode(e.target.value)} className="input">
                  <option value="">Tidak diubah</option>
                  <option value={0}>Answer mode</option>
                  <option value={1}>Real-time-inventory</option>
                  <option value={2}>Trigger mode</option>
                </select>
              </div>
              <div>
                <label className="label">DRM</label>
                <select value={drm} onChange={(e) => setDrm(e.target.value)} className="input">
                  <option value="">Tidak diubah</option>
                  <option value="0">Tutup (close)</option>
                  <option value="1">Buka (open)</option>
                </select>
              </div>
              <div>
                <label className="label">Retry Times</label>
                <select value={retryTimes} onChange={(e) => setRetryTimes(e.target.value)} className="input">
                  <option value="">Tidak diubah</option>
                  {[0, 1, 2, 3, 4, 5, 6, 7].map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Interval Inventori</label>
                <select value={intervalMs} onChange={(e) => setIntervalMs(e.target.value)} className="input">
                  <option value="">Tidak diubah</option>
                  {[0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 120, 150, 200].map((v) => (
                    <option key={v} value={v}>
                      {v} ms
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2">
                <label className="label">Dwell Time</label>
                <div className="flex gap-2 items-end">
                  <select value={dwellFcc} onChange={(e) => setDwellFcc(e.target.value)} className="input flex-1">
                    <option value="">Tidak diubah</option>
                    {Array.from({ length: 24 }, (_, i) => i).map((v) => (
                      <option key={v} value={v}>
                        FCC On {v}
                      </option>
                    ))}
                  </select>
                  <input
                    value={dwellS1}
                    onChange={(e) => setDwellS1(e.target.value)}
                    className="input w-24"
                    placeholder="S1"
                    disabled={dwellFcc === ''}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Filter & TID */}
          <div className="card p-5">
            <h2 className="font-semibold text-gray-800 mb-4">Filter Mask & TID</h2>
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-600">Aktifkan filter mask pada scan</span>
                <button
                  onClick={() => setMaskOn((v) => !v)}
                  className={`px-4 py-2 rounded-lg text-sm font-medium border transition-all ${
                    maskOn ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-gray-50 border-gray-200 text-gray-500'
                  }`}
                >
                  {maskOn ? 'Aktif' : 'Mati'}
                </button>
              </div>
              {maskOn && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div>
                    <label className="label">Bank Mask</label>
                    <select value={maskMem} onChange={(e) => setMaskMem(Number(e.target.value))} className="input">
                      {MEM_BANKS.map((b) => (
                        <option key={b.value} value={b.value}>
                          {b.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label">Addr (hex)</label>
                    <input value={maskAddr} onChange={(e) => setMaskAddr(e.target.value)} className="input font-mono text-xs" />
                  </div>
                  <div>
                    <label className="label">Len (hex)</label>
                    <input value={maskLen} onChange={(e) => setMaskLen(e.target.value)} className="input font-mono text-xs" />
                  </div>
                  <div>
                    <label className="label">Data (hex)</label>
                    <input value={maskData} onChange={(e) => setMaskData(e.target.value)} className="input font-mono text-xs" />
                  </div>
                </div>
              )}
              <div className="border-t border-gray-100 pt-4 grid grid-cols-2 md:grid-cols-4 gap-3 items-end">
                <div>
                  <label className="label">Baca TID</label>
                  <button
                    onClick={() => setTidRead((v) => !v)}
                    className={`w-full px-3 py-2.5 rounded-lg text-sm font-medium border transition-all ${
                      tidRead ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-gray-50 border-gray-200 text-gray-500'
                    }`}
                  >
                    {tidRead ? 'Ya' : 'Tidak'}
                  </button>
                </div>
                <div>
                  <label className="label">Adr TID</label>
                  <input value={tidAdr} onChange={(e) => setTidAdr(e.target.value)} className="input" />
                </div>
                <div>
                  <label className="label">Len TID</label>
                  <input value={tidLen} onChange={(e) => setTidLen(e.target.value)} className="input" />
                </div>
              </div>
              {tidRead && (
                <p className="text-xs text-amber-600">
                  Catatan: mode baca TID mengubah format frame tag. Verifikasi hasil scan setelah mengaktifkannya; jika
                  muncul data tidak normal, matikan kembali.
                </p>
              )}
            </div>
          </div>

          {/* Tag operations */}
          <div className="card p-5">
            <h2 className="font-semibold text-gray-800 mb-4">Operasi Tag (Read / Write / Kill / Lock)</h2>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              <div className="col-span-2 md:col-span-2">
                <label className="label">EPC Tag (hex)</label>
                <div className="flex gap-2">
                  <input
                    value={opEpc}
                    onChange={(e) => setOpEpc(e.target.value.replace(/[^0-9a-fA-F]/g, '').toUpperCase())}
                    className="input font-mono text-xs"
                    placeholder="300833B2..."
                  />
                  <button onClick={() => lastTag && setOpEpc(lastTag)} className="btn-secondary shrink-0 text-xs" disabled={!lastTag}>
                    Pakai tag terakhir
                  </button>
                </div>
                {lastTag && (
                  <p className="text-[11px] text-gray-400 mt-1">
                    Tag terakhir terbaca: <span className="font-mono">{lastTag}</span>
                  </p>
                )}
              </div>
              <div>
                <label className="label">Access Password</label>
                <input
                  value={opPwd}
                  onChange={(e) => setOpPwd(e.target.value.replace(/[^0-9a-fA-F]/g, '').toUpperCase().slice(0, 8))}
                  className="input font-mono text-xs"
                  maxLength={8}
                />
              </div>
              <div>
                <label className="label">Bank Memori</label>
                <select value={opMem} onChange={(e) => setOpMem(Number(e.target.value))} className="input">
                  {MEM_BANKS.map((b) => (
                    <option key={b.value} value={b.value}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Word Address (hex)</label>
                <input
                  value={opWordPtr}
                  onChange={(e) => setOpWordPtr(e.target.value.replace(/[^0-9a-fA-F]/g, '').toUpperCase())}
                  className="input font-mono text-xs"
                />
              </div>
              <div>
                <label className="label">Jumlah Word</label>
                <input
                  value={opNum}
                  onChange={(e) => setOpNum(e.target.value.replace(/[^0-9]/g, ''))}
                  className="input"
                />
              </div>
              <div>
                <label className="label">Data Tulis (hex)</label>
                <input
                  value={opData}
                  onChange={(e) => setOpData(e.target.value.replace(/[^0-9a-fA-F]/g, '').toUpperCase())}
                  className="input font-mono text-xs"
                  placeholder="mis. 00010010"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2 mt-4">
              <button onClick={doRead} disabled={!connected || opBusy} className="btn-primary text-sm">
                Read
              </button>
              <button onClick={doWrite} disabled={!connected || opBusy} className="btn-primary text-sm">
                Write Data
              </button>
              <button onClick={doWriteEpc} disabled={!connected || opBusy} className="btn-primary text-sm">
                Write EPC
              </button>
              <button onClick={doKill} disabled={!connected || opBusy} className="btn-danger text-sm">
                Kill Tag
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="label">Lock: Bank</label>
                <select value={opLockSelect} onChange={(e) => setOpLockSelect(Number(e.target.value))} className="input">
                  {LOCK_SELECTS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Lock: Status</label>
                <select value={opLockProtect} onChange={(e) => setOpLockProtect(Number(e.target.value))} className="input">
                  {LOCK_PROTECT.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <button onClick={doLock} disabled={!connected || opBusy} className="btn-primary text-sm mt-3">
              Apply Lock
            </button>

            {opResult && (
              <div className="mt-4 rounded-xl bg-gray-50 border border-gray-100 px-4 py-3 text-xs font-mono break-all">
                {opResult}
              </div>
            )}
          </div>

          {/* Save */}
          <div className="flex flex-wrap gap-3">
            <button onClick={save} disabled={saving} className="btn-primary">
              {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
            <p className="text-xs text-gray-400 self-center">
              Nilai bertanda "Tidak diubah" tidak akan dikirim ke reader.
            </p>
          </div>
        </div>
      </div>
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