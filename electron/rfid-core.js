// RFID Core - implementasi native UHFEx10.dll via koffi FFI.
//
// Dipisah dari rfid-bridge.js supaya file ini bisa di-require di dalam
// worker_threads (rfid-worker.js). Semua panggilan DLL adalah blocking,
// makanya seluruh file ini WAJIB hanya jalan di thread terpisah supaya
// main process Electron tidak ikut macet.
//
// Sumber acuan API & default: demo vendor THY SDK V6.8
//   Demo\c#\UHFReader288Demo_eng V6.8\RWDev.cs   (P/Invoke)
//   Demo\c#\UHFReader288Demo_eng V6.8\Form1.cs    (alur pakai)
'use strict'

const fs = require('fs')
const path = require('path')

const DLL_NAME = 'UHFEx10.dll'
const INI_NAME = 'ReaderType.ini'

// Batas atas daya yang diterima reader ini (FW v1.24, tipe 0x75).
// Di atas 33 dBm reader membalas 0xFF (Parameter Error).
const MAX_POWER_DBM = 33
const MAX_ANTENNAS = 16

// Koneksi default reader ChenFeng UHF3180M di lapangan.
// Dikonfirmasi lewat probe langsung ke hardware: OpenNetPort(6000,
// '192.168.1.123') -> 0x00 success, sedangkan port 27011 (default
//)pabrikan lama) tertutup.
const DEFAULT_NET = { ip: '192.168.1.190', port: 6000 }

// Default inventori mengikuti demo vendor. Demo memakai dropdown `com_S`
// yang memetakan index -> nilai session (Form1.cs:2305-2321):
//   index 0..3 -> Session 0..3  -> APLIKASI yang loop per antena,
//                                 InAnt = port|0x80, FastFlag = 1
//   index 4    -> Session 255   -> READER yang cycle antena sendiri,
//                                 Inventory_G2 dipanggil SEKALI, FastFlag = 0
//   index 5    -> Session 254, index 6 -> 253 (mode cepat + SetProfile)
//
// Default kita Session 0 + loop per antena karena UI menampilkan port
// mana tag ditemukan. Campuran Session 255 + InAnt per port (seperti
// sebelumnya) tidak pernah dikirim demo vendor dan reader menolak dengan
// 0xEE "Return Command Error".
const VENDOR_DEFAULTS = {
  power: 33,
  qValue: 4,
  session: 0,
  target: 0,
  scanTime: 10,
  fastFlag: 0,
  beep: true,
  powerOnce: true,
  checkAnt: 0,
  // Demo vendor: TID dimatikan, alamat 0, panjang 6 byte.
  tid: { read: false, adr: 0, len: 6 },
}

// Nilai session yang sah. 253/254/255 = reader yang menentukan,
// 0..3 = EPC Gen2 session state S0..S3 (Form1.cs:5312 hanya pernah
// mengirim 0..3 lewat SetQS).
const VALID_SESSIONS = [0, 1, 2, 3, 253, 254, 255]

function resolveSession(value) {
  const n = Math.round(Number(value))
  return VALID_SESSIONS.includes(n) ? n : 0
}

// 253/254/255 -> reader yang melakukan multiplexing antena sendiri.
function sessionIsReaderMultiplexed(session) {
  return session >= 4
}

function defaultAntennas() {
  // Semua port aktif secara default. Deteksi return loss saat connect yang
  //_then mempersempit ke port yang benar-benar tersambung, supaya tidak ada
  // port terkunci 0 dBm hanya karena default lama.
  return new Array(MAX_ANTENNAS).fill(true)
}

// Kode balik perintah, persis mengikuti GetReturnCodeDesc() demo vendor
// (Form1.cs:1410-1490). 0x00 dan 0x26 dianggap sukses.
const RETURN_CODE = {
  0x00: 'Sukses',
  0x01: 'Kembali sebelum inventori selesai',
  0x02: 'Inventory scan time habis',
  0x03: 'Still ada data',
  0x04: 'MCU modul reader penuh',
  0x05: 'Access password salah',
  0x09: 'Kill password salah',
  0x0a: 'Kill password tidak boleh nol',
  0x0b: 'Tag tidak mendukung perintah ini',
  0x0c: 'Access password tidak boleh nol',
  0x0d: 'Tag sudah dilindungi, tidak bisa diubah lagi',
  0x0e: 'Tag belum dilindungi',
  0x10: 'Ada byte terkunci, tulis gagal',
  0x11: 'Tidak bisa dikunci',
  0x12: 'Sudah terkunci',
  0x13: 'Gagal simpan parameter',
  0x14: 'Tidak bisa diubah',
  0x15: 'Kembali sebelum inventori selesai',
  0x16: 'Inventory scan time habis',
  0x17: 'Still ada data',
  0x18: 'MCU modul reader penuh',
  0x19: 'Perintah tidak didukung / password nol',
  0x1a: 'Custom function tag error',
  0x26: 'Sukses',
  0x30: 'Komunikasi error',
  0x31: 'CRC error',
  0x32: 'Panjang data return salah',
  0x33: 'Komunikasi sibuk',
  0x34: 'Sibuk, perintah sedang dijalankan',
  0x35: 'ComPort sudah dibuka',
  0x36: 'ComPort sudah ditutup',
  0x37: 'Handle tidak valid',
  0x38: 'Port tidak valid',
  0xee: 'Return Command Error (perintah ditolak firmware)',
  0xf8: 'Cek antena error',
  0xf9: 'Eksekusi perintah error',
  0xfa: 'Komunikasi tag buruk, tidak operabel',
  0xfb: 'Tidak ada tag yang operabel',
  0xfc: 'Tag mengembalikan error code',
  0xfd: 'Panjang perintah salah',
  0xfe: 'Perintah tidak dikenal',
  0xff: 'Parameter error',
}

// Kode error level tag (GetErrorCodeDesc demo vendor, Form1.cs:1495+)
const TAG_ERROR = {
  0x00: 'Error lain',
  0x03: 'Memori habis atau PC tidak didukung',
  0x8f: 'Tag tidak ditemukan',
  0x90: 'Password salah / akses ditolak',
  0x91: 'Tag tidak merespons',
  0x92: 'Tag sudah di-lock',
  0x93: 'Tag sudah di-unlock',
  0x94: 'Autentikasi G2 gagal',
}

function returnDesc(code) {
  const c = code & 0xff
  return RETURN_CODE[c] || `Kode tidak dikenal (0x${c.toString(16).padStart(2, '0').toUpperCase()})`
}

// Kode yang tetap dianggap "perintah diterima" walau bukan 0x00.
function isAccepted(code) {
  const c = code & 0xff
  return (
    c === 0x00 ||
    c === 0x01 ||
    c === 0x02 ||
    c === 0x03 ||
    c === 0x04 ||
    c === 0x15 ||
    c === 0x16 ||
    c === 0x17 ||
    c === 0x18 ||
    c === 0x26 ||
    c === 0xfb
  )
}

// Kode "sibuk" - reader masih menjalankan perintah sebelumnya. Ini yang
// bikin scan terasa macet, jadi percobaan ulang selalu aman di sini.
function isBusy(code) {
  const c = code & 0xff
  return c === 0x33 || c === 0x34
}

function tagErrorDesc(code) {
  const c = code & 0xff
  return TAG_ERROR[c] || `Error tag 0x${c.toString(16).padStart(2, '0').toUpperCase()}`
}

// --- ReaderType.ini ------------------------------------------------------
// Peta tipe reader -> jumlah port antena. Demo vendor membacanya lewat
// GetRDVersionAntennaChipType (Form1.cs:4330). Tanpa ini kita hanya bisa
// menebak, dan SetAntennaPower butuh panjang array yang tepat.
const READER_TYPES = {}

// Kunci section di ReaderType.ini ditulis "[0x62]". Kunci dinormalkan ke
// bentuk "0x62" supaya cocok dengan readerTypeInfo() (yang-formed dari
// nilai readerType) - bukan "0X62" seperti hasil toUpperCase() biasa.
function normalizeTypeKey(raw) {
  const v = String(raw)
    .trim()
    .replace(/^\[|\]$/g, '')
    .trim()
    .toUpperCase()
  const m = v.match(/^0X([0-9A-F]+)$/)
  return m ? '0x' + m[1].padStart(2, '0') : v
}

function loadReaderTypes(iniPath) {
  let text
  try {
    text = fs.readFileSync(iniPath, 'utf8')
  } catch {
    return false
  }
  let section = null
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith(';') || line.startsWith('#')) continue
    const sec = line.match(/^\[\s*(.+?)\s*\]$/)
    if (sec) {
      section = normalizeTypeKey(sec[1])
      if (!READER_TYPES[section]) READER_TYPES[section] = {}
      continue
    }
    const kv = line.match(/^([^=]+?)\s*=\s*(.*)$/)
    if (!kv || !section) continue
    READER_TYPES[section][kv[1].trim().toLowerCase()] = kv[2].trim()
  }
  return true
}

function readerTypeInfo(readerType) {
  const key = '0x' + (readerType & 0xff).toString(16).toUpperCase().padStart(2, '0')
  const entry = READER_TYPES[key] || {}
  const num = parseInt(entry.antennanum || '', 10)
  return {
    key,
    known: Object.keys(entry).length > 0,
    rdVersion: entry.rdversion || '',
    chipType: entry.chiptype || '',
    antennaNum: Number.isFinite(num) && num > 0 ? Math.min(num, MAX_ANTENNAS) : 0,
  }
}

// --- State ---------------------------------------------------------------

const state = {
  libLoaded: false,
  dllPath: '',
  connected: false,
  portHandle: -1,
  comAddr: 0xff,
  comPort: -1,
  port: DEFAULT_NET.port,
  ip: DEFAULT_NET.ip,
  scanning: false,
  scanTimer: null,
  antCursor: 0,
  lastData: '',
  antennaNum: 4,
  antennaNumDetected: false,
  // Jumlah port maksimum yang diterima SetAntennaPower pada firmware ini.
  // Reader 4 port membalas 0xFD (command length wrong) untuk len 8/16.
  maxSettablePorts: MAX_ANTENNAS,
  // true = mode stream (StartRead + GetRfidTagData) yang sedang jalan.
  streamMode: false,
  readerType: 0,
  version: '',
  // Port hasil deteksi return loss saat connect terakhir.
  detectedAntennas: [],
  connectedAt: 0,
  onTagCallback: null,
  onLogCallback: null,
  settings: {
    ...VENDOR_DEFAULTS,
    antennas: defaultAntennas(),
    region: null, // { band, maxIdx, minIdx } - null = jangan diubah
    customRegion: null, // { opt, freSpace, freNum, freStart }
    readMode: null, // 0..3, +0x80 bila mau disimpan ke flash
    readParameter: null, // { tagType, repCondition, filterTime, q, qCustom, session, fastCustom }
    mask: { on: false, mem: 1, addr: '0000', len: '04', data: '' },
    tid: { read: false, adr: 0, len: 6 },
    dwell: null, // { fccOnTime, s1Time }
    intervalMs: null,
    retryTimes: null,
    drm: null,
    easSensitivity: null,
    triggerTime: null,
  },
}

let koffi = null
let lib = null
const fns = {}
const missingFns = new Set()

// --- Helper --------------------------------------------------------------

const refB = () => koffi.inout(koffi.pointer('uint8_t'))
const outB = () => koffi.out(koffi.pointer('uint8_t'))
const refI = () => koffi.inout(koffi.pointer('int'))

function log(msg) {
  if (state.onLogCallback) state.onLogCallback(msg)
}

