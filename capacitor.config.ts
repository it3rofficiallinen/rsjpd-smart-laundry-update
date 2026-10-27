import type { CapacitorConfig } from '@capacitor/cli'

// Konfigurasi shared Electron + Android.
// Electron memakai folder ini sebagai root aplikasi; Capacitor memakai
// output Vite (dist) sebagai webDir.
const config: CapacitorConfig = {
  appId: 'id.rsjpd.smartlaundry',
  appName: 'Smart Laundry RSJPD',
  webDir: 'dist',
  // Build Vite memakai base relatif supaya asetnya bisa dimuat dari
  // file:// (Electron) maupun dari scheme capacitor:// (Android).
  android: {
    allowMixedContent: true,
  },
  server: {
    androidScheme: 'https',
  },
  plugins: {
    RfidReader: {
      // Default sebelum operator mengatur IP server lewat UI.
      defaultIp: '192.168.1.190',
      defaultPort: 6000,
    },
  },
}

export default config
