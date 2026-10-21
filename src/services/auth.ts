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

export async function login(email: string, password: string): Promise<ApiResult<LoginResponse>> {
  const url = `${ApiService.getBaseUrl()}/api/auth/login`
  const res = await apiPost<LoginResponse>(url, { email, password })
  if (res.ok && res.data?.status === 'success' && res.data.data?.user && res.data.data.token) {
    const u = res.data.data.user
    const user: UserModel = {
      id_user: u.id_user,
      name: u.name,
      email: u.email,
      access: u.access,
      hospital: u.hospital,
    }
    Config.ApiBaseUrl = ApiService.getBaseUrl()
    // setUser juga memasang Authorization: Bearer <token> ke Config.
    useAuth.getState().setUser(user, res.data.data.token)
    return { ok: true, data: res.data }
  }
  return { ok: false, message: res.data?.message || res.message || 'Login gagal' }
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