// RFID Bridge - native UHFEx10.dll access via koffi FFI
// Ported from the C# P/Invoke wrappers in RWDev.cs and RfidReaderService.cs
'use strict'

const fs = require('fs')
const path = require('path')
let koffi = null
let lib = null
const fns = {}

const DLL_NAME = 'UHFEx10.dll'

// Batas maksimum daya hardware reader ini (FW v1.24, Type 0x75):
// uji langsung -> SetAntennaPower/SetRfPower di atas 33 dBm ditolak (ret 0xFF).
const MAX_POWER_DBM = 33

// Reader state
const state = {
  libLoaded: false,
  connected: false,
  portHandle: -1,
  comAddr: 0xff,
  comPort: -1,
  port: 27011,
  ip: '192.168.0.250',
  scanning: false,
  scanTimer: null,
  lastData: '',
  loggedTag: false,
  onTagCallback: null,
  onLogCallback: null,
  settings: {
    power: 30,
    session: 0,
    qValue: 4,
    target: 0,
    scanTime: 10,
    antennas: [false, false, true, false, false, false, false, false, false, false, false, false, false, false, false, false],
    beep: true,
    // null = "jangan ubah" (tidak dikirim ke reader sampai user memilih)
    region: null,    // { band, maxIdx, minIdx } — band <16 pakai SetRegion, band>=16 pakai ExtSetRegion
    workMode: null,  // 0=Answer, 1=Real-time, 2=Trigger
    retryTimes: null, // 0-7
    drm: null,       // true=Enable
    dwell: null,     // { fccOnTime, s1Time }
    intervalMs: null, // 0-200 (step 10ms)
    mask: null,      // { mem, addr, len, data } hex
    tidRead: 0,      // tidFlag untuk Inventory_G2
    tidAdr: 0,
    tidLen: 0,
  },
}

function resolveDllPath() {
  const candidates = []
  // In dev, look near the app dir and project root
  const projectRoot = path.join(__dirname, '..')
  candidates.push(path.join(projectRoot, 'UHFEx10.dll'))
  candidates.push(path.join(projectRoot, 'dll', 'UHFEx10.dll'))
  // In packaged app (extraResources)
  if (process.resourcesPath) {
    candidates.push(path.join(process.resourcesPath, 'dll', 'UHFEx10.dll'))
    candidates.push(path.join(process.resourcesPath, 'UHFEx10.dll'))
  }
  // Original WinForms project DLLs
  candidates.push('C:\\laragon\\www\\RSJPD Harapan Kita\\project_rfid_dekstop_new\\bin\\x64\\Debug\\UHFEx10.dll')
  candidates.push('C:\\laragon\\www\\RSJPD Harapan Kita\\project_rfid_dekstop_new\\UHFEx10.dll')

  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return p
    } catch {}
  }
  return DLL_NAME
}

function loadLibrary() {
  if (state.libLoaded) return true
  try {
    koffi = require('koffi')
    lib = koffi.load(resolveDllPath())
    state.libLoaded = true
    log(`SDK dimuat: ${resolveDllPath()}`)
    return true
  } catch (e) {
    log(`Gagal memuat SDK: ${e.message}`)
    return false
  }
}

function log(msg) {
  if (state.onLogCallback) {
    state.onLogCallback(msg)
  }
  console.log('[RFID]', msg)
}

