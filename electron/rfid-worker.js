// RFID Worker - menjalankan rfid-core.js di thread terpisah.
//
// Semua fungsi DLL UHFEx10 adalah blocking (Synchronous FFI). Kalau
// dipanggil dari main process, seluruh IPC Electron ikut macet dan UI
// terasa "hang" setiap kali reader menyala. Worker ini jadi pemilik
// tunggal handle reader; main process hanya mengirim perintah lewat
// message dan menerima event tag/log.
'use strict'

const { parentPort } = require('worker_threads')
const core = require('./rfid-core')

core.setLogCallback((msg) => {
  parentPort.postMessage({ type: 'log', payload: msg })
})

core.setTagCallback((tag) => {
  parentPort.postMessage({ type: 'tag', payload: tag })
})

// Hanya nama fungsi yang diekspor rfid-core yang boleh dipanggil dari luar.
parentPort.on('message', async (msg) => {
  const { id, type, payload } = msg || {}
  if (!id) return

  if (type === 'command') {
    const fn = payload && core[payload.name]
    if (typeof fn !== 'function') {
      parentPort.postMessage({
        id,
        type: 'result',
        payload: { ok: false, message: `Perintah tidak dikenal: ${payload && payload.name}` },
      })
      return
    }
    try {
      const result = await fn(payload.args)
      parentPort.postMessage({ id, type: 'result', payload: result })
    } catch (e) {
      parentPort.postMessage({
        id,
        type: 'result',
        payload: { ok: false, message: `Error: ${e && e.message ? e.message : e}` },
      })
    }
    return
  }

  parentPort.postMessage({
    id,
    type: 'result',
    payload: { ok: false, message: `Tipe pesan tidak dikenal: ${type}` },
  })
})

parentPort.postMessage({ type: 'ready' })