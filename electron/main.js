const { app, BrowserWindow, ipcMain, dialog } = require('electron')
const path = require('path')
const fs = require('fs')
const rfid = require('./rfid-bridge')

const IPC = {
  READER_STATUS: 'reader:status',
  READER_CONNECT: 'reader:connect',
  READER_DISCONNECT: 'reader:disconnect',
  READER_START_SCAN: 'reader:start-scan',
  READER_START_STREAM_SCAN: 'reader:start-stream-scan',
  READER_STOP_SCAN: 'reader:stop-scan',
  READER_SETTINGS: 'reader:settings',
  READER_APPLY_SETTINGS: 'reader:apply-settings',
  READER_LOG: 'reader:log',
  READER_TAG: 'reader:tag',
  READER_CONNECTION: 'reader:connection',
  READER_BEEP: 'reader:beep',
  READER_SET_BEEP: 'reader:set-beep',
  READER_DETECT_ANTENNAS: 'reader:detect-antennas',
  READER_ANTENNA_POWER: 'reader:antenna-power',
  READER_RETURN_LOSS: 'reader:return-loss',
  READER_INFO: 'reader:info',
  READER_IDENTITY: 'reader:identity',
  READER_REGION: 'reader:region',
  READER_READ_PARAMETER: 'reader:read-parameter',
  READER_QS: 'reader:qs',
  READER_DRM: 'reader:drm',
  READER_DWELL: 'reader:dwell',
  READER_READ_TAG: 'reader:read-tag',
  READER_WRITE_TAG: 'reader:write-tag',
  READER_WRITE_EPC: 'reader:write-epc',
  READER_KILL_TAG: 'reader:kill-tag',
  READER_LOCK_TAG: 'reader:lock-tag',
  READER_SAVE_FLASH: 'reader:save-flash',
  FILE_SAVE: 'file:save',
  AI_GET_CONFIG: 'ai:get-config',
  AI_SET_CONFIG: 'ai:set-config',
  AI_ASK: 'ai:ask',
}

const AI_MODEL = 'gemini-2.5-flash'

let mainWindow = null
const isDev = !app.isPackaged

function send(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload)
  }
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    icon: path.join(__dirname, '..', 'resources', 'icon.ico'),
    backgroundColor: '#f7f9fc',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  if (isDev) {
    try {
      await mainWindow.loadURL('http://localhost:5173')
    } catch (e) {
      await mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
    }
  } else {
    await mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  }

  rfid.setLogCallback((msg) => send(IPC.READER_LOG, msg))
  rfid.setTagCallback((tag) => send(IPC.READER_TAG, tag))

  // Konek reader otomatis begitu window siap, pakai IP/port terakhir yang
  // berhasil dipakai supaya tidak perlu klik "Hubungkan" tiap aplikasi dibuka.
  mainWindow.webContents.once('did-finish-load', () => {
    setTimeout(autoConnectReader, 800)
  })
}

// IP/port terakhir yang berhasil, disimpan di userData Electron.
function readerPrefsPath() {
  try {
    return path.join(app.getPath('userData'), 'reader-prefs.json')
  } catch {
    return null
  }
}

function loadReaderPrefs() {
  const file = readerPrefsPath()
  if (!file) return { ip: '192.168.1.190', port: 6000 }
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
    return {
      ip: raw.ip || '192.168.1.190',
      port: Number(raw.port) || 6000,
    }
  } catch {
    return { ip: '192.168.1.190', port: 6000 }
  }
}

function saveReaderPrefs(prefs) {
  const file = readerPrefsPath()
  if (!file) return
  try {
    fs.writeFileSync(file, JSON.stringify(prefs, null, 2))
  } catch (e) {
    console.error('Gagal menyimpan prefs reader:', e.message)
  }
}

async function autoConnectReader() {
  const prefs = loadReaderPrefs()
  send(IPC.READER_CONNECTION, { connected: false, busy: true })
  const result = await rfid.connect({ ip: prefs.ip, port: prefs.port, useCom: false })
  send(IPC.READER_CONNECTION, {
    connected: !!result.ok,
    message: result.message,
    busy: false,
  })
  if (result.ok) {
    saveReaderPrefs(prefs)
    console.log('Auto-connect reader berhasil:', prefs.ip + ':' + prefs.port)
  } else {
    console.log('Auto-connect reader gagal:', result.message)
  }
  return result
}

