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

export const useAuth = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      setUser: (user, token) => {
        Config.UserId = String(user.id_user)
        Config.UserName = user.name
        Config.UserEmail = user.email
        Config.UserAccess = user.access
        Config.HospitalId = user.hospital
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
    { name: 'smart-laundry-auth' },
  ),
)