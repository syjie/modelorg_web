import http from './http'

export interface Me {
  uid: number
  username: string
  nickname: string
  is_super: boolean
}

export function login(params: { username: string; password: string }) {
  return http.post('/auth/login', params) as Promise<{ token: string }>
}

export function fetchMe() {
  return http.get('/auth/me') as Promise<Me>
}
