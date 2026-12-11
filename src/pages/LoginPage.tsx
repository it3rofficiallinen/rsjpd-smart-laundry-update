import { useEffect, useRef, useState, FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { login, loginWithFace } from '../services/auth'
import { ApiService } from '../services/api'
import { Config } from '../config/config'
import { Spinner } from '../components/ui/badges'
import { toast } from '../components/ui/toast'
import logo from '../assets/rsjpharkit.png'

/**
 * Rapikan alamat server yang diketik operator:
 * - "192.168.1.10:8000" -> "http://192.168.1.10:8000"
 * - buang spasi, garis miring di akhir, dan akhiran "/api"
 */
function normalizeServer(input: string): string {
  let url = input.trim()
  if (!url) return ''
  if (!/^https?:\/\//i.test(url)) url = `http://${url}`
  url = url.replace(/\/+$/, '')
  url = url.replace(/\/api$/i, '')
  return url
}

declare global {
  interface Window {
    faceapi?: any
  }
}

let faceApiLoadPromise: Promise<void> | null = null
let faceModelsLoaded = false

async function loadFaceApi(): Promise<void> {
  if (window.faceapi && faceModelsLoaded) return
  if (faceApiLoadPromise) return faceApiLoadPromise
  faceApiLoadPromise = (async () => {
    if (!window.faceapi) {
      await new Promise<void>((resolve, reject) => {
        const s = document.createElement('script')
        s.src = 'https://cdn.jsdelivr.net/npm/face-api.js@0.22.2/dist/face-api.min.js'
        s.onload = () => resolve()
        s.onerror = () => reject(new Error('Gagal memuat library face recognition'))
        document.head.appendChild(s)
      })
    }
    if (!faceModelsLoaded) {
      const modelUrl = 'https://justadudewhohacks.github.io/face-api.js/models'
      await Promise.all([
        window.faceapi.nets.tinyFaceDetector.loadFromUri(modelUrl),
        window.faceapi.nets.faceLandmark68Net.loadFromUri(modelUrl),
        window.faceapi.nets.faceRecognitionNet.loadFromUri(modelUrl),
      ])
      faceModelsLoaded = true
    }
  })()
  try {
    await faceApiLoadPromise
  } catch (e) {
    faceApiLoadPromise = null
    throw e
  }
}

export default function LoginPage() {
  const [server, setServer] = useState(Config.ApiBaseUrl)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [showFace, setShowFace] = useState(false)
  const [faceBusy, setFaceBusy] = useState(false)
  const [faceStatus, setFaceStatus] = useState('')
  const [cameraReady, setCameraReady] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const navigate = useNavigate()

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    if (videoRef.current) videoRef.current.srcObject = null
    setCameraReady(false)
  }

  useEffect(() => {
    return () => stopCamera()
  }, [])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!server.trim()) return toast.warning('Alamat server wajib diisi')
    if (!email.trim()) return toast.warning('Email wajib diisi')
    if (!password) return toast.warning('Password wajib diisi')

    setLoading(true)
    try {
      const base = normalizeServer(server)
      Config.setApiBaseUrl(base)
      setServer(base)
      const res = await login(email.trim(), password)
      if (res.ok) {
        toast.success(`Selamat datang, ${res.data?.data?.user?.name || ''}`.trim())
        navigate('/', { replace: true })
      } else {
        toast.error(res.message || 'Login gagal')
      }
    } catch (err: any) {
      toast.error(err?.message || 'Terjadi kesalahan')
    } finally {
      setLoading(false)
    }
  }

  const openFaceLogin = async () => {
    if (!server.trim()) return toast.warning('Isi alamat server dulu')
    const base = normalizeServer(server)
    Config.setApiBaseUrl(base)
    setServer(base)
    setShowFace(true)
    setFaceStatus('')
    setTimeout(() => { void startCamera() }, 100)
  }

  const startCamera = async () => {
    try {
      setFaceBusy(true)
      setFaceStatus('Memuat model wajah...')
      await loadFaceApi()
      stopCamera()
      setFaceStatus('Menyalakan kamera...')
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      })
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
      }
      setCameraReady(true)
      setFaceStatus('Kamera aktif. Posisikan wajah lalu klik "Scan & Masuk".')
    } catch (e: any) {
      console.error(e)
      setFaceStatus(e?.message || 'Gagal menyalakan kamera / memuat model.')
      toast.error(e?.message || 'Gagal menyalakan kamera')
      stopCamera()
    } finally {
      setFaceBusy(false)
    }
  }

  const scanFaceLogin = async () => {
    if (!videoRef.current || !streamRef.current) {
      toast.warning('Kamera belum aktif')
      return
    }
    try {
      setFaceBusy(true)
      setFaceStatus('Mendeteksi wajah...')
      const detection = await window.faceapi
        .detectSingleFace(videoRef.current, new window.faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.5 }))
        .withFaceLandmarks()
        .withFaceDescriptor()
      if (!detection) {
        setFaceStatus('Wajah tidak terdeteksi. Coba lagi dengan pencahayaan cukup.')
        toast.warning('Wajah tidak terdeteksi')
        return
      }
      const descriptor = Array.from(detection.descriptor as Float32Array).map((n) => Number(n))
      setFaceStatus('Mencocokkan wajah...')
      const res = await loginWithFace(descriptor)
      if (!res.ok) {
        setFaceStatus(res.message || 'Wajah tidak dikenali.')
        toast.error(res.message || 'Login wajah gagal')
        return
      }
      stopCamera()
      setShowFace(false)
      toast.success(`Selamat datang, ${res.data?.data?.user?.name || ''}`.trim())
      navigate('/', { replace: true })
    } catch (e: any) {
      console.error(e)
      setFaceStatus(e?.message || 'Gagal login dengan wajah')
      toast.error(e?.message || 'Gagal login dengan wajah')
    } finally {
      setFaceBusy(false)
    }
  }

  const closeFace = () => {
    stopCamera()
    setShowFace(false)
    setFaceStatus('')
  }

  return (
    <div className="relative h-full w-full overflow-hidden flex items-center justify-center p-6">
      <div className="absolute inset-0 bg-gradient-to-br from-emerald-700 via-emerald-600 to-teal-500" />
      <div className="absolute inset-0 opacity-20">
        <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full bg-teal-300 blur-3xl animate-[pulse_6s_ease-in-out_infinite]" />
        <div className="absolute -bottom-24 -right-24 w-[28rem] h-[28rem] rounded-full bg-emerald-300 blur-3xl animate-[pulse_8s_ease-in-out_infinite]" />
        <div className="absolute top-1/3 left-1/2 w-72 h-72 rounded-full bg-teal-200 blur-3xl animate-[pulse_10s_ease-in-out_infinite]" />
      </div>
      <div className="absolute inset-0 opacity-[0.08]" style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, white 1px, transparent 0)', backgroundSize: '28px 28px' }} />

      <div className="relative w-full max-w-[420px] bg-white rounded-3xl shadow-2xl overflow-hidden animate-fade-in-up">
        <div className="h-1.5 bg-gradient-to-r from-primary via-emerald-400 to-teal-400" />

        <div className="px-10 py-10">
          <div className="flex flex-col items-center mb-8">
            <img src={logo} alt="RSJPD Harapan Kita" className="w-[210px] max-w-full h-auto object-contain mb-4" />
            <h1 className="text-xl font-bold text-gray-800 tracking-tight">SMART LAUNDRY</h1>
            <p className="text-xs text-gray-400 mt-1 font-medium tracking-widest">RSJPD HARAPAN KITA</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="label">Alamat Server</label>
              <div className="relative">
                <span className="absolute inset-y-0 left-3 flex items-center text-gray-400">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75" />
                  </svg>
                </span>
                <input
                  type="text"
                  value={server}
                  onChange={(e) => setServer(e.target.value)}
                  placeholder="http://localhost:8000"
                  className="input pl-9"
                />
              </div>
              <p className="text-[11px] text-gray-400 mt-1">
                Contoh: <span className="font-mono">http://192.168.1.10:8000</span> atau{' '}
                <span className="font-mono">http://localhost:8000</span>
              </p>
            </div>

            <div>
              <label className="label">Email</label>
              <div className="relative">
                <span className="absolute inset-y-0 left-3 flex items-center text-gray-400">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
                  </svg>
                </span>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@email.com"
                  autoComplete="username"
                  className="input pl-9"
                />
              </div>
            </div>

            <div>
              <label className="label">Password</label>
              <div className="relative">
                <span className="absolute inset-y-0 left-3 flex items-center text-gray-400">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
                  </svg>
                </span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="********"
                  autoComplete="current-password"
                  className="input pl-9 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600"
                >
                  {showPassword ? (
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.894 7.894L21 21m-3.228-3.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243m4.242 4.242L9.88 9.88" />
                    </svg>
                  ) : (
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full py-3 mt-2 !text-base shadow-lg shadow-primary/25 hover:shadow-primary/35"
            >
              {loading ? (
                <div className="flex items-center gap-2">
                  <Spinner size={18} color="#fff" />
                  Memeriksa...
                </div>
              ) : (
                'Masuk'
              )}
            </button>
          </form>

          <div className="flex items-center gap-3 my-4">
            <div className="h-px flex-1 bg-gray-200" />
            <span className="text-[11px] text-gray-400 font-medium">atau</span>
            <div className="h-px flex-1 bg-gray-200" />
          </div>

          <button
            type="button"
            onClick={openFaceLogin}
            className="w-full py-3 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 font-semibold hover:bg-emerald-100 transition-colors flex items-center justify-center gap-2"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
            </svg>
            Login dengan Wajah
          </button>

          <p className="text-center text-xs text-gray-400 mt-8">
            &copy; {new Date().getFullYear()} RSJPD Harapan Kita - Sistem Smart Laundry
          </p>
        </div>
      </div>

      {showFace && (
        <div className="fixed inset-0 z-[700] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/45 backdrop-blur-sm" onClick={closeFace} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-5">
            <div className="flex items-start justify-between gap-3 mb-3">
              <div>
                <h3 className="text-base font-semibold text-gray-800">Login dengan Wajah</h3>
                <p className="text-xs text-gray-500">Posisikan wajah ke kamera lalu scan.</p>
              </div>
              <button type="button" onClick={closeFace} className="text-gray-400 hover:text-gray-600">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="rounded-xl overflow-hidden bg-slate-900 relative" style={{ minHeight: 260 }}>
              <video ref={videoRef} autoPlay playsInline muted className="w-full" style={{ maxHeight: 340, objectFit: 'cover', display: cameraReady ? 'block' : 'none' }} />
              {!cameraReady && (
                <div className="flex flex-col items-center justify-center text-slate-400 py-12 px-4 text-center" style={{ minHeight: 260 }}>
                  <svg className="w-12 h-12 mb-2 opacity-70" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
                  </svg>
                  <p className="text-sm">Kamera belum aktif</p>
                  <p className="text-[11px] text-slate-500 mt-1">Izinkan akses kamera jika diminta</p>
                </div>
              )}
            </div>

            <p className="text-[12px] text-gray-500 mt-3 min-h-[18px]">{faceStatus || 'Menyiapkan...'}</p>

            <div className="grid grid-cols-2 gap-2 mt-3">
              <button type="button" onClick={startCamera} disabled={faceBusy} className="btn w-full !py-2.5">
                {cameraReady ? 'Nyalakan Ulang' : 'Nyalakan Kamera'}
              </button>
              <button
                type="button"
                onClick={scanFaceLogin}
                disabled={faceBusy || !cameraReady}
                className="btn w-full !py-2.5 text-white font-semibold"
                style={{ backgroundColor: '#16a34a', opacity: faceBusy || !cameraReady ? 0.55 : 1 }}
              >
                {faceBusy ? 'Memproses...' : 'Scan & Masuk'}
              </button>
            </div>
            <p className="text-[11px] text-gray-400 mt-3 text-center">Jika gagal, gunakan login email & password.</p>
          </div>
        </div>
      )}
    </div>
  )
}
