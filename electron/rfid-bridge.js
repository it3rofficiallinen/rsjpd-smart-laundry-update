// RFID Bridge - native UHFEx10.dll access via koffi FFI
// Ported from the C# P/Invoke wrappers in RWDev.cs and RfidReaderService.cs
'use strict'

const fs = require('fs')
const path = require('path')
let koffi = null
let lib = null
const fns = {}

const DLL_NAME = 'UHFEx10.dll'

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
  onTagCallback: null,
  onLogCallback: null,
  settings: {
    power: 30,
    session: 0,
    qValue: 4,
    target: 0,
    scanTime: 10,
    antennas: [true, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false],
    beep: true,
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
  fns.SetRfPower = lib.func('SetRfPower', 'int', [koffi.inout(koffi.pointer('uint8_t')), 'uint8_t', 'int'])
  fns.SetAntennaPower = lib.func('SetAntennaPower', 'int', [koffi.inout(koffi.pointer('uint8_t')), koffi.inout(koffi.pointer('uint8_t')), 'int', 'int'])
  fns.GetAntennaPower = lib.func('GetAntennaPower', 'int', [koffi.inout(koffi.pointer('uint8_t')), koffi.out(koffi.pointer('uint8_t')), koffi.inout(koffi.pointer('int')), 'int'])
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

function parseInventoryData(antennaIndex, buffer) {
  // Format buffer Inventory_G2 (dikonfirmasi via dump: per-tag [lenByte][EPC][rssi], tanpa header ant/numTags)
  const hex = bytesToHex(buffer)
  const tags = []
  let offset = 0
  while (offset + 4 <= hex.length) {
    const lenByte = parseInt(hex.substr(offset, 2), 16)
    offset += 2
    const hasPhase = (lenByte & 0x40) > 0
    const epcByteLen = lenByte & 0x3f
    if (epcByteLen === 0) break
    if (offset + epcByteLen * 2 > hex.length) break
    const epc = hex.substr(offset, epcByteLen * 2)
    offset += epcByteLen * 2
    if (offset + 2 > hex.length) break
    const rssi = parseInt(hex.substr(offset, 2), 16)
    offset += 2
    let phaseBegin = 0
    let phaseEnd = 0
    let freqKhz = 0
    if (hasPhase && offset + 14 <= hex.length) {
      phaseBegin = parseInt(hex.substr(offset, 4), 16)
      phaseEnd = parseInt(hex.substr(offset + 4, 4), 16)
      freqKhz = parseInt(hex.substr(offset + 8, 6), 16)
      offset += 14
    }
    if (!epc || /^0+$/.test(epc)) continue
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

    // Daya per-antena (0-36 dBm, nilai OR 0x80 = set-once). Hanya antena yang dicentang
    // yang diberi daya; yang tidak dicentang 0 dBm sehingga port-nya mati (uji hardware:
    // SetAntennaMultiplexing tidak didukung, daya per-port yang mengontrol).
    const power = Math.max(0, Math.min(36, Math.round(state.settings.power || 0)))
    const powerArr = new Uint8Array(4)
    for (let i = 0; i < 4; i++) {
      powerArr[i] = (state.settings.antennas[i] ? power : 0) | 0x80
    }
    const retP = fns.SetAntennaPower(addr, powerArr, 4, pt)
    const powerLog = Array.from({ length: 4 }, (_, i) => (state.settings.antennas[i] ? power : 0))
    log(`SetAntennaPower([${powerLog.join(',')}]) ret=0x${(retP & 0xff).toString(16).padStart(2, '0')}`)

    // Scan time
    if (state.settings.scanTime > 0) {
      fns.SetInventoryScanTime(addr, state.settings.scanTime & 0xff, pt)
    }

    // Beep
    fns.SetBeepNotification(addr, state.settings.beep ? 1 : 0, pt)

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
    state.scanning = true

    if (state.scanTimer) clearInterval(state.scanTimer)
    const q = state.settings.qValue & 0xff
    const session = state.settings.session & 0xff
    const scantime = Math.max(1, Math.min(50, state.settings.scanTime & 0xff))
    const maskAdr = new Uint8Array([0, 0])
    const maskData = new Uint8Array(100)
    const tidFlag = 0

    const enabledAnts = []
    for (let m = 0; m < 16; m++) {
      if (state.settings.antennas[m]) enabledAnts.push(m)
    }
    if (!enabledAnts.length) {
      log('Scan tidak dimulai: tidak ada antena yang dicentang')
      return { ok: false, message: 'Centang minimal satu antena dulu sebelum scan' }
    }
    let antCursor = 0

    const scanOne = () => {
      if (!state.scanning) return
      const m = enabledAnts[antCursor % enabledAnts.length]
      antCursor = (antCursor + 1) % enabledAnts.length
      const curAnt = 0x80 + m
      const epcBuf = new Uint8Array(52000)
      const ant = [0]
      const totalLen = [0]
      const cardNum = [0]
      try {
        const ret = fns.Inventory_G2(
          addr, q, session, 0,
          maskAdr, 0, maskData, 0,
          0, 6, tidFlag,
          tgt & 0xff, curAnt, scantime, 0,
          epcBuf, ant, totalLen, cardNum, state.portHandle
        )
        state.comAddr = addr[0]
        if (ret === 0x00 || ret === 0x01) {
          if (cardNum[0] > 0) {
            const data = epcBuf.slice(0, totalLen[0])
            const tags = parseInventoryData(m, data)
            for (const t of tags) {
              if (state.onTagCallback) state.onTagCallback(t)
            }
          }
        } else if (ret !== 0xFB) {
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

module.exports = {
  connect,
  disconnect,
  startScan,
  stopScan,
  getStatus,
  updateSettings,
  beep,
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