function declare() {
  if (!lib) return

  fns.OpenNetPort = lib.func('OpenNetPort', 'int', ['int', 'str', koffi.inout(koffi.pointer('uint8_t')), koffi.out(koffi.pointer('int'))])
  fns.CloseNetPort = lib.func('CloseNetPort', 'int', ['int'])
  fns.OpenComPort = lib.func('OpenComPort', 'int', ['int', koffi.inout(koffi.pointer('uint8_t')), 'uint8_t', koffi.out(koffi.pointer('int'))])
  fns.CloseComPort = lib.func('CloseComPort', 'int', [])
  fns.GetReaderInformation = lib.func('GetReaderInformation', 'int', [koffi.inout(koffi.pointer('uint8_t')), koffi.out(koffi.pointer('uint8_t')), koffi.out(koffi.pointer('uint8_t')), koffi.out(koffi.pointer('uint8_t')), koffi.out(koffi.pointer('uint8_t')), koffi.out(koffi.pointer('uint8_t')), koffi.out(koffi.pointer('uint8_t')), koffi.out(koffi.pointer('uint8_t')), koffi.out(koffi.pointer('uint8_t')), koffi.out(koffi.pointer('uint8_t')), koffi.out(koffi.pointer('uint8_t')), koffi.out(koffi.pointer('uint8_t')), 'int'])
  fns.SetRegion = lib.func('SetRegion', 'int', [koffi.inout(koffi.pointer('uint8_t')), 'uint8_t', 'uint8_t', 'int'])
  fns.ExtSetRegion = lib.func('ExtSetRegion', 'int', [koffi.inout(koffi.pointer('uint8_t')), 'uint8_t', 'uint8_t', 'uint8_t', 'uint8_t', 'int'])
  fns.SetInventoryScanTime = lib.func('SetInventoryScanTime', 'int', [koffi.inout(koffi.pointer('uint8_t')), 'uint8_t', 'int'])
  fns.SetBaudRate = lib.func('SetBaudRate', 'int', [koffi.inout(koffi.pointer('uint8_t')), 'uint8_t', 'int'])
  fns.SetRfPower = lib.func('SetRfPower', 'int', [koffi.inout(koffi.pointer('uint8_t')), 'uint8_t', 'int'])
  fns.ReadRfPower = lib.func('ReadRfPower', 'int', [koffi.inout(koffi.pointer('uint8_t')), koffi.inout(koffi.pointer('uint8_t')), 'int'])
  fns.SetAntennaPower = lib.func('SetAntennaPower', 'int', [koffi.inout(koffi.pointer('uint8_t')), koffi.inout(koffi.pointer('uint8_t')), 'int', 'int'])
  fns.GetAntennaPower = lib.func('GetAntennaPower', 'int', [koffi.inout(koffi.pointer('uint8_t')), koffi.out(koffi.pointer('uint8_t')), koffi.inout(koffi.pointer('int')), 'int'])
  fns.SetInventoryInterval = lib.func('SetInventoryInterval', 'int', [koffi.inout(koffi.pointer('uint8_t')), 'uint8_t', 'int'])
  fns.MeasureReturnLoss = lib.func('MeasureReturnLoss', 'int', [koffi.inout(koffi.pointer('uint8_t')), koffi.inout(koffi.pointer('uint8_t')), 'uint8_t', koffi.inout(koffi.pointer('uint8_t')), 'int'])
  fns.SetDwellTime = lib.func('SetDwellTime', 'int', [koffi.inout(koffi.pointer('uint8_t')), 'uint8_t', 'uint8_t', 'uint8_t', 'int'])
  fns.RetryTimes = lib.func('RetryTimes', 'int', [koffi.inout(koffi.pointer('uint8_t')), koffi.inout(koffi.pointer('uint8_t')), 'int'])
  fns.SetDRM = lib.func('SetDRM', 'int', [koffi.inout(koffi.pointer('uint8_t')), 'uint8_t', 'int'])
  fns.SetFlashRom = lib.func('SetFlashRom', 'int', [koffi.inout(koffi.pointer('uint8_t')), 'int'])
  fns.ReadData_G2 = lib.func('ReadData_G2', 'int', [
    koffi.inout(koffi.pointer('uint8_t')),
    koffi.inout(koffi.pointer('uint8_t')), 'uint8_t', 'uint8_t', 'uint8_t', 'uint8_t',
    koffi.inout(koffi.pointer('uint8_t')),
    'uint8_t',
    koffi.inout(koffi.pointer('uint8_t')), 'uint8_t',
    koffi.inout(koffi.pointer('uint8_t')),
    koffi.inout(koffi.pointer('uint8_t')),
    koffi.inout(koffi.pointer('int')),
    'int',
  ])
  fns.WriteData_G2 = lib.func('WriteData_G2', 'int', [
    koffi.inout(koffi.pointer('uint8_t')),
    koffi.inout(koffi.pointer('uint8_t')), 'uint8_t', 'uint8_t', 'uint8_t', 'uint8_t',
    koffi.inout(koffi.pointer('uint8_t')),
    koffi.inout(koffi.pointer('uint8_t')),
    'uint8_t',
    koffi.inout(koffi.pointer('uint8_t')), 'uint8_t',
    koffi.inout(koffi.pointer('uint8_t')),
    koffi.inout(koffi.pointer('int')),
    'int',
  ])
  fns.WriteEPC_G2 = lib.func('WriteEPC_G2', 'int', [
    koffi.inout(koffi.pointer('uint8_t')),
    koffi.inout(koffi.pointer('uint8_t')),
    koffi.inout(koffi.pointer('uint8_t')),
    'uint8_t',
    koffi.inout(koffi.pointer('int')),
    'int',
  ])
  fns.KillTag_G2 = lib.func('KillTag_G2', 'int', [
    koffi.inout(koffi.pointer('uint8_t')),
    koffi.inout(koffi.pointer('uint8_t')), 'uint8_t',
    koffi.inout(koffi.pointer('uint8_t')),
    'uint8_t',
    koffi.inout(koffi.pointer('uint8_t')), 'uint8_t',
    koffi.inout(koffi.pointer('uint8_t')),
    koffi.inout(koffi.pointer('int')),
    'int',
  ])
  fns.Lock_G2 = lib.func('Lock_G2', 'int', [
    koffi.inout(koffi.pointer('uint8_t')),
    koffi.inout(koffi.pointer('uint8_t')), 'uint8_t',
    'uint8_t', 'uint8_t',
    koffi.inout(koffi.pointer('uint8_t')),
    'uint8_t',
    koffi.inout(koffi.pointer('uint8_t')), 'uint8_t',
    koffi.inout(koffi.pointer('uint8_t')),
    koffi.inout(koffi.pointer('int')),
    'int',
  ])
  fns.WriteRfPower = lib.func('WriteRfPower', 'int', [koffi.inout(koffi.pointer('uint8_t')), 'uint8_t', 'int'])
  fns.BuzzerAndLEDControl = lib.func('BuzzerAndLEDControl', 'int', [koffi.inout(koffi.pointer('uint8_t')), 'uint8_t', 'uint8_t', 'uint8_t', 'int'])
  fns.SetWorkMode = lib.func('SetWorkMode', 'int', [koffi.inout(koffi.pointer('uint8_t')), 'uint8_t', 'int'])
  fns.SetAntennaMultiplexing = lib.func('SetAntennaMultiplexing', 'int', [koffi.inout(koffi.pointer('uint8_t')), 'uint8_t', 'int'])
  fns.SetBeepNotification = lib.func('SetBeepNotification', 'int', [koffi.inout(koffi.pointer('uint8_t')), 'uint8_t', 'int'])
  fns.StopImmediately = lib.func('StopImmediately', 'int', [koffi.inout(koffi.pointer('uint8_t')), 'int'])
  fns.ClearTagBuffer = lib.func('ClearTagBuffer', 'int', [koffi.inout(koffi.pointer('uint8_t')), 'int'])
  fns.GetRfidTagData = lib.func('GetRfidTagData', 'int', [koffi.inout(koffi.pointer('uint8_t')), koffi.out(koffi.pointer('uint8_t')), koffi.inout(koffi.pointer('int')), 'int'])
  fns.Inventory_G2 = lib.func('Inventory_G2', 'int', [
    koffi.inout(koffi.pointer('uint8_t')),
    'uint8_t', 'uint8_t', 'uint8_t',
    koffi.inout(koffi.pointer('uint8_t')), 'uint8_t',
    koffi.inout(koffi.pointer('uint8_t')), 'uint8_t',
    'uint8_t', 'uint8_t', 'uint8_t',
    'uint8_t', 'uint8_t', 'uint8_t', 'uint8_t',
    koffi.inout(koffi.pointer('uint8_t')),
    koffi.inout(koffi.pointer('uint8_t')),
    koffi.inout(koffi.pointer('int')),
    koffi.inout(koffi.pointer('int')),
    'int',
  ])
  fns.StartRead = lib.func('StartRead', 'int', [koffi.inout(koffi.pointer('uint8_t')), 'uint8_t', 'int'])
  fns.StopRead = lib.func('StopRead', 'int', [koffi.inout(koffi.pointer('uint8_t')), 'int'])
  fns.SetQS = lib.func('SetQS', 'int', [koffi.inout(koffi.pointer('uint8_t')), 'uint8_t', 'uint8_t', 'int'])
  fns.GetSeriaNo = lib.func('GetSeriaNo', 'int', [koffi.inout(koffi.pointer('uint8_t')), koffi.out(koffi.pointer('uint8_t')), 'int'])
  fns.SelectTagType = lib.func('SelectTagType', 'int', [koffi.inout(koffi.pointer('uint8_t')), 'uint8_t', 'int'])
}

