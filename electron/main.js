const { app, BrowserWindow, ipcMain, dialog, shell, Menu, session } = require('electron')
const path = require('path')
const fs = require('fs')
const { execFile } = require('child_process')
const rfid = require('./rfid-bridge')

let autoUpdater = null
try {
  autoUpdater = require('electron-updater').autoUpdater
} catch (e) {
  autoUpdater = null
}

const UPDATE_OWNER = 'it3rofficiallinen'
const UPDATE_REPO = 'rsjpd-smart-laundry-update'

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
  PRINT_LIST: 'print:list',
  PRINT_HTML: 'print:html',
  PRINT_PREVIEW: 'print:preview',
  PRINT_BLUETOOTH: 'print:bluetooth',
  PRINT_CONNECT: 'print:connect',
  PRINT_BT_SCAN: 'print:bt-scan',
  PRINT_BT_PAIR: 'print:bt-pair',
  PRINT_BT_CONNECT: 'print:bt-connect',
  PRINT_BT_PRINT: 'print:bt-print',
  PRINT_OPEN_SETTINGS: 'print:open-settings',
  AI_GET_CONFIG: 'ai:get-config',
  AI_SET_CONFIG: 'ai:set-config',
  AI_ASK: 'ai:ask',
  OPEN_EXTERNAL: 'app:open-external',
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
      devTools: isDev,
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
    if (isDev) console.error('Gagal menyimpan prefs reader:', e.message)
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
    if (isDev) console.log('Auto-connect reader berhasil:', prefs.ip + ':' + prefs.port)
  } else {
    if (isDev) console.log('Auto-connect reader gagal:', result.message)
  }
  return result
}

// --- App prefs persisted to userData file (survives restarts) ---
function appPrefsPath() {
  try { return path.join(app.getPath('userData'), 'app-prefs.json') } catch { return null }
}
function loadAppPrefs() {
  const f = appPrefsPath()
  if (!f) return {}
  try { return JSON.parse(require('fs').readFileSync(f, 'utf8')) } catch { return {} }
}
function saveAppPrefs(prefs) {
  const f = appPrefsPath()
  if (!f) return
  try { require('fs').writeFileSync(f, JSON.stringify(prefs || {}, null, 2)) } catch {}
}
ipcMain.on('prefs:get', (e, key) => {
  const prefs = loadAppPrefs()
  e.returnValue = (key && Object.prototype.hasOwnProperty.call(prefs, key)) ? prefs[key] : null
})
ipcMain.on('prefs:set', (e, key, value) => {
  const prefs = loadAppPrefs()
  if (value === null || value === undefined) delete prefs[key]
  else prefs[key] = value
  saveAppPrefs(prefs)
  e.returnValue = true
})
ipcMain.on('prefs:getAll', (e) => { e.returnValue = loadAppPrefs() })

