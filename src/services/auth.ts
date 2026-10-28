import { ApiService, apiPost } from './api'
import { Config, getStatusMeta } from '../config/config'
import { useAuth } from '../store/auth'
import { UserModel, ApiResult } from '../types'

export interface LoginResponse {
  status: string
  message?: string
  data: {
    token?: string
    token_type?: string
    user: {
      id_user: number
      name: string
      email: string
      phone?: string
      access: number
      hospital: string
    }
  }
}

/** Pesan error login yang bisa langsung ditindaklanjuti operator. */
function loginErrorMessage(res: ApiResult<LoginResponse>): string {
  const msg = (res.message || '').trim()
  if (res.status === 0 || /network error|failed to fetch|econnrefused|timeout/i.test(msg)) {
    return 'Tidak dapat terhubung ke server. Periksa alamat server (contoh: http://192.168.1.10:8000) dan pastikan server menyala.'
  }
  if (res.status === 429) {
    return 'Terlalu banyak percobaan login. Tunggu sekitar 1 menit lalu coba lagi.'
  }
  if (!msg) return 'Login gagal'
  return msg
}

export async function login(email: string, password: string): Promise<ApiResult<LoginResponse>> {
  const url = `${ApiService.getBaseUrl()}/api/auth/login`
  const res = await apiPost<LoginResponse>(url, { email, password })
  // Beberapa instalasi server lama membalas sukses tanpa token. Tetap izinkan
  // login supaya aplikasi desktop bisa dipakai di server versi lama maupun baru.
  if (res.ok && res.data?.status === 'success' && res.data.data?.user) {
    const u = res.data.data.user
    const user: UserModel = {
      id_user: u.id_user,
      name: u.name,
      email: u.email,
      access: u.access,
      hospital: u.hospital,
    }
    Config.ApiBaseUrl = ApiService.getBaseUrl()
    // setUser juga memasang Authorization: Bearer <token> ke Config (kosong bila
    // server tidak mengirim token — server lama tidak memerlukannya).
    useAuth.getState().setUser(user, res.data.data.token || '')
    return { ok: true, data: res.data }
  }
  return { ok: false, message: loginErrorMessage(res), status: res.status }
}

export async function logout() {
  try {
    await apiPost('/api/auth/logout')
  } finally {
    useAuth.getState().clear()
  }
}

export function getRoleLabel(access?: number): string {
  if (access === undefined || access === null) return '-'
  if (access === 0 || access === 1) return 'Administrator'
  return 'Operator'
}

export function formatDate(dateStr?: string): string {
  if (!dateStr) return '-'
  try {
    const d = new Date(dateStr)
    if (isNaN(d.getTime())) return dateStr
    return d.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
  } catch {
    return dateStr
  }
}

export function formatDateTime(dateStr?: string): string {
  if (!dateStr) return '-'
  try {
    const d = new Date(dateStr)
    if (isNaN(d.getTime())) return dateStr
    return d.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return dateStr
  }
}

export { getStatusMeta }
export default { login, logout, getRoleLabel }