function crc16(data) {
  let crc = 0xffff
  for (let i = 0; i < data.length; i++) {
    crc ^= data[i]
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x0001) !== 0) {
        crc = (crc >>> 1) ^ 0x8408
      } else {
        crc = crc >>> 1
      }
    }
  }
  return crc
}

function hexStringToBytes(s) {
  const out = []
  for (let i = 0; i + 1 < s.length; i += 2) {
    out.push(parseInt(s.slice(i, i + 2), 16))
  }
  return out
}

function bytesToHex(bytes) {
  let s = ''
  for (const b of bytes) s += b.toString(16).padStart(2, '0')
  return s.toUpperCase()
}

function parseBufferData(buffer) {
  // Port of RWDev.cs workProcess: parse EPC list from raw tag data buffer
  const hex = bytesToHex(buffer)
  state.lastData += hex
  const tags = []

  while (state.lastData.length > 18) {
    const nindex = state.lastData.indexOf('EE00')
    if (nindex > 3) {
      state.lastData = state.lastData.slice(nindex - 4)
    } else if (nindex === -1) {
      // No header found; keep last 6 chars and bail
      state.lastData = state.lastData.slice(-6)
      break
    } else {
      state.lastData = state.lastData.slice(2)
      continue
    }

    const NumLen = parseInt(state.lastData.slice(0, 2), 16) * 2 + 2
    if (state.lastData.length < NumLen) break

    const frame = state.lastData.slice(0, NumLen)
    state.lastData = state.lastData.slice(NumLen)

    const frameBytes = hexStringToBytes(frame)
    if (!frameBytes.length) continue
    if (crc16(frameBytes) !== 0) continue

    const antStr = frame.slice(8, 10)
    const lenStr = parseInt(frame.slice(10, 12), 16)
    const length = lenStr
    const mPhase = (length & 0x40) > 0
    const epcLen = (length & 0x3f)
    const epcStr = frame.slice(12, 12 + epcLen * 2)
    if (!epcStr) continue
    const rssiStr = frame.slice(12 + epcLen * 2, 12 + epcLen * 2 + 2)
    const rssi = parseInt(rssiStr, 16)
    const antenna = parseInt(antStr, 16)

    if (epcStr.length >= 4 && !/^0+$/.test(epcStr)) {
      tags.push({
        epc: epcStr,
        antenna,
        rssi,
        tid: '',
        mode: 'EPC',
      })
    }
  }
  return tags
}

function parseInventoryHeader(antennaIndex, buffer) {
  // Format resmi (dipakai project_rfid_dekstop_new/InventoryLoop - terbukti jalan di RS ini):
  // [ant][numTags][per tag: lenByte][EPC][rssi][phase 7 byte bila hasPhase]
  const tags = []
  const len = buffer.length
  if (len < 2) return tags
  const hdrAnt = buffer[0]
  const numTags = buffer[1]
  if (numTags === 0) return tags
  let offset = 2
  for (let t = 0; t < numTags; t++) {
    if (offset + 1 > len) break
    const lenByte = buffer[offset++]
    const hasPhase = (lenByte & 0x40) > 0
    const epcByteLen = lenByte & 0x3f
    if (epcByteLen === 0) break
    if (offset + epcByteLen > len) break
    const epc = bytesToHex(buffer.subarray(offset, offset + epcByteLen))
    offset += epcByteLen
    if (offset + 1 > len) break
    const rssi = buffer[offset++]
    let phaseBegin = 0
    let phaseEnd = 0
    let freqKhz = 0
    if (hasPhase && offset + 7 <= len) {
      phaseBegin = (buffer[offset] << 8) | buffer[offset + 1]
      phaseEnd = (buffer[offset + 2] << 8) | buffer[offset + 3]
      freqKhz = (buffer[offset + 4] << 16) | (buffer[offset + 5] << 8) | buffer[offset + 6]
      offset += 7
    }
    if (!epc || /^0+$/.test(epc) || epc.length < 12) continue
    tags.push({
      epc,
      antenna: hdrAnt || antennaIndex + 1,
      rssi,
      phaseBegin,
      phaseEnd,
      freqKhz,
      tid: '',
      mode: 'EPC',
    })
  }
  return tags
}

