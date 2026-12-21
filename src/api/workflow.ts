import type { EntityDTO, EntityFieldDTO, EntityRelationDTO, RecordRow } from './entity'
import http from './http'
import type { FillConfig, ProcessFlowNode, ProcessFormJson } from '../types/process'

export type FlowDefinitionStatus = 0 | 1 | 2
export type FlowFormMode = 'reference' | 'self'
export type FlowNodeType = 'start' | 'approval' | 'cc' | 'condition' | 'end'
export type FlowApproverType = 'user' | 'role' | 'dept_leader' | 'initiator_dept_leader'
export type FlowConditionOp = 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte' | 'in' | 'contains'
export type FlowInstanceStatus = 0 | 1 | 2 | 3 | 4
export type FlowTaskStatus = 0 | 1 | 2 | 3 | 4
export type FlowScope = 'all' | 'todo' | 'done' | 'started' | 'cc'
export type FlowCommentAction =
  | 'approve'
  | 'reject'
  | 'comment'
  | 'transfer'
  | 'resubmit'
  | 'withdraw'
  | 'close'

export interface FlowCondition {
  field: string
  op: FlowConditionOp
  value: unknown
}

export interface FlowNodeSettings {
  timeout_hours?: number
  allow_reject?: boolean
  next_node_key?: string
  else_node_key?: string
}

export interface FlowDefinitionDTO {
  id: number
  name: string
  api_name: string
  form_mode: FlowFormMode
  entity_id: number
  status: FlowDefinitionStatus
  version: number
  group_id?: number
  type?: number
  icon: string
  bg_color?: string
  description: string
  desc?: string
  settings_json?: Record<string, unknown>
  form_json?: ProcessFormJson
  fill_json?: FillConfig
  flow_json?: ProcessFlowNode[]
  create_uid: number
  update_uid: number
  create_time: string
  update_time: string
}

export interface FlowNodeDTO {
  id?: number
  flow_id?: number
  node_key: string
  name: string
  type: FlowNodeType
  sort: number
  approver_type?: FlowApproverType
  approver_ids_json?: number[]
  condition_json?: FlowCondition
  settings_json?: FlowNodeSettings
}

export interface FlowDefinitionListItem extends FlowDefinitionDTO {
  entity_name: string
  node_count: number
}

export interface FlowDefinitionDetailDTO {
  definition: FlowDefinitionDTO
  form_json?: ProcessFormJson
  fill_json?: FillConfig
  flow_json?: ProcessFlowNode[]
  entity: EntityDTO
  fields: EntityFieldDTO[]
  nodes: FlowNodeDTO[]
  layouts: Array<Record<string, unknown>>
}

export type FlowDesignVersionSource = 'create' | 'save' | 'publish' | 'rollback'

export interface FlowDesignVersionDTO {
  id: number
  flow_id: number
  version_no: number
  source: FlowDesignVersionSource
  source_version_no: number
  name: string
  icon: string
  description: string
  group_id: number
  type: number
  bg_color: string
  create_uid: number
  creator_name?: string
  create_time: string
}

export interface FlowDesignVersionDetailDTO extends FlowDesignVersionDTO {
  settings_json: Record<string, unknown>
  form_json: ProcessFormJson
  fill_json: FillConfig
  flow_json: ProcessFlowNode[]
}

export interface FlowDesignVersionListResult {
  total: number
  list: FlowDesignVersionDTO[]
}

export interface FlowInitialFieldInput {
  field: string
  type: string
  label: string
  sort?: number
  validate_json?: Record<string, unknown>
  options_json?: Array<{ label: string; value: string }>
  props_json?: Record<string, unknown>
}

export interface CreateFlowDefinitionPayload {
  name: string
  form_mode: FlowFormMode
  entity_id?: number
  fields?: FlowInitialFieldInput[]
  icon?: string
  bg_color?: string
  group_id?: number
  type?: number
  description?: string
  settings_json?: Record<string, unknown>
  form_json?: ProcessFormJson
  fill_json?: FillConfig
  flow_json?: ProcessFlowNode[]
}

export interface UpdateFlowDefinitionPayload {
  name?: string
  icon?: string
  description?: string
  group_id?: number
  type?: number
  bg_color?: string
  settings_json?: Record<string, unknown>
}

export interface SaveFlowDesignPayload extends UpdateFlowDefinitionPayload {
  form_json?: ProcessFormJson
  fill_json?: FillConfig
  flow_json?: ProcessFlowNode[]
}

