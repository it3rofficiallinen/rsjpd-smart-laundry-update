import { create } from 'zustand'
import type { TagRow } from '../types'

interface ScanDraftState {
  rows: TagRow[]
  selectedEpc: string[]
  addScannedTags: (tags: TagRow[]) => void
  seedRows: (tags: TagRow[]) => void
  applyCheckResult: (patches: Record<string, Partial<TagRow>>, unregistered: string[]) => void
  toggleSelected: (epc: string) => void
  setSelectedEpc: (epcs: string[]) => void
  removeTags: (epcs: string[]) => void
  resetScan: () => void
}

export const useScanDraft = create<ScanDraftState>((set) => ({
  rows: [],
  selectedEpc: [],
  addScannedTags: (tags) =>
    set((s) => {
      const known = new Set(s.rows.map((r) => r.epc.toUpperCase()))
      const fresh = tags.filter((t) => t.epc && !known.has(t.epc.toUpperCase()))
      if (fresh.length === 0) return s
      return {
        rows: [...fresh, ...s.rows],
        selectedEpc: [...s.selectedEpc, ...fresh.map((t) => t.epc)],
      }
    }),
  seedRows: (tags) =>
    set((s) => {
      const known = new Set(s.rows.map((r) => r.epc.toUpperCase()))
      const fresh = tags.filter((t) => t.epc && !known.has(t.epc.toUpperCase()))
      if (fresh.length === 0) return s
      return {
        rows: [...fresh, ...s.rows],
      }
    }),
  applyCheckResult: (patches, unregistered) =>
    set((s) => {
      const reg = new Map(Object.entries(patches).map(([k, v]) => [k.toUpperCase(), v]))
      const unreg = new Set(unregistered.map((e) => e.toUpperCase()))
      const rows = s.rows.map((r) => {
        const key = r.epc.toUpperCase()
        const patch = reg.get(key)
        if (patch) return { ...r, ...patch }
        if (unreg.has(key)) return { ...r, registered: false }
        return r
      })
      return { rows }
    }),
  toggleSelected: (epc) =>
    set((s) => ({
      selectedEpc: s.selectedEpc.includes(epc)
        ? s.selectedEpc.filter((e) => e !== epc)
        : [...s.selectedEpc, epc],
    })),
  setSelectedEpc: (epcs) => set({ selectedEpc: epcs }),
  removeTags: (epcs) =>
    set((s) => {
      const removing = new Set(epcs)
      return {
        rows: s.rows.filter((r) => !removing.has(r.epc)),
        selectedEpc: s.selectedEpc.filter((e) => !removing.has(e)),
      }
    }),
  resetScan: () => set({ rows: [], selectedEpc: [] }),
}))