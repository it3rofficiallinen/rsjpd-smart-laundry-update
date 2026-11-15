import { ElectronApi } from './electron'

declare global {
  interface Window {
    electronApi?: ElectronApi
    electron?: { isElectron: boolean }
  }
}

export {}