function hexStringToBytes(s) {
  const clean = String(s || '').replace(/[^0-9a-fA-F]/g, '')
  const out = []
  for (let i = 0; i + 1 < clean.length; i += 2) out.push(parseInt(clean.slice(i, i + 2), 16))
  return out
}

function bytesToHex(bytes) {
  let s = ''
  for (const b of bytes) s += b.toString(16).padStart(2, '0')
  return s.toUpperCase()
}

function toU8Array(hexStr, size) {
  const bytes = hexStringToBytes(hexStr)
  const out = new Uint8Array(size || bytes.length)
  out.set(bytes.slice(0, out.length))
  return out
}

function passwordBytes(pwd) {
  return toU8Array(String(pwd || '').slice(0, 8), 4)
}

function crc16(data) {
  let crc = 0xffff
  for (let i = 0; i < data.length; i++) {
    crc ^= data[i]
    for (let j = 0; j < 8; j++) {
      crc = (crc & 0x0001) !== 0 ? (crc >>> 1) ^ 0x8408 : crc >>> 1
    }
  }
  return crc
}

// Panjang EPC pada P/Invoke adalah JUMLAH WORD (2 byte), bukan jumlah
// byte. Demo vendor: ENum = str.Length / 4 untuk hex string EPC
// (Form1.cs:5918).mengirim byte count membuat reader salah memotong EPC.
// Parameter ENum milik SDK adalah JUMLAH WORD, bukan jumlah byte.
// EPC 12 byte -> 6 word. Input ganjil/bukan hex ditolak supaya user
// tidak diam-diam membaca bagian EPC yang terpotong.
function epcWords(hexStr) {
  const clean = String(hexStr || '').replace(/[^0-9a-fA-F]/g, '')
  if (!clean) throw new Error('EPC hex kosong')
  if (clean.length % 2 !== 0) throw new Error('EPC harus genap panjangnya (jumlah karakter)')
  return Math.floor(clean.length / 4) & 0xff
}

function tagEpc(opts) {
  const epcHex = String(opts.epc || '')
    .replace(/[^0-9a-fA-F]/g, '')
    .toUpperCase()
  const eNum = epcWords(epcHex)
  if (eNum === 0) throw new Error('EPC minimal 2 word (4 karakter hex)')
  return { epc: toU8Array(epcHex), eNum, epcHex }
}

function makeMaskParams() {
  return {
    maskMem: 0,
    maskAdr: new Uint8Array(2),
    maskLen: 0,
    maskData: new Uint8Array(100),
  }
}

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

// --- Library -------------------------------------------------------------

function dllCandidates() {
  const list = []
  const projectRoot = path.join(__dirname, '..')
  list.push(path.join(projectRoot, DLL_NAME))
  list.push(path.join(projectRoot, 'dll', DLL_NAME))
  if (process.resourcesPath) {
    list.push(path.join(process.resourcesPath, 'dll', DLL_NAME))
    list.push(path.join(process.resourcesPath, DLL_NAME))
  }
  return list
}

function resolveDllPath() {
  for (const p of dllCandidates()) {
    try {
      if (fs.existsSync(p)) return p
    } catch {}
  }
  return DLL_NAME
}

function resolveIniPath() {
  const candidates = []
  const projectRoot = path.join(__dirname, '..')
  candidates.push(path.join(projectRoot, 'dll', INI_NAME))
  candidates.push(path.join(projectRoot, INI_NAME))
  if (process.resourcesPath) {
    candidates.push(path.join(process.resourcesPath, 'dll', INI_NAME))
    candidates.push(path.join(process.resourcesPath, INI_NAME))
  }
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return p
    } catch {}
  }
  return null
}

function loadLibrary() {
  if (state.libLoaded) return true
  try {
    koffi = require('koffi')
    state.dllPath = resolveDllPath()
    lib = koffi.load(state.dllPath)
    declare()
    state.libLoaded = true

    const iniPath = resolveIniPath()
    if (iniPath) {
      loadReaderTypes(iniPath)
      log(`Peta tipe reader: ${iniPath}`)
    } else {
      log('ReaderType.ini tidak ditemukan - jumlah antena memakai default 4')
    }
    log(`SDK dimuat: ${state.dllPath}`)
    if (missingFns.size) {
      log(`Fungsi tidak ada di SDK ini (dilewati): ${Array.from(missingFns).join(', ')}`)
    }
    return true
  } catch (e) {
    log(`Gagal memuat SDK: ${e.message}`)
    return false
  }
}

function bind(name, ret, args) {
  try {
    fns[name] = lib.func(name, ret, args)
    return true
  } catch (e) {
    missingFns.add(name)
    log(`Fungsi "${name}" tidak tersedia di SDK ini - dilewati`)
    return false
  }
}

function call(name, ...args) {
  const fn = fns[name]
  if (!fn) return null
  try {
    return fn(...args)
  } catch (e) {
    log(`Panggilan ${name} gagal: ${e.message}`)
    return null
  }
}

function declare() {
  if (!lib || Object.keys(fns).length > 0) return

  bind('OpenNetPort', 'int', ['int', 'str', refB(), refI()])
  bind('CloseNetPort', 'int', ['int'])
  bind('OpenComPort', 'int', ['int', refB(), 'uint8_t', refI()])
  bind('CloseComPort', 'int', [])
  bind('AutoOpenComPort', 'int', [refI(), refB(), 'uint8_t', refI()])
  bind('GetReaderInformation', 'int', [
    refB(), refB(), refB(), refB(), refB(), refB(), refB(),
    refB(), refB(), refB(), refB(), refB(), 'int',
  ])
  bind('SetAddress', 'int', [refB(), 'uint8_t', 'int'])
  bind('GetSeriaNo', 'int', [refB(), outB(), 'int'])
  bind('GetMacAddr', 'int', [refB(), outB(), 'int'])
  bind('GetRJ45MacAddr', 'int', [refB(), outB(), 'int'])
  bind('GetModuleVersion', 'int', [refB(), outB(), 'int'])
  bind('GetReaderTemperature', 'int', [refB(), refB(), refB(), 'int'])

  bind('SetRegion', 'int', [refB(), 'uint8_t', 'uint8_t', 'int'])
  bind('ExtSetRegion', 'int', [refB(), 'uint8_t', 'uint8_t', 'uint8_t', 'uint8_t', 'int'])
  bind('ExtGetRegion', 'int', [refB(), refB(), refB(), refB(), 'int'])
  bind('SetCustomRegion', 'int', [refB(), 'uint8_t', 'uint8_t', 'uint8_t', refB(), 'int'])
  bind('GetCustomRegion', 'int', [refB(), refB(), refB(), refB(), 'int'])

  bind('SetInventoryScanTime', 'int', [refB(), 'uint8_t', 'int'])
  bind('SetBaudRate', 'int', [refB(), 'uint8_t', 'int'])
  bind('SetRfPower', 'int', [refB(), 'uint8_t', 'int'])
  bind('ReadRfPower', 'int', [refB(), refB(), 'int'])
  bind('WriteRfPower', 'int', [refB(), 'uint8_t', 'int'])
  bind('SetRfPowerByAnt', 'int', [refB(), 'uint8_t', 'uint8_t', 'int'])
  bind('GetRfPowerByAnt', 'int', [refB(), refB(), 'uint8_t', 'int'])
  bind('SetAntennaPower', 'int', [refB(), refB(), 'int', 'int'])
  bind('GetAntennaPower', 'int', [refB(), refB(), refI(), 'int'])
  bind('SetAntenna', 'int', [refB(), 'uint8_t', 'uint8_t', 'uint8_t', 'int'])
  bind('SetAntennaMultiplexing', 'int', [refB(), 'uint8_t', 'int'])
  bind('SetCheckAnt', 'int', [refB(), 'uint8_t', 'int'])
  bind('SetBeepNotification', 'int', [refB(), 'uint8_t', 'int'])
  bind('SetTIDParameter', 'int', [refB(), 'uint8_t', 'uint8_t', 'int'])

  bind('SetInventoryInterval', 'int', [refB(), 'uint8_t', 'int'])
  bind('MeasureReturnLoss', 'int', [refB(), refB(), 'uint8_t', refB(), 'int'])
  bind('SetDwellTime', 'int', [refB(), 'uint8_t', 'uint8_t', 'uint8_t', 'int'])
  bind('GetDwellTime', 'int', [refB(), refB(), refB(), 'int'])
  bind('RetryTimes', 'int', [refB(), refB(), 'int'])
  bind('SetDRM', 'int', [refB(), 'uint8_t', 'int'])
  bind('GetDRM', 'int', [refB(), refB(), 'int'])
  bind('SetEASSensitivity', 'int', [refB(), 'uint8_t', 'int'])
  bind('SetTriggerTime', 'int', [refB(), 'uint8_t', 'int'])
  bind('SetFlashRom', 'int', [refB(), 'int'])

  bind('SetWorkMode', 'int', [refB(), 'uint8_t', 'int'])
  bind('SetReadMode', 'int', [refB(), 'uint8_t', 'int'])
  bind('SetReadParameter', 'int', [
    refB(), refB(), 'uint8_t', refB(), 'uint8_t', refB(),
    'uint8_t', 'uint8_t', 'uint8_t', 'uint8_t', 'int',
  ])
  bind('GetReadParameter', 'int', [refB(), refB(), 'int'])
  bind('GetSystemParameter', 'int', [
    refB(), refB(), refB(), refB(), refB(), refB(), refB(),
    refB(), refB(), refB(), refB(), refB(), refB(), refB(), 'int',
  ])
  bind('SetMask', 'int', [refB(), 'uint8_t', refB(), 'uint8_t', refB(), 'int'])
  bind('SetQS', 'int', [refB(), 'uint8_t', 'uint8_t', 'int'])
  bind('GetQS', 'int', [refB(), refB(), refB(), 'int'])
  bind('SelectTagType', 'int', [refB(), 'uint8_t', 'int'])
  bind('SetResponsePamametersofAuto_runningMode', 'int', [refB(), 'uint8_t', 'uint8_t', 'int'])

  bind('ReadData_G2', 'int', [
    refB(), refB(), 'uint8_t', 'uint8_t', 'uint8_t', 'uint8_t',
    refB(), 'uint8_t', refB(), 'uint8_t', refB(),
    refB(), refI(), 'int',
  ])
  bind('WriteData_G2', 'int', [
    refB(), refB(), 'uint8_t', 'uint8_t', 'uint8_t', 'uint8_t',
    refB(), refB(), 'uint8_t', refB(), 'uint8_t', refB(),
    refI(), 'int',
  ])
  bind('WriteEPC_G2', 'int', [refB(), refB(), refB(), 'uint8_t', refI(), 'int'])
  bind('KillTag_G2', 'int', [
    refB(), refB(), 'uint8_t', refB(), 'uint8_t', refB(), 'uint8_t', refB(), refI(), 'int',
  ])
  // Lock_G2: ComAdr, EPC, ENum, select, setprotect, Password, MaskMem,
  // MaskAdr, MaskLen, MaskData, errorcode, frmComPortindex (12 parameter).
  bind('Lock_G2', 'int', [
    refB(), refB(), 'uint8_t', 'uint8_t', 'uint8_t', refB(),
    'uint8_t', refB(), 'uint8_t', refB(), refI(), 'int',
  ])

  bind('Inventory_G2', 'int', [
    refB(), 'uint8_t', 'uint8_t', 'uint8_t',
    refB(), 'uint8_t', refB(), 'uint8_t',
    'uint8_t', 'uint8_t', 'uint8_t',
    'uint8_t', 'uint8_t', 'uint8_t', 'uint8_t',
    refB(), refB(), refI(), refI(), 'int',
  ])
  bind('InventoryBuffer_G2', 'int', [
    refB(), 'uint8_t', 'uint8_t', 'uint8_t',
    refB(), 'uint8_t', refB(), 'uint8_t',
    'uint8_t', 'uint8_t', 'uint8_t',
    'uint8_t', 'uint8_t', 'uint8_t', 'uint8_t',
    refI(), refI(), 'int',
  ])
  bind('ReadBuffer_G2', 'int', [refB(), refI(), refI(), refB(), 'int'])
  bind('ClearBuffer_G2', 'int', [refB(), 'int'])
  bind('GetBufferCnt_G2', 'int', [refB(), refI(), 'int'])
  bind('SetSaveLen', 'int', [refB(), 'uint8_t', 'int'])
  bind('GetSaveLen', 'int', [refB(), refB(), 'int'])
  bind('StartRead', 'int', [refB(), 'uint8_t', 'int'])
  bind('StopRead', 'int', [refB(), 'int'])
  bind('StopImmediately', 'int', [refB(), 'int'])
  bind('ClearTagBuffer', 'int', [refB(), 'int'])
  bind('GetTagBufferInfo', 'int', [refB(), outB(), refI(), 'int'])
  bind('ReadActiveModeData', 'int', [refB(), refI(), 'int'])
  bind('GetRfidTagData', 'int', [refB(), outB(), refI(), 'int'])
  bind('BuzzerAndLEDControl', 'int', [refB(), 'uint8_t', 'uint8_t', 'uint8_t', 'int'])
}

