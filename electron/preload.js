const { contextBridge, ipcRenderer } = require('electron')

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
  READER_DETECT_ANTENNAS: 'reader:detect-antennas',
  READER_ANTENNA_POWER: 'reader:antenna-power',
  READER_RETURN_LOSS: 'reader:return-loss',
  READER_INFO: 'reader:info',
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

contextBridge.exposeInMainWorld('electronApi', {
  reader: {
    status: () => ipcRenderer.invoke(IPC.READER_STATUS),
    connect: (opts) => ipcRenderer.invoke(IPC.READER_CONNECT, opts),
    disconnect: () => ipcRenderer.invoke(IPC.READER_DISCONNECT),
    startScan: (target) => ipcRenderer.invoke(IPC.READER_START_SCAN, target),
    stopScan: () => ipcRenderer.invoke(IPC.READER_STOP_SCAN),
    updateSettings: (settings) => ipcRenderer.invoke(IPC.READER_SETTINGS, settings),
    beep: () => ipcRenderer.invoke(IPC.READER_BEEP),
    detectAntennas: () => ipcRenderer.invoke(IPC.READER_DETECT_ANTENNAS),
    readAntennaPower: () => ipcRenderer.invoke(IPC.READER_ANTENNA_POWER),
    measureReturnLoss: (freqMhz) => ipcRenderer.invoke(IPC.READER_RETURN_LOSS, freqMhz),
    getReaderInfo: () => ipcRenderer.invoke(IPC.READER_INFO),
    readTag: (opts) => ipcRenderer.invoke(IPC.READER_READ_TAG, opts),
    writeTag: (opts) => ipcRenderer.invoke(IPC.READER_WRITE_TAG, opts),
    writeEpc: (opts) => ipcRenderer.invoke(IPC.READER_WRITE_EPC, opts),
    killTag: (opts) => ipcRenderer.invoke(IPC.READER_KILL_TAG, opts),
    lockTag: (opts) => ipcRenderer.invoke(IPC.READER_LOCK_TAG, opts),
    saveToFlash: () => ipcRenderer.invoke(IPC.READER_SAVE_FLASH),
    onTag: (cb) => ipcRenderer.on(IPC.READER_TAG, (_e, tag) => cb(tag)),
    onLog: (cb) => ipcRenderer.on(IPC.READER_LOG, (_e, msg) => cb(msg)),
    onConnection: (cb) => ipcRenderer.on(IPC.READER_CONNECTION, (_e, info) => cb(info)),
  },
  file: {
    save: (payload) => ipcRenderer.invoke(IPC.FILE_SAVE, payload),
  },
  ai: {
    getConfig: () => ipcRenderer.invoke(IPC.AI_GET_CONFIG),
    setConfig: (cfg) => ipcRenderer.invoke(IPC.AI_SET_CONFIG, cfg),
    ask: (payload) => ipcRenderer.invoke(IPC.AI_ASK, payload),
  },
})

window.electron = {
  isElectron: true,
}