function parseInventoryNoHeader(antennaIndex, buffer) {
  // Fallback: bila reader mengirim tanpa header ant/numTags (per tag [lenByte][EPC][rssi])
  const tags = []
  const len = buffer.length
  let offset = 0
  while (offset + 1 <= len) {
    const lenByte = buffer[offset++]
    const hasPhase = (lenByte & 0x40) > 0
    const epcByteLen = lenByte & 0x3f
    if (epcByteLen === 0) break
    if (offset + epcByteLen > len) break
    const epc = bytesToHex(buffer.subarray(offset, offset + epcByteLen))
    offset += epcByteLen
    if (offset + 1 > len) break
    const rssi = buffer[offset++]
    let phaseBegin = 0
    let phaseEnd = 0
    let freqKhz = 0
    if (hasPhase && offset + 7 <= len) {
      phaseBegin = (buffer[offset] << 8) | buffer[offset + 1]
      phaseEnd = (buffer[offset + 2] << 8) | buffer[offset + 3]
      freqKhz = (buffer[offset + 4] << 16) | (buffer[offset + 5] << 8) | buffer[offset + 6]
      offset += 7
    }
    if (!epc || /^0+$/.test(epc) || epc.length < 12) continue
    tags.push({
      epc,
      antenna: antennaIndex + 1,
      rssi,
      phaseBegin,
      phaseEnd,
      freqKhz,
      tid: '',
      mode: 'EPC',
    })
  }
  return tags
}

function parseInventoryData(antennaIndex, buffer) {
  // Live dump (mux ANT3): buffer TANPA header, per-tag [lenByte][EPC][rssi].
  // Coba no-header dulu; kalau kosong, coba format ber-header [ant][numTags] utk jaga-jaga.
  const noHeader = parseInventoryNoHeader(antennaIndex, buffer)
  if (noHeader.length > 0) return noHeader
  return parseInventoryHeader(antennaIndex, buffer)
}

function antennaByte() {
  let b = 0
  for (let i = 0; i < 16; i++) {
    if (state.settings.antennas[i]) b |= 1 << i
  }
  return b
}

function connect(opts) {
  if (!loadLibrary()) return { ok: false, message: 'SDK UHFEx10.dll tidak dapat dimuat' }
  declare()

  const port = opts.port || 27011
  const ip = opts.ip || '192.168.0.250'
  const useCom = opts.useCom
  const comPort = opts.comPort || 1
  const baud = opts.baud || 57600

  try {
    const comAddr = [0xff]
    const portHandle = [0]

    let ret
    if (useCom) {
      ret = fns.OpenComPort(comPort, comAddr, baud, portHandle)
    } else {
      ret = fns.OpenNetPort(port, ip, comAddr, portHandle)
    }

    if (ret !== 0) {
      return { ok: false, message: `Gagal terhubung (kode ${ret})`, code: ret }
    }

    state.connected = true
    state.portHandle = portHandle[0]
    state.comAddr = comAddr[0]
    state.port = port
    state.ip = ip
    state.comPort = useCom ? comPort : -1

    // Hentikan inventory yang mungkin masih jalan dari proses/sesi lain (pola ConnectTcp WinForms)
    try {
      const saddr = [state.comAddr]
      fns.StopImmediately(saddr, state.portHandle)
      fns.StopRead(saddr, state.portHandle)
      state.comAddr = saddr[0]
    } catch (e) {
      log(`Stop usai connect: ${e.message}`)
    }

    log(`Terhubung: ${useCom ? `COM${comPort}` : `${ip}:${port}`} (PortHandle=${state.portHandle}, ComAddr=${state.comAddr})`)

    // Apply settings
    applySettings()

    return { ok: true, message: 'Reader terhubung', portHandle: state.portHandle }
  } catch (e) {
    log(`Error connect: ${e.message}`)
    return { ok: false, message: `Error: ${e.message}` }
  }
}

function disconnect() {
  try {
    if (state.scanning) stopScan()
    if (state.libLoaded && lib) {
      if (state.comPort > 0) {
        fns.CloseComPort()
      } else if (state.portHandle > 0) {
        fns.CloseNetPort(state.portHandle)
      }
    }
  } catch (e) {
    log(`Error disconnect: ${e.message}`)
  }
  state.connected = false
  state.portHandle = -1
  state.comAddr = 0xff
  log('Reader terputus')
  return { ok: true, message: 'Reader terputus' }
}