// --- Antena --------------------------------------------------------------

function antennaCount() {
  const s = state.settings
  const declared = Math.max(1, Math.min(MAX_ANTENNAS, state.antennaNum || 1))
  let checked = 0
  for (let i = 0; i < declared; i++) if (s.antennas[i]) checked++
  return checked > 0 ? declared : Math.min(MAX_ANTENNAS, declared)
}

function antennaByte() {
  let b = 0
  for (let i = 0; i < MAX_ANTENNAS; i++) if (state.settings.antennas[i]) b |= 1 << i
  return b
}

function enabledAntennas() {
  const out = []
  const declared = antennaCount()
  for (let i = 0; i < declared; i++) if (state.settings.antennas[i]) out.push(i)
  return out
}

// Ubah input daya (angka tunggal atau array) menjadi array sepanjang
// jumlah port reader, dengan tiap nilai dijepit ke 0..MAX_POWER_DBM.
// Nilai 0 berarti port dimatikan.
function normalizePowers(value, declared) {
  const len = Math.max(1, Math.min(MAX_ANTENNAS, declared || MAX_ANTENNAS))
  const clamp = (v) => Math.max(0, Math.min(MAX_POWER_DBM, Math.round(Number(v) || 0)))
  const out = new Array(len).fill(clamp(value))
  if (Array.isArray(value)) {
    for (let i = 0; i < Math.min(len, value.length); i++) out[i] = clamp(value[i])
  }
  return out
}

// --- Koneksi -------------------------------------------------------------

// GetAntennaPower mengembalikan panjang sebenarnya lewat parameter
// outRef. Ini WAJIB dipakai sebagai sumber utama: pada reader
// UHF3180M (tipe 0x31) ReaderType.ini menulis AntennaNum=1, padahal
// modul benar-benar punya 4 kanal daya dan port 4 (InAnt 0x83)
// berhasil membaca tag. GetAntennaPower melaporkan outRef=4.
function probeRealPortCount() {
  try {
    const addr = [state.comAddr]
    const power = new Uint8Array(MAX_ANTENNAS)
    const outRef = [0]
    const ret = call('GetAntennaPower', addr, power, outRef, state.portHandle)
    state.comAddr = addr[0]
    if (ret === null || (ret & 0xff) !== 0x00) return 0
    const n = Number(outRef[0]) | 0
    return n > 0 && n <= MAX_ANTENNAS ? n : 0
  } catch (e) {
    log(`Gagal membaca jumlah port: ${e.message}`)
    return 0
  }
}

// Cari panjang terbesar yang diterima SetAntennaPower. Firmware
// UHF3180M membalas 0xFD (command length wrong) untuk len 8 dan 16,
// jadi dataset lengkap 16 byte akan ditolak.
function probeMaxSettablePorts() {
  try {
    const addr = [state.comAddr]
    const current = new Uint8Array(MAX_ANTENNAS)
    const outRef = [0]
    const saved = new Uint8Array(MAX_ANTENNAS)
    if (call('GetAntennaPower', addr, saved, outRef, state.portHandle) === null) return MAX_ANTENNAS
    state.comAddr = addr[0]

    // Firmware UHF3180M hanya menerima len 1 dan len 4. Len 2 = 0xFD,
    // len 3/5/6 = 0xFF, len 8/16 = 0xFD. Jadi pencarian berurutan salah:
    // len 2 gagal padahal len 4 berhasil. Kita coba semua nilai 1..16
    // lalu ambil yangBERHASIL, bukan berhenti di failure pertama.
    let best = 0
    for (let n = 1; n <= MAX_ANTENNAS; n++) {
      const buf = new Uint8Array(MAX_ANTENNAS)
      for (let i = 0; i < n; i++) buf[i] = saved[i] || 20
      const ret = call('SetAntennaPower', addr, buf, n, state.portHandle)
      state.comAddr = addr[0]
      if (ret !== null && (ret & 0xff) === 0x00) best = n
    }
    if (best === 0) best = Math.max(1, Math.min(MAX_ANTENNAS, outRef[0] || 1))

    // Kembalikan daya asli dengan panjang yang diterima reader.
    const restore = new Uint8Array(MAX_ANTENNAS)
    restore.set(saved)
    const restoreLen = best
    const rr = call('SetAntennaPower', addr, restore, restoreLen, state.portHandle)
    state.comAddr = addr[0]
    state.maxSettablePorts = best
    log(`Panjang SetAntennaPower yang diterima reader: ${best}${best < MAX_ANTENNAS ? ` (len ${best + 1}+ ditolak)` : ''}`)
    return best
  } catch (e) {
    log(`Gagal memprobes panjang daya: ${e.message}`)
    return MAX_ANTENNAS
  }
}

function detectAntennaNum() {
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
    const ret = call(
      'GetReaderInformation',
      addr, version, readerType, trType, dmaxfre, dminfre, power,
      scanTime, ant, beepEn, outputRep, checkAnt, state.portHandle,
    )
    state.comAddr = addr[0]
    if (ret === null || (ret & 0xff) !== 0x00) return false

    state.readerType = readerType[0]
    let printable = ''
    for (let i = 0; i < version.length; i++) {
      const c = version[i]
      if (c === 0) break
      printable += String.fromCharCode(c)
    }
    state.version = printable.trim()

    const info = readerTypeInfo(state.readerType)
    const iniNum = info.antennaNum || 0
    const realNum = probeRealPortCount()

    // Urutan kebenaran: jumlah kanal daya yang dilaporkan reader menang,
    // karena ReaderType.ini bisa salah (0x31 menulis AntennaNum=1 padahal
    // ada 4 kanal). INI dipakai hanya sebagai cadangan.
    if (realNum > 0) {
      state.antennaNum = realNum
      state.antennaNumDetected = true
      if (iniNum && iniNum !== realNum) {
        log(
          `Tipe reader ${info.key} (${info.rdVersion}): ReaderType.ini menulis ${iniNum} port, ` +
            `tapi reader melaporkan ${realNum} kanal - memakai ${realNum}`,
        )
      } else {
        log(`Tipe reader ${info.key} (${info.rdVersion}) - ${realNum} port antena`)
      }
    } else if (iniNum) {
      state.antennaNum = iniNum
      state.antennaNumDetected = true
      log(`Tipe reader ${info.key} (${info.rdVersion}) - ${iniNum} port antena (dari ReaderType.ini)`)
    } else {
      state.antennaNumDetected = false
      log(`Tipe reader ${info.key} tidak ada di ReaderType.ini - default ${state.antennaNum} port`)
    }

    probeMaxSettablePorts()
    detectConnectedAntennasOnConnect()
    return true
  } catch (e) {
    log(`Gagal mendeteksi jumlah antena: ${e.message}`)
    return false
  }
}

function freqBytes(khz) {
  return new Uint8Array([
    (khz >>> 24) & 0xff,
    (khz >>> 16) & 0xff,
    (khz >>> 8) & 0xff,
    khz & 0xff,
  ])
}

/**
 * Auto-deteksi port tersambung saat connect.
 * 1. Coba return loss (non-destruktif, cepat).
 * 2. Kalau return loss tidak terbaca - yang terjadi di UHF7182M -, fallback
 *    ke probe Inventory_G2 per port. Probe mengubah daya sementara, jadi
 *    hanya dipakai sebagai jalur kedua dan daya asli dikembalikan.
 */
function detectConnectedAntennasOnConnect() {
  const viaReturnLoss = detectConnectedAntennas()
  if (viaReturnLoss.length > 0) return viaReturnLoss

  const probed = probeActiveAntennas()
  if (probed.active.length === 0) {
    log('Tidak ada port tersambung terdeteksi - semua port tetap diaktifkan')
    return []
  }
  for (let i = 0; i < MAX_ANTENNAS; i++) state.settings.antennas[i] = probed.active.includes(i)
  state.detectedAntennas = probed.active.slice()
  log(`Deteksi probe saat connect: port tersambung ${probed.active.map((p) => p + 1).join(', ')}`)
  return probed.active
}

/**
 * Deteksi port antena yang benar-benar tersambung lewat return loss.
 * Non-destruktif: daya reader tidak diubah, jadi setting reader tetap utuh.
 * Ambang >= 3 dB berarti port tersambung (ambang yang sama dengan RS UMUM).
 */
function detectConnectedAntennas() {
  const declared = Math.max(1, Math.min(MAX_ANTENNAS, state.antennaNum || 1))
  state.detectedAntennas = []
  if (!fns.MeasureReturnLoss) {
    log('MeasureReturnLoss tidak tersedia di SDK ini - pakai semua port')
    return []
  }
  const found = []
  for (let p = 0; p < declared; p++) {
    const addr = [state.comAddr]
    const out = [0]
    try {
      const ret = call('MeasureReturnLoss', addr, freqBytes(920750), p, out, state.portHandle)
      state.comAddr = addr[0]
      const db = out[0] & 0xff
      log(`Deteksi return loss port ${p + 1}: ret=0x${(ret === null ? -1 : ret).toString(16)}, nilai=${db}`)
      if (ret !== null && (ret & 0xff) === 0x00 && db >= 3) {
        found.push(p)
      }
    } catch (e) {
      /* port ini tidak bisa diukur, lewati */
    }
  }
  if (found.length === 0) {
    log('Return loss tidak terbaca di semua port')
    return []
  }
  const list = found.map((p) => p + 1)
  for (let i = 0; i < MAX_ANTENNAS; i++) state.settings.antennas[i] = found.includes(i)
  state.detectedAntennas = found.slice()
  log(`Deteksi return loss: port ${list.join(', ')} tersambung`)
  return found
}

function detectedAntennaNote() {
  const d = state.detectedAntennas
  if (!d || d.length === 0) return ''
  return ` - port tersambung: ${d.map((p) => p + 1).join(', ')}`
}

