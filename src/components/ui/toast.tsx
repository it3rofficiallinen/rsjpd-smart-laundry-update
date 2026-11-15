import { createContext, useContext, useState, useCallback, ReactNode } from 'react'
import { logActivity } from '../../store/activityLog'

type ToastType = 'success' | 'error' | 'info' | 'warning'

interface Toast {
  id: number
  type: ToastType
  message: string
}

interface ToastContextValue {
  show: (type: ToastType, message: string) => void
  success: (message: string) => void
  error: (message: string) => void
  info: (message: string) => void
  warning: (message: string) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

let toastApi: ToastContextValue | null = null

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])

  const remove = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const show = useCallback(
    (type: ToastType, message: string) => {
      logActivity(
        type === 'success' ? 'success' : type === 'error' ? 'error' : type === 'warning' ? 'warning' : 'info',
        'action',
        message,
      )
      const id = Date.now() + Math.random()
      setToasts((prev) => [...prev.slice(-4), { id, type, message }])
      setTimeout(() => remove(id), 4000)
    },
    [remove],
  )

  toastApi = { show, success: (m) => show('success', m), error: (m) => show('error', m), info: (m) => show('info', m), warning: (m) => show('warning', m) }

  const icons: Record<ToastType, string> = {
    success: 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z',
    error: 'M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
    info: 'M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
    warning: 'M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  }

  const colors: Record<ToastType, string> = {
    success: 'bg-emerald-600',
    error: 'bg-red-600',
    info: 'bg-blue-600',
    warning: 'bg-amber-500',
  }

  return (
    <ToastContext.Provider value={toastApi}>
      {children}
      <div className="fixed top-4 right-4 z-[1000] space-y-2 min-w-[300px] max-w-[420px]">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`flex items-start gap-3 px-4 py-3 rounded-xl shadow-menu text-white animate-fade-in-up ${colors[t.type]}`}
          >
            <svg className="w-5 h-5 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d={icons[t.type]} />
            </svg>
            <div className="text-sm font-medium flex-1 break-words">{t.message}</div>
            <button
              onClick={() => remove(t.id)}
              className="text-white/70 hover:text-white transition-colors shrink-0"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx
}

export const toast = {
  show: (type: ToastType, message: string) => toastApi?.show(type, message),
  success: (message: string) => toastApi?.success(message),
  error: (message: string) => toastApi?.error(message),
  info: (message: string) => toastApi?.info(message),
  warning: (message: string) => toastApi?.warning(message),
}