app.whenReady().then(() => {
  if (!isDev) Menu.setApplicationMenu(null)

  // Lewati halaman peringatan gratis ngrok untuk semua request HTTP aplikasi,
  // termasuk gambar dan fetch di luar helper API.
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ['http://*/*', 'https://*/*'] },
    (details, callback) => {
      callback({
        requestHeaders: {
          ...details.requestHeaders,
          'Ngrok-Skip-Browser-Warning': 'true',
        },
      })
    },
  )

  createWindow()

  if (!isDev && autoUpdater) {
    try {
      const prefs = loadAppPrefs()
      const disabled = process.env.RSJPD_UPDATE_DISABLED === '1' || prefs['rsjpd.update_disabled'] === true
      if (!disabled) {
        const owner = process.env.RSJPD_UPDATE_OWNER || prefs['rsjpd.update_owner'] || UPDATE_OWNER
        const repo = process.env.RSJPD_UPDATE_REPO || prefs['rsjpd.update_repo'] || UPDATE_REPO
        const logUpdate = (msg) => {
          try {
            const line = `[${new Date().toISOString()}] ${msg}\n`
            require('fs').appendFileSync(path.join(app.getPath('userData'), 'update.log'), line)
          } catch {}
        }
        autoUpdater.logger = {
          info: (m) => logUpdate(`INFO ${m}`),
          warn: (m) => logUpdate(`WARN ${m}`),
          error: (m) => logUpdate(`ERROR ${m}`),
          debug: (m) => logUpdate(`DEBUG ${m}`),
        }
        let sawUpdate = false
        autoUpdater.on('update-available', (info) => {
          sawUpdate = true
          logUpdate(`Update tersedia: ${info && info.version}`)
        })
        autoUpdater.on('update-downloaded', (info) => {
          logUpdate(`Update terunduh: ${info && info.version}`)
        })
        autoUpdater.on('error', (err) => {
          logUpdate(`Gagal update: ${err && (err.stack || err.message || err)}`)
          if (sawUpdate) {
            try {
              dialog.showErrorBox(
                'Update gagal',
                'Terjadi masalah saat memperbarui aplikasi.\n\n' +
                  String((err && (err.message || err)) || '') +
                  '\n\nSilakan tutup aplikasi lalu jalankan installer terbaru secara manual.',
              )
            } catch {}
          }
        })
        autoUpdater.autoDownload = true
        autoUpdater.setFeedURL({ provider: 'github', owner, repo, releaseType: 'release' })
        autoUpdater.checkForUpdatesAndNotify().catch((e) => logUpdate(`checkForUpdatesAndNotify gagal: ${e && (e.message || e)}`))
      }
    } catch (e) {
      // Abaikan kegagalan auto-update agar aplikasi tetap jalan.
    }
  }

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

// --- Cetak (print) -------------------------------------------------------
// Semua dokumen cetak dibuat di renderer sebagai HTML, lalu dicetak lewat
// BrowserWindow tersembunyi. Mode silent dipakai supaya setelah operator
// memilih printer + ukuran kertas, dokumen langsung tercetak tanpa dialog.

let printWindow = null
let printQueue = Promise.resolve()

function paperMicrons(paper, heightMm) {
  const key = String(paper || 'A4').toUpperCase()
  if (key === 'F4') return { width: 215000, height: 330000 }
  if (key === '80') return { width: 80000, height: Math.round(Math.max(100, heightMm || 180) * 1000) }
  if (key === '58') return { width: 58000, height: Math.round(Math.max(100, heightMm || 200) * 1000) }
  return { width: 210000, height: 297000 }
}

async function loadPrintWindow(html) {
  if (!printWindow || printWindow.isDestroyed()) {
    printWindow = new BrowserWindow({
      show: false,
      backgroundColor: '#ffffff',
      webPreferences: { contextIsolation: true, sandbox: true, devTools: false },
    })
  }
  await printWindow.loadURL('data:text/html;charset=UTF-8,' + encodeURIComponent(html))
  return printWindow
}

ipcMain.handle(IPC.PRINT_LIST, async () => {
  try {
    const wc = mainWindow && !mainWindow.isDestroyed() ? mainWindow.webContents : null
    if (!wc) return { ok: false, printers: [], message: 'Jendela utama tidak tersedia' }
    const printers = await wc.getPrintersAsync()
    return {
      ok: true,
      printers: printers.map((p) => ({
        name: p.name,
        displayName: p.displayName || p.name,
        description: p.description || '',
        isDefault: !!p.isDefault,
        status: p.status,
      })),
    }
  } catch (e) {
    return { ok: false, printers: [], message: (e && e.message) || 'Gagal membaca daftar printer' }
  }
})

ipcMain.handle(IPC.PRINT_HTML, async (_e, payload) => {
  const { html, deviceName, paper, heightMm } = payload || {}
  if (!html) return { ok: false, message: 'Dokumen cetak kosong' }

  // Cetak berurutan supaya dua permintaan tidak saling menimpa dokumen.
  const task = async () => {
    try {
      const win = await loadPrintWindow(html)
      const result = await new Promise((resolve) => {
        win.webContents.print(
          {
            silent: true,
            printBackground: true,
            deviceName: deviceName || undefined,
            margins: { marginType: 'none' },
            pageSize: paperMicrons(paper, heightMm),
          },
          (success, failureReason) => resolve({ success, failureReason }),
        )
      })
      if (result.success) return { ok: true }
      return { ok: false, message: result.failureReason || 'Printer menolak dokumen cetak' }
    } catch (e) {
      return { ok: false, message: (e && e.message) || 'Gagal mencetak' }
    }
  }

  printQueue = printQueue.then(task, task)
  return printQueue
})

