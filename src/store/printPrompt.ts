import { create } from 'zustand'
import type { PrintDoc } from '../services/print'

// Dialog "Cetak Data?" global: siapa pun (halaman aksi laundry, kirim web,
// dsb.) cukup memanggil request(doc) setelah aksi berhasil. Aksi gabungan
// (mis. Laundry Kotor lalu Vendor) memakai requestMany agar beberapa struk
// dicetak berurutan.
interface PrintPromptState {
  docs: PrintDoc[]
  index: number
  request: (doc: PrintDoc) => void
  requestMany: (docs: PrintDoc[]) => void
  advance: () => void
  close: () => void
}

export const usePrintPrompt = create<PrintPromptState>((set) => ({
  docs: [],
  index: 0,
  request: (doc) => set({ docs: [doc], index: 0 }),
  requestMany: (docs) => set({ docs: docs.filter(Boolean), index: 0 }),
  advance: () =>
    set((s) => ({ index: Math.min(s.index + 1, Math.max(0, s.docs.length - 1)) })),
  close: () => set({ docs: [], index: 0 }),
}))