app.whenReady().then(() => {
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  rfid.shutdown()
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  rfid.shutdown()
})

// --- IPC ---
ipcMain.handle(IPC.READER_STATUS, () => rfid.getStatus())

ipcMain.handle(IPC.READER_CONNECT, (_e, opts) => {
  send(IPC.READER_CONNECTION, { connected: false, busy: true })
  return rfid.connect(opts).then((result) => {
    send(IPC.READER_CONNECTION, { connected: result.ok, message: result.message, busy: false })
    if (result.ok && opts && opts.ip && !opts.useCom) {
      saveReaderPrefs({ ip: opts.ip, port: Number(opts.port) || 6000 })
    }
    return result
  })
})

ipcMain.handle(IPC.READER_DISCONNECT, () => {
  return rfid.disconnect().then((result) => {
    send(IPC.READER_CONNECTION, { connected: false, message: result.message, busy: false })
    return result
  })
})

ipcMain.handle(IPC.READER_START_SCAN, (_e, target) =>
  rfid.startScan(target).then((result) => {
    send(IPC.READER_CONNECTION, { scanning: result.ok, message: result.message })
    return result
  }),
)

ipcMain.handle(IPC.READER_START_STREAM_SCAN, (_e, target) =>
  rfid.startStreamScan(target).then((result) => {
    send(IPC.READER_CONNECTION, { scanning: result.ok, message: result.message })
    return result
  }),
)

ipcMain.handle(IPC.READER_STOP_SCAN, () =>
  rfid.stopScan().then((result) => {
    send(IPC.READER_CONNECTION, { scanning: false, message: result.message })
    return result
  }),
)

ipcMain.handle(IPC.READER_SETTINGS, (_e, settings) => rfid.updateSettings(settings))

ipcMain.handle(IPC.READER_APPLY_SETTINGS, () => rfid.applySettings())

ipcMain.handle(IPC.READER_BEEP, () => {
  rfid.beep()
  return { ok: true }
})

ipcMain.handle(IPC.READER_SET_BEEP, (_e, enabled) => rfid.setBeep(!!enabled))

ipcMain.handle(IPC.READER_DETECT_ANTENNAS, () => rfid.detectAntennas())
ipcMain.handle(IPC.READER_ANTENNA_POWER, () => rfid.readAntennaPower())
ipcMain.handle(IPC.READER_RETURN_LOSS, (_e, freqMhz) => rfid.measureReturnLoss(freqMhz))
ipcMain.handle(IPC.READER_INFO, () => rfid.getReaderInfo())
ipcMain.handle(IPC.READER_IDENTITY, () => rfid.getReaderIdentity())
ipcMain.handle(IPC.READER_REGION, () => rfid.readRegion())
ipcMain.handle(IPC.READER_READ_PARAMETER, () => rfid.readReadParameter())
ipcMain.handle(IPC.READER_QS, () => rfid.readQs())
ipcMain.handle(IPC.READER_DRM, () => rfid.readDrm())
ipcMain.handle(IPC.READER_DWELL, () => rfid.readDwellTime())

ipcMain.handle(IPC.READER_READ_TAG, (_e, opts) => rfid.readTag(opts || {}))
ipcMain.handle(IPC.READER_WRITE_TAG, (_e, opts) => rfid.writeTag(opts || {}))
ipcMain.handle(IPC.READER_WRITE_EPC, (_e, opts) => rfid.writeEpc(opts || {}))
ipcMain.handle(IPC.READER_KILL_TAG, (_e, opts) => rfid.killTag(opts || {}))
ipcMain.handle(IPC.READER_LOCK_TAG, (_e, opts) => rfid.lockTag(opts || {}))
ipcMain.handle(IPC.READER_SAVE_FLASH, () => rfid.saveToFlash())