ipcMain.handle(IPC.PRINT_PREVIEW, async (_e, payload) => {
  const { html, title } = payload || {}
  if (!html) return { ok: false, message: 'Dokumen cetak kosong' }
  try {
    const win = new BrowserWindow({
      width: 920,
      height: 1000,
      title: title || 'Pratinjau Cetak',
      autoHideMenuBar: true,
      backgroundColor: '#ffffff',
      webPreferences: { contextIsolation: true, sandbox: true, devTools: false },
    })
    await win.loadURL('data:text/html;charset=UTF-8,' + encodeURIComponent(html))
    return { ok: true }
  } catch (e) {
    return { ok: false, message: (e && e.message) || 'Gagal membuka pratinjau' }
  }
})

// --- Bluetooth: cari printer POS + perangkat yang sudah tersandingkan ------

const BT_PS_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
$devices = @()
try {
  $devices = Get-PnpDevice -Class Bluetooth -Status OK |
    Select-Object -Property FriendlyName, InstanceId
} catch {
  $devices = Get-CimInstance Win32_PnPEntity |
    Where-Object { $_.ClassGuid -eq '{e0cbf06c-cd8b-4647-bb8a-263b43f0f974}' -and $_.Status -eq 'OK' } |
    Select-Object -Property FriendlyName, InstanceId
}
# Port serial (termasuk Bluetooth) dibaca dari registry supaya cepat (<100 ms).
$ports = @()
try {
  $sc = Get-ItemProperty 'HKLM:\\HARDWARE\\DEVICEMAP\\SERIALCOMM'
  if ($sc) {
    $ports = $sc.PSObject.Properties |
      Where-Object { $_.Name -like '\\Device\\*' } |
      ForEach-Object { [pscustomobject]@{ DeviceID = $_.Value; Name = $_.Name } }
  }
} catch {}
@{ devices = @($devices); ports = @($ports) } | ConvertTo-Json -Depth 4 -Compress
`

// Nama perangkat/printer yang biasanya printer thermal (POS 58/80 mm).
function looksLikeThermalPrinter(name) {
  const s = String(name || '').toLowerCase()
  if (!s) return false
  if (/thermal|struk|receipt|bluetooth|printer\s*pos|pos\s*-?\s*\d{2}/.test(s)) return true
  if (/(58|80)\s*mm/.test(s)) return true
  return /(^|[^0-9])(58|80)([^0-9]|$)/.test(s)
}

ipcMain.handle(IPC.PRINT_BLUETOOTH, async () => {
  try {
    const wc = mainWindow && !mainWindow.isDestroyed() ? mainWindow.webContents : null
    const printers = wc ? await wc.getPrintersAsync() : []
    const info = (await runPowerShellJson(BT_PS_SCRIPT)) || {}

    const devices = (Array.isArray(info.devices) ? info.devices : [])
      .map((d) => ({
        name: d.FriendlyName || '',
        id: d.InstanceId || '',
      }))
      .filter((d) => !!d.name)
      // Buang enumerator/protokol/audio bawaan Windows, sisakan perangkat nyata.
      .filter(
        (d) =>
          !/enumerator|avrcp|protocol tdi|identification service|wireless bluetooth|bluetooth device \(/i.test(
            d.name,
          ),
      )
      .filter((d, i, arr) => arr.findIndex((x) => x.name === d.name) === i)

    const ports = (Array.isArray(info.ports) ? info.ports : [])
      .map((p) => {
        const raw = String(p.Name || '')
        const isBt = /bthmodem/i.test(raw)
        return {
          deviceId: String(p.DeviceID || ''),
          name: isBt ? `Bluetooth serial (${raw.split('\\').pop() || 'BthModem'})` : raw,
        }
      })
      .filter((p) => !!p.deviceId)

    const thermal = printers
      .filter((p) => looksLikeThermalPrinter(p.name) || looksLikeThermalPrinter(p.displayName))
      .map((p) => ({
        name: p.name,
        displayName: p.displayName || p.name,
        isDefault: !!p.isDefault,
        status: p.status,
      }))

    const btPorts = ports.filter((p) => /bluetooth|serial over/i.test(p.name))

    return {
      ok: true,
      thermalPrinters: thermal,
      allPrinters: printers.map((p) => ({
        name: p.name,
        displayName: p.displayName || p.name,
        isDefault: !!p.isDefault,
        status: p.status,
      })),
      devices,
      ports,
      bluetoothPorts: btPorts,
    }
  } catch (e) {
    return {
      ok: false,
      message: (e && e.message) || 'Gagal mencari printer Bluetooth',
      thermalPrinters: [],
      allPrinters: [],
      devices: [],
      ports: [],
      bluetoothPorts: [],
    }
  }
})

ipcMain.handle(IPC.PRINT_CONNECT, async (_e, payload) => {
  const name = String((payload && payload.printer) || '').trim()
  if (!name) return { ok: false, message: 'Pilih printer dulu' }

  // Cek status antrean cetak Windows: Normal + tidak WorkOffline berarti siap.
  const safe = name.replace(/'/g, "''")
  const script = `