function applySettings() {
  if (!state.connected || !lib) return true
  try {
    const addr = [state.comAddr]
    const pt = state.portHandle

    // Catatan: SetAntennaMultiplexing tidak didukung reader ini (ret 0xF9).
    // Seleksi antena benar-benar ditangani per-panggilan Inventory_G2 (InAnt = 0x80 + m)
    // saat scan, jadi ceklist antena di UI langsung memengaruhi antena yang discan.

    // Daya per-antena (0-33 dBm, nilai OR 0x80 = set-once). Hanya antena yang dicentang
    // yang diberi daya; yang tidak dicentang 0 dBm sehingga port-nya mati (uji hardware:
    // SetAntennaMultiplexing tidak didukung, daya per-port yang mengontrol).
    const power = Math.max(0, Math.min(MAX_POWER_DBM, Math.round(state.settings.power || 0)))
    const powerArr = new Uint8Array(4)
    for (let i = 0; i < 4; i++) {
      powerArr[i] = (state.settings.antennas[i] ? power : 0) | 0x80
    }
    const retP = fns.SetAntennaPower(addr, powerArr, 4, pt)
    const powerLog = Array.from({ length: 4 }, (_, i) => (state.settings.antennas[i] ? power : 0))
    log(`SetAntennaPower([${powerLog.join(',')}]) ret=0x${(retP & 0xff).toString(16).padStart(2, '0')}${retP !== 0 && retP !== 0x00 ? ' (perintah DITOLAK reader — periksa batas daya)' : ''}`)
    state.settings.power = power

    // Seleksi antena via SetAntennaMultiplexing (pola produksi Form1: ANT | 0x80 = set-once).
    // Penting: reader ini TIDAK menghormati InAnt saat scan; port aktif ditentukan mux.
    const antMask = antennaByte()
    const retMux = fns.SetAntennaMultiplexing(addr, (antMask & 0xff) | 0x80, pt)
    log(`SetAntennaMultiplexing(0x${(((antMask & 0xff) | 0x80) >>> 0).toString(16).padStart(2, '0')}) ret=0x${(retMux & 0xff).toString(16).padStart(2, '0')}`)

    // Scan time
    if (state.settings.scanTime > 0) {
      fns.SetInventoryScanTime(addr, state.settings.scanTime & 0xff, pt)
    }

    // Beep
    fns.SetBeepNotification(addr, state.settings.beep ? 1 : 0, pt)

    // Region / frekuensi (pola SetRegion demo: dmaxfre, dminfre dikode band+index)
    const region = state.settings.region
    if (region && typeof region.band === 'number') {
      const band = region.band & 0xff
      const minIdx = Math.max(0, Math.min(63, Number(region.minIdx) || 0)) & 0x3f
      const maxIdx = Math.max(0, Math.min(63, Number(region.maxIdx) || 0)) & 0x3f
      let retRegion
      if (band < 16) {
        const dminfre = ((band & 3) << 6) | minIdx
        const dmaxfre = ((band & 0x0c) << 4) | maxIdx
        retRegion = fns.SetRegion(addr, dmaxfre, dminfre, pt)
        log(`SetRegion(band=${band}, max=${dmaxfre.toString(16)}, min=${dminfre.toString(16)}) ret=0x${(retRegion & 0xff).toString(16)}`)
      } else {
        retRegion = fns.ExtSetRegion(addr, 0, band, maxIdx, minIdx, pt)
        log(`ExtSetRegion(band=${band}, max=${maxIdx}, min=${minIdx}) ret=0x${(retRegion & 0xff).toString(16)}`)
      }
    }

    // Work mode (0=Answer, 1=Real-time, 2=Trigger) — pola SetReadMode demo
    if (typeof state.settings.workMode === 'number') {
      fns.SetWorkMode(addr, state.settings.workMode & 0xff, pt)
    }

    // Retry times (0-7, OR 0x80 = save ke flash seperti demo)
    if (typeof state.settings.retryTimes === 'number') {
      const ret = [Math.max(0, Math.min(7, state.settings.retryTimes)) | 0x80]
      fns.RetryTimes(addr, ret, pt)
    }

    // DRM enable/disable
    if (typeof state.settings.drm === 'boolean') {
      fns.SetDRM(addr, state.settings.drm ? 1 : 0, pt)
    }

    // Inventory interval (ms, step 10ms -> nilai menit/nilai /10)
    if (typeof state.settings.intervalMs === 'number' && state.settings.intervalMs > 0) {
      const pause = Math.round(state.settings.intervalMs / 10) & 0xff
      fns.SetInventoryInterval(addr, pause, pt)
    }

    // Dwell time (FCCOnTime & S1Time)
    if (state.settings.dwell && typeof state.settings.dwell.fccOnTime === 'number') {
      fns.SetDwellTime(addr, 0, state.settings.dwell.fccOnTime & 0xff, (state.settings.dwell.s1Time || 0) & 0xff, pt)
    }

    state.comAddr = addr[0]
    return true
  } catch (e) {
    log(`Error applySettings: ${e.message}`)
    return false
  }
}

function updateSettings(s) {
  Object.assign(state.settings, s)
  if (state.connected) applySettings()
  return { ok: true }
}

function startScan(target) {
  if (!state.connected || !lib) return { ok: false, message: 'Reader tidak terhubung' }
  try {
    const addr = [state.comAddr]
    const tgt = target !== undefined ? target : state.settings.target
    fns.StopRead(addr, state.portHandle)
    fns.StopImmediately(addr, state.portHandle)
    state.comAddr = addr[0]
    state.lastData = ''
    state.loggedTag = false
    state.scanning = true

    if (state.scanTimer) clearInterval(state.scanTimer)
    const q = state.settings.qValue & 0xff
    const session = state.settings.session & 0xff
    const scantime = Math.max(1, Math.min(50, state.settings.scanTime & 0xff))

    // Mask filter (opsional). Ketika diaktifkan, bank + addr + len + data dipakai
    // sebagai Select mask pada Inventory_G2 (pola demo Read param / satu kali baca).
    let maskMem = 0
    let maskAdr = new Uint8Array([0, 0])
    let maskLen = 0
    let maskData = new Uint8Array(100)
    if (state.settings.mask && state.settings.mask.on) {
      const m = state.settings.mask
      maskMem = (Number(m.mem) || 0) & 0xff
      const aBytes = hexStringToBytes(String(m.addr || '').replace(/\s+/g, ''))
      const dBytes = hexStringToBytes(String(m.data || '').replace(/\s+/g, ''))
      maskAdr = new Uint8Array(aBytes.length ? aBytes : [0, 0])
      maskLen = (parseInt(String(m.len || '0').replace(/\s+/g, ''), 16) & 0xff) || 0
      maskData = dBytes.length ? new Uint8Array(dBytes) : new Uint8Array(100)
    }

    const tidAdr = (state.settings.tidAdr || 0) & 0xff
    const tidLen = (state.settings.tidLen || 6) & 0xff
    const tidFlag = state.settings.tidRead ? 1 : 0

    const enabledAnts = []
    for (let m = 0; m < 16; m++) {
      if (state.settings.antennas[m]) enabledAnts.push(m)
    }
    if (!enabledAnts.length) {
      log('Scan tidak dimulai: tidak ada antena yang dicentang')
      return { ok: false, message: 'Centang minimal satu antena dulu sebelum scan' }
    }
    let antCursor = 0
    const epcBuf = new Uint8Array(52000)

    const scanOne = () => {
      if (!state.scanning) return
      const m = enabledAnts[antCursor % enabledAnts.length]
      antCursor = (antCursor + 1) % enabledAnts.length
      const curAnt = 0x80 + m
      const ant = [0]
      const totalLen = [0]
      const cardNum = [0]
      try {
        const ret = fns.Inventory_G2(
          addr, q, session, maskMem,
          maskAdr, maskLen, maskData, 0,
          tidAdr, tidLen, tidFlag,
          tgt & 0xff, curAnt, scantime, 0,
          epcBuf, ant, totalLen, cardNum, state.portHandle
        )
        state.comAddr = addr[0]
        // Set kode sukses sama persis dengan project_produksi (IsAntennaSuccessCode):
        // 0x00-0x04, 0x26, 0xFB. Ret 0xF8 = antena tidak terhubung.
        const isOk =
          ret === 0x00 || ret === 0x01 || ret === 0x02 || ret === 0x03 || ret === 0x04 || ret === 0x26 || ret === 0xFB
        if (isOk) {
          if (cardNum[0] > 0 && totalLen[0] > 0) {
            const data = epcBuf.slice(0, totalLen[0])
            const tags = parseInventoryData(m, data)
            for (const t of tags) {
              if (state.onTagCallback) state.onTagCallback(t)
            }
            if (tags.length && !state.loggedTag) {
              state.loggedTag = true
              log(`Inventory_G2 ant${m + 1} ret=0x${(ret & 0xff).toString(16).padStart(2, '0')} cardNum=${cardNum[0]} tags=${tags.length}`)
            }
          }
        } else if (ret !== 0xF8) {
          log(`Inventory_G2 ant${m + 1} ret=0x${(ret & 0xff).toString(16).padStart(2, '0')}`)
        }
      } catch (e) {
        log(`Scan error: ${e.message}`)
      }
      if (state.scanning) state.scanTimer = setTimeout(scanOne, 20)
    }

    state.scanTimer = setTimeout(scanOne, 20)
    log(`Scan dimulai (${enabledAnts.length} antena aktif, power ${state.settings.power}dBm)`)
    return { ok: true, message: 'Scan dimulai' }
  } catch (e) {
    log(`Error startScan: ${e.message}`)
    return { ok: false, message: `Error: ${e.message}` }
  }
}