export interface FlowInstanceDTO {
  id: number
  flow_id: number
  flow_name?: string
  entity_id: number
  record_id: number
  title: string
  status: FlowInstanceStatus
  current_node_key: string
  current_node_name?: string
  applicant_uid: number
  applicant_name?: string
  applicant_dept_id: number
  paused: boolean
  pause_reason: string
  version: number
  create_time: string
  update_time: string
  finish_time?: string | null
}

export interface FlowTaskDTO {
  id: number
  instance_id: number
  node_key: string
  node_name: string
  assignee_uid: number
  assignee_name?: string
  status: FlowTaskStatus
  comment: string
  due_time?: string | null
  urged_count: number
  is_current: boolean
  handle_time?: string | null
  create_time: string
  update_time: string
}

export interface FlowCommentDTO {
  id: number
  instance_id: number
  task_id: number
  node_key: string
  uid: number
  user_name?: string
  action: FlowCommentAction
  content: string
  create_time: string
}

export interface FlowCcDTO {
  id: number
  instance_id: number
  node_key: string
  uid: number
  user_name?: string
  is_read: boolean
  read_time?: string | null
  create_time: string
}

export interface FlowLogDTO {
  id: number
  instance_id: number
  action: string
  node_key: string
  uid: number
  user_name?: string
  content: string
  create_time: string
}

export interface FlowInstancePermissions {
  can_handle: boolean
  can_approve: boolean
  can_reject: boolean
  can_withdraw: boolean
  can_resubmit: boolean
  can_pause: boolean
  can_urge: boolean
  can_close: boolean
}

export interface FlowInstanceDetailDTO {
  instance: FlowInstanceDTO
  flow: FlowDefinitionDTO
  nodes: FlowNodeDTO[]
  entity: EntityDTO
  fields: EntityFieldDTO[]
  relations: EntityRelationDTO[]
  record: RecordRow | null
  tasks: FlowTaskDTO[]
  comments: FlowCommentDTO[]
  ccs: FlowCcDTO[]
  logs: FlowLogDTO[]
  current_tasks: FlowTaskDTO[]
  permissions: FlowInstancePermissions
}

export interface FlowDefinitionListParams {
  page?: number
  limit?: number
  keyword?: string
  status?: FlowDefinitionStatus
}

export interface FlowDefinitionListResult {
  total: number
  list: FlowDefinitionListItem[]
}

export interface CreateFlowInstancePayload {
  record_id?: number
  data?: Record<string, unknown>
  title?: string
  draft?: boolean
}

export interface FlowInstanceListParams {
  page?: number
  limit?: number
  status?: FlowInstanceStatus
  flow_id?: number
  scope?: FlowScope
  keyword?: string
}

export interface FlowInstanceListResult {
  total: number
  list: FlowInstanceDTO[]
}

export interface ApproveFlowTaskPayload {
  comment?: string
  fields?: Record<string, unknown>
}

export interface ResubmitFlowInstancePayload {
  fields?: Record<string, unknown>
  comment?: string
}

export interface CreateFlowDefinitionResult {
  definition: FlowDefinitionDTO
  entity: EntityDTO
  fields: EntityFieldDTO[]
  nodes: FlowNodeDTO[]
}

export function createFlowDefinition(
  payload: CreateFlowDefinitionPayload,
): Promise<CreateFlowDefinitionResult> {
  return http.post('/admin/flows/definitions', payload)
}

export function fetchFlowDefinitions(params: FlowDefinitionListParams): Promise<FlowDefinitionListResult> {
  return http.get('/admin/flows/definitions', { params })
}

export function fetchFlowDefinitionDetail(id: number): Promise<FlowDefinitionDetailDTO> {
  return http.get(`/admin/flows/definitions/${id}`)
}

export function fetchFlowDefinitionVersions(
  id: number,
  params: { page?: number; limit?: number } = {},
): Promise<FlowDesignVersionListResult> {
  return http.get(`/admin/flows/definitions/${id}/versions`, { params })
}

export function fetchFlowDefinitionVersion(
  id: number,
  versionId: number,
): Promise<FlowDesignVersionDetailDTO> {
  return http.get(`/admin/flows/definitions/${id}/versions/${versionId}`)
}

export function rollbackFlowDefinitionVersion(
  id: number,
  versionId: number,
): Promise<FlowDefinitionDetailDTO> {
  return http.post(`/admin/flows/definitions/${id}/versions/${versionId}/rollback`)
}

/** 读取当前用户可发起流程的运行态详情。 */
export function fetchFlowStartDetail(id: number): Promise<FlowDefinitionDetailDTO> {
  return http.get(`/flow/definitions/${id}`)
}

export function updateFlowDefinition(
  id: number,
  payload: UpdateFlowDefinitionPayload,
): Promise<FlowDefinitionDTO> {
  return http.put(`/admin/flows/definitions/${id}`, payload)
}

// saveFlowDesign 统一保存流程基础信息与 form_json/fill_json/flow_json。
export function saveFlowDesign(
  id: number,
  payload: SaveFlowDesignPayload,
): Promise<FlowDefinitionDetailDTO> {
  return http.put(`/admin/flows/definitions/${id}/design`, payload)
}

export function saveFlowNodes(
  definitionId: number,
  nodes: FlowNodeDTO[],
): Promise<{ nodes: FlowNodeDTO[] }> {
  return http.put(`/admin/flows/definitions/${definitionId}/nodes`, { nodes })
}

export function publishFlowDefinition(
  id: number,
): Promise<{ version: number; status: FlowDefinitionStatus }> {
  return http.post(`/admin/flows/definitions/${id}/publish`)
}

export function offlineFlowDefinition(id: number): Promise<{ status: FlowDefinitionStatus }> {
  return http.post(`/admin/flows/definitions/${id}/offline`)
}

export function createFlowInstance(
  definitionId: number,
  payload: CreateFlowInstancePayload,
): Promise<FlowInstanceDetailDTO> {
  return http.post(`/flow/definitions/${definitionId}/instances`, payload)
}

export function fetchFlowInstances(params: FlowInstanceListParams): Promise<FlowInstanceListResult> {
  return http.get('/flow/instances', { params })
}

export function fetchFlowInstanceDetail(id: number): Promise<FlowInstanceDetailDTO> {
  return http.get(`/flow/instances/${id}`)
}

export function submitFlowInstance(id: number): Promise<FlowInstanceDetailDTO> {
  return http.post(`/flow/instances/${id}/submit`)
}

export function approveFlowTask(
  instanceId: number,
  taskId: number,
  payload: ApproveFlowTaskPayload = {},
): Promise<FlowInstanceDetailDTO> {
  return http.post(`/flow/instances/${instanceId}/tasks/${taskId}/approve`, payload)
}

export function rejectFlowTask(
  instanceId: number,
  taskId: number,
  payload: { comment?: string } = {},
): Promise<FlowInstanceDetailDTO> {
  return http.post(`/flow/instances/${instanceId}/tasks/${taskId}/reject`, payload)
}

export function resubmitFlowInstance(
  id: number,
  payload: ResubmitFlowInstancePayload = {},
): Promise<FlowInstanceDetailDTO> {
  return http.post(`/flow/instances/${id}/resubmit`, payload)
}

export function withdrawFlowInstance(
  id: number,
  payload: { comment?: string } = {},
): Promise<FlowInstanceDetailDTO> {
  return http.post(`/flow/instances/${id}/withdraw`, payload)
}

export function pauseFlowInstance(
  id: number,
  reason: string,
): Promise<FlowInstanceDetailDTO> {
  return http.post(`/flow/instances/${id}/pause`, { reason })
}

export function resumeFlowInstance(id: number): Promise<FlowInstanceDetailDTO> {
  return http.post(`/flow/instances/${id}/resume`)
}

export function urgeFlowInstance(id: number): Promise<{ urged: number }> {
  return http.post(`/flow/instances/${id}/urge`)
}

export function closeFlowInstance(
  id: number,
  reason: string,
): Promise<FlowInstanceDetailDTO> {
  return http.post(`/flow/instances/${id}/close`, { reason })
}

export function createFlowComment(
  instanceId: number,
  content: string,
): Promise<FlowCommentDTO> {
  return http.post(`/flow/instances/${instanceId}/comments`, { content })
}

export function transferFlowInstance(
  instanceId: number,
  payload: { task_id: number; to_uid: number; comment?: string },
): Promise<FlowInstanceDetailDTO> {
  return http.post(`/flow/instances/${instanceId}/transfer`, payload)
}

export function readFlowCc(instanceId: number, ccId: number): Promise<{ id: number }> {
  return http.post(`/flow/instances/${instanceId}/ccs/${ccId}/read`)
}
