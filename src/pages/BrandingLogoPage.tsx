import { useEffect, useRef, useState } from 'react'
import { apiUpload } from '@/services/api'
import { ApiService } from '@/services/api'
import { useAppConfig } from '@/store/appConfig'
import { useToast } from '@/components/ui/toast'
import logoSq from '@/assets/rsjpharkit-square.png'
import logo from '@/assets/rsjpharkit.png'

type Preview = string | null

function resolveUrl(value?: string | null): Preview {
  if (!value) return null
  if (/^https?:\/\//i.test(value) || value.startsWith('/') || value.startsWith('data:')) return value
  return `${ApiService.getBaseUrl()}/storage/${value.replace(/^\/+/, '')}`
}

export default function BrandingLogoPage() {
  const toast = useToast()
  const branding = useAppConfig((s) => s.config?.branding)
  const loadConfig = useAppConfig((s) => s.load)
  const logoInput = useRef<HTMLInputElement>(null)
  const markInput = useRef<HTMLInputElement>(null)

  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [markFile, setMarkFile] = useState<File | null>(null)
  const [logoPreview, setLogoPreview] = useState<Preview>(null)
  const [markPreview, setMarkPreview] = useState<Preview>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setLogoPreview(resolveUrl(branding?.desktop_logo))
    setMarkPreview(resolveUrl(branding?.desktop_logo_mark))
  }, [branding?.desktop_logo, branding?.desktop_logo_mark])

  const onPick = (field: 'logo' | 'mark', file?: File | null) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast.error('File harus berupa gambar')
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error('Ukuran gambar maksimal 2 MB')
      return
    }
    const preview = URL.createObjectURL(file)
    if (field === 'logo') {
      setLogoFile(file)
      setLogoPreview(preview)
    } else {
      setMarkFile(file)
      setMarkPreview(preview)
    }
  }

  const save = async () => {
    if (!logoFile && !markFile) {
      toast.error('Pilih logo atau logo mark terlebih dahulu')
      return
    }
    const form = new FormData()
    if (logoFile) form.append('desktop_logo', logoFile)
    if (markFile) form.append('desktop_logo_mark', markFile)

    setSaving(true)
    const res = await apiUpload<{ success: boolean; message?: string; data?: any }>(
      `${ApiService.getBaseUrl()}/api/branding/desktop-logo`,
      form,
    )
    setSaving(false)

    if (!res.ok) {
      toast.error(res.message || 'Gagal menyimpan logo sidebar')
      return
    }

    setLogoFile(null)
    setMarkFile(null)
    if (logoInput.current) logoInput.current.value = ''
    if (markInput.current) markInput.current.value = ''
    await loadConfig(true)
    toast.success('Logo sidebar desktop berhasil disimpan')
  }

  const reset = async (kind: 'logo' | 'mark') => {
    const form = new FormData()
    form.append(kind === 'logo' ? 'remove_desktop_logo' : 'remove_desktop_logo_mark', '1')

    setSaving(true)
    const res = await apiUpload<{ success: boolean; message?: string }>(
      `${ApiService.getBaseUrl()}/api/branding/desktop-logo`,
      form,
    )
    setSaving(false)

    if (!res.ok) {
      toast.error(res.message || 'Gagal menghapus logo sidebar')
      return
    }

    if (kind === 'logo') {
      setLogoFile(null)
      setLogoPreview(null)
      if (logoInput.current) logoInput.current.value = ''
    } else {
      setMarkFile(null)
      setMarkPreview(null)
      if (markInput.current) markInput.current.value = ''
    }
    await loadConfig(true)
    toast.success('Logo sidebar berhasil dikembalikan ke bawaan')
  }

  return (
    <div className="space-y-5 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-gray-800 tracking-tight">Logo Sidebar Desktop</h1>
        <p className="text-sm text-gray-500 mt-1">
          Atur logo yang tampil di sidebar aplikasi Desktop. Perubahan ini tidak memengaruhi logo web atau halaman login.
        </p>
      </div>

      <div className="card p-5">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
            <h2 className="font-semibold text-gray-800 mb-1">Logo Utama Sidebar</h2>
            <p className="text-xs text-gray-500 mb-4">Tampil saat sidebar dalam kondisi penuh.</p>
            <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-gray-300 bg-white px-4">
              <img src={logoPreview || logo} alt="Logo sidebar" className="h-12 max-w-[180px] object-contain" />
            </div>
            <input
              ref={logoInput}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              className="mt-3 w-full text-xs text-gray-600"
              onChange={(e) => onPick('logo', e.target.files?.[0])}
            />
            <div className="mt-3 flex gap-2">
              <button type="button" className="btn btn-primary" disabled={saving} onClick={() => logoInput.current?.click()}>
                Pilih Logo
              </button>
              {(logoPreview || logoFile) && (
                <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => reset('logo')}>
                  Kembalikan
                </button>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
            <h2 className="font-semibold text-gray-800 mb-1">Logo Mark Sidebar</h2>
            <p className="text-xs text-gray-500 mb-4">Tampil saat sidebar dipersempit.</p>
            <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-gray-300 bg-white px-4">
              <img src={markPreview || logoSq} alt="Logo mark sidebar" className="h-14 w-14 object-contain" />
            </div>
            <input
              ref={markInput}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              className="mt-3 w-full text-xs text-gray-600"
              onChange={(e) => onPick('mark', e.target.files?.[0])}
            />
            <div className="mt-3 flex gap-2">
              <button type="button" className="btn btn-primary" disabled={saving} onClick={() => markInput.current?.click()}>
                Pilih Logo Mark
              </button>
              {(markPreview || markFile) && (
                <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => reset('mark')}>
                  Kembalikan
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-end gap-3 border-t border-gray-100 pt-4">
          <span className="text-xs text-gray-400">Format: PNG, JPG, WEBP, SVG · Maksimal 2 MB</span>
          <button type="button" className="btn btn-primary" disabled={saving || (!logoFile && !markFile)} onClick={save}>
            {saving ? 'Menyimpan…' : 'Simpan Logo Sidebar'}
          </button>
        </div>
      </div>
    </div>
  )
}
