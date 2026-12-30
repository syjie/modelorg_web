import http from './http'

export interface EntityAutomationRunDTO {
  id: number
  automation_id: number
  automation_version: number
  entity_id: number
  record_id: number
  change_key: string
  status: string
  condition_matched: boolean
  error_summary: string
  attempts: number
  create_time: string
  finish_time?: string
  next_run_time?: string
  actor_uid?: number
  changed_fields?: string[]
  trigger_chain?: string
  scheduled_for?: string
  actions?: EntityAutomationRunActionDTO[]
}

export interface EntityAutomationRunActionDTO {
  id: number
  run_id: number
  automation_id: number
  seq: number
  action_type: string
  status: string
  target_entity_id: number
  target_record_id: number
  config_json?: {
    target_entity_id?: number
    record_ref?: string
  }
  result_summary: string
  error_summary: string
  attempts: number
  reconciled_uid?: number
  reconciled_time?: string
  reconciliation_note?: string
  create_time: string
  finish_time?: string
}

export type AutomationActionType =
  | 'create_record'
  | 'update_record'
  | 'send_message'
  | 'start_flow'
  | 'call_connection'

export interface AutomationActionSource {
  kind: 'field' | 'system' | 'literal'
  field?: string
  name?: string
  value?: unknown
}

export interface AutomationActionMapping {
  source: AutomationActionSource
  target: string
  type?: string
  missing: 'skip' | 'default' | 'error'
  default?: unknown
}

export interface AutomationActionConfig {
  target_entity_id?: number
  record_ref?: string
  flow_id?: number
  connection_id?: number
  operation_id?: number
  mapping: AutomationActionMapping[]
}

export interface EntityAutomationActionDTO {
  id: number
  automation_id: number
  entity_id: number
  seq: number
  action_type: AutomationActionType
  enabled: boolean
  config_json: AutomationActionConfig
}

export interface EntityAutomationActionInput {
  action_type: AutomationActionType
  enabled: boolean
  config: AutomationActionConfig
}

export interface AutomationPlannedAction {
  seq: number
  action_type: string
  enabled: boolean
  config: AutomationActionConfig
  mappings: Array<{
    target: string
    source: string
    source_kind?: string
    source_field?: string
    source_name?: string
    value?: unknown
    present: boolean
    missing: string
    redacted?: boolean
  }>
  summary: string
  error?: string
}

export interface EntityAutomationSimulationResult {
  entity_id: number
  automation_id: number
  automation_version: number
  record_id: number
  matched: boolean
  changed_fields: string[]
  condition_json: Record<string, unknown>
  actions: AutomationPlannedAction[]
}

export interface EntityAutomationDTO {
  id: number
  entity_id: number
  name: string
  trigger_type: 'after_create' | 'field_change' | 'status_change' | 'date_reached'
  trigger_json: Record<string, unknown>
  condition_json: Record<string, unknown>
  enabled: boolean
  version: number
  run_as_uid: number
  failure_policy: 'pause' | 'retry' | 'continue'
  update_time: string
  recent_run?: EntityAutomationRunDTO
}

export interface EntityAutomationInput {
  name: string
  trigger_type: EntityAutomationDTO['trigger_type']
  trigger_json: Record<string, unknown>
  condition_json: Record<string, unknown>
  enabled: boolean
  run_as_uid: number
  failure_policy: EntityAutomationDTO['failure_policy']
  expected_version: number
  actions?: EntityAutomationActionInput[]
}

export const fetchEntityAutomations = (entityId: number): Promise<EntityAutomationDTO[]> =>
  http.get('/admin/entities/' + entityId + '/automations')

export const saveEntityAutomation = (entityId: number, automationId: number | undefined,
  data: EntityAutomationInput): Promise<EntityAutomationDTO> =>
  http.request({
    url: '/admin/entities/' + entityId + '/automations' + (automationId ? '/' + automationId : ''),
    method: automationId ? 'put' : 'post', data,
  })

export const fetchEntityAutomationActions = (entityId: number, automationId: number): Promise<EntityAutomationActionDTO[]> =>
  http.get(`/admin/entities/${entityId}/automations/${automationId}/actions`)

export const saveEntityAutomationActions = (entityId: number, automationId: number,
  expectedVersion: number, actions: EntityAutomationActionInput[]): Promise<EntityAutomationActionDTO[]> =>
  http.request({
    url: `/admin/entities/${entityId}/automations/${automationId}/actions`,
    method: 'put', data: { expected_version: expectedVersion, actions },
  })

export const simulateEntityAutomation = (entityId: number, automationId: number,
  input: { record_id?: number; sample?: Record<string, unknown>; changed_fields?: string[] }):
  Promise<EntityAutomationSimulationResult> =>
  http.post(`/admin/entities/${entityId}/automations/${automationId}/simulate`, input)

export const fetchEntityAutomationRuns = (entityId: number, automationId: number): Promise<EntityAutomationRunDTO[]> =>
  http.get(`/admin/entities/${entityId}/automations/${automationId}/runs`)

export const retryEntityAutomationRun = (
  entityId: number,
  automationId: number,
  runId: number,
  input?: {
    confirm_uncertain: boolean
    reconciliation_note?: string
    resolution?: 'retry' | 'completed'
  },
): Promise<EntityAutomationRunDTO> =>
  http.post(`/admin/entities/${entityId}/automations/${automationId}/runs/${runId}/retry`, input)

export interface ExternalOperationDTO {
  id: number
  connection_id: number
  name: string
  method: string
  path: string
  timeout_ms: number
  idempotent: boolean
  sample_response: Record<string, unknown>
  enabled: boolean
}

export interface ExternalConnectionDTO {
  id: number
  name: string
  base_url: string
  allowed_hosts: string[]
  credential_ref: string
  auth_header: string
  enabled: boolean
  remark: string
  operations: ExternalOperationDTO[]
}

export const fetchExternalConnections = (): Promise<ExternalConnectionDTO[]> =>
  http.get('/admin/external-connections')