$ErrorActionPreference = 'Stop'
try {
  $p = Get-Printer -Name '${safe}'
  [pscustomobject]@{ name = $p.Name; status = [string]$p.PrinterStatus; offline = [bool]$p.WorkOffline } | ConvertTo-Json -Compress
} catch {
  [pscustomobject]@{ name = '${safe}'; status = 'Tidak ditemukan'; offline = $true } | ConvertTo-Json -Compress
}
`
  const info = await runPowerShellJson(script)
  if (!info) return { ok: false, message: `Gagal memeriksa status printer "${name}".` }

  const status = String(info.status || '-')
  const offline = !!info.offline || !/^normal$/i.test(status)
  if (offline) {
    return {
      ok: false,
      status,
      message: `Printer "${name}" belum tersambung (status: ${status}). Nyalakan printer, dekatkan Bluetooth, lalu coba lagi.`,
    }
  }
  return { ok: true, status, message: `Tersambung ke "${name}"` }
})

ipcMain.handle(IPC.OPEN_EXTERNAL, async (_e, url) => {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) {
    return { ok: false }
  }

  await shell.openExternal(url)
  return { ok: true }
})

ipcMain.handle(IPC.PRINT_OPEN_SETTINGS, async (_e, payload) => {
  const target = payload && payload.target === 'printers' ? 'printers' : 'bluetooth'
  const uri = target === 'printers' ? 'ms-settings:printers' : 'ms-settings:bluetooth'
  try {
    await shell.openExternal(uri)
    return { ok: true }
  } catch (e) {
    return { ok: false, message: (e && e.message) || 'Gagal membuka pengaturan Windows' }
  }
})

// --- Bluetooth printer: scan, sandingkan, sambung, cetak ESC/POS ----------

const BT_AWAIT_HELPER = `
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation*'
})[0]
function Await($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  $netTask.Wait(-1) | Out-Null
  $netTask.Result
}
`

// Perangkat Bluetooth yang sudah tersandingkan + peta MAC -> COM port.
const BT_SCAN_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
$devs = @()
Get-PnpDevice -Class Bluetooth -ErrorAction SilentlyContinue |
  Where-Object { $_.InstanceId -like 'BTHENUM\\DEV_*' } |
  ForEach-Object {
    $inst = [string]$_.InstanceId
    $mac = ''
    if ($inst.Length -ge 12) { $mac = $inst.Substring($inst.Length - 12) }
    if ($mac -match '^[0-9A-Fa-f]{12}$') {
      $devs += [pscustomobject]@{
        name = [string]$_.FriendlyName
        mac = $mac.ToUpper()
        pnpStatus = [string]$_.Status
      }
    }
  }

$portMap = @{}
Get-ChildItem 'HKLM:\\SYSTEM\\CurrentControlSet\\Enum\\BTHENUM' -Recurse -ErrorAction SilentlyContinue | ForEach-Object {
  $dp = Join-Path $_.PSPath 'Device Parameters'
  $port = (Get-ItemProperty -Path $dp -Name PortName -ErrorAction SilentlyContinue).PortName
  if ($port) {
    if ([string]$_.PSChildName -match '([0-9A-Fa-f]{12})') {
      $portMap[$matches[1].ToUpper()] = [string]$port
    }
  }
}

$printers = @()
Get-Printer -ErrorAction SilentlyContinue | ForEach-Object {
  $printers += [pscustomobject]@{
    name = [string]$_.Name
    port = [string]$_.PortName
    status = [string]$_.PrinterStatus
    offline = [bool]$_.WorkOffline
  }
}

$out = @()
foreach ($d in $devs) {
  $com = ''
  if ($portMap.ContainsKey($d.mac)) { $com = [string]$portMap[$d.mac] }
  $pr = $null
  if ($com) {
    $flat = $com -replace ':', ''
    $pr = $printers | Where-Object { ($_.port -replace ':', '') -eq $flat } | Select-Object -First 1
  }
  $out += [pscustomobject]@{
    mac = $d.mac
    name = $d.name
    paired = $true
    pnpStatus = $d.pnpStatus
    comPort = $com
    printer = $(if ($pr) { $pr.name } else { '' })
    printerStatus = $(if ($pr) { $pr.status } else { '' })
    offline = $(if ($pr) { $pr.offline } else { $false })
  }
}
@{ devices = @($out) } | ConvertTo-Json -Depth 5 -Compress
`

