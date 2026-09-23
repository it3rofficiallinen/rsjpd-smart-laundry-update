import axios, { AxiosInstance, AxiosRequestConfig } from 'axios'
import { Config } from '../config/config'
import { ApiResult } from '../types'
import { toast } from '../components/ui/toast'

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
      Authorization: Config.AuthToken,
    },
  })

  http.interceptors.response.use(
    (res) => res,
    (err) => {
      const message = err?.response?.data?.message || err?.message || 'Terjadi kesalahan jaringan'
      if (err?.code === 'ERR_NETWORK') {
        toast.error('Tidak dapat terhubung ke server. Periksa alamat server & pastikan backend berjalan.')
        return Promise.reject({ message, status: 0 })
      }
      return Promise.reject({ message, status: err?.response?.status })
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
    Authorization: Config.AuthToken,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  }
  if (Config.UserId) h['X-USER-ID'] = String(Config.UserId)
  if (extra) Object.assign(h, extra)
  return h
}

export async function apiGet<T>(url: string, opts?: AxiosRequestConfig): Promise<ApiResult<T>> {
  try {
    const res = await http.get<T>(url, { headers: headers(), ...opts })
    return { ok: true, data: res.data }
  } catch (e: any) {
    return { ok: false, message: e?.message, status: e?.status }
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
    return { ok: false, message: e?.message, status: e?.status }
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
    return { ok: false, message: e?.message, status: e?.status }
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
    return { ok: false, message: e?.message, status: e?.status }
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
      return { ok: false, message: e?.message, status: e?.status }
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
    return { ok: false, message: e?.message, status: e?.status }
  } finally {
    cacheInflight.delete(url)
  }
}

export const ApiService = {
  get: apiGet,
  post: apiPost,
  postForm: apiPostForm,
  put: apiPut,
  getBaseUrl: base,
  setBaseUrl: (url: string) => {
    Config.ApiBaseUrl = url.replace(/\/$/, '')
    resetApiClient()
  },
}

export type { AxiosRequestConfig }