function connect(opts) {
  opts = opts || {}
  if (!loadLibrary()) return { ok: false, message: `SDK ${DLL_NAME} tidak dapat dimuat` }

  const port = Number(opts.port) || state.port || DEFAULT_NET.port
  const ip = opts.ip || state.ip || DEFAULT_NET.ip
  const useCom = !!opts.useCom
  const comPort = opts.comPort || 1
  const baud = opts.baud || 57600

  const comAddr = [0xff]
  const portHandle = [0]

  const ret = useCom
    ? call('OpenComPort', comPort, comAddr, baud, portHandle)
    : call('OpenNetPort', port, ip, comAddr, portHandle)

  if (ret === null) return { ok: false, message: 'Fungsi koneksi tidak tersedia di SDK ini' }
  if ((ret & 0xff) !== 0x00) {
    return { ok: false, message: `Gagal terhubung (0x${(ret & 0xff).toString(16).padStart(2, '0')}) - ${returnDesc(ret)}`, code: ret }
  }

  state.connected = true
  state.portHandle = portHandle[0]
  state.comAddr = comAddr[0]
  state.port = port
  state.ip = ip
  state.comPort = useCom ? comPort : -1

  // Inventory lama mungkin masih jalan di modul reader (mis. dari aplikasi
  // lain atau sesi sebelumnya). Hentikan dulu sebelum set parameter.
  quiesce()

  log(`Terhubung: ${useCom ? `COM${comPort}@${baud}` : `${ip}:${port}`} (handle=${state.portHandle}, addr=0x${state.comAddr.toString(16)})`)
  detectAntennaNum()
  state.connectedAt = Date.now()

  const applied = applySettings()
  return {
    ok: true,
    message: `${antennaCount()} port antena${detectedAntennaNote()}`,
    portHandle: state.portHandle,
    antennaNum: state.antennaNum,
    antennaNumDetected: state.antennaNumDetected,
    detectedAntennas: state.detectedAntennas,
    readerType: state.readerType,
    version: state.version,
    settings: applied,
  }
}

function quiesce() {
  try {
    const addr = [state.comAddr]
    call('StopImmediately', addr, state.portHandle)
    call('StopRead', addr, state.portHandle)
    state.comAddr = addr[0]
  } catch (e) {
    log(`Stop pasca-connect: ${e.message}`)
  }
}

