import { ApiService, apiGet, apiPost, apiGetCached, clearApiCache } from './api'
import { Config } from '../config/config'
import {
  CheckTagsResult,
  CheckedTag,
  ItemInfo,
  ApiResult,
  StatusInfo,
} from '../types'

export interface OfficerInfo {
  id_user: number
  name: string
  email: string
  phone: string
  access: number
  has_pin: boolean
  has_face?: boolean
}

export async function getOfficers(): Promise<ApiResult<OfficerInfo[]>> {
  const url = `${ApiService.getBaseUrl()}/api/auth/officers`
  const res = await apiGet<{ status: string; message?: string; data: OfficerInfo[] }>(url)
  if (res.ok && res.data?.status === 'success') {
    return { ok: true, data: Array.isArray(res.data.data) ? res.data.data : [] }
  }
  return { ok: false, message: res.data?.message || res.message || 'Gagal memuat daftar petugas' }
}

export async function verifyOfficerPin(officer: {
  email: string
  pin: string
}): Promise<ApiResult<{ user: OfficerInfo }>> {
  const url = `${ApiService.getBaseUrl()}/api/auth/verify-pin`
  const res = await apiPost<{ status: string; message?: string; data?: { user: OfficerInfo } }>(url, officer)
  if (res.ok && res.data?.status === 'success' && res.data.data?.user) {
    return { ok: true, data: res.data.data }
  }
  return { ok: false, message: res.data?.message || res.message || 'Verifikasi PIN gagal' }
}

export async function verifyOfficerFace(officer: {
  email: string
  descriptor: number[]
}): Promise<ApiResult<{ user: OfficerInfo }>> {
  const url = `${ApiService.getBaseUrl()}/api/auth/verify-face`
  const res = await apiPost<{ status: string; message?: string; data?: { user: OfficerInfo } }>(url, officer)
  if (res.ok && res.data?.status === 'success' && res.data.data?.user) {
    return { ok: true, data: res.data.data }
  }
  return { ok: false, message: res.data?.message || res.message || 'Verifikasi wajah gagal' }
}

export async function checkTags(epcList: string[]): Promise<ApiResult<CheckTagsResult>> {
  const unique = Array.from(new Set(epcList))
  if (unique.length === 0) return { ok: true, data: { registered: [], unregistered: [] } }
  const url = `${ApiService.getBaseUrl()}/rfid/check-tags`
  return apiPost<CheckTagsResult>(url, { tag_ids: unique.join(',') })
}

export async function getAllTags(): Promise<ApiResult<CheckTagsResult>> {
  const url = `${ApiService.getBaseUrl()}/rfid/all-tags`
  return ApiService.get(url)
}

export async function lookupTags(epcList: string[]): Promise<ApiResult<any>> {
  const unique = Array.from(new Set(epcList))
  if (unique.length === 0) return { ok: true, data: { tags: [] } }
  const url = `${ApiService.getBaseUrl()}/tagid/rfid/${unique.join(',')}/`
  return ApiService.get(url)
}

export async function searchItems(q: string): Promise<ApiResult<{ data: ItemInfo[] }>> {
  const url = `${ApiService.getBaseUrl()}/rfid/search-items?q=${encodeURIComponent(q)}`
  return ApiService.get(url)
}

export async function getNextNumber(): Promise<ApiResult<{ number: string }>> {
  const url = `${ApiService.getBaseUrl()}/rfid/next-number`
  return ApiService.get(url)
}

export async function registerTags(data: {
  tag_ids: string
  itembyhospital_id: number
  number?: string
  room_id?: number
}): Promise<ApiResult<any>> {
  const url = `${ApiService.getBaseUrl()}/rfid/register-tags`
  const res = await apiPost(url, data)
  clearApiCache()
  return res
}

export async function getRooms(): Promise<ApiResult<{ id_room: number; room: string; categoryroom_id?: number }[]>> {
  const url = `${ApiService.getBaseUrl()}/rfid/rooms`
  return apiGetCached(url, 300_000)
}

export async function getStatuses(): Promise<ApiResult<{ statuses: StatusInfo[] }>> {
  const url = `${ApiService.getBaseUrl()}/rfid/statuses`
  return apiGetCached(url, 300_000)
}

export async function getDashboard(): Promise<
  ApiResult<{
    gd: number
    ts: number
    dg: number
    lk: number
    sn: number
    lb: number
    ps: number
    labels?: Record<string, string>
  }>
> {
  const url = `${ApiService.getBaseUrl()}/rfid/dashboard`
  return apiGetCached(url, 10_000)
}