ipcMain.handle(IPC.FILE_SAVE, async (_e, payload) => {
  const { defaultPath = 'download.xlsx', data } = payload || {}
  if (!data) return { ok: false, message: 'Tidak ada data untuk disimpan.' }
  try {
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: 'Simpan Laporan',
      defaultPath: path.join(app.getPath('documents'), defaultPath),
      filters: [{ name: 'Excel', extensions: ['xlsx'] }],
    })
    if (canceled || !filePath) return { ok: false, canceled: true }
    const buf = data instanceof Uint8Array ? Buffer.from(data.buffer, data.byteOffset, data.byteLength) : Buffer.from(data)
    fs.writeFileSync(filePath, buf)
    return { ok: true, path: filePath }
  } catch (e) {
    return { ok: false, message: e?.message || 'Gagal menyimpan file.' }
  }
})

// --- AI (Google Gemini) helper ---
function aiConfigPath() {
  return path.join(app.getPath('userData'), 'ai-config.json')
}

function readAiConfig() {
  try {
    return JSON.parse(fs.readFileSync(aiConfigPath(), 'utf8'))
  } catch {
    return {}
  }
}

function writeAiConfig(cfg) {
  fs.writeFileSync(aiConfigPath(), JSON.stringify(cfg, null, 2))
}

const AI_SYSTEM_PROMPT = `Anda adalah asisten teknis untuk aplikasi desktop "Smart Laundry RSJPD Harapan Kita" (Electron + React + backend PHP). Anda membantu staf/teknisi memahami aktivitas dan error yang tercatat di aplikasi, khususnya yang berkaitan dengan reader RFID UHFEx10 (ChenFeng, SDK C via DLL, protokol TCP IP 192.168.0.250:27011).

Cara merespons:
1. Jelaskan penyebab error secara singkat dan mudah dipahami (Bahasa Indonesia).
2. Berikan langkah perbaikan yang konkret, berurutan, dan aman (cek kabel/IP reader, restart app, cek pengaturan antena/power, cek backend, dst).
3. Jika log tidak cukup, katakan itu dan sebutkan log/evidence apa yang perlu dicek.
4. Jangan mengarang fakta; kalau tidak yakin, tanyakan.
Gunakan Bahasa Indonesia. Jawaban ringkas: maksimal ~150 kata untuk analisa singkat, gunakan poin-poin.`

ipcMain.handle(IPC.AI_GET_CONFIG, () => {
  const cfg = readAiConfig()
  return { apiKey: cfg.apiKey || '', model: cfg.model || AI_MODEL }
})

ipcMain.handle(IPC.AI_SET_CONFIG, (_e, cfg) => {
  const { apiKey, model } = cfg || {}
  writeAiConfig({
    apiKey: String(apiKey || '').trim(),
    model: String(model || AI_MODEL).trim(),
  })
  return { ok: true }
})

ipcMain.handle(IPC.AI_ASK, async (_e, payload) => {
  const cfg = readAiConfig()
  const apiKey = (cfg.apiKey || '').trim()
  if (!apiKey) return { ok: false, error: 'API key Gemini belum diatur. Buka Pengaturan AI di halaman Aktivitas & AI.' }
  const model = String(cfg.model || AI_MODEL).trim()
  const prompt = String((payload && payload.prompt) || '').trim()
  if (!prompt) return { ok: false, error: 'Pertanyaan kosong.' }

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: AI_SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: prompt.slice(0, 20000) }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 2000 },
      }),
    })
    const data = await res.json().catch(() => null)
    if (!res.ok) {
      const msg =
        (data && data.error && (data.error.message || data.error.status)) || `HTTP ${res.status}`
      return { ok: false, error: `Gemini: ${msg}` }
    }
    const parts = data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts
    const text = Array.isArray(parts) ? parts.map((p) => p.text || '').join('').trim() : ''
    if (!text) return { ok: false, error: 'Gemini tidak memberikan jawaban. Coba lagi.' }
    return { ok: true, text }
  } catch (e) {
    return { ok: false, error: e && e.message ? e.message : 'Gagal menghubungi Gemini (periksa koneksi internet).' }
  }
})