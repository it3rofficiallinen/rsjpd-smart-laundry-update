export interface TagRow {
  epc: string
  number?: string
  item_name?: string
  part?: string
  size?: string
  room_name?: string
  status?: string
  status_code?: string
  status_readable?: string
  washing?: number
  antenna?: number
  rssi?: number
  registered?: boolean
  scanCount?: number
}

export interface UserModel {
  id_user: number
  email: string
  name: string
  access: number
  hospital: string
  photo?: string
}

export interface TagInfo {
  tag_id: string
  number?: string
  circulation?: string
  washing?: number
  item?: ItemInfo | null
  room?: RoomInfo | null
  status?: StatusInfo | null
}

export interface StatusInfo {
  statusItem: string
  readable: string
}

export interface ItemInfo {
  id_item: number
  readable: string
  part: string
  size: string
  number?: string
  tag_count?: number
}

export interface RoomInfo {
  id_room: number
  room: string
  categoryroom_id?: number
}

export interface CheckTagsResult {
  registered: CheckedTag[]
  unregistered: { tag_id: string }[]
}

export interface CheckedTag {
  tag_id: string
  number?: string
  washing?: number
  statusItem_id?: string
  id_item?: number
  item_name?: string
  part?: string
  size?: string
  room_name?: string
}

export interface DashboardStats {
  gd: number
  ts: number
  dg: number
  lk: number
  sn: number
  lb: number
  ps: number
  labels?: Record<string, string>
}

export interface StatusGroupedCategory {
  category_id: number
  tag_count: number
  category_name: string
}

export interface StatusGroupedResult {
  status: string
  label: string
  categories: StatusGroupedCategory[]
}

export interface CategoryItem {
  id_item: number
  item_name: string
  part: string
  size: string
  tag_count: number
  hours_in_area?: number | null
  days?: number | null
  hours?: number | null
}

export interface GroupedCategoryDetail {
  category_id: number
  category_name: string
  tag_count: number
  items: CategoryItem[]
}

export interface StatusItemTagsResult {
  status: string
  item: ItemInfo | null
  tags: ItemTagDetail[]
}

export interface ItemTagDetail {
  tag_id: string
  item_name: string
  part: string
  size: string
  number?: string
  room_name?: string
  room_id?: number
  statusItem_id?: string
  washing?: number
  hours_in_area?: number | null
}

export interface UsingRoom {
  id_room: number
  room_name: string
  categoryroom_id?: number
  tag_count: number
  last_used?: string | null
}

export interface ScannedTag {
  EPC: string
  TID: string
  antenna: number
  RSSI: number
  mode: string
}

export interface ReaderInfo {
  connected: boolean
  portHandle: number
  comAddr: number
  ip: string
  version: string
  readerType: string
  region: string
  power: number
}

export enum LaundryMode {
  Kotor = 'kotor',
  Vendor = 'Vendor',
  Bersih = 'bersih',
  Ruangan = 'ruangan',
  Lemari = 'lemari',
}

export interface ApiResult<T = any> {
  ok: boolean
  message?: string
  data?: T
  status?: number
  errorData?: any
}

export interface RoomRecord {
  id_room: number
  room_name: string
  categoryroom_id?: number
  tag_count: number
  last_used?: string
}
