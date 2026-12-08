import { create } from 'zustand'

import type { Me } from '../api/auth'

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
    localStorage.removeItem('token')
    set({ token: '', user: null })
  },
}))
