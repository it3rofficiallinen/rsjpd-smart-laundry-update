// RFID Bridge - facade untuk main process.
//
// Semua panggilan reader diteruskan ke rfid-worker.js (worker_threads)
// yang memiliki rfid-core.js. Tujuannya: Inventory_G2 dan perintah lain
// yang blocking tidak pernah dijalankan di main process, sehingga UI
// Electron tetap responsif saat reader menyala.
//
// API di file ini sengaja tidak berubah dari versi sebelumnya supaya
// main.js dan renderer tidak perlu diubah strukturalnya.
'use strict'

const path = require('path')
const { Worker } = require('worker_threads')

const WORKER_FILE = path.join(__dirname, 'rfid-worker.js')
const WORKER_BOOT_TIMEOUT_MS = 10000

let worker = null
let workerReady = false
let workerError = null
let nextId = 1
const pending = new Map()

let onTagCallback = null
let onLogCallback = null

function fail(message) {
  return { ok: false, message }
}

function spawnWorker() {
  if (worker) return worker
  workerReady = false
  workerError = null

  const w = new Worker(WORKER_FILE)
  worker = w

  w.on('message', (msg) => {
    if (!msg) return
    if (msg.type === 'ready') {
      workerReady = true
      return
    }
    if (msg.type === 'tag') {
      if (onTagCallback) onTagCallback(msg.payload)
      return
    }
    if (msg.type === 'log') {
      if (onLogCallback) onLogCallback(msg.payload)
      return
    }
    if (msg.type === 'result' && msg.id && pending.has(msg.id)) {
      const entry = pending.get(msg.id)
      pending.delete(msg.id)
      clearTimeout(entry.timer)
      entry.resolve(msg.payload)
    }
  })

  w.on('error', (e) => {
    workerError = e && e.message ? e.message : String(e)
    workerReady = false
    rejectAll(`Worker reader gagal: ${workerError}`)
    if (onLogCallback) onLogCallback(`Worker reader berhenti: ${workerError}`)
  })

  w.on('exit', (code) => {
    workerReady = false
    worker = null
    rejectAll(`Worker reader berhenti (kode ${code})`)
  })

  return w
}

function rejectAll(reason) {
  for (const [, entry] of pending) {
    clearTimeout(entry.timer)
    entry.resolve({ ok: false, message: reason })
  }
  pending.clear()
}

function send(name, args, timeoutMs = 30000) {
  if (!worker || workerError) return Promise.resolve(fail(workerError || 'Worker reader tidak berjalan'))
  const id = nextId++
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (!pending.has(id)) return
      pending.delete(id)
      resolve(fail(`Perintah "${name}" melewati batas waktu (${Math.round(timeoutMs / 1000)} dtk). Reader mungkin sedang sibuk.`))
    }, timeoutMs)
    pending.set(id, { resolve, timer })
    try {
      worker.postMessage({ id, type: 'command', payload: { name, args } })
    } catch (e) {
      clearTimeout(timer)
      pending.delete(id)
      resolve(fail(`Gagal mengirim perintah "${name}": ${e.message}`))
    }
  })
}

function ensureWorker() {
  if (!worker) spawnWorker()
  return !!worker
}

function whenReady() {
  if (!ensureWorker()) return Promise.resolve(false)
  if (workerReady) return Promise.resolve(true)
  return new Promise((resolve) => {
    const started = Date.now()
    const poll = setInterval(() => {
      if (workerReady) {
        clearInterval(poll)
        resolve(true)
      } else if (!worker || Date.now() - started > WORKER_BOOT_TIMEOUT_MS) {
        clearInterval(poll)
        resolve(!!workerReady)
      }
    }, 50)
  })
}

async function call(name, args, timeoutMs) {
  const ready = await whenReady()
  if (!ready) return fail(workerError || 'Worker reader tidak siap - gagal memuat SDK?')
  return send(name, args, timeoutMs)
}

// Scan dan tes antena memerlukan tempo lama; beri kuota waktu lebih besar.
const LONG = 90000

module.exports = {
  connect: (opts) => call('connect', opts, 20000),
  disconnect: () => call('disconnect', undefined, 15000),
  // getStatus() mengembalikan objek status (bukan { ok }), jadi jangan
  // pakai pemeriksa `ok` di sini atau state asli akan dibuang.
  getStatus: async () => {
    const res = await call('getStatus', undefined, 10000)
    if (res && typeof res === 'object' && !res.message) return res
    return { connected: false, scanning: false, ...(res || {}) }
  },
  startScan: (target) => call('startScan', target, 20000),
  stopScan: () => call('stopScan', undefined, 15000),
  startStreamScan: (target) => call('startStreamScan', target, 20000),
  updateSettings: (settings) => call('updateSettings', settings, 30000),
  applySettings: () => call('applySettings', undefined, 30000),
  beep: () => call('beep', undefined, 8000),
  setBeep: (enabled) => call('setBeep', enabled, 8000),
  getReaderInfo: () => call('getReaderInfo', undefined, 20000),
  getReaderIdentity: () => call('getReaderIdentity', undefined, 20000),
  readAntennaPower: () => call('readAntennaPower', undefined, 20000),
  measureReturnLoss: (freqMhz) => call('measureReturnLoss', freqMhz, LONG),
  detectAntennas: () => call('detectAntennas', undefined, LONG),
  readRegion: () => call('readRegion', undefined, 20000),
  readReadParameter: () => call('readReadParameter', undefined, 20000),
  readQs: () => call('readQs', undefined, 20000),
  readDrm: () => call('readDrm', undefined, 20000),
  readDwellTime: () => call('readDwellTime', undefined, 20000),
  saveToFlash: () => call('saveToFlash', undefined, 20000),
  readTag: (opts) => call('readTag', opts, 60000),
  writeTag: (opts) => call('writeTag', opts, 60000),
  writeEpc: (opts) => call('writeEpc', opts, 60000),
  killTag: (opts) => call('killTag', opts, 60000),
  lockTag: (opts) => call('lockTag', opts, 60000),

  setLogCallback(fn) {
    onLogCallback = fn
    ensureWorker()
  },
  setTagCallback(fn) {
    onTagCallback = fn
    ensureWorker()
  },
  // Dipakai main process saat aplikasi ditutup.
  shutdown() {
    rejectAll('Aplikasi ditutup')
    if (!worker) return
    const w = worker
    worker = null
    workerReady = false
    try {
      w.terminate()
    } catch {}
  },
}