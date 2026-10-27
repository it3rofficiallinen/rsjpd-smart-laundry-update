// Shared IPC channel names between main and renderer
export const IPC = {
  READER_STATUS: 'reader:status',
  READER_CONNECT: 'reader:connect',
  READER_DISCONNECT: 'reader:disconnect',
  READER_START_SCAN: 'reader:start-scan',
  READER_START_STREAM_SCAN: 'reader:start-stream-scan',
  READER_STOP_SCAN: 'reader:stop-scan',
  READER_SETTINGS: 'reader:settings',
  READER_APPLY_SETTINGS: 'reader:apply-settings',
  READER_TEST: 'reader:test',
  READER_LOG: 'reader:log',
  READER_TAG: 'reader:tag',
  READER_CONNECTION: 'reader:connection',
  READER_SET_REGION: 'reader:set-region',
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
}

export interface ReaderConnectRequest {
  ip: string
  port: number
  comPort?: number
  baud?: number
  useCom?: boolean
}

export interface TagEvent {
  epc: string
  tid?: string
  antenna: number
  rssi: number
  mode: string
}
