import http from './http'

export interface Me {
  uid: number
  username: string
  nickname: string
  dept_id?: number
  dept_name?: string
  is_super: boolean
  must_change_password?: boolean
}

export function login(params: { username: string; password: string }) {
  return http.post('/auth/login', params) as Promise<{ token: string }>
}

export function fetchMe() {
  return http.get('/auth/me') as Promise<Me>
}

// changePassword 修改当前登录用户密码（需校验原密码）。
export function changePassword(params: { old_password: string; new_password: string }) {
  return http.post('/auth/change-password', params) as Promise<{ ok: boolean }>
}