export interface DashboardAlertItem {
  item_name?: string
  item_readable?: string
  part?: string
  size?: string
  tag_id?: string
  number?: string
  total_at_Vendor?: number
  total_at_rewash?: number
  hours_stuck?: number
  hours_in_laundry?: number
  oldest_sent_at?: string
  received_at?: string
}

export interface DashboardAlerts {
  vendor: DashboardAlertItem[]
  rewash: DashboardAlertItem[]
  clean: DashboardAlertItem[]
}

export async function getDashboardAlerts(): Promise<ApiResult<DashboardAlerts>> {
  const url = `${ApiService.getBaseUrl()}/rfid/dashboard-alerts`
  const res = await apiGet<{ success: boolean; data: DashboardAlerts }>(url)
  if (res.ok && res.data?.data) {
    return { ok: true, data: res.data.data }
  }
  return { ok: false, message: res.message || 'Gagal memuat notifikasi dashboard' }
}

export async function getStatusDetailGrouped(statusCode: string): Promise<ApiResult<any>> {
  const url = `${ApiService.getBaseUrl()}/rfid/status-detail-grouped/${statusCode}`
  return apiGetCached(url, 15_000)
}

export async function getStatusDetail(
  statusCode: string,
  opts?: { limit?: number; sort?: 'hours' },
): Promise<ApiResult<any>> {
  const q = new URLSearchParams()
  if (opts?.limit) q.set('limit', String(opts.limit))
  if (opts?.sort) q.set('sort', opts.sort)
  const qs = q.toString()
  const url = `${ApiService.getBaseUrl()}/rfid/status-detail/${statusCode}${qs ? `?${qs}` : ''}`
  return apiGetCached(url, 15_000)
}

export async function getStatusDetailCategory(statusCode: string, categoryId: number): Promise<ApiResult<any>> {
  const url = `${ApiService.getBaseUrl()}/rfid/status-detail-category/${statusCode}/${categoryId}`
  return apiGetCached(url, 15_000)
}

export async function getStatusDetailItem(statusCode: string, itemId: number): Promise<ApiResult<any>> {
  const url = `${ApiService.getBaseUrl()}/rfid/status-detail-item/${statusCode}/${itemId}`
  return apiGetCached(url, 15_000)
}

export async function getUsingRooms(): Promise<ApiResult<{ rooms: any[] }>> {
  const url = `${ApiService.getBaseUrl()}/rfid/using-rooms`
  return ApiService.get(url)
}

export async function getUsingRoomDetail(roomId: number): Promise<ApiResult<any>> {
  const url = `${ApiService.getBaseUrl()}/rfid/using-room-detail/${roomId}`
  return ApiService.get(url)
}

export async function getRoomRecap(params?: { from?: string; to?: string }): Promise<ApiResult<{ rooms: any[] }>> {
  const q = new URLSearchParams()
  if (params?.from) q.set('from', params.from)
  if (params?.to) q.set('to', params.to)
  const qs = q.toString()
  const url = `${ApiService.getBaseUrl()}/rfid/room-recap${qs ? `?${qs}` : ''}`
  return ApiService.get(url)
}

export async function saveToShadow(tagIds: string[] | string): Promise<ApiResult<any>> {
  const url = `${ApiService.getBaseUrl()}/tagid/shadow/store`
  const tagList = Array.isArray(tagIds) ? tagIds : [tagIds]
  const res = await apiPost(url, { tag_ids: tagList.join(',') })
  clearApiCache()
  return res
}

export async function sendTagsToWeb(tagIds: string[], userId?: number): Promise<ApiResult<any>> {
  const url = `${ApiService.getBaseUrl()}/tagid/shadow/store`
  const res = await apiPost(url, { user_id: userId, tag_ids: tagIds })
  clearApiCache()
  return res
}

// --- Workflow actions ---

export async function doStorageIn(tagIds: string[], officer: string): Promise<ApiResult<any>> {
  const url = `${ApiService.getBaseUrl()}/rfid/storage-in`
  const res = await apiPost(url, { tag_ids: tagIds.join(','), officer })
  clearApiCache()
  return res
}

export async function doStorageOut(tagIds: string[], payload: {
  room_id: number
  officer: string
  date?: string
}): Promise<ApiResult<any>> {
  const url = `${ApiService.getBaseUrl()}/rfid/storage-out`
  const res = await apiPost(url, { tag_ids: tagIds.join(','), ...payload })
  clearApiCache()
  return res
}

export async function doWarehouseTransfer(tagIds: string[], payload: {
  warehouse_id: number
  officer: string
  date?: string
}): Promise<ApiResult<any>> {
  const url = Config.endpoints.warehouseTransfer(ApiService.getBaseUrl())
  const res = await apiPost(url, { tag_ids: tagIds.join(','), ...payload })
  clearApiCache()
  return res
}