// Cari perangkat Bluetooth di sekitar yang belum tersandingkan (mode pairing).
const BT_DISCOVER_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
${BT_AWAIT_HELPER}
[Windows.Devices.Bluetooth.BluetoothDevice, Windows.Devices.Bluetooth, ContentType = WindowsRuntime] | Out-Null
[Windows.Devices.Enumeration.DeviceInformation, Windows.Devices.Enumeration, ContentType = WindowsRuntime] | Out-Null
[Windows.Devices.Enumeration.DeviceWatcher, Windows.Devices.Enumeration, ContentType = WindowsRuntime] | Out-Null

$script:found = New-Object System.Collections.ArrayList
$selector = [Windows.Devices.Bluetooth.BluetoothDevice]::GetDeviceSelectorFromPairingState($false)
$watcher = [Windows.Devices.Enumeration.DeviceInformation]::CreateWatcher($selector)
$added = [Windows.Foundation.TypedEventHandler[Windows.Devices.Enumeration.DeviceWatcher, Windows.Devices.Enumeration.DeviceInformation]] {
  param($w, $info)
  if ($info -and $info.Name) {
    $script:found.Add([pscustomobject]@{ id = [string]$info.Id; name = [string]$info.Name }) | Out-Null
  }
}
$watcher.add_Added($added) | Out-Null
$watcher.Start()
Start-Sleep -Seconds 9
$watcher.Stop()
@{ devices = @($script:found) } | ConvertTo-Json -Depth 5 -Compress
`

// Sandingkan (pair) perangkat. Coba PIN umum printer POS bila diminta.
const BT_PAIR_SCRIPT = `
$ErrorActionPreference = 'Stop'
${BT_AWAIT_HELPER}
[Windows.Devices.Enumeration.DeviceInformation, Windows.Devices.Enumeration, ContentType = WindowsRuntime] | Out-Null
[Windows.Devices.Enumeration.DeviceInformationCustomPairing, Windows.Devices.Enumeration, ContentType = WindowsRuntime] | Out-Null
[Windows.Devices.Enumeration.DevicePairingKinds, Windows.Devices.Enumeration, ContentType = WindowsRuntime] | Out-Null
[Windows.Devices.Enumeration.DevicePairingResult, Windows.Devices.Enumeration, ContentType = WindowsRuntime] | Out-Null
[Windows.Devices.Enumeration.DevicePairingRequestedEventArgs, Windows.Devices.Enumeration, ContentType = WindowsRuntime] | Out-Null