function stopScan() {
  try {
    state.scanning = false
    if (state.scanTimer) {
      clearTimeout(state.scanTimer)
      state.scanTimer = null
    }
    if (state.connected && lib) {
      const addr = [state.comAddr]
      fns.StopImmediately(addr, state.portHandle)
      fns.StopRead(addr, state.portHandle)
    }
    log('Scan dihentikan')
    return { ok: true, message: 'Scan dihentikan' }
  } catch (e) {
    log(`Error stopScan: ${e.message}`)
    return { ok: false, message: `Error: ${e.message}` }
  }
}

function getStatus() {
  return {
    connected: state.connected,
    portHandle: state.portHandle,
    comAddr: state.comAddr,
    ip: state.ip,
    port: state.port,
    comPort: state.comPort,
    scanning: state.scanning,
    settings: state.settings,
  }
}

function beep() {
  if (!state.connected || !lib) return
  try {
    const addr = [state.comAddr]
    fns.BuzzerAndLEDControl(addr, 1, 1, 1, state.portHandle)
  } catch {}
}

// --- Fungsi lanjutan (paritas dengan demo UHFEx10) ---

function toU8Array(hexStr, size) {
  const clean = String(hexStr || '').replace(/[^0-9a-fA-F]/g, '')
  if (clean.length === 0) return new Uint8Array(size || 0)
  const bytes = hexStringToBytes(clean)
  const out = new Uint8Array(size || bytes.length)
  out.set(bytes)
  return out
}

function passwordBytes(pwd) {
  return toU8Array(pwd, 4)
}

function errorDesc(code) {
  const map = {
    0x8f: 'Tag tidak ditemukan',
    0x90: 'Password salah / akses ditolak',
    0x91: 'Tag tidak merespons (mungkin di luar jangkauan atau EPC beda)',
  }
  return map[code & 0xff] || `kode 0x${(code & 0xff).toString(16).padStart(2, '0')}`
}

function measureReturnLoss(freqMhz) {
  if (!state.connected || !lib) return { ok: false, message: 'Reader tidak terhubung' }
  try {
    // Return loss butuh reader diam. Pause scan dulu kalau lagi jalan, nyalakan lagi sesudahnya.
    const wasScanning = state.scanning
    if (state.scanTimer) {
      clearTimeout(state.scanTimer)
      state.scanTimer = null
    }
    const saddr = [state.comAddr]
    fns.StopImmediately(saddr, state.portHandle)
    fns.StopRead(saddr, state.portHandle)
    state.comAddr = saddr[0]

    const addr = [state.comAddr]
    const mhz = Math.max(100, Math.min(9999, Number(freqMhz) || 920.125))
    const hz = Math.round(mhz * 1000)
    const hex = hz.toString(16).padStart(8, '0')
    const tf = new Uint8Array(4)
    for (let i = 0; i < 4; i++) tf[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)

    const results = []
    for (let ant = 0; ant < 4; ant++) {
      const rl = [0]
      const r = fns.MeasureReturnLoss(addr, tf, ant, rl, state.portHandle)
      results.push({ ant: ant + 1, ret: (r & 0xff), loss: r === 0 ? rl[0] : null })
    }
    state.comAddr = addr[0]

    if (wasScanning) {
      state.scanning = false
      startScan(state.settings.target)
    }
    return { ok: true, results, freq: mhz, wasScanning }
  } catch (e) {
    return { ok: false, message: e.message }
  }
}

