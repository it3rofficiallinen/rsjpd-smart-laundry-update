const { app, BrowserWindow, ipcMain } = require('electron')
const path = require('path')
const rfid = require('./rfid-bridge')

const IPC = {
  READER_STATUS: 'reader:status',
  READER_CONNECT: 'reader:connect',
  READER_DISCONNECT: 'reader:disconnect',
  READER_START_SCAN: 'reader:start-scan',
  READER_STOP_SCAN: 'reader:stop-scan',
  READER_SETTINGS: 'reader:settings',
  READER_LOG: 'reader:log',
  READER_TAG: 'reader:tag',
  READER_CONNECTION: 'reader:connection',
  READER_BEEP: 'reader:beep',
}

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
}

app.whenReady().then(() => {
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  rfid.disconnect()
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  rfid.disconnect()
})

// --- IPC ---
ipcMain.handle(IPC.READER_STATUS, () => rfid.getStatus())

ipcMain.handle(IPC.READER_CONNECT, (_e, opts) => {
  send(IPC.READER_CONNECTION, { connected: false, busy: true })
  const result = rfid.connect(opts)
  send(IPC.READER_CONNECTION, { connected: result.ok, message: result.message, busy: false })
  return result
})

ipcMain.handle(IPC.READER_DISCONNECT, () => {
  const result = rfid.disconnect()
  send(IPC.READER_CONNECTION, { connected: false, message: result.message, busy: false })
  return result
})

ipcMain.handle(IPC.READER_START_SCAN, (_e, target) => {
  const result = rfid.startScan(target)
  send(IPC.READER_CONNECTION, { scanning: result.ok })
  return result
})

ipcMain.handle(IPC.READER_STOP_SCAN, () => {
  const result = rfid.stopScan()
  send(IPC.READER_CONNECTION, { scanning: false })
  return result
})

ipcMain.handle(IPC.READER_SETTINGS, (_e, settings) => rfid.updateSettings(settings))

ipcMain.handle(IPC.READER_BEEP, () => {
  rfid.beep()
  return { ok: true }
})