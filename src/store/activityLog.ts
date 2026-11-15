import { useSyncExternalStore } from 'react'

export type ActivityLevel = 'debug' | 'info' | 'success' | 'warning' | 'error'
export type ActivitySource = 'reader' | 'api' | 'action' | 'system' | 'ai'

export interface ActivityEntry {
  id: number
  ts: number
  level: ActivityLevel
  source: ActivitySource
  message: string
}

const MAX_ENTRIES = 3000

let entries: ActivityEntry[] = []
let snapshot: ActivityEntry[] = []
const listeners = new Set<() => void>()
let nextId = 1

function emit() {
  snapshot = entries
  listeners.forEach((l) => l())
}

export function logActivity(
  level: ActivityLevel,
  source: ActivitySource,
  message: string,
): ActivityEntry {
  const entry: ActivityEntry = { id: nextId++, ts: Date.now(), level, source, message }
  entries = [...entries, entry]
  if (entries.length > MAX_ENTRIES) entries = entries.slice(entries.length - MAX_ENTRIES)
  emit()
  return entry
}

export function clearActivity(): void {
  entries = []
  emit()
}

export function subscribeActivity(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function getActivitySnapshot(): ActivityEntry[] {
  return snapshot
}

export function useActivityLog(): ActivityEntry[] {
  return useSyncExternalStore(subscribeActivity, getActivitySnapshot)
}

export function classifyLevel(message: string): ActivityLevel {
  const m = message.toLowerCase()
  if (
    m.includes('gagal') ||
    m.includes('error') ||
    m.includes('fail') ||
    m.includes('tidak dapat') ||
    m.includes('gag') ||
    m.includes('0xff') ||
    m.includes('timeout')
  ) {
    return 'error'
  }
  if (m.includes('warn') || m.includes('peringatan')) return 'warning'
  return 'info'
}
