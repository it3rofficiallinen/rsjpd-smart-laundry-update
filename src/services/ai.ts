import { isElectron } from '../types/electron'

export const DEFAULT_AI_MODEL = 'gemini-2.5-flash'

export interface AiConfig {
  apiKey: string
  model: string
}

export interface AiResult {
  ok: boolean
  text?: string
  error?: string
}

export async function getAiConfig(): Promise<AiConfig> {
  if (!isElectron()) return { apiKey: '', model: DEFAULT_AI_MODEL }
  try {
    const c = await window.electronApi!.ai.getConfig()
    return {
      apiKey: c?.apiKey || '',
      model: c?.model || DEFAULT_AI_MODEL,
    }
  } catch {
    return { apiKey: '', model: DEFAULT_AI_MODEL }
  }
}

export async function setAiConfig(cfg: Partial<AiConfig>): Promise<{ ok: boolean }> {
  if (!isElectron()) return { ok: false }
  try {
    return await window.electronApi!.ai.setConfig(cfg)
  } catch {
    return { ok: false }
  }
}

export async function askAi(prompt: string, context?: string): Promise<AiResult> {
  if (!isElectron()) {
    return { ok: false, error: 'AI hanya berjalan dalam aplikasi desktop (Electron).' }
  }
  const full =
    context && context.trim()
      ? `Konteks (log aktivitas aplikasi):\n${context}\n\nPertanyaan: ${prompt}`
      : prompt
  try {
    return await window.electronApi!.ai.ask({ prompt: full })
  } catch (e: any) {
    return { ok: false, error: e?.message || 'Gagal memanggil AI.' }
  }
}
