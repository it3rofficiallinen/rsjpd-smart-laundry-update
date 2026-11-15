import { useEffect, useState } from 'react'

declare global {
  interface Window {
    Capacitor?: {
      getPlatform?: () => string
      isNativePlatform?: () => boolean
    }
    androidBridge?: any
  }
}

export function useIsAndroid() {
  const [isAndroid, setIsAndroid] = useState(false)

  useEffect(() => {
    const detect = () => {
      // Capacitor native Android
      if (typeof window !== 'undefined') {
        if (window.Capacitor?.getPlatform?.() === 'android') {
          setIsAndroid(true)
          return
        }
        // User agent fallback
        if (/Android/i.test(navigator.userAgent)) {
          setIsAndroid(true)
          return
        }
        // androidBridge fallback
        if (window.androidBridge) {
          setIsAndroid(true)
          return
        }
      }
      setIsAndroid(false)
    }
    detect()
  }, [])

  return isAndroid
}

// Helper untuk apply class ke body/html
export function useAndroidClass() {
  const isAndroid = useIsAndroid()

  useEffect(() => {
    if (isAndroid) {
      document.documentElement.classList.add('is-android')
      document.body.classList.add('is-android')
    } else {
      document.documentElement.classList.remove('is-android')
      document.body.classList.remove('is-android')
    }
    return () => {
      document.documentElement.classList.remove('is-android')
      document.body.classList.remove('is-android')
    }
  }, [isAndroid])
}
