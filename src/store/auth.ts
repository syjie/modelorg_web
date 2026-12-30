import { create } from 'zustand'

import type { Me } from '../api/auth'
import { clearDesignBackups } from '../utils/process/designBackup'

interface AuthState {
  token: string
  user: Me | null
  setToken: (token: string) => void
  setUser: (user: Me) => void
  logout: () => void
}

export const useAuthStore = create<AuthState>((set) => ({
  token: localStorage.getItem('token') || '',
  user: null,
  setToken: (token) => {
    localStorage.setItem('token', token)
    set({ token })
  },
  setUser: (user) => set({ user }),
  logout: () => {
    clearDesignBackups(true)
    localStorage.removeItem('token')
    set({ token: '', user: null })
  },
}))
