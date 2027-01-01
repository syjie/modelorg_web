import http, { downloadFile } from './http'

export interface UserOption {
  id: number
  username: string
  nickname: string
  dept_id?: number
}

export interface DeptOption {
  id: number
  name: string
  parent_id: number
}

export type SystemStatus = 0 | 1

export interface UserDTO extends UserOption {
  dept_id: number
  status: SystemStatus
  is_super: boolean
  role_ids?: number[]
  create_time: string
  update_time: string
}

export interface UserQueryParams {
  page?: number
  limit?: number
  keyword?: string
  dept_id?: number
  status?: SystemStatus
}

export interface UserListResult {
  total: number
  list: UserDTO[]
}

export interface CreateUserPayload {
  username: string
  nickname: string
  password: string
  dept_id?: number
  status?: SystemStatus
  role_ids?: number[]
}

export interface UpdateUserPayload {
  nickname?: string
  dept_id?: number
  status?: SystemStatus
  role_ids?: number[]
}

export interface DeptDTO extends DeptOption {
  sort: number
  status: SystemStatus
  leader_uid: number
  create_time: string
  update_time: string
}

export interface CreateDeptPayload {
  name: string
  parent_id?: number
  sort?: number
  leader_uid?: number
}

export interface UpdateDeptPayload {
  name?: string
  parent_id?: number
  sort?: number
  status?: SystemStatus
  leader_uid?: number
}

export interface RoleDTO {
  id: number
  name: string
  code: string
  status: SystemStatus
  menu_ids?: number[]
  user_count?: number
  create_time: string
  update_time: string
}

export interface CreateRolePayload {
  name: string
  code: string
  status?: SystemStatus
}

export interface UpdateRolePayload {
  name?: string
  status?: SystemStatus
}

export type MenuTargetType = 'group' | 'page' | 'entity' | 'flow' | 'button'

export interface MenuDTO {
  id: number
  parent_id: number
  title: string
  path: string
  icon: string
  sort: number
  status: SystemStatus
  target_type: MenuTargetType
  is_entity_group?: boolean
  target_key: string
  target_id: number
  children?: MenuDTO[]
}

export interface CreateMenuPayload {
  parent_id?: number
  title: string
  target_type: MenuTargetType
  target_key?: string
  target_id?: number
  icon?: string
  sort?: number
  status?: SystemStatus
}

export interface UpdateMenuPayload {
  parent_id?: number
  title?: string
  target_type?: MenuTargetType
  target_key?: string
  target_id?: number
  icon?: string
  sort?: number
  status?: SystemStatus
}

export interface IdResult {
  id: number
}

export type AuditLogEvent = 'add' | 'update' | 'delete'

export interface AuditLogDTO {
  id: number
  table: string
  pk_id: number
  event: AuditLogEvent
  field: string
  old_value: string | null
  new_value: string | null
  create_uid: number
  operator_name: string
  create_time: string
}

export interface AuditLogQueryParams {
  page?: number
  limit?: number
  table?: string
  event?: AuditLogEvent
  uid?: number
  pk_id?: number
  keyword?: string
  start?: string
  end?: string
}

export interface AuditLogListResult {
  total: number
  list: AuditLogDTO[]
}

export interface UserImportFailed {
  row: number
  error: string
}

export interface UserImportResult {
  total: number
  success: number
  failed: UserImportFailed[]
  user_ids: number[]
}

// fetchUsers 兼容旧调用：返回下拉选项所需的最小字段（固定取前 500 条）。
export function fetchUsers(): Promise<{ total: number; list: UserOption[] }> {
  return http.get('/users', { params: { page: 1, limit: 500 } })
}

// fetchDepts 兼容旧调用：返回部门平铺列表。
export function fetchDepts(): Promise<DeptOption[]> {
  return http.get('/depts')
}

// fetchUserList 按分页、关键词、部门、状态查询用户管理列表。
export function fetchUserList(params: UserQueryParams = {}): Promise<UserListResult> {
  return http.get('/admin/system/users', { params })
}

// createUser 新建用户（用户名唯一，密码不少于 6 位）。
export function createUser(data: CreateUserPayload): Promise<UserDTO> {
  return http.post('/admin/system/users', data)
}

// updateUser 更新用户昵称、部门、状态与角色绑定。
export function updateUser(id: number, data: UpdateUserPayload): Promise<UserDTO> {
  return http.put(`/admin/system/users/${id}`, data)
}

