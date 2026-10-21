import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { UserModel } from '../types'
import { Config } from '../config/config'

interface AuthState {
  user: UserModel | null
  token: string | null
  setUser: (user: UserModel, token: string) => void
  clear: () => void
  isAdmin: () => boolean
}

/**
 * Sinkronkan state auth ke Config global yang dipakai axios.
 * Config.AuthToken menyimpan header lengkap "Bearer <token>".
 */
function applySession(user: UserModel, token: string | null) {
  Config.UserId = String(user.id_user)
  Config.UserName = user.name
  Config.UserEmail = user.email
  Config.UserAccess = user.access
  Config.HospitalId = user.hospital
  Config.AuthToken = token ? `Bearer ${token}` : ''
}

export const useAuth = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      setUser: (user, token) => {
        applySession(user, token)
        set({ user, token })
      },
      clear: () => {
        Config.clearSession()
        set({ user: null, token: null })
      },
      isAdmin: () => {
        const access = get().user?.access
        return access === 0 || access === 1
      },
    }),
    {
      name: 'smart-laundry-auth',
      // Saat aplikasi dibuka ulang, token dari localStorage dipasang kembali ke Config.
      onRehydrateStorage: () => (state) => {
        if (state?.user) {
          applySession(state.user, state.token)
        }
      },
    },
  ),
)