function detectAntennas() {
  if (!state.connected || !lib) return { ok: false, message: 'Reader tidak terhubung' }
  try {
    const wasScanning = state.scanning
    if (state.scanTimer) {
      clearTimeout(state.scanTimer)
      state.scanTimer = null
    }
    const addr = [state.comAddr]
    fns.StopImmediately(addr, state.portHandle)
    fns.StopRead(addr, state.portHandle)
    state.comAddr = addr[0]

    const epcBuf = new Uint8Array(52000)
    const q = state.settings.qValue & 0xff
    const sess = state.settings.session & 0xff
    const st = Math.max(1, Math.min(50, state.settings.scanTime & 0xff))
    const probePower = Math.max(1, Math.min(MAX_POWER_DBM, Math.round(state.settings.power || 0)))
    const active = []
    const muxRet = []
    for (let i = 0; i < 4; i++) {
      const mask = 1 << i
      let okMux = -1
      for (const val of [mask | 0x80, mask]) {
        const rm = fns.SetAntennaMultiplexing(addr, val, state.portHandle)
        if (rm === 0 || rm === 0x00) {
          okMux = val
          break
        }
      }
      muxRet.push(okMux)
      if (okMux < 0) continue
      const pa = new Uint8Array(4)
      pa[i] = (probePower & 0x7f) | 0x80
      fns.SetAntennaPower(addr, pa, 4, state.portHandle)
      const ant = [0]
      const totalLen = [0]
      const cardNum = [0]
      const ret = fns.Inventory_G2(
        addr, q, sess, 0,
        new Uint8Array(2), 0, new Uint8Array(100), 0,
        0, 6, 0,
        0, 0x80 + i, st, 0,
        epcBuf, ant, totalLen, cardNum, state.portHandle,
      )
      state.comAddr = addr[0]
      const isOk =
        ret === 0x00 || ret === 0x01 || ret === 0x02 || ret === 0x03 || ret === 0x04 || ret === 0x26 || ret === 0xFB
      if (isOk && ret !== 0xF8 && cardNum[0] > 0) {
        active.push(i)
        log(`Deteksi antena: port ${i + 1} TERBACA (${cardNum[0]} kartu)`)
      } else if (isOk && ret !== 0xF8) {
        log(`Deteksi antena: port ${i + 1} siap (mux ok, ret=0x${(ret & 0xff).toString(16)})`)
      }
    }

    // Kalau tidak ada yang membaca kartu, pakai port yang mux-nya diterima reader.
    if (!active.length) {
      for (let i = 0; i < 4; i++) if (muxRet[i] >= 0) active.push(i)
    }

    if (wasScanning) {
      state.scanning = false
      startScan(state.settings.target)
    }
    return { ok: true, active, muxRet }
  } catch (e) {
    return { ok: false, message: e.message }
  }
}

function readAntennaPower() {
  if (!state.connected || !lib) return { ok: false, message: 'Reader tidak terhubung' }
  try {
    const addr = [state.comAddr]
    const powerDbm = new Uint8Array(16)
    const length = [16]
    const ret = fns.GetAntennaPower(addr, powerDbm, length, state.portHandle)
    state.comAddr = addr[0]
    if (ret !== 0 && ret !== 0x00) {
      return { ok: false, message: `Gagal baca daya antena (0x${(ret & 0xff).toString(16)})` }
    }
    const values = []
    for (let i = 0; i < (length[0] > 0 ? length[0] : 4); i++) values.push(powerDbm[i] & 0x7f)
    return { ok: true, power: values, length: length[0] }
  } catch (e) {
    return { ok: false, message: e.message }
  }
}

function getReaderInfo() {
  if (!state.connected || !lib) return { ok: false, message: 'Reader tidak terhubung' }
  try {
    const addr = [state.comAddr]
    const version = new Uint8Array(20)
    const readerType = [0]
    const trType = [0]
    const dmaxfre = [0]
    const dminfre = [0]
    const power = [0]
    const scanTime = [0]
    const ant = [0]
    const beepEn = [0]
    const outputRep = [0]
    const checkAnt = [0]
    const ret = fns.GetReaderInformation(
      addr, version, readerType, trType, dmaxfre, dminfre, power,
      scanTime, ant, beepEn, outputRep, checkAnt, state.portHandle,
    )
    state.comAddr = addr[0]
    if (ret !== 0) return { ok: false, message: `Gagal baca info reader (0x${(ret & 0xff).toString(16)})` }

    // Field power di GetReaderInformation tidak bermakna untuk model ini (0x7F).
    // Daya yang benar: per-port via GetAntennaPower => laporkan nilai tertinggi.
    const gp = new Uint8Array(16)
    const glen = [16]
    let realPower = 0
    let gret = -1
    try {
      gret = fns.GetAntennaPower(addr, gp, glen, state.portHandle)
    } catch (e) {
      gret = -1
    }
    if ((gret === 0 || gret === 0x00) && glen[0] > 0) {
      for (let i = 0; i < glen[0]; i++) {
        const v = gp[i] & 0x7f
        if (v > 0 && v < 0x20) realPower = Math.max(realPower, v)
      }
    }

    return {
      ok: true,
      version: bytesToHex(version.slice(0, 9)),
      readerType: readerType[0],
      protocol: trType[0],
      dmaxfre: dmaxfre[0],
      dminfre: dminfre[0],
      power: realPower || (state.settings.power || 0),
      scanTime: scanTime[0],
      antenna: ant[0],
      beep: beepEn[0],
    }
  } catch (e) {
    return { ok: false, message: e.message }
  }
}

function makeMaskParams() {
  const maskMem = 0
  const maskAdr = new Uint8Array([0, 0])
  const maskLen = 0
  const maskData = new Uint8Array(100)
  return { maskMem, maskAdr, maskLen, maskData }
}

function retryCall(fn, tries) {
  let last = -1
  for (let i = 0; i < (tries || 10); i++) {
    last = fn()
    if (last === 0 || last === 0x00) break
  }
  return last
}

function tagEpc(opts) {
  const epcHex = String(opts.epc || '').replace(/[^0-9a-fA-F]/g, '')
  const epc = toU8Array(epcHex)
  return { epc, eNum: epc.length / 2, epcHex }
}