export async function doLaundryIn(tagIds: string[], payload: {
  weight: number
  danger: string
  officer: string
  reason?: string
  date?: string
  room_id?: number
}): Promise<ApiResult<any>> {
  const url = `${ApiService.getBaseUrl()}/rfid/laundry-in`
  const res = await apiPost(url, { tag_ids: tagIds.join(','), ...payload })
  clearApiCache()
  return res
}

export async function doLaundryInVendor(tagIds: string[], payload: {
  weight: number
  danger: string
  officer: string
  reason?: string
  date?: string
  room_id?: number
}): Promise<ApiResult<any>> {
  const url = `${ApiService.getBaseUrl()}/rfid/laundry-in-Vendor`
  const res = await apiPost(url, { tag_ids: tagIds.join(','), ...payload })
  clearApiCache()
  return res
}

export async function doLaundryOut(tagIds: string[], payload: {
  officer: string
  weight?: number
  danger?: string
  reason?: string
  date?: string
}): Promise<ApiResult<any>> {
  const url = `${ApiService.getBaseUrl()}/rfid/laundry-out`
  const res = await apiPost(url, { tag_ids: tagIds.join(','), ...payload })
  clearApiCache()
  return res
}

export async function doRewash(tagIds: string[], payload: {
  officer: string
  reason: string
  // Cuci ulang tidak memakai berat karena tidak menghitung biaya lagi.
  weight?: number
  date?: string
}): Promise<ApiResult<any>> {
  const url = `${ApiService.getBaseUrl()}/rfid/rewash`
  const res = await apiPost(url, { tag_ids: tagIds.join(','), ...payload })
  clearApiCache()
  return res
}

export async function doVendorComplete(tagIds: string[], officer: string): Promise<ApiResult<any>> {
  const url = `${ApiService.getBaseUrl()}/rfid/vendor-complete`
  const res = await apiPost(url, { tag_ids: tagIds.join(','), officer })
  clearApiCache()
  return res
}

export async function doPemusnahan(tagIds: string[], payload: {
  officer?: string
  reason?: string
  date?: string
}): Promise<ApiResult<any>> {
  const url = `${ApiService.getBaseUrl()}/rfid/pemusnahan`
  const res = await apiPost(url, { tag_ids: tagIds.join(','), ...payload })
  clearApiCache()
  return res
}

export async function doUpdateStatusBulk(tagIds: string[], targetStatus: string): Promise<ApiResult<any>> {
  const url = `${ApiService.getBaseUrl()}/rfid/update-status-bulk`
  const res = await apiPost(url, { tag_ids: tagIds.join(','), target_status: targetStatus })
  clearApiCache()
  return res
}

// --- Rekap & Detail Ruangan ---

export async function getRoomRecapAll(): Promise<ApiResult<{ rooms: any[] }>> {
  const url = `${ApiService.getBaseUrl()}/rfid/room-recap-all`
  return apiGetCached(url, 15_000)
}

export async function getRoomDetailFull(roomId: number): Promise<ApiResult<any>> {
  const url = `${ApiService.getBaseUrl()}/rfid/room-detail-full/${roomId}`
  return apiGetCached(url, 15_000)
}

export async function adminUpdateTag(
  tagId: string,
  data: { room_id?: number; statusItem_id?: string },
): Promise<ApiResult<any>> {
  const url = `${ApiService.getBaseUrl()}/rfid/admin/update-tag`
  const res = await apiPost(url, { tag_id: tagId, ...data })
  clearApiCache()
  return res
}

export async function adminUpdateRoom(
  data: { room_id: number; room?: string },
): Promise<ApiResult<any>> {
  const url = `${ApiService.getBaseUrl()}/rfid/admin/update-room`
  const res = await apiPost(url, { ...data })
  clearApiCache()
  return res
}

// --- Laporan / Rekaman (Record) ---

async function reportGet(path: string, params?: { from?: string; to?: string }): Promise<ApiResult<any>> {
  const q = new URLSearchParams()
  if (params?.from) q.set('from', params.from)
  if (params?.to) q.set('to', params.to)
  const qs = q.toString()
  const url = `${ApiService.getBaseUrl()}/rfid/report/${path}${qs ? `?${qs}` : ''}`
  return apiGetCached(url, 30_000)
}

export async function getReportItems(): Promise<ApiResult<any>> {
  return reportGet('items')
}

export async function getReportRoomUsing(params?: { from?: string; to?: string }): Promise<ApiResult<any>> {
  return reportGet('room-using', params)
}

export async function getReportStorage(params?: { from?: string; to?: string }): Promise<ApiResult<any>> {
  return reportGet('storage', params)
}