try {
  $info = Await ([Windows.Devices.Enumeration.DeviceInformation]::CreateFromIdAsync('__DEVICE_ID__')) ([Windows.Devices.Enumeration.DeviceInformation])
} catch {
  $info = $null
}
if (-not $info) {
  @{ ok = $false; status = 'NotFound'; message = 'Perangkat tidak ditemukan' } | ConvertTo-Json -Compress
  exit 0
}
if ($info.Pairing.IsPaired) {
  @{ ok = $true; status = 'AlreadyPaired'; message = 'Sudah tersandingkan' } | ConvertTo-Json -Compress
  exit 0
}

$custom = $info.Pairing.Custom
$handler = [Windows.Foundation.TypedEventHandler[Windows.Devices.Enumeration.DeviceInformationCustomPairing, Windows.Devices.Enumeration.DevicePairingRequestedEventArgs]] {
  param($sender, $args)
  try {
    if ([string]$args.PairingKind -eq 'ProvidePin') { $args.Accept('__PIN__') } else { $args.Accept() }
  } catch {}
}
$custom.add_PairingRequested($handler)
try {
  $kinds = [Windows.Devices.Enumeration.DevicePairingKinds]::ProvidePin -bor [Windows.Devices.Enumeration.DevicePairingKinds]::ConfirmOnly
  $res = Await ($custom.PairAsync($kinds)) ([Windows.Devices.Enumeration.DevicePairingResult])
  $status = [string]$res.Status
  @{ ok = ($status -eq 'Paired'); status = $status } | ConvertTo-Json -Compress
} catch {
  @{ ok = $false; status = 'Error'; message = $_.Exception.Message } | ConvertTo-Json -Compress
} finally {
  try { $custom.remove_PairingRequested($handler) } catch {}
}
`

// Setelah pairing, Windows membuat port serial. Tunggu sebentar lalu cari COM-nya.
const BT_PORT_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
$mac = '__MAC__'.ToUpper()
$portMap = @{}
Get-ChildItem 'HKLM:\\SYSTEM\\CurrentControlSet\\Enum\\BTHENUM' -Recurse -ErrorAction SilentlyContinue | ForEach-Object {
  $dp = Join-Path $_.PSPath 'Device Parameters'
  $port = (Get-ItemProperty -Path $dp -Name PortName -ErrorAction SilentlyContinue).PortName
  if ($port) {
    if ([string]$_.PSChildName -match '([0-9A-Fa-f]{12})') {
      $portMap[$matches[1].ToUpper()] = [string]$port
    }
  }
}
$com = ''
if ($portMap.ContainsKey($mac)) { $com = [string]$portMap[$mac] }
@{ comPort = $com } | ConvertTo-Json -Compress
`

const BT_PORT_TEST_SCRIPT = `
$ErrorActionPreference = 'Stop'
$sp = New-Object System.IO.Ports.SerialPort '__PORT__', 9600, 'None', 8, 'One'
$sp.ReadTimeout = 1500
$sp.WriteTimeout = 3000
try {
  $sp.Open()
  $sp.Close()
  @{ ok = $true } | ConvertTo-Json -Compress
} catch {
  @{ ok = $false; message = $_.Exception.Message } | ConvertTo-Json -Compress
} finally {
  try { $sp.Dispose() } catch {}
}
`

const BT_WRITE_SCRIPT = `
$ErrorActionPreference = 'Stop'
$bytes = [Convert]::FromBase64String('__DATA__')
$lastError = ''
foreach ($baud in @(9600, 115200)) {
  $sp = New-Object System.IO.Ports.SerialPort '__PORT__', $baud, 'None', 8, 'One'
  $sp.ReadTimeout = 1500
  $sp.WriteTimeout = 5000
  try {
    $sp.Open()
    $sp.Write($bytes, 0, $bytes.Length)
    $sp.BaseStream.Flush()
    Start-Sleep -Milliseconds 700
    $sp.Close()
    @{ ok = $true; baud = $baud } | ConvertTo-Json -Compress
    exit 0
  } catch {
    $lastError = $_.Exception.Message
  } finally {
    try { $sp.Dispose() } catch {}
  }
}
@{ ok = $false; message = $lastError } | ConvertTo-Json -Compress
`

