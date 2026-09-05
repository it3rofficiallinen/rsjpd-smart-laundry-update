// Shared IPC channel names between main and renderer
export const IPC = {
  READER_STATUS: 'reader:status',
  READER_CONNECT: 'reader:connect',
  READER_DISCONNECT: 'reader:disconnect',
  READER_START_SCAN: 'reader:start-scan',
  READER_STOP_SCAN: 'reader:stop-scan',
  READER_SETTINGS: 'reader:settings',
  READER_TEST: 'reader:test',
  READER_LOG: 'reader:log',
  READER_TAG: 'reader:tag',
  READER_CONNECTION: 'reader:connection',
  READER_SET_REGION: 'reader:set-region',
}

export interface ReaderConnectRequest {
  ip: string
  port: number
  comPort?: number
  baud?: number
  useCom?: boolean
}

export interface ReaderSettings {
  power?: number
  session?: number
  qValue?: number
  target?: number
  scanTime?: number
  antennas?: boolean[]
  beep?: boolean
}

export interface TagEvent {
  epc: string
  tid?: string
  antenna: number
  rssi: number
  mode: string
}