// resetUserPassword 重置指定用户的登录密码。
export function resetUserPassword(id: number, password: string): Promise<IdResult> {
  return http.post(`/admin/system/users/${id}/reset-password`, { password })
}

// disableUser 停用指定用户（DELETE /users/:id 语义为停用）。
export function disableUser(id: number): Promise<IdResult> {
  return http.delete(`/admin/system/users/${id}`)
}

// downloadUserImportTemplate 下载用户批量导入模板（xlsx 文件流）。
export function downloadUserImportTemplate(): Promise<Blob> {
  return downloadFile('/admin/system/users/import-template')
}

// importUsers 上传 xlsx/xls/csv 批量创建用户，默认密码用于未设置密码的账号。
export function importUsers(file: File, defaultPassword: string): Promise<UserImportResult> {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('default_password', defaultPassword)
  return http.post('/admin/system/users/import', formData)
}

// fetchDeptList 查询部门管理所需的完整部门列表（按 sort,id 升序）。
export function fetchDeptList(): Promise<DeptDTO[]> {
  return http.get('/admin/system/depts')
}

// createDept 新建部门。
export function createDept(data: CreateDeptPayload): Promise<DeptDTO> {
  return http.post('/admin/system/depts', data)
}

// updateDept 更新部门信息与状态。
export function updateDept(id: number, data: UpdateDeptPayload): Promise<DeptDTO> {
  return http.put(`/admin/system/depts/${id}`, data)
}

// deleteDept 删除部门（存在子部门或用户时后端返回 409 业务错误）。
export function deleteDept(id: number): Promise<IdResult> {
  return http.delete(`/admin/system/depts/${id}`)
}

// fetchRoles 查询角色列表（含用户数与已授权菜单 id）。
export function fetchRoles(): Promise<{ list: RoleDTO[] }> {
  return http.get('/admin/system/roles')
}

// createRole 新建角色。
export function createRole(data: CreateRolePayload): Promise<RoleDTO> {
  return http.post('/admin/system/roles', data)
}

// updateRole 更新角色名称与状态。
export function updateRole(id: number, data: UpdateRolePayload): Promise<RoleDTO> {
  return http.put(`/admin/system/roles/${id}`, data)
}

// deleteRole 删除角色（存在用户绑定时后端返回 409 业务错误）。
export function deleteRole(id: number): Promise<IdResult> {
  return http.delete(`/admin/system/roles/${id}`)
}

// updateRoleMenus 全量替换角色菜单授权。
export function updateRoleMenus(id: number, menuIds: number[]): Promise<IdResult> {
  return http.put(`/admin/system/roles/${id}/menus`, { menu_ids: menuIds })
}

// fetchMenuTree 查询菜单树（超管返回全部，普通用户返回已授权菜单及父级闭包）。
export function fetchMenuTree(): Promise<MenuDTO[]> {
  return http.get('/menus')
}

/** 查询包含暂不可用目标的完整菜单树，仅管理端使用。 */
export function fetchAdminMenuTree(): Promise<MenuDTO[]> {
  return http.get('/admin/system/menus')
}

// createMenu 新建菜单节点。
export function createMenu(data: CreateMenuPayload): Promise<MenuDTO> {
  return http.post('/admin/system/menus', data)
}

// updateMenu 更新菜单节点信息（父级不可指向自身或后代）。
export function updateMenu(id: number, data: UpdateMenuPayload): Promise<MenuDTO> {
  return http.put(`/admin/system/menus/${id}`, data)
}

/** 按顺序保存完整的同级菜单 ID。 */
export function reorderMenus(parentId: number, menuIds: number[]): Promise<{ parent_id: number }> {
  return http.put('/admin/system/menus/sort', { parent_id: parentId, menu_ids: menuIds })
}

// deleteMenu 删除菜单节点（存在子菜单时后端返回 409 业务错误）。
export function deleteMenu(id: number): Promise<IdResult> {
  return http.delete(`/admin/system/menus/${id}`)
}

// fetchLogList 分页查询系统字段级审计日志（仅超级管理员可访问）。
export function fetchLogList(params: AuditLogQueryParams = {}): Promise<AuditLogListResult> {
  return http.get('/admin/system/logs', { params })
}