function runPowerShellJson(script, timeoutMs) {
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, timeout: timeoutMs || 20000, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout) => {
        if (err) return resolve(null)
        try {
          return resolve(JSON.parse(String(stdout || '').trim() || '{}'))
        } catch {
          return resolve(null)
        }
      },
    )
  })
}

function macFromDeviceId(id) {
  const raw = String(id || '')
  const tail = raw.includes('-') ? raw.slice(raw.lastIndexOf('-') + 1) : raw
  const hex = tail.replace(/[^0-9a-fA-F]/g, '').toUpperCase()
  return hex.length === 12 ? hex : ''
}

function macPretty(mac) {
  const m = String(mac || '').replace(/[^0-9a-fA-F]/g, '').toUpperCase()
  if (m.length !== 12) return m
  return m.match(/.{2}/g).join(':')
}

async function scanBtDevices(quick) {
  const [pairedRes, nearbyRes] = quick
    ? [await runPowerShellJson(BT_SCAN_SCRIPT, 2000), null]
    : await Promise.all([
        runPowerShellJson(BT_SCAN_SCRIPT, 30000),
        runPowerShellJson(BT_DISCOVER_SCRIPT, 30000),
      ])
  if (!pairedRes && !nearbyRes) {
    return { ok: false, message: 'Gagal memindai Bluetooth. Pastikan Bluetooth komputer aktif.', devices: [] }
  }

  const paired = (Array.isArray(pairedRes && pairedRes.devices) ? pairedRes.devices : []).map((d) => ({
    id: `Bluetooth#Bluetooth-PAIRED-${d.mac}`,
    name: String(d.name || ''),
    mac: String(d.mac || ''),
    paired: true,
    comPort: String(d.comPort || ''),
    printer: String(d.printer || ''),
    printerStatus: String(d.printerStatus || ''),
    offline: !!d.offline,
    pnpStatus: String(d.pnpStatus || ''),
    source: 'paired',
  }))

  const known = new Set(paired.map((d) => d.mac).filter(Boolean))
  const nearby = (Array.isArray(nearbyRes && nearbyRes.devices) ? nearbyRes.devices : [])
    .map((d) => ({
      id: String(d.id || ''),
      name: String(d.name || ''),
      mac: macFromDeviceId(d.id),
      paired: false,
      comPort: '',
      printer: '',
      printerStatus: '',
      offline: false,
      pnpStatus: '',
      source: 'nearby',
    }))
    .filter((d) => !!d.name && !!d.id && !known.has(d.mac))

  const devices = [...paired, ...nearby]
    .filter((d) => !/avrcp|enumerator|protocol tdi|identification service|wireless bluetooth|bluetooth device \(/i.test(d.name))
    .filter((d, i, arr) => arr.findIndex((x) => x.mac && x.mac === d.mac) === i || !d.mac)
    .sort((a, b) => {
      const score = (d) => (d.paired && d.printer && !d.offline ? 0 : d.paired ? 1 : 2)
      const diff = score(a) - score(b)
      if (diff !== 0) return diff
      return a.name.localeCompare(b.name)
    })

  return {
    ok: true,
    devices,
    message:
      devices.length === 0
        ? 'Tidak ada perangkat Bluetooth ditemukan. Nyalakan printer dan aktifkan mode pairing-nya.'
        : '',
  }
}

async function waitForBtPort(mac, timeoutMs) {
  const deadline = Date.now() + (timeoutMs || 12000)
  while (Date.now() < deadline) {
    const res = await runPowerShellJson(BT_PORT_SCRIPT.replace('__MAC__', mac), 15000)
    const com = String((res && res.comPort) || '')
    if (com) return com
    await new Promise((r) => setTimeout(r, 1200))
  }
  return ''
}

ipcMain.handle(IPC.PRINT_BT_SCAN, async (_e, payload) => {
  try {
    return await scanBtDevices(!!(payload && payload.quick))
  } catch (e) {
    return { ok: false, message: (e && e.message) || 'Gagal memindai Bluetooth', devices: [] }
  }
})

ipcMain.handle(IPC.PRINT_BT_PAIR, async (_e, payload) => {
  const id = String((payload && payload.deviceId) || '')
  const mac = String((payload && payload.mac) || '')
  if (!id) return { ok: false, message: 'Perangkat tidak valid' }

  const pins = [String((payload && payload.pin) || '0000'), '1234', '1111']
  let last = null
  for (const pin of pins) {
    const script = BT_PAIR_SCRIPT.replace('__DEVICE_ID__', id.replace(/'/g, "''")).replace('__PIN__', pin)
    const res = await runPowerShellJson(script, 90000)
    last = res
    if (res && res.ok) break
    // Hanya ulangi dengan PIN lain bila kegagalannya karena autentikasi.
    const status = String((res && res.status) || '')
    if (!/AuthenticationFailure|AuthenticationTimeout/i.test(status)) break
  }

  if (!last) return { ok: false, message: 'Gagal menyandingkan perangkat (tidak ada respons).' }
  if (!last.ok) {
    return {
      ok: false,
      status: String(last.status || ''),
      message: `Gagal menyandingkan: ${last.message || last.status || 'tidak diketahui'}`,
    }
  }

  const comPort = mac ? await waitForBtPort(mac) : ''
  return {
    ok: true,
    status: String(last.status || 'Paired'),
    comPort,
    message: comPort
      ? `Berhasil disandingkan (port ${comPort})`
      : 'Berhasil disandingkan. Port serial belum muncul — klik Cari Printer lagi.',
  }
})

ipcMain.handle(IPC.PRINT_BT_CONNECT, async (_e, payload) => {
  const mac = String((payload && payload.mac) || '')
  const comPort = String((payload && payload.comPort) || '')
  const printer = String((payload && payload.printer) || '')

  // Kalau printer punya antrean Windows, cek statusnya lebih dulu.
  if (printer) {
    const safe = printer.replace(/'/g, "''")
    const info = await runPowerShellJson(
      `$ErrorActionPreference = 'Stop'
try {
  $p = Get-Printer -Name '${safe}'
  [pscustomobject]@{ status = [string]$p.PrinterStatus; offline = [bool]$p.WorkOffline } | ConvertTo-Json -Compress
} catch {
  [pscustomobject]@{ status = 'Tidak ditemukan'; offline = $true } | ConvertTo-Json -Compress
}`,
      20000,
    )
    const status = String((info && info.status) || '-')
    const offline = !info || !!info.offline || !/^normal$/i.test(status)
    if (!offline) return { ok: true, status, message: `Tersambung ke ${printer}` }
  }

  if (comPort) {
    const res = await runPowerShellJson(BT_PORT_TEST_SCRIPT.replace(/__PORT__/g, comPort), 30000)
    if (res && res.ok) {
      return { ok: true, status: 'Serial OK', message: `Tersambung lewat ${comPort}` }
    }
    if (printer) {
      return {
        ok: false,
        status: 'Offline',
        message: `Printer "${printer}" belum aktif (${comPort} tidak merespons). Nyalakan printer dan dekatkan Bluetooth.`,
      }
    }
    return {
      ok: false,
      status: 'Serial gagal',
      message: `Port ${comPort} tidak merespons: ${(res && res.message) || 'perangkat mati/jauh'}`,
    }
  }

  if (mac) return { ok: false, message: 'Perangkat belum punya port cetak. Sandingkan ulang lalu coba lagi.' }
  return { ok: false, message: 'Pilih perangkat Bluetooth dulu' }
})

ipcMain.handle(IPC.PRINT_BT_PRINT, async (_e, payload) => {
  const text = String((payload && payload.text) || '')
  const comPort = String((payload && payload.comPort) || '')
  if (!text) return { ok: false, message: 'Isi cetak kosong' }
  if (!comPort) return { ok: false, message: 'Port Bluetooth belum tersedia' }

  const raw = '\x1b\x40' + text.replace(/\r/g, '') + '\n\n'
  const data = Buffer.from(raw, 'latin1').toString('base64')

  const script = BT_WRITE_SCRIPT.replace('__PORT__', comPort).replace('__DATA__', data)
  const res = await runPowerShellJson(script, 40000)
  if (res && res.ok) return { ok: true }
  return { ok: false, message: (res && res.message) || `Gagal mengirim data ke ${comPort}` }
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