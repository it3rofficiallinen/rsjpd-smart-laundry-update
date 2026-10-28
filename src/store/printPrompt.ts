import { create } from 'zustand'
import type { PrintDoc } from '../services/print'

// Dialog "Cetak Data?" global: siapa pun (halaman aksi laundry, kirim web,
// dsb.) cukup memanggil request(doc) setelah aksi berhasil.
interface PrintPromptState {
  doc: PrintDoc | null
  request: (doc: PrintDoc) => void
  close: () => void
}

export const usePrintPrompt = create<PrintPromptState>((set) => ({
  doc: null,
  request: (doc) => set({ doc }),
  close: () => set({ doc: null }),
}))
