import type {
  EntityDTO,
  EntityFieldDTO,
  EntityRelationDTO,
  MasterDetailChange,
  MasterDetailSaveResult,
  RelationCandidatePageDTO,
  RecordRow,
} from './entity'
import http from './http'
import type { DesignCheckResult } from './design'
import type { RuleTrace } from '../types/rules'
import type { FillConfig, ProcessFlowNode, ProcessFormJson } from '../types/process'
import { setBusinessClock } from '../utils/businessClock'

export type FlowDefinitionStatus = 0 | 1 | 2
export type FlowFormMode = 'reference' | 'self'
export type FlowNodeType =
  | 'start'
  | 'approval'
  | 'handle'
  | 'cc'
  | 'condition'
  | 'update_data'
  | 'parallel_fork'
  | 'parallel_join'
  | 'delay'
  | 'subflow'
  | 'external_request'
  | 'end'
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
  published_version_id?: number | null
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
  node_type_num?: number
  sort: number
  approver_type?: FlowApproverType
  approver_ids_json?: number[]
  condition_json?: FlowCondition
  settings_json?: FlowNodeSettings
  node_property_json?: Record<string, unknown>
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
  relations?: EntityRelationDTO[]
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
  managed_design?: boolean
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
  flow_version_id?: number
  flow_name?: string
  entity_id: number
  record_id: number
  parent_instance_id?: number
  parent_branch_id?: number
  parent_execution_id?: number
  nesting_depth?: number
  title: string
  status: FlowInstanceStatus
  current_node_key: string
  current_node_name?: string
  applicant_uid: number
  applicant_name?: string
  applicant_dept_id: number
  paused: boolean
  pause_reason: string
  paused_at?: string | null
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
  round?: number
  branch_id?: number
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

export type FlowBranchStatus = 'active' | 'waiting' | 'completed' | 'canceled'

export interface FlowBranchDTO {
  id: number
  instance_id: number
  fork_batch_id: number
  parent_branch_id: number
  fork_node_key: string
  node_key: string
  branch_no: number
  status: FlowBranchStatus
  version: number
  arrived_at?: string | null
  completed_at?: string | null
  create_time: string
  update_time: string
}

export interface FlowForkBatchDTO {
  id: number
  instance_id: number
  fork_node_key: string
  join_node_key: string
  join_mode: string
  required_count: number
  source_branch_id: number
  status: 'running' | 'completed' | 'canceled'
  create_time: string
  update_time: string
  finish_time?: string | null
}

export interface FlowJoinArrivalDTO {
  id: number
  instance_id: number
  fork_batch_id: number
  join_node_key: string
  branch_id: number
  create_time: string
}

export type FlowNodeExecutionStatus =
  | 'pending'
  | 'running'
  | 'waiting'
  | 'completed'
  | 'failed'
  | 'uncertain'
  | 'canceled'

export interface FlowNodeExecutionDTO {
  id: number
  instance_id: number
  branch_id: number
  node_key: string
  node_type: FlowNodeType
  round_no: number
  status: FlowNodeExecutionStatus
  attempts: number
  due_at?: string | null
  remaining_seconds: number
  timing_mode: string
  pause_started_at?: string | null
  lease_until?: string | null
  target_entity_id: number
  target_record_id: number
  child_instance_id: number
  result_summary: string
  error_summary: string
  reconciled_uid: number
  reconciled_time?: string | null
  reconciliation_note: string
  create_time: string
  update_time: string
  finish_time?: string | null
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
  branches?: FlowBranchDTO[]
  fork_batches?: FlowForkBatchDTO[]
  join_arrivals?: FlowJoinArrivalDTO[]
  active_node_keys?: string[]
  node_executions?: FlowNodeExecutionDTO[]
  permissions: FlowInstancePermissions
  master_detail?: MasterDetailSaveResult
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
  request_id?: string
  details?: MasterDetailChange[]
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
  request_id?: string
  details?: MasterDetailChange[]
  record_update_time?: string
}

export interface ResubmitFlowInstancePayload {
  fields?: Record<string, unknown>
  comment?: string
  request_id?: string
  details?: MasterDetailChange[]
  record_update_time?: string
}

