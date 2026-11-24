import axios, { AxiosInstance, AxiosRequestConfig } from 'axios'
import { Config } from '../config/config'
import { ApiResult } from '../types'
import { toast } from '../components/ui/toast'
import { useAuth } from '../store/auth'

let http: AxiosInstance

// --- Cache layer (memory + in-flight dedupe) ---

const cacheStore = new Map<string, { value: unknown; expiresAt: number }>()
const cacheInflight = new Map<string, Promise<unknown>>()

export function clearApiCache(): void {
  cacheStore.clear()
}

export function resetApiClient() {
  http = axios.create({
    timeout: 120000,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
  })

  http.interceptors.response.use(
    (res) => res,
    (err) => {
      const rawMessage = err?.response?.data?.message
      const message = rawMessage || err?.message || 'Terjadi kesalahan jaringan'
      const status = err?.response?.status ?? (err?.code === 'ERR_NETWORK' ? 0 : undefined)

      // Hanya 401 "Unauthenticated" dari Sanctum yang berarti token hilang/kadaluarsa.
      // 401 dari login/PIN yang salah tidak boleh menghapus sesi yang sedang aktif.
      if (status === 401 && typeof rawMessage === 'string' && rawMessage.toLowerCase().startsWith('unauthenticated')) {
        useAuth.getState().clear()
      }

      // Jangan tampilkan toast di sini — biarkan caller (mis. login) yang handle.
      // data dibawa terus supaya caller bisa mendeteksi flag seperti need_weight.
      return Promise.reject({ message, status, data: err?.response?.data })
    },
  )

  clearApiCache()
}

resetApiClient()

function base(): string {
  return Config.ApiBaseUrl.replace(/\/$/, '')
}

function headers(extra?: Record<string, string>): Record<string, string> {
  const h: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  }
  if (Config.AuthToken) h.Authorization = Config.AuthToken
  if (Config.AreaCode) h['X-AREA-CODE'] = Config.AreaCode
  // ngrok free menampilkan halaman peringatan untuk request non-browser.
  // Header ini membuat tunnel meneruskan request ke Laravel, bukan ke HTML warning.
  h['Ngrok-Skip-Browser-Warning'] = 'true'
  if (extra) Object.assign(h, extra)
  return h
}

export async function apiGet<T>(url: string, opts?: AxiosRequestConfig): Promise<ApiResult<T>> {
  try {
    const res = await http.get<T>(url, { headers: headers(), ...opts })
    return { ok: true, data: res.data }
  } catch (e: any) {
    return { ok: false, message: e?.message, status: e?.status, data: e?.data, errorData: e?.data }
  }
}

export async function apiPost<T = any>(
  url: string,
  data?: any,
  opts?: AxiosRequestConfig,
): Promise<ApiResult<T>> {
  try {
    const res = await http.post<T>(url, data ?? {}, { headers: headers(), ...opts })
    return { ok: true, data: res.data }
  } catch (e: any) {
    return { ok: false, message: e?.message, status: e?.status, data: e?.data, errorData: e?.data }
  }
}

export async function apiPostForm<T = any>(
  url: string,
  formData: Record<string, any>,
  opts?: AxiosRequestConfig,
): Promise<ApiResult<T>> {
  const params = new URLSearchParams()
  Object.entries(formData).forEach(([k, v]) => {
    if (v !== undefined && v !== null) params.append(k, String(v))
  })
  try {
    const res = await http.post<T>(url, params, {
      headers: { ...headers(), 'Content-Type': 'application/x-www-form-urlencoded' },
      ...opts,
    })
    return { ok: true, data: res.data }
  } catch (e: any) {
    return { ok: false, message: e?.message, status: e?.status, data: e?.data, errorData: e?.data }
  }
}

export async function apiUpload<T = any>(
  url: string,
  formData: FormData,
  opts?: AxiosRequestConfig,
): Promise<ApiResult<T>> {
  const uploadHeaders = headers()
  delete uploadHeaders['Content-Type']

  try {
    const res = await http.post<T>(url, formData, {
      headers: uploadHeaders,
      ...opts,
    })
    return { ok: true, data: res.data }
  } catch (e: any) {
    return { ok: false, message: e?.message, status: e?.status, data: e?.data, errorData: e?.data }
  }
}

export async function apiPut<T = any>(
  url: string,
  data?: any,
  opts?: AxiosRequestConfig,
): Promise<ApiResult<T>> {
  try {
    const res = await http.put<T>(url, data ?? {}, { headers: headers(), ...opts })
    return { ok: true, data: res.data }
  } catch (e: any) {
    return { ok: false, message: e?.message, status: e?.status, data: e?.data, errorData: e?.data }
  }
}

// --- Cache layer (memory + in-flight dedupe) ---

export async function apiGetCached<T>(url: string, ttlMs: number, opts?: AxiosRequestConfig): Promise<ApiResult<T>> {
  const hit = cacheStore.get(url)
  if (hit && Date.now() < hit.expiresAt) return { ok: true, data: hit.value as T }

  const inFlight = cacheInflight.get(url)
  if (inFlight) {
    try {
      return { ok: true, data: (await inFlight) as T }
    } catch (e: any) {
      return { ok: false, message: e?.message, status: e?.status, data: e?.data, errorData: e?.data }
    }
  }

  const p = http
    .get<T>(url, { headers: headers(), ...opts })
    .then((res) => res.data)
    .then((data) => {
      cacheStore.set(url, { value: data, expiresAt: Date.now() + ttlMs })
      return data
    })

  cacheInflight.set(url, p)
  try {
    const data = await p
    return { ok: true, data }
  } catch (e: any) {
    cacheStore.delete(url)
    return { ok: false, message: e?.message, status: e?.status, data: e?.data, errorData: e?.data }
  } finally {
    cacheInflight.delete(url)
  }
}

export const ApiService = {
  get: apiGet,
  post: apiPost,
  postForm: apiPostForm,
  upload: apiUpload,
  put: apiPut,
  getBaseUrl: base,
  setBaseUrl: (url: string) => {
    Config.ApiBaseUrl = url.replace(/\/$/, '')
    resetApiClient()
  },
}

export type { AxiosRequestConfig }
