import http from './http'

export interface UserOption {
  id: number
  username: string
  nickname: string
}

export interface DeptOption {
  id: number
  name: string
  parent_id: number
}

export function fetchUsers(): Promise<{ total: number; list: UserOption[] }> {
  return http.get('/users', { params: { page: 1, limit: 500 } })
}

export function fetchDepts(): Promise<DeptOption[]> {
  return http.get('/depts')
}