function disconnect() {
  try {
    if (state.scanning) stopScan()
    if (state.libLoaded && state.connected) {
      if (state.comPort > 0) call('CloseComPort')
      else if (state.portHandle > 0) call('CloseNetPort', state.portHandle)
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

// --- Terapkan pengaturan -------------------------------------------------

// Jalankan satu perintah lalu catat kode balik + artinya, supaya UI bisa
// menunjukkan perintah mana yang ditolak reader (bukan hanya "gagal").
function report(results, name, ret, expected) {
  if (ret === null) {
    results.push({ name, ret: null, ok: false, desc: 'Fungsi tidak tersedia di SDK', skipped: true })
    return false
  }
  const code = ret & 0xff
  const ok = code === 0x00 || (expected ? expected.includes(code) : false)
  results.push({ name, ret: code, ok, desc: returnDesc(code) })
  if (!ok) log(`Perintah ${name} ditolak reader: 0x${code.toString(16).padStart(2, '0')} - ${returnDesc(code)}`)
  return ok
}

function applySettings() {
  if (!state.connected || !lib) return { ok: false, results: [], message: 'Reader tidak terhubung' }
  const s = state.settings
  const results = []
  const addr = [state.comAddr]
  const pt = state.portHandle
  const antennas = enabledAntennas()
  const declared = antennaCount()

  // --- Daya per port. Panjang array HARUS sesuai jumlah port reader
  // (demo vendor meneruskan AntennaNum, Form1.cs:10263). Kirim 16 byte
  // tapi length = jumlah port supaya reader tidak salah menghitung.
  // s.power boleh berupa array (daya tiap port) atau angka tunggal.
  const powers = normalizePowers(s.power, declared)
  s.power = powers
  const setOnce = s.powerOnce ? 0x80 : 0
  const powerArr = new Uint8Array(MAX_ANTENNAS)
  for (let i = 0; i < MAX_ANTENNAS; i++) {
    const on = i < declared && s.antennas[i]
    powerArr[i] = (on ? powers[i] : 0) | setOnce
  }
  // Panjang WAJIB <= maxSettablePorts: firmware UHF3180M membalas 0xFD
  // (command length wrong) untuk len lebih besar dari jumlah kanalnya.
  const powerLen = Math.max(1, Math.min(declared, state.maxSettablePorts || MAX_ANTENNAS))
  const shown = Array.from({ length: antennas.length }, (_, k) => powers[antennas[k]]).join('/')
  report(results, `SetAntennaPower(port aktif ${shown} dBm, len ${powerLen}/${declared} port)`,
    call('SetAntennaPower', addr, powerArr, powerLen, pt))
  state.comAddr = addr[0]

  // --- Pemilihan port aktif mengikuti demo vendor (Form1.cs:5122-5178),
  // yang memakai BERBEDA fungsi per jumlah port:
  //   AntennaNum == 4  -> SetAntennaMultiplexing(ANT | 0x80)  [satu byte bitmask]
  //   AntennaNum == 8  -> SetAntenna(nosave, 0, ANT)          [port 1-8]
  //   AntennaNum == 16 -> SetAntenna(nosave, ANT1, ANT)       [port 1-8, 9-16]
  //   AntennaNum == 1  -> tidak ada perintah multiplexing
  // Memanggil SetAntennaMultiplexing pada reader 8/16 port dibalas 0xFF
  // (Parameter Error), jadi pem branched di bawah wajib.
  const mask = antennaByte()
  if (declared === 4 && fns.SetAntennaMultiplexing) {
    // Vendor: SetOnce = 0x80 bila TIDAK disimpan ke flash.
    const notSave = s.powerOnce ? 0x80 : 0
    const arg = (mask & 0x0f) | notSave
    report(results, `SetAntennaMultiplexing(0x${arg.toString(16).padStart(2, '0')})`,
      call('SetAntennaMultiplexing', addr, arg, pt))
    state.comAddr = addr[0]
  } else if (declared >= 8 && declared <= MAX_ANTENNAS && fns.SetAntenna) {
    // Vendor: argumen kedua = 0 simpan, 1 tidak simpan (BUKAN bit flag).
    const nosave = s.powerOnce ? 1 : 0
    const ant1 = (mask >> 8) & 0xff
    const ant = mask & 0xff
    report(results, `SetAntenna(nosave=${nosave}, ANT1=0x${ant1.toString(16).padStart(2, '0')}, ANT=0x${ant.toString(16).padStart(2, '0')})`,
      call('SetAntenna', addr, nosave, ant1, ant, pt))
    state.comAddr = addr[0]
  } else if (declared > 4) {
    results.push({
      step: 'Pemilihan antena',
      ok: true,
      skipped: true,
      message: `dilewati: ${declared} port tidak bisa dimatikan lewat API ini`,
    })
  }

  if (s.checkAnt !== null && s.checkAnt !== undefined && fns.SetCheckAnt) {
    report(results, `SetCheckAnt(${s.checkAnt})`, call('SetCheckAnt', addr, s.checkAnt & 0xff, pt))
    state.comAddr = addr[0]
  }

  // --- Scan time (pola SetInventoryScanTime demo: nilai = detik)
  const scanTime = Math.max(1, Math.min(50, Math.round(Number(s.scanTime) || VENDOR_DEFAULTS.scanTime)))
  s.scanTime = scanTime
  report(results, `SetInventoryScanTime(${scanTime}s)`, call('SetInventoryScanTime', addr, scanTime & 0xff, pt))

  // --- Beep
  report(results, `SetBeepNotification(${s.beep ? 1 : 0})`, call('SetBeepNotification', addr, s.beep ? 1 : 0, pt))

  // --- Region. band < 16 -> SetRegion (kode digabung band+index),
  // band >= 16 -> ExtSetRegion (band dikirim terpisah). Pola persis
  // btFreq_Click demo vendor (Form1.cs:4836).
  if (s.region && typeof s.region.band === 'number') {
    const band = s.region.band & 0xff
    const minIdx = Math.max(0, Math.min(63, Number(s.region.minIdx) || 0)) & 0x3f
    const maxIdx = Math.max(0, Math.min(63, Number(s.region.maxIdx) || 0)) & 0x3f
    if (band < 16) {
      const dminfre = ((band & 3) << 6) | minIdx
      const dmaxfre = ((band & 0x0c) << 4) | maxIdx
      report(results, `SetRegion(band ${band})`, call('SetRegion', addr, dmaxfre, dminfre, pt))
    } else {
      report(results, `ExtSetRegion(band ${band})`, call('ExtSetRegion', addr, 0, band, maxIdx, minIdx, pt))
    }
    state.comAddr = addr[0]
  }

  if (s.customRegion && typeof s.customRegion.freNum === 'number') {
    const c = s.customRegion
    const starts = new Uint8Array(MAX_ANTENNAS)
    starts.set(toU8Array(c.freStart || [], MAX_ANTENNAS))
    report(results, `SetCustomRegion(${c.freNum} titik)`,
      call('SetCustomRegion', addr, c.opt || 0, c.freSpace || 0, c.freNum & 0xff, starts, pt))
    state.comAddr = addr[0]
  }

  // --- Work mode. Reader EX10/UMH memakai SetReadMode (mode | 0x80 untuk
  // simpan ke flash); model lama memakai SetWorkMode. Kirim sesuai mode
  // yang diminta, dan catat kalau reader menolak.
  if (typeof s.readMode === 'number') {
    report(results, `SetReadMode(${s.readMode})`,
      call('SetReadMode', addr, (s.readMode & 0x03) | setOnce, pt))
    state.comAddr = addr[0]
  } else if (typeof s.workMode === 'number' && fns.SetWorkMode) {
    report(results, `SetWorkMode(${s.workMode})`, call('SetWorkMode', addr, s.workMode & 0xff, pt))
    state.comAddr = addr[0]
  }

  // --- Q Value & Session. TIDAK dikirim lewat SetQS di sini.
  // Q dan Session adalah parameter PER-PANGGILAN: buildInventoryArgs()
  // mengirimkannya pada setiap Inventory_G2, persis seperti demo vendor
  // (Form1.cs:2577). SetQS di demo hanya dipakai tombol terpisah
  // (btSetQS_Click, Form1.cs:5308) untuk mode buffered dan firmware
  // reader ini menolaknya dengan 0xEE - memanggilnya tiap save membuat
  // seluruh applySettings dianggap gagal padahal inventori tetap jalan.
  const q = Math.max(0, Math.min(15, Number(s.qValue) || 0)) & 0x0f
  s.qValue = q
  const session = resolveSession(s.session)
  s.session = session

  // --- Parameter inventori lengkap (SetReadParameter). Pola
  // btMSetParameter_Click (Form1.cs:8047).
  if (s.readParameter && fns.SetReadParameter) {
    const rp = s.readParameter
    const parameter = new Uint8Array(200)
    parameter[0] = rp.tagType === 6 ? 1 : 0 // 0 = G2, 1 = 6B
    parameter[1] = (Number(rp.repCondition) || 0) & 0xff
    parameter[2] = (Number(rp.filterTime) || 0) & 0xff
    let pq = Number.isFinite(Number(rp.q)) ? Number(rp.q) : s.qValue
    if (rp.qCustom !== null && rp.qCustom !== undefined && rp.qCustom !== '') pq = Number(rp.qCustom)
    parameter[3] = (pq & 0x0f) | (rp.qFixed ? 0x40 : 0)
    const pss = resolveSession(
      rp.session !== null && rp.session !== undefined && rp.session !== '' ? rp.session : s.session,
    )
    parameter[4] = pss & 0xff
    const mask = s.mask || { on: false }
    const mAddr = toU8Array(mask.addr || '0000', 2)
    const mData = toU8Array(mask.data || '', 100)
    const mLen = parseInt(String(mask.len || '0'), 16) & 0xff
    report(results, `SetReadParameter(Q=${parameter[3] & 0x0f}, S=${parameter[4]})`,
      call('SetReadParameter', addr, parameter,
        mask.on ? mask.mem & 0xff : 0, mAddr, mask.on ? mLen : 0, mData, mask.on ? 1 : 0,
        (s.tid.adr || 0) & 0xff, (s.tid.len || 6) & 0xff, s.tid.read ? 1 : 0, pt))
    state.comAddr = addr[0]
  }

  // --- Filter & TID (dipakai kalau readParameter tidak dikirim)
  if (s.mask && s.mask.on && fns.SetMask) {
    const mask = s.mask
    report(results, `SetMask(bank ${mask.mem})`,
      call('SetMask', addr, mask.mem & 0xff, toU8Array(mask.addr || '0000', 2),
        parseInt(String(mask.len || '0'), 16) & 0xff, toU8Array(mask.data || '', 100), pt))
    state.comAddr = addr[0]
  }
  if (s.tid && s.tid.read && fns.SetTIDParameter) {
    report(results, `SetTIDParameter(adr ${s.tid.adr}, len ${s.tid.len})`,
      call('SetTIDParameter', addr, (s.tid.adr || 0) & 0xff, (s.tid.len || 6) & 0xff, pt))
    state.comAddr = addr[0]
  }

  // --- Interval inventori (pola SetInventoryInterval demo: nilai = x10ms)
  if (typeof s.intervalMs === 'number' && fns.SetInventoryInterval) {
    const pause = Math.round(s.intervalMs / 10) & 0xff
    report(results, `SetInventoryInterval(${s.intervalMs} ms)`, call('SetInventoryInterval', addr, pause, pt))
    state.comAddr = addr[0]
  }

  // --- Dwell time (FCCOnTime & S1Time)
  if (s.dwell && typeof s.dwell.fccOnTime === 'number' && fns.SetDwellTime) {
    report(results, `SetDwellTime(FCC ${s.dwell.fccOnTime}, S1 ${s.dwell.s1Time || 0})`,
      call('SetDwellTime', addr, 0, s.dwell.fccOnTime & 0xff, (s.dwell.s1Time || 0) & 0xff, pt))
    state.comAddr = addr[0]
  }

  // --- Retry times (demo: set |= 0x80 agar tersimpan)
  if (typeof s.retryTimes === 'number' && fns.RetryTimes) {
    const rt = [Math.max(0, Math.min(7, s.retryTimes)) | 0x80]
    report(results, `RetryTimes(${rt[0] & 0x7f})`, call('RetryTimes', addr, rt, pt))
    state.comAddr = addr[0]
  }

  // --- DRM (UI mengirim angka 0/1, konfigurasi lama memakai boolean)
  if (s.drm !== null && s.drm !== undefined && fns.SetDRM) {
    const drm = (typeof s.drm === 'boolean' ? (s.drm ? 1 : 0) : Number(s.drm)) & 0x01
    report(results, `SetDRM(${drm})`, call('SetDRM', addr, drm, pt))
    state.comAddr = addr[0]
  }

  if (s.easSensitivity !== null && s.easSensitivity !== undefined && fns.SetEASSensitivity) {
    report(results, `SetEASSensitivity(${s.easSensitivity})`,
      call('SetEASSensitivity', addr, s.easSensitivity & 0xff, pt))
    state.comAddr = addr[0]
  }

  if (s.triggerTime !== null && s.triggerTime !== undefined && fns.SetTriggerTime) {
    report(results, `SetTriggerTime(${s.triggerTime})`, call('SetTriggerTime', addr, s.triggerTime & 0xff, pt))
    state.comAddr = addr[0]
  }

  const failed = results.filter((r) => !r.ok && !r.skipped)
  const skipped = results.filter((r) => r.skipped)
  return {
    ok: failed.length === 0,
    failed: failed.length,
    applied: results.length - failed.length - skipped.length,
    skipped: skipped.length,
    message: failed.length
      ? `${failed.length} dari ${results.length} parameter ditolak reader`
      : `${results.length} parameter dikirim${skipped.length ? `, ${skipped.length} tidak didukung SDK ini` : ''}`,
    results,
  }
}

function updateSettings(incoming) {
  const s = state.settings
  if (!incoming) return state.connected ? applySettings() : { ok: true, applied: null }

  if (Array.isArray(incoming.antennas)) {
    // Saat renderer selesai connect ia langsung mengirim payload lengkap, dan
    // isinya masih pilihan antena LAMA (umumnya hanya ANT1). Dalam masa
    // tenggang ini pilihan hasil deteksi return loss yang dipakai, supaya
    // antena tersambung tidak tertimpa. Setelah masa tenggang habis, pilihan
    // user (centang/uncheck) tetap dihormati seperti biasa.
    const withinConnectWindow =
      state.connectedAt && Date.now() - state.connectedAt < 8000 && state.detectedAntennas && state.detectedAntennas.length > 0
    if (withinConnectWindow) {
      log('Pilihan antena dari UI diabaikan sesaat, memakai hasil deteksi port tersambung')
    } else {
      const next = new Array(MAX_ANTENNAS).fill(false)
      for (let i = 0; i < Math.min(MAX_ANTENNAS, incoming.antennas.length); i++) {
        next[i] = !!incoming.antennas[i]
      }
      s.antennas = next
    }
  }
  if (incoming.power !== undefined) s.power = normalizePowers(incoming.power, MAX_ANTENNAS)

  const scalar = ['session', 'qValue', 'target', 'scanTime', 'fastFlag', 'beep', 'powerOnce', 'checkAnt']
  for (const key of scalar) {
    if (incoming[key] !== undefined) s[key] = incoming[key]
  }
  const nullable = ['region', 'customRegion', 'readMode', 'workMode', 'readParameter', 'dwell',
    'intervalMs', 'retryTimes', 'drm', 'easSensitivity', 'triggerTime']
  for (const key of nullable) {
    if (key in incoming) s[key] = incoming[key]
  }
  if (incoming.mask !== undefined) s.mask = { ...s.mask, ...incoming.mask }
  if (incoming.tid !== undefined) s.tid = { ...s.tid, ...incoming.tid }
  // UI mengirim TID sebagai tiga field datar.
  if (incoming.tidRead !== undefined) s.tid.read = !!incoming.tidRead
  if (incoming.tidAdr !== undefined) s.tid.adr = (Number(incoming.tidAdr) || 0) & 0xff
  if (incoming.tidLen !== undefined) s.tid.len = (Number(incoming.tidLen) || 6) & 0xff

  if (!state.connected) return { ok: true, applied: null }
  return applySettings()
}

// --- Scan ----------------------------------------------------------------

function buildInventoryArgs() {
  const s = state.settings
  const mask = s.mask || { on: false }
  const maskMem = mask.on ? (Number(mask.mem) || 0) & 0xff : 0
  const maskAdr = mask.on ? toU8Array(mask.addr || '0000', 2) : new Uint8Array(2)
  const maskLen = mask.on ? parseInt(String(mask.len || '0'), 16) & 0xff : 0
  const maskData = mask.on ? toU8Array(mask.data || '', 100) : new Uint8Array(100)
  const maskFlag = mask.on ? 1 : 0

  // Session harus salah satu nilai yang sah. Nilai 253/254/255 membuat
  // reader yang cycle antena sendiri, jadi FastFlag harus 0 dan InAnt
  // diabaikan. Session 0..3 -> aplikasi yang loop per port, FastFlag 1.
  const session = resolveSession(s.session)
  s.session = session
  const multiplexed = sessionIsReaderMultiplexed(session)

  return {
    q: Math.max(0, Math.min(15, Number(s.qValue) || 0)) & 0xff,
    session,
    multiplexed,
    maskMem,
    maskAdr,
    maskLen,
    maskData,
    maskFlag,
    tidAdr: (s.tid.adr || 0) & 0xff,
    tidLen: (s.tid.len || 6) & 0xff,
    tidFlag: s.tid.read ? 1 : 0,
    target: (Number(s.target) || 0) & 0xff,
    fastFlag: multiplexed ? 0 : 1,
    scanTime: Math.max(1, Math.min(50, Math.round(Number(s.scanTime) || VENDOR_DEFAULTS.scanTime))) & 0xff,
  }
}

function parseTagFrame(headerIndex, antDefault, buffer) {
  // Format resmi reader: [ant][numTags] lalu per tag
  // [lenByte][EPC][rssi] + 7 byte phase bila bit 0x40 lenByte aktif.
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
      phaseEnd = (buffer[offset + 2] << 8) | (buffer[offset + 3])
      freqKhz = (buffer[offset + 4] << 16) | (buffer[offset + 5] << 8) | buffer[offset + 6]
      offset += 7
    }
    if (!epc || /^0+$/.test(epc) || epc.length < 12) continue
    tags.push({
      epc,
      // antDefault -1 = mode multiplexed, nomor port harus dari header
      // frame; 0 berarti tidak diketahui.
      antenna: hdrAnt > 0 ? hdrAnt : antDefault >= 0 ? antDefault + 1 : 0,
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

function parseTagFrameNoHeader(antDefault, buffer) {
  // Beberapa firmware mengirim tanpa header [ant][numTags].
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
      phaseEnd = (buffer[offset + 2] << 8) | (buffer[offset + 3])
      freqKhz = (buffer[offset + 4] << 16) | (buffer[offset + 5] << 8) | buffer[offset + 6]
      offset += 7
    }
    if (!epc || /^0+$/.test(epc) || epc.length < 12) continue
    tags.push({
      epc,
      antenna: antDefault >= 0 ? antDefault + 1 : 0,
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

function parseInventoryData(antDefault, buffer) {
  const withHeader = parseTagFrame(0, antDefault, buffer)
  if (withHeader.length > 0) return withHeader
  return parseTagFrameNoHeader(antDefault, buffer)
}

// Parser bingkai "EE00" dari GetRfidTagData (RWDev.workProcess).
function parseStreamBuffer(buffer) {
  state.lastData += bytesToHex(buffer)
  const tags = []
  while (state.lastData.length > 18) {
    const idx = state.lastData.indexOf('EE00')
    if (idx > 3) state.lastData = state.lastData.slice(idx - 4)
    else if (idx === -1) {
      state.lastData = state.lastData.slice(-6)
      break
    } else {
      state.lastData = state.lastData.slice(2)
      continue
    }
    const numLen = parseInt(state.lastData.slice(0, 2), 16) * 2 + 2
    if (state.lastData.length < numLen) break
    const frame = state.lastData.slice(0, numLen)
    state.lastData = state.lastData.slice(numLen)
    const frameBytes = hexStringToBytes(frame)
    if (!frameBytes.length) continue
    if (crc16(frameBytes) !== 0) continue

    const ant = parseInt(frame.slice(8, 10), 16)
    const length = parseInt(frame.slice(10, 12), 16)
    const hasPhase = (length & 0x40) > 0
    const epcLen = length & 0x3f
    const epcStr = frame.slice(12, 12 + epcLen * 2)
    if (!epcStr) continue
    const rssi = parseInt(frame.slice(12 + epcLen * 2, 14 + epcLen * 2), 16)
    let phaseBegin = 0
    let phaseEnd = 0
    let freqKhz = 0
    if (hasPhase) {
      const ph = frame.slice(frame.length - 18, frame.length - 4)
      phaseBegin = parseInt(ph.slice(0, 4), 16)
      phaseEnd = parseInt(ph.slice(4, 8), 16)
      freqKhz = parseInt(ph.slice(8, 14), 16)
    }
    if (epcStr.length < 12 || /^0+$/.test(epcStr)) continue
    tags.push({ epc: epcStr, antenna: ant, rssi, phaseBegin, phaseEnd, freqKhz, tid: '', mode: 'EPC' })
  }
  return tags
}

function startScan(target) {
  if (!state.connected || !lib) return { ok: false, message: 'Reader tidak terhubung' }
  if (state.scanning) return { ok: true, message: 'Scan sudah berjalan' }

  // Session 253/254/255 = reader yang meng-cycle semua port, jadi pilihan
  // port di UI diabaikan reader dan tidak boleh menghalangi scan.
  const multiplexed = sessionIsReaderMultiplexed(resolveSession(state.settings.session))
  const ants = enabledAntennas()
  if (!multiplexed && !ants.length) {
    return { ok: false, message: 'Belum ada antenna yang dicentang - centang minimal satu port dulu' }
  }

  const addr = [state.comAddr]
  call('StopRead', addr, state.portHandle)
  call('StopImmediately', addr, state.portHandle)
  state.comAddr = addr[0]
  state.lastData = ''
  state.antCursor = 0
  state.scanning = true

  if (typeof target === 'number') state.settings.target = target

  const epcBuf = new Uint8Array(52000)

  const scanTick = () => {
    if (!state.scanning) return
    try {
      const cfg = buildInventoryArgs()
      // Dua strategi sesuai demo vendor (Form1.cs:2726-2762):
      //  - Session 0..3: APLIKASI yang memutar port satu per satu dengan
      //    InAnt = port|0x80 dan FastFlag = 1.
      //  - Session 253/254/255: READER yang melakukan multiplexing, jadi
      //    Inventory_G2 cukup dipanggil SEKALI tanpa InAnt dan FastFlag 0.
      // Menggabungkan Session 255 dengan InAnt per port ditolak 0xEE.
      const isMux = cfg.multiplexed
      let m = 0
      if (!isMux) {
        const list = enabledAntennas()
        if (!list.length) {
          stopScan()
          return
        }
        m = list[state.antCursor % list.length]
        state.antCursor = (state.antCursor + 1) % list.length
      }
      const inAnt = isMux ? 0 : m | 0x80

      const ant = [0]
      const totalLen = [0]
      const cardNum = [0]
      const ret = call('Inventory_G2',
        addr, cfg.q, cfg.session, cfg.maskMem,
        cfg.maskAdr, cfg.maskLen, cfg.maskData, cfg.maskFlag,
        cfg.tidAdr, cfg.tidLen, cfg.tidFlag,
        cfg.target, inAnt, cfg.scanTime, cfg.fastFlag,
        epcBuf, ant, totalLen, cardNum, state.portHandle)
      state.comAddr = addr[0]

      if (ret === null) {
        stopScan()
        return
      }
      if (isAccepted(ret)) {
        if (cardNum[0] > 0 && totalLen[0] > 0) {
          const data = epcBuf.slice(0, totalLen[0])
          // Multiplexed: reader sudah menandai port asal di frame, jadi
          // parser memakai nilai header. Per-antena: pakai port yang diputar.
          const tags = parseInventoryData(isMux ? -1 : m, data)
          for (const t of tags) if (state.onTagCallback) state.onTagCallback(t)
        }
      } else if ((ret & 0xff) === 0xf8) {
        // 0xF8 = port antenna tidak tersambung / tidak aktif. Diamkan saja
        // supaya log tidak penuh (reader 4 port di RSJPD biasanya hanya
        // 1-2 port yang benar-benar terpasang kabel).
      } else if (!isBusy(ret)) {
        const where = isMux ? 'semua port' : `port ${m + 1}`
        log(`Inventory_G2 ${where} gagal: 0x${(ret & 0xff).toString(16).padStart(2, '0')} - ${returnDesc(ret)}`)
      }
    } catch (e) {
      log(`Scan error: ${e.message}`)
    }
    // Jeda singkat antar port: memberi kesempatan ke antrean perintah dari
    // renderer (baca/tulis tag, set parameter) supaya tidak tertunda,
    // sekaligus tidak membanjiri reader.
    if (state.scanning) state.scanTimer = setTimeout(scanTick, 20)
  }

  state.scanTimer = setTimeout(scanTick, 20)
  const s = state.settings
  const session = resolveSession(s.session)
  const portPower = normalizePowers(s.power, state.antennaNum)
  const shownPower = ants.map((i) => `${i + 1}:${portPower[i]}`).join(' ')
  log(
    sessionIsReaderMultiplexed(session)
      ? `Scan dimulai: Session ${session} (reader cycle semua port), Q=${s.qValue}, ` +
          `Target=${s.target}, Fast=0, ${s.scanTime}s`
      : `Scan dimulai: ${ants.length} port (${shownPower} dBm), Q=${s.qValue}, Session=${session}, ` +
          `Target=${s.target}, Fast=1, ${s.scanTime}s/port`,
  )
  return { ok: true, message: 'Scan dimulai', antennaNum: state.antennaNum }
}

function stopScan() {
  state.scanning = false
  state.streamMode = false
  if (state.scanTimer) {
    clearTimeout(state.scanTimer)
    state.scanTimer = null
  }
  if (state.connected && lib) {
    const addr = [state.comAddr]
    call('StopImmediately', addr, state.portHandle)
    call('StopRead', addr, state.portHandle)
    state.comAddr = addr[0]
  }
  return { ok: true, message: 'Scan dihentikan' }
}

// Mode stream memakai StartRead + GetRfidTagData. Reader UHF3180M
// (tipe 0x31/0x75) TIDAK mendukung jalur ini - StartRead mengembalikan
// 0x00 tapi GetRfidTagData selalu 0xFB "No Tag Operable" walau tag ada
// di depan antena. Inventory_G2 (mode poll) terbukti membaca tag.
// Jadi stream otomatis dialihkan ke mode poll.
async function startStreamScan(target) {
  if (!state.connected || !lib) return { ok: false, message: 'Reader tidak terhubung' }
  const addr = [state.comAddr]
  if (typeof target === 'number') state.settings.target = target
  const ret = call('StartRead', addr, state.settings.target & 0xff, state.portHandle)
  state.comAddr = addr[0]
  if (ret === null) return { ok: false, message: 'StartRead tidak tersedia di SDK ini' }
  if ((ret & 0xff) !== 0x00) {
    log(
      `StartRead ditolak: 0x${(ret & 0xff).toString(16).padStart(2, '0')} - ${returnDesc(ret)}. ` +
        `Beralih ke mode poll (Inventory_G2).`,
    )
    return startScan(target)
  }
  state.scanning = true
  state.lastData = ''

  const buf = new Uint8Array(4096)
  const lenRef = [0]
  let noDataPolls = 0
  const loop = () => {
    if (!state.scanning) return
    try {
      lenRef[0] = 0
      const r = call('GetRfidTagData', addr, buf, lenRef, state.portHandle)
      state.comAddr = addr[0]
      if (r !== null && (r & 0xff) === 0x00 && lenRef[0] > 0) {
        noDataPolls = 0
        const tags = parseStreamBuffer(buf.subarray(0, lenRef[0]))
        for (const t of tags) if (state.onTagCallback) state.onTagCallback(t)
      } else if (r !== null && (r & 0xff) === 0xfb) {
        // 0xFB = "No Tag Operable". StartRead tetap 0x00 pada firmware
        // ini padahal GetRfidTagData tidak pernah mengirim data. Kalau
        // ini terus berulang, jalur stream memang tidak didukung.
        noDataPolls++
        if (noDataPolls === 25) {
          log(
            'GetRfidTagData selalu 0xFB walau StartRead sukses - mode stream tidak ' +
              'didukung firmware ini. Beralih ke mode poll (Inventory_G2).',
          )
          state.scanning = false
          if (state.scanTimer) {
            clearTimeout(state.scanTimer)
            state.scanTimer = null
          }
          const res = startScan(target)
          if (!res.ok) log(`Beralih ke mode poll gagal: ${res.message}`)
          return
        }
      }
    } catch (e) {
      log(`Stream error: ${e.message}`)
    }
    if (state.scanning) state.scanTimer = setTimeout(loop, 40)
  }
  state.scanTimer = setTimeout(loop, 40)
  state.streamMode = true
  log('Scan dimulai (mode answer/real-time reader)')
  return { ok: true, message: 'Scan dimulai (mode stream)' }
}

function getStatus() {
  // Muat SDK saat status diambil supaya renderer bisa menampilkan path DLL
  // dan daftar fungsi yang tidak didukung tanpa harus connect dulu.
  loadLibrary()
  return {
    connected: state.connected,
    scanning: state.scanning,
    portHandle: state.portHandle,
    comAddr: state.comAddr,
    comPort: state.comPort,
    ip: state.ip,
    port: state.port,
    antennaNum: state.antennaNum,
    antennaNumDetected: state.antennaNumDetected,
    readerType: state.readerType,
    version: state.version,
    dllPath: state.dllPath,
    missingFunctions: Array.from(missingFns),
    settings: state.settings,
  }
}

function beep() {
  if (!state.connected || !lib) return { ok: false }
  const addr = [state.comAddr]
  call('BuzzerAndLEDControl', addr, 1, 1, 1, state.portHandle)
  state.comAddr = addr[0]
  return { ok: true }
}

// Nyalakan/matikan bunyi reader TANPA menghentikan scan yang sedang jalan.
// Dipakai ScannerPanel saat semua tag sudah ter-scan 2x: scan tetap berjalan
// (tombol tetap "Hentikan" dan reader tetap membaca tag baru), tetapi buzzer
// reader dimatikan supaya tidak berbunyi terus di tag yang sudah selesai.
function setBeep(enabled) {
  if (!state.connected || !lib) return { ok: false, message: 'Reader tidak terhubung' }
  const on = enabled ? 1 : 0
  let lastCode = null
  // Reader bisa sedang sibuk inventori; coba beberapa kali.
  for (let attempt = 0; attempt < 3; attempt++) {
    const addr = [state.comAddr]
    const ret = call('SetBeepNotification', addr, on, state.portHandle)
    state.comAddr = addr[0]
    if (ret === null) return { ok: false, message: 'SetBeepNotification tidak tersedia di SDK ini' }
    lastCode = ret & 0xff
    if (lastCode === 0x00) {
      state.settings.beep = !!enabled
      return { ok: true, beep: !!enabled }
    }
    if (!isBusy(lastCode)) break
  }
  log(`SetBeepNotification(${on}) ditolak reader: 0x${(lastCode ?? 0xff).toString(16).padStart(2, '0')} - ${returnDesc(lastCode ?? 0xff)}`)
  return { ok: false, message: returnDesc(lastCode ?? 0xff) }
}

// --- Diagnostik & operasi ------------------------------------------------

async function pauseScan(fn) {
  const wasScanning = state.scanning
  if (state.scanTimer) {
    clearTimeout(state.scanTimer)
    state.scanTimer = null
  }
  state.scanning = false
  if (state.connected) quiesce()
  try {
    return await fn()
  } finally {
    if (wasScanning && state.connected) {
      state.scanning = false
      const res = startScan(state.settings.target)
      if (!res.ok) log(`Scan tidak bisa dilanjutkan: ${res.message}`)
    }
  }
}

async function measureReturnLoss(freqMhz) {
  if (!state.connected || !lib) return { ok: false, message: 'Reader tidak terhubung' }
  const mhz = Math.max(100, Math.min(9999, Number(freqMhz) || 920.125))
  return pauseScan(() => {
    const addr = [state.comAddr]
    const hz = Math.round(mhz * 1000)
    const hex = hz.toString(16).padStart(8, '0')
    const tf = new Uint8Array(4)
    for (let i = 0; i < 4; i++) tf[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
    const results = []
    const total = antennaCount()
    for (let ant = 0; ant < total; ant++) {
      const rl = [0]
      const r = call('MeasureReturnLoss', addr, tf, ant, rl, state.portHandle)
      results.push({ ant: ant + 1, ret: r === null ? null : r & 0xff, loss: r === 0 ? rl[0] : null })
    }
    state.comAddr = addr[0]
    return { ok: true, results, freq: mhz, antennaNum: total }
  })
}

async function detectAntennas() {
  if (!state.connected || !lib) return { ok: false, message: 'Reader tidak terhubung' }

  // Jalur cepat dan non-destruktif: ukur return loss per port. Daya reader
  // tidak diubah sama sekali, jadi setting yang sudah rapi tetap utuh.
  const viaReturnLoss = detectConnectedAntennas()
  if (viaReturnLoss.length > 0) {
    return { ok: true, active: viaReturnLoss, method: 'return-loss', antennaNum: antennaCount() }
  }

  return pauseScan(() => {
    const probed = probeActiveAntennas()
    return {
      ok: true,
      active: probed.active,
      antennaNum: antennaCount(),
      powerLen: probed.powerLen,
      method: 'probe',
    }
  })
}

// Probe memakai Inventory_G2 per port untuk mencari port yang benar-benar
// tersambung. Metode ini mengubah daya sementara sehingga harus mengembalikan
// daya asli reader setelah selesai.
function probeActiveAntennas() {
  const addr = [state.comAddr]
  const s = state.settings
  const q = Math.max(0, Math.min(15, Number(s.qValue) || 6)) & 0xff
  // Probe satu port wajib Session 0..3 + FastFlag 1. Session 253/254/255
  // membuat reader mengabaikan InAnt dan memutar semua port sendiri,
  // sehingga hasil probe per-port tidak valid (Form1.cs:2739-2762).
  const st = Math.max(1, Math.min(50, Math.round(Number(s.scanTime) || 20))) & 0xff
  const powers = normalizePowers(s.power, antennaCount())
  // Tes port butuh daya minimal 1 dBm, jadi 0 (dimatikan) dinaikkan.
  const probePower = Math.max(1, Math.min(MAX_POWER_DBM, Math.max(...powers) || 27))
  const total = antennaCount()
  const epcBuf = new Uint8Array(52000)
  const active = []

    // Panjang SetAntennaPower harus yang diterima firmware. UHF3180M
    // hanya menerima len 1 atau len 4 (len 2/8/16 -> 0xFD, len 3/5/6 ->
    // 0xFF).当 total=4 kita kirim len 4; kalau tidak ada len yang cocok
    // kita fallback ke 1 supaya deteksi tetap jalan.
    const acceptedLens = []
    for (let n = 1; n <= MAX_ANTENNAS; n++) {
      const test = new Uint8Array(MAX_ANTENNAS)
      test.fill(probePower & 0x7f)
      const r = call('SetAntennaPower', addr, test, n, state.portHandle)
      state.comAddr = addr[0]
      if (r !== null && (r & 0xff) === 0x00) acceptedLens.push(n)
    }
    const powerLen = acceptedLens.includes(total)
      ? total
      : acceptedLens.includes(1)
        ? 1
        : total
    if (acceptedLens.length) {
      log(`Panjang daya yang diterima reader: ${acceptedLens.join(',')} (pakai ${powerLen})`)
    }

    for (let i = 0; i < total; i++) {
      const pa = new Uint8Array(MAX_ANTENNAS)
      pa[i] = (probePower & 0x7f) | 0x80
      call('SetAntennaPower', addr, pa, powerLen, state.portHandle)
      const ant = [0]
      const totalLen = [0]
      const cardNum = [0]
      const ret = call('Inventory_G2',
        addr, q, 0, 0,
        new Uint8Array(2), 0, new Uint8Array(100), 0,
        0, 6, 0,
        0, i | 0x80, st, 1,
        epcBuf, ant, totalLen, cardNum, state.portHandle)
      state.comAddr = addr[0]
      if (ret !== null && isAccepted(ret) && cardNum[0] > 0) {
        active.push(i)
        log(`Port ${i + 1}: membaca ${cardNum[0]} kartu`)
      } else {
        log(`Port ${i + 1}: tidak ada kartu (ret 0x${ret === null ? '--' : (ret & 0xff).toString(16).padStart(2, '0')})`)
      }
    }

    // Kembalikan daya asli per port dengan panjang yang diterima reader.
    const restore = new Uint8Array(MAX_ANTENNAS)
    for (let i = 0; i < MAX_ANTENNAS; i++) {
      restore[i] = (i < total && s.antennas[i] ? powers[i] : 0) | 0x80
    }
    call('SetAntennaPower', addr, restore, powerLen, state.portHandle)
    state.comAddr = addr[0]
    for (let i = 0; i < MAX_ANTENNAS; i++) s.antennas[i] = active.includes(i)
    log(`Deteksi probe: port tersambung ${active.map((p) => p + 1).join(', ') || '(tidak ada)'}`)
    return { active, powerLen }
}

function readAntennaPower() {
  if (!state.connected || !lib) return { ok: false, message: 'Reader tidak terhubung' }
  const addr = [state.comAddr]
  const powerDbm = new Uint8Array(MAX_ANTENNAS)
  const length = [0]
  const ret = call('GetAntennaPower', addr, powerDbm, length, state.portHandle)
  state.comAddr = addr[0]
  if (ret === null || (ret & 0xff) !== 0x00) {
    return { ok: false, message: `Gagal baca daya antena: 0x${ret === null ? '--' : (ret & 0xff).toString(16)} - ${ret === null ? 'fungsi tidak tersedia' : returnDesc(ret)}` }
  }
  const count = length[0] > 0 ? length[0] : state.antennaNum
  const values = []
  for (let i = 0; i < count; i++) values.push(powerDbm[i] & 0x7f)
  return { ok: true, power: values, length: count, antennaNum: state.antennaNum }
}

function getReaderInfo() {
  if (!state.connected || !lib) return { ok: false, message: 'Reader tidak terhubung' }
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
  const ret = call('GetReaderInformation',
    addr, version, readerType, trType, dmaxfre, dminfre, power,
    scanTime, ant, beepEn, outputRep, checkAnt, state.portHandle)
  state.comAddr = addr[0]
  if (ret === null || (ret & 0xff) !== 0x00) {
    return { ok: false, message: `Gagal baca info reader: 0x${ret === null ? '--' : (ret & 0xff).toString(16)}` }
  }

  state.readerType = readerType[0]
  let printable = ''
  for (let i = 0; i < version.length; i++) {
    if (version[i] === 0) break
    printable += String.fromCharCode(version[i])
  }
  state.version = printable.trim()
  const info = readerTypeInfo(state.readerType)
  if (info.antennaNum) {
    state.antennaNum = info.antennaNum
    state.antennaNumDetected = true
  }

  // Field power di GetReaderInformation tidak bermakna (nilai sentinel
  // 0x7F pada model ini) - ambil dari pembacaan daya per port.
  let realPower = 0
  const antRes = readAntennaPower()
  if (antRes.ok) for (const v of antRes.power) if (v > 0 && v < 0x20) realPower = Math.max(realPower, v)
  const settingPowers = normalizePowers(state.settings.power, state.antennaNum)
  const settingPower = Math.max(...settingPowers.filter((v) => v > 0)) || 0

  return {
    ok: true,
    version: state.version,
    versionHex: bytesToHex(version),
    readerType: state.readerType,
    readerTypeName: info.key,
    rdVersion: info.rdVersion,
    chipType: info.chipType,
    antennaNum: state.antennaNum,
    antennaNumDetected: state.antennaNumDetected,
    protocol: trType[0],
    dmaxfre: dmaxfre[0],
    dminfre: dminfre[0],
    power: realPower || settingPower,
    powerPerPort: antRes.ok ? antRes.power : settingPowers,
    scanTime: scanTime[0],
    antenna: ant[0],
    beep: beepEn[0] === 1,
    outputRep: outputRep[0],
    checkAnt: checkAnt[0],
  }
}

function getReaderIdentity() {
  if (!state.connected || !lib) return { ok: false, message: 'Reader tidak terhubung' }
  const out = { ok: true, serial: '', mac: '', rj45Mac: '', moduleVersion: '', temperature: null }

  // Buffer dibersihkan tiap panggilan supaya kalau reader tidak mengisi
  // byte sisanya, sisa string lama tidak ikut terbaca.
  const run = (fn, key) => {
    const addr = [state.comAddr]
    const buf = new Uint8Array(16)
    const ret = call(fn, addr, buf, state.portHandle)
    state.comAddr = addr[0]
    if (ret !== null && (ret & 0xff) === 0x00) out[key] = bytesToHex(buf)
  }
  run('GetSeriaNo', 'serial')
  run('GetMacAddr', 'mac')
  run('GetRJ45MacAddr', 'rj45Mac')
  run('GetModuleVersion', 'moduleVersion')

  if (fns.GetReaderTemperature) {
    const addr = [state.comAddr]
    const sign = [0]
    const temp = [0]
    const ret = call('GetReaderTemperature', addr, sign, temp, state.portHandle)
    state.comAddr = addr[0]
    if (ret !== null && (ret & 0xff) === 0x00) {
      const value = sign[0] === 1 ? temp[0] : -temp[0]
      out.temperature = value
    }
  }
  return out
}

function readRegion() {
  if (!state.connected || !lib) return { ok: false, message: 'Reader tidak terhubung' }
  const addr = [state.comAddr]
  const band = [0]
  const dmaxfre = [0]
  const dminfre = [0]
  const ret = call('ExtGetRegion', addr, band, dmaxfre, dminfre, state.portHandle)
  state.comAddr = addr[0]
  if (ret === null || (ret & 0xff) !== 0x00) {
    return { ok: false, message: `Gagal baca region: 0x${ret === null ? '--' : (ret & 0xff).toString(16)}` }
  }
  const b = band[0]
  const result = { ok: true, band: b, raw: { dmaxfre: dmaxfre[0], dminfre: dminfre[0] } }
  if (b < 16) {
    result.minIdx = dminfre[0] & 0x3f
    result.maxIdx = dmaxfre[0] & 0x3f
  } else {
    result.minIdx = dminfre[0]
    result.maxIdx = dmaxfre[0]
  }
  return result
}

function readReadParameter() {
  if (!state.connected || !lib || !fns.GetReadParameter) return { ok: false, message: 'Tidak tersedia' }
  const addr = [state.comAddr]
  const parameter = new Uint8Array(200)
  const ret = call('GetReadParameter', addr, parameter, state.portHandle)
  state.comAddr = addr[0]
  if (ret === null || (ret & 0xff) !== 0x00) {
    return { ok: false, message: `Gagal baca parameter: 0x${ret === null ? '--' : (ret & 0xff).toString(16)}` }
  }
  const maskLen = parameter[9]
  const maskBytes = Math.min(32, Math.ceil(maskLen / 8))
  return {
    ok: true,
    readMode: parameter[0] & 0x7f,
    tagType: parameter[1],
    repCondition: parameter[2],
    filterTime: parameter[3],
    q: parameter[4] & 0x0f,
    qFixed: (parameter[4] & 0x40) !== 0,
    session: parameter[5],
    maskMem: parameter[6],
    maskAddr: bytesToHex(parameter.subarray(7, 9)),
    maskLen,
    maskData: bytesToHex(parameter.subarray(10, 10 + maskBytes)),
    tidAdr: parameter[42],
    tidLen: parameter[43],
  }
}

function readQs() {
  if (!state.connected || !lib || !fns.GetQS) return { ok: false, message: 'Tidak tersedia' }
  const addr = [state.comAddr]
  const q = [0]
  const session = [0]
  const ret = call('GetQS', addr, q, session, state.portHandle)
  state.comAddr = addr[0]
  if (ret === null || (ret & 0xff) !== 0x00) {
    return { ok: false, message: `Gagal baca Q/Session: 0x${ret === null ? '--' : (ret & 0xff).toString(16)}` }
  }
  return { ok: true, q: q[0], session: session[0] }
}

function readSimple(name, outKey) {
  if (!state.connected || !lib || !fns[name]) return { ok: false, message: 'Tidak tersedia' }
  const addr = [state.comAddr]
  const v = [0]
  const ret = call(name, addr, v, state.portHandle)
  state.comAddr = addr[0]
  if (ret === null || (ret & 0xff) !== 0x00) {
    return { ok: false, message: `Gagal baca ${outKey}: 0x${ret === null ? '--' : (ret & 0xff).toString(16)}` }
  }
  return { ok: true, [outKey]: v[0] }
}

function readDrm() {
  return readSimple('GetDRM', 'drm')
}

function readDwellTime() {
  if (!state.connected || !lib || !fns.GetDwellTime) return { ok: false, message: 'Tidak tersedia' }
  const addr = [state.comAddr]
  const fcc = [0]
  const s1 = [0]
  const ret = call('GetDwellTime', addr, fcc, s1, state.portHandle)
  state.comAddr = addr[0]
  if (ret === null || (ret & 0xff) !== 0x00) {
    return { ok: false, message: `Gagal baca dwell time: 0x${ret === null ? '--' : (ret & 0xff).toString(16)}` }
  }
  return { ok: true, fccOnTime: fcc[0], s1Time: s1[0] }
}

function saveToFlash() {
  if (!state.connected || !lib) return { ok: false, message: 'Reader tidak terhubung' }
  const addr = [state.comAddr]
  const ret = call('SetFlashRom', addr, state.portHandle)
  state.comAddr = addr[0]
  if (ret === null || (ret & 0xff) !== 0x00) {
    return { ok: false, message: `Simpan ke flash gagal: 0x${ret === null ? '--' : (ret & 0xff).toString(16)} - ${ret === null ? 'fungsi tidak tersedia' : returnDesc(ret)}` }
  }
  return { ok: true, message: 'Pengaturan tersimpan ke flash reader' }
}

// --- Operasi tag ---------------------------------------------------------

// Reader kadang membalas "sibuk" (0x33/0x34) kalau perintah sebelumnya
// belum selesai. Coba ulang beberapa kali dengan jeda singkat, persis
// seperti loop 10x di demo vendor. Error lain tidak diulang karena
// mengulang tidak akan mengubah hasil.
function retryCall(fn, tries = 10) {
  let last = null
  for (let i = 0; i < tries; i++) {
    last = fn()
    if (last === null) return null
    const code = last & 0xff
    if (code === 0x00) return last
    if (!isBusy(code)) return last
    if (i < tries - 1) sleepMsSync(30)
  }
  return last
}

// Pemuatan sinkron singkat (dipakai di dalam retryCall yang tidak async).
function sleepMsSync(ms) {
  const sab = new SharedArrayBuffer(4)
  Atomics.wait(new Int32Array(sab), 0, 0, ms)
}

function requireConnection() {
  if (!state.connected || !lib) return 'Reader tidak terhubung'
  return null
}

function readTag(opts) {
  const err = requireConnection()
  if (err) return { ok: false, message: err }
  opts = opts || {}
  const addr = [state.comAddr]
  const { epc, eNum } = tagEpc(opts)
  const mem = (Number(opts.mem) || 0) & 0xff
  const wordPtr = parseInt(String(opts.wordPtr || '0'), 16) & 0xff
  const num = Math.min(255, Math.max(1, Number(opts.num) || 1)) & 0xff
  const pwd = passwordBytes(opts.password)
  const m = makeMaskParams()
  const data = new Uint8Array(320)
  const errorcode = [0]

  const ret = retryCall(() => call('ReadData_G2',
    addr, epc, eNum, mem, wordPtr, num, pwd,
    m.maskMem, m.maskAdr, m.maskLen, m.maskData, data, errorcode, state.portHandle))
  state.comAddr = addr[0]
  if (ret === null || (ret & 0xff) !== 0x00) {
    const code = ret === null ? '--' : (ret & 0xff).toString(16).padStart(2, '0')
    const extra = (ret !== null && (ret & 0xff) === 0xfc) ? ` (${tagErrorDesc(errorcode[0])})` : ''
    return { ok: false, message: `Baca gagal: 0x${code} ${returnDesc(ret ?? 0xff)}${extra}` }
  }
  return { ok: true, data: bytesToHex(data.slice(0, num * 2)), len: num * 2 }
}

function writeTag(opts) {
  const err = requireConnection()
  if (err) return { ok: false, message: err }
  opts = opts || {}
  const addr = [state.comAddr]
  const { epc, eNum } = tagEpc(opts)
  const wdt = toU8Array(opts.data || '')
  if (!wdt.length || wdt.length % 2 !== 0) return { ok: false, message: 'Data harus kelipatan 2 byte (1 word)' }
  const wNum = (wdt.length / 2) & 0xff
  const mem = (Number(opts.mem) || 0) & 0xff
  const wordPtr = parseInt(String(opts.wordPtr || '0'), 16) & 0xff
  const pwd = passwordBytes(opts.password)
  const m = makeMaskParams()
  const errorcode = [0]

  const ret = retryCall(() => call('WriteData_G2',
    addr, epc, wNum, eNum, mem, wordPtr, wdt, pwd,
    m.maskMem, m.maskAdr, m.maskLen, m.maskData, errorcode, state.portHandle))
  state.comAddr = addr[0]
  if (ret === null || (ret & 0xff) !== 0x00) {
    const code = ret === null ? '--' : (ret & 0xff).toString(16).padStart(2, '0')
    const extra = (ret !== null && (ret & 0xff) === 0xfc) ? ` (${tagErrorDesc(errorcode[0])})` : ''
    return { ok: false, message: `Tulis gagal: 0x${code} ${returnDesc(ret ?? 0xff)}${extra}` }
  }
  return { ok: true, words: wNum }
}

function writeEpc(opts) {
  const err = requireConnection()
  if (err) return { ok: false, message: err }
  opts = opts || {}
  const addr = [state.comAddr]
  const pwd = passwordBytes(opts.password)
  const epcHex = String(opts.epc || '').replace(/[^0-9a-fA-F]/g, '')
  if (epcHex.length < 8 || epcHex.length % 4 !== 0) {
    return { ok: false, message: 'EPC baru harus hex dengan panjang kelipatan 4 karakter' }
  }
  const epc = toU8Array(epcHex)
  const eNum = epcWords(epcHex)
  const errorcode = [0]
  const ret = retryCall(() => call('WriteEPC_G2', addr, pwd, epc, eNum, errorcode, state.portHandle))
  state.comAddr = addr[0]
  if (ret === null || (ret & 0xff) !== 0x00) {
    const code = ret === null ? '--' : (ret & 0xff).toString(16).padStart(2, '0')
    const extra = (ret !== null && (ret & 0xff) === 0xfc) ? ` (${tagErrorDesc(errorcode[0])})` : ''
    return { ok: false, message: `Tulis EPC gagal: 0x${code} ${returnDesc(ret ?? 0xff)}${extra}` }
  }
  return { ok: true, message: `EPC ditulis (${eNum} word)` }
}

function killTag(opts) {
  const err = requireConnection()
  if (err) return { ok: false, message: err }
  opts = opts || {}
  const addr = [state.comAddr]
  const { epc, eNum } = tagEpc(opts)
  const pwd = passwordBytes(opts.password)
  const m = makeMaskParams()
  const errorcode = [0]
  const ret = retryCall(() => call('KillTag_G2',
    addr, epc, eNum, pwd, m.maskMem, m.maskAdr, m.maskLen, m.maskData, errorcode, state.portHandle))
  state.comAddr = addr[0]
  if (ret === null || (ret & 0xff) !== 0x00) {
    const code = ret === null ? '--' : (ret & 0xff).toString(16).padStart(2, '0')
    const extra = (ret !== null && (ret & 0xff) === 0xfc) ? ` (${tagErrorDesc(errorcode[0])})` : ''
    return { ok: false, message: `Kill gagal: 0x${code} ${returnDesc(ret ?? 0xff)}${extra}` }
  }
  return { ok: true, message: 'Tag dikill' }
}

function lockTag(opts) {
  const err = requireConnection()
  if (err) return { ok: false, message: err }
  opts = opts || {}
  const addr = [state.comAddr]
  const { epc, eNum } = tagEpc(opts)
  const select = (Number(opts.select) || 0) & 0xff // 0 Kill,1 Access,2 EPC,3 TID,4 USER
  const setprotect = (Number(opts.setprotect) || 0) & 0xff // 0 none,2 lock,1 unlock,3 lock forever
  const pwd = passwordBytes(opts.password)
  if (pwd.every((b) => b === 0)) return { ok: false, message: 'Access password wajib diisi untuk operasi lock' }
  const m = makeMaskParams()
  const errorcode = [0]
  const ret = retryCall(() => call('Lock_G2',
    addr, epc, eNum, select, setprotect, pwd,
    m.maskMem, m.maskAdr, m.maskLen, m.maskData, errorcode, state.portHandle))
  state.comAddr = addr[0]
  if (ret === null || (ret & 0xff) !== 0x00) {
    const code = ret === null ? '--' : (ret & 0xff).toString(16).padStart(2, '0')
    const extra = (ret !== null && (ret & 0xff) === 0xfc) ? ` (${tagErrorDesc(errorcode[0])})` : ''
    return { ok: false, message: `Lock gagal: 0x${code} ${returnDesc(ret ?? 0xff)}${extra}` }
  }
  return { ok: true, message: 'Lock diterapkan' }
}

module.exports = {
  // koneksi
  connect,
  disconnect,
  getStatus,
  // inventori
  startScan,
  stopScan,
  startStreamScan,
  updateSettings,
  applySettings,
  beep,
  setBeep,
  // diagnostik
  getReaderInfo,
  getReaderIdentity,
  readAntennaPower,
  measureReturnLoss,
  detectAntennas,
  readRegion,
  readReadParameter,
  readQs,
  readDrm,
  readDwellTime,
  saveToFlash,
  // operasi tag
  readTag,
  writeTag,
  writeEpc,
  killTag,
  lockTag,
  // util
  setLogCallback: (fn) => {
    state.onLogCallback = fn
  },
  setTagCallback: (fn) => {
    state.onTagCallback = fn
  },
  loadLibrary,
  returnDesc,
  tagErrorDesc,
  isBusy,
  epcWords,
  crc16,
  parseStreamBuffer,
  parseInventoryData,
  normalizePowers,
  normalizeTypeKey,
  readerTypeInfo,
  sleepMs,
  readerTypes: READER_TYPES,
  VENDOR_DEFAULTS,
  MAX_POWER_DBM,
  MAX_ANTENNAS,
}