function readTag(opts) {
  if (!state.connected || !lib) return { ok: false, message: 'Reader tidak terhubung' }
  try {
    const addr = [state.comAddr]
    const { epc, eNum } = tagEpc(opts)
    const mem = (Number(opts.mem) || 1) & 0xff
    const wordPtr = (parseInt(String(opts.wordPtr || '0'), 16) & 0xff) || 0
    const num = Math.min(255, Math.max(1, Number(opts.num) || 1)) & 0xff
    const pwd = passwordBytes(opts.password)
    const { maskMem, maskAdr, maskLen, maskData } = makeMaskParams()
    const data = new Uint8Array(320)
    const err = [0]

    const ret = retryCall(() => {
      const r = fns.ReadData_G2(addr, epc, eNum, mem, wordPtr, num, pwd, maskMem, maskAdr, maskLen, maskData, data, err, state.portHandle)
      return r
    })
    state.comAddr = addr[0]
    if (ret !== 0) {
      return { ok: false, message: `Baca gagal: ${errorDesc(err[0])}` }
    }
    return { ok: true, data: bytesToHex(data.slice(0, num * 2)), len: num * 2 }
  } catch (e) {
    return { ok: false, message: e.message }
  }
}

function writeTag(opts) {
  if (!state.connected || !lib) return { ok: false, message: 'Reader tidak terhubung' }
  try {
    const addr = [state.comAddr]
    const { epc, eNum } = tagEpc(opts)
    const mem = (Number(opts.mem) || 1) & 0xff
    const wordPtr = (parseInt(String(opts.wordPtr || '0'), 16) & 0xff) || 0
    const wdt = toU8Array(opts.data)
    if (!wdt.length || wdt.length % 2 !== 0) return { ok: false, message: 'Data harus kelipatan 2 byte (word)' }
    const wNum = (wdt.length / 2) & 0xff
    const pwd = passwordBytes(opts.password)
    const { maskMem, maskAdr, maskLen, maskData } = makeMaskParams()
    const err = [0]

    const ret = retryCall(() => {
      const r = fns.WriteData_G2(addr, epc, wNum, eNum, mem, wordPtr, wdt, pwd, maskMem, maskAdr, maskLen, maskData, err, state.portHandle)
      return r
    })
    state.comAddr = addr[0]
    if (ret !== 0) return { ok: false, message: `Tulis gagal: ${errorDesc(err[0])}` }
    return { ok: true, words: wNum }
  } catch (e) {
    return { ok: false, message: e.message }
  }
}

function writeEpc(opts) {
  if (!state.connected || !lib) return { ok: false, message: 'Reader tidak terhubung' }
  try {
    const addr = [state.comAddr]
    const pwd = passwordBytes(opts.password)
    const epc = toU8Array(opts.epc)
    if (epc.length === 0 || epc.length % 2 !== 0) return { ok: false, message: 'EPC harus genap jumlah byte' }
    const eNum = (epc.length / 2) & 0xff
    const err = [0]

    const ret = retryCall(() => {
      const r = fns.WriteEPC_G2(addr, pwd, epc, eNum, err, state.portHandle)
      return r
    })
    state.comAddr = addr[0]
    if (ret !== 0) return { ok: false, message: `Tulis EPC gagal: ${errorDesc(err[0])}` }
    return { ok: true }
  } catch (e) {
    return { ok: false, message: e.message }
  }
}

function killTag(opts) {
  if (!state.connected || !lib) return { ok: false, message: 'Reader tidak terhubung' }
  try {
    const addr = [state.comAddr]
    const { epc, eNum } = tagEpc(opts)
    const pwd = passwordBytes(opts.password)
    const { maskMem, maskAdr, maskLen, maskData } = makeMaskParams()
    const err = [0]

    const ret = retryCall(() => {
      const r = fns.KillTag_G2(addr, epc, eNum, pwd, maskMem, maskAdr, maskLen, maskData, err, state.portHandle)
      return r
    })
    state.comAddr = addr[0]
    if (ret !== 0) return { ok: false, message: `Kill gagal: ${errorDesc(err[0])}` }
    return { ok: true }
  } catch (e) {
    return { ok: false, message: e.message }
  }
}

function lockTag(opts) {
  if (!state.connected || !lib) return { ok: false, message: 'Reader tidak terhubung' }
  try {
    const addr = [state.comAddr]
    const { epc, eNum } = tagEpc(opts)
    const select = (Number(opts.select) || 0) & 0xff // 0=Kill,1=Access,2=EPC,3=TID,4=USER
    const setprotect = (Number(opts.setprotect) || 0) & 0xff // 0=NoProtect,2=Lock,1=UnlockForever,3=LockForever
    const pwd = passwordBytes(opts.password)
    if (pwd.every((b) => b === 0)) return { ok: false, message: 'Password akses wajib diisi (8 digit hex) untuk lock' }
    const { maskMem, maskAdr, maskLen, maskData } = makeMaskParams()
    const err = [0]

    const ret = retryCall(() => {
      const r = fns.Lock_G2(addr, epc, eNum, select, setprotect, pwd, maskMem, maskAdr, maskLen, maskData, err, state.portHandle)
      return r
    })
    state.comAddr = addr[0]
    if (ret !== 0) return { ok: false, message: `Lock gagal: ${errorDesc(err[0])}` }
    return { ok: true }
  } catch (e) {
    return { ok: false, message: e.message }
  }
}

function saveToFlash() {
  if (!state.connected || !lib) return { ok: false, message: 'Reader tidak terhubung' }
  try {
    const addr = [state.comAddr]
    const ret = fns.SetFlashRom(addr, state.portHandle)
    state.comAddr = addr[0]
    if (ret !== 0) return { ok: false, message: `Simpan ke flash gagal (0x${(ret & 0xff).toString(16)})` }
    return { ok: true }
  } catch (e) {
    return { ok: false, message: e.message }
  }
}

module.exports = {
  connect,
  disconnect,
  startScan,
  stopScan,
  getStatus,
  updateSettings,
  beep,
  measureReturnLoss,
  detectAntennas,
  readAntennaPower,
  getReaderInfo,
  readTag,
  writeTag,
  writeEpc,
  killTag,
  lockTag,
  saveToFlash,
  setLogCallback(fn) {
    state.onLogCallback = fn
  },
  setTagCallback(fn) {
    state.onTagCallback = fn
  },
  getState() {
    return state
  },
  loadLibrary,
  crc16,
  parseBufferData,
}