export interface RetryFlowNodeExecutionPayload {
  confirm_uncertain?: boolean
  reconciliation_note?: string
  resolution?: 'retry' | 'completed'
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

/** 应用端可发起的流程定义，服务端按已发布状态及角色菜单授权过滤。 */
export function fetchRuntimeFlowDefinitions(params: FlowDefinitionListParams): Promise<FlowDefinitionListResult> {
  return http.get('/flow/definitions', { params })
}

export function fetchFlowDefinitionDetail(id: number): Promise<FlowDefinitionDetailDTO> {
  return http.get(`/admin/flows/definitions/${id}`)
}

export interface FlowDraftRevision {
  revision: number
  base_version_id: number
}

export interface FlowDraft extends FlowDraftRevision {
  flow_id: number
  source_version_id: number
  update_uid: number
  update_time: string
  design: SaveFlowDesignPayload
}

export interface FlowDesignChange {
  group: string
  path: string
  kind: string
  before: unknown
  after: unknown
}

export interface FlowReleasePlan extends FlowDraftRevision {
  entity_plan?: import("./entityDraft").DesignPlan
  validation: DesignCheckResult
  changes: FlowDesignChange[]
  fingerprint: string
  additions: string[]
  retained: string[]
  blockers: string[]
  consumers: string[]
  permission_expansions: string[]
  running: number
}

export type FlowDesignRef =
  | { source: 'history'; version_id: number }
  | { source: 'live' }
  | { source: 'draft'; revision: number; base_version_id: number }

const draftRevision = ({ revision, base_version_id }: FlowDraftRevision) => ({ revision, base_version_id })

export function openFlowDraft(id: number): Promise<FlowDraft> {
  return http.post(`/admin/flows/definitions/${id}/draft/open`)
}

export function getFlowDraft(id: number): Promise<FlowDraft | null> {
  return http.get(`/admin/flows/definitions/${id}/draft`)
}

export function saveFlowDraft(draft: FlowDraft, design: SaveFlowDesignPayload, milestone: boolean): Promise<FlowDraft> {
  return http.put(`/admin/flows/definitions/${draft.flow_id}/draft`, {
    ...draftRevision(draft), design, milestone,
  })
}

export function restoreFlowDraft(draft: FlowDraft, versionId: number): Promise<FlowDraft> {
  return http.post(`/admin/flows/definitions/${draft.flow_id}/versions/${versionId}/restore-draft`, draftRevision(draft))
}

export function compareFlowDesigns(id: number, left: FlowDesignRef, right: FlowDesignRef): Promise<FlowDesignChange[]> {
  return http.post(`/admin/flows/definitions/${id}/compare`, { left, right })
}

export function previewFlowDraft(draft: FlowDraft): Promise<FlowReleasePlan> {
  return http.post(`/admin/flows/definitions/${draft.flow_id}/publish-preview`, draftRevision(draft))
}

export function publishFlowDraft(id: number, plan: FlowReleasePlan, requestId: string): Promise<{ version: number; version_id: number }> {
  return http.post(`/admin/flows/definitions/${id}/publish`, {
    ...draftRevision(plan), fingerprint: plan.fingerprint, request_id: requestId,
  })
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

export interface FlowDesignPreviewField {
  allowed_options?: string[]
  field: string
  title: string
  type: string
  state: 'hidden' | 'read' | 'edit'
  visible: boolean
  editable: boolean
  required: boolean
  reasons: string[]
  value?: unknown
}

export interface FlowDesignPreview {
  client_revision: number
  device: string
  identity_uid: number
  node_id: string
  flow_type: number
  expected_outcome: 'direct_complete' | 'approval' | string
  business_time: string
  timezone: string
  fields: FlowDesignPreviewField[]
  validation: DesignCheckResult
  rule_trace?: RuleTrace[]
}

export type FlowSimulationStepStatus = 'passed' | 'current' | 'not_taken' | 'uncertain'

export type FlowSimulationStopReason =
  | 'completed'
  | 'awaiting_action'
  | 'awaiting_input'
  | 'awaiting_timer'
  | 'awaiting_subflow'
  | 'approver_unresolved'
  | 'rejected'
  | 'action_invalid'
  | 'permission_denied'
  | 'validation_failed'
  | 'stop_at'

export interface FlowSimulationAction {
  type: 'approve' | 'reject' | 'resubmit'
  node_id: string
  task_id: string
  assignee_uid?: number
  data?: Record<string, unknown>
  reason?: string
  comment?: string
  assume?: boolean
}

export interface FlowSimulationActorSource {
  kind: string
  label: string
  resolved: boolean
  fix_path?: string
  message?: string
}

export interface FlowSimulationConditionTrace {
  group_key: string
  weight: number
  matched: boolean
  executed: boolean
  target?: string
}

export interface FlowSimulationFieldPermission {
  field_id: string
  field_name?: string
  state: 'hidden' | 'read' | 'edit'
  visible: boolean
  editable: boolean
  required: boolean
  reasons: string[]
  reference?: string
}

export interface FlowSimulationTask {
  task_id: string
  node_id: string
  assignee_uid: number
  status: string
  synthetic: boolean
}

export interface FlowSimulationExternalPreview {
  connection_id: number
  connection_name: string
  operation_id: number
  operation_name: string
  method: string
  path: string
  timeout_seconds: number
  idempotent: boolean
  request: Record<string, unknown>
  sample_response: Record<string, unknown>
  mapped_fields: Record<string, unknown>
}

export interface FlowSimulationStep {
  seq: number
  round: number
  node_id: string
  node_key: string
  node_type: string
  status: FlowSimulationStepStatus
  actor_ids: number[]
  actor_source?: FlowSimulationActorSource
  condition_trace?: FlowSimulationConditionTrace[]
  field_permissions: FlowSimulationFieldPermission[]
  tasks?: FlowSimulationTask[]
  branch_id?: string
  scheduled_at?: string
  child_flow_id?: number
  child_version_id?: number
  external_request?: FlowSimulationExternalPreview
  reason: string
  assumption: boolean
}

export interface FlowSimulationEdge {
  from: string
  to: string
  node_type: string
  groups?: FlowSimulationConditionTrace[]
  default_used: boolean
  default_reason?: string
  status: FlowSimulationStepStatus
  branch_id?: string
}

export interface FlowSimulationParallelBranch {
  branch_id: string
  branch_no: number
  target_node_id: string
  node_ids: string[]
  status: 'pending' | 'in_progress' | 'waiting' | 'completed'
}

export interface FlowSimulationParallelRegion {
  fork_node_id: string
  join_node_id: string
  join_mode: 'all'
  required_count: number
  branches: FlowSimulationParallelBranch[]
}

export interface FlowSimulationRequiredInput {
  kind: string
  node_id: string
  step_seq: number
  field?: string
  message: string
  fix_path: string
  action?: string
  multiple?: boolean
}

export interface FlowSimulationAssumption {
  code: string
  node_id?: string
  sequence?: number
  message: string
}

export interface FlowSimulationLimits {
  max_steps: number
  max_edges: number
  max_design_nodes: number
  max_duration_ms: number
  max_response_bytes: number
  steps_used: number
  edges_used: number
  duration_ms: number
  response_bytes: number
}

export interface FlowSimulationIdentity {
  uid: number
  name: string
  dept_id: number
  applicant_dept_id: number
  is_super: boolean
}

export interface FlowSimulationResult {
  design_revision: number
  identity: FlowSimulationIdentity
  started_at: string
  validation: DesignCheckResult
  steps: FlowSimulationStep[]
  edges: FlowSimulationEdge[]
  active_node_id?: string
  stop_reason: FlowSimulationStopReason
  required_inputs: FlowSimulationRequiredInput[]
  assumptions: FlowSimulationAssumption[]
  parallel_regions?: FlowSimulationParallelRegion[]
  hypothetical: boolean
  limits: FlowSimulationLimits
  context_fingerprint: string
  preview_only: boolean
}

export interface FlowSimulationInput extends SaveFlowDesignPayload {
  details?: MasterDetailChange[]
  client_revision: number
  identity_uid: number
  applicant_dept_id?: number
  fixed_time?: string
  form_data: Record<string, unknown>
  actions: FlowSimulationAction[]
  stop_at?: string
}

export function validateFlowDesign(
  id: number,
  payload: SaveFlowDesignPayload & { client_revision?: number },
): Promise<DesignCheckResult> {
  return http.post(`/admin/flows/definitions/${id}/validate`, payload)
}

export function previewFlowDesign(
  id: number,
  payload: SaveFlowDesignPayload & {
    client_revision?: number
    identity_uid?: number
    node_id?: string
    operation?: 'can_view' | 'can_create' | 'can_edit'
    test_data?: Record<string, unknown>
    details?: MasterDetailChange[]
    device?: 'desktop' | 'mobile'
  },
): Promise<FlowDesignPreview> {
  return http.post(`/admin/flows/definitions/${id}/preview`, payload).then((response) => {
    const result = response as unknown as FlowDesignPreview
    setBusinessClock(result.business_time, result.timezone)
    return result
  })
}

export interface FlowPreviewLookupInput {
  source_fields?: string[]
  identity_uid?: number
  relation_id: number
  keyword?: string
  page?: number
  limit?: number
}

/** 读取试填身份与当前操作者权限交集内的查找候选。 */
export function fetchFlowPreviewLookupCandidates(
  id: number,
  input: FlowPreviewLookupInput,
): Promise<RelationCandidatePageDTO> {
  return http.post(`/admin/flows/definitions/${id}/preview/lookup`, input)
}

/** 以完整未保存设计和动作序列重新执行只读流程模拟。 */
export function simulateFlowDefinition(
  id: number,
  input: FlowSimulationInput,
): Promise<FlowSimulationResult> {
  return http.post(`/admin/flows/definitions/${id}/simulate`, input)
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

export function submitFlowInstance(id: number, signatures?: Record<string, unknown>): Promise<FlowInstanceDetailDTO> {
  return http.post(`/flow/instances/${id}/submit`, signatures ? { signatures } : undefined)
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

export function retryFlowNodeExecution(
  instanceId: number,
  executionId: number,
  payload: RetryFlowNodeExecutionPayload = {},
): Promise<FlowInstanceDetailDTO> {
  return http.post(
    `/flow/instances/${instanceId}/executions/${executionId}/retry`,
    payload,
  )
}