export async function getReportLaundry(params?: { from?: string; to?: string }): Promise<ApiResult<any>> {
  return reportGet('laundry', params)
}

export async function getReportPemusnahan(params?: { from?: string; to?: string }): Promise<ApiResult<any>> {
  return reportGet('pemusnahan', params)
}

export async function getReportRoomLaundryRecap(params?: {
  from?: string
  to?: string
  rk_from?: string
  rk_to?: string
}): Promise<ApiResult<any>> {
  const q = new URLSearchParams()
  if (params?.from) q.set('from', params.from)
  if (params?.to) q.set('to', params.to)
  if (params?.rk_from) q.set('rk_from', params.rk_from)
  if (params?.rk_to) q.set('rk_to', params.rk_to)
  const qs = q.toString()
  const url = `${ApiService.getBaseUrl()}/rfid/report/room-laundry-recap${qs ? `?${qs}` : ''}`
  return apiGetCached(url, 30_000)
}

export async function getReportCompare(params?: {
  from?: string
  to?: string
  room_id?: number
}): Promise<ApiResult<any>> {
  const q = new URLSearchParams()
  if (params?.from) q.set('from', params.from)
  if (params?.to) q.set('to', params.to)
  if (params?.room_id) q.set('room_id', String(params.room_id))
  const qs = q.toString()
  const url = `${ApiService.getBaseUrl()}/rfid/report/compare${qs ? `?${qs}` : ''}`
  return apiGetCached(url, 30_000)
}

export async function getCompareTimeline(tag: string): Promise<ApiResult<any>> {
  const url = `${ApiService.getBaseUrl()}/rfid/report/compare/timeline/${encodeURIComponent(tag)}`
  return apiGetCached(url, 15_000)
}

export async function getReportRooms(): Promise<ApiResult<any>> {
  const url = `${ApiService.getBaseUrl()}/rfid/report/rooms`
  return ApiService.get(url)
}

export async function getReportRoomUsingDetail(roomId: number | string): Promise<ApiResult<any>> {
  const url = `${ApiService.getBaseUrl()}/rfid/report/rooms/${roomId}/using`
  return ApiService.get(url)
}

export async function getReportRoomUsingDetailTags(roomId: number | string, date: string): Promise<ApiResult<any>> {
  const url = `${ApiService.getBaseUrl()}/rfid/report/rooms/${roomId}/using/detail?date=${encodeURIComponent(date)}`
  return ApiService.get(url)
}

export async function getReportItemTags(itemId: number | string): Promise<ApiResult<any>> {
  const url = `${ApiService.getBaseUrl()}/rfid/report/item-tags/${itemId}`
  return ApiService.get(url)
}

export type ReportExportKind = 'barang' | 'room-using' | 'storage' | 'laundry' | 'pemusnahan' | 'room-laundry-recap' | 'compare'

export async function exportReportExcel(
  kind: ReportExportKind,
  params?: { from?: string; to?: string; ids?: (number | string)[]; room_id?: number; rk_from?: string; rk_to?: string },
): Promise<{ ok: boolean; canceled?: boolean; message?: string; fileName?: string }> {
  try {
    const q = new URLSearchParams()
    if (params?.from) q.set('from', params.from)
    if (params?.to) q.set('to', params.to)
    if (params?.ids?.length) q.set('ids', params.ids.join(','))
    if (params?.room_id) q.set('room_id', String(params.room_id))
    if (params?.rk_from) q.set('rk_from', params.rk_from)
    if (params?.rk_to) q.set('rk_to', params.rk_to)
    const qs = q.toString()
    const url = `${ApiService.getBaseUrl()}/rfid/report/export/${kind}${qs ? `?${qs}` : ''}`
    const res = await fetch(url, {
      headers: {
        Authorization: Config.AuthToken,
        Accept: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Ngrok-Skip-Browser-Warning': 'true',
      },
    })
    if (!res.ok) return { ok: false, message: `Gagal mengekspor (${res.status})` }
    const buf = await res.arrayBuffer()
    const fileName = `laporan-${kind}-${new Date().toISOString().slice(0, 10)}.xlsx`
    if (window.electronApi?.file) {
      const out = await window.electronApi.file.save({ defaultPath: fileName, data: buf })
      return {
        ok: out.ok,
        canceled: out.canceled,
        message: out.canceled ? 'Dibatalkan' : out.ok ? 'Tersimpan' : out.message,
      }
    }
    const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = fileName
    a.click()
    URL.revokeObjectURL(a.href)
    return { ok: true, fileName }
  } catch (e: any) {
    return { ok: false, message: e?.message || 'Gagal mengekspor' }
  }
}
