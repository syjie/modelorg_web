import http, { downloadFile } from './http'
import type { DesignCheckResult } from './design'
import type { DesignRule } from '../types/rules'

export interface EntityDTO {
  id: number
  module_id?: number
  name: string
  api_name: string
  title_field: string
  acl_mode: 'private' | 'dept' | 'all'
  acl_uid_json?: number[] | null
  field_acl_enabled?: boolean
  design_revision?: number
  published_version_id?: number
  owner_entity_id?: number
  owner_field_code?: string
  status: 0 | 1 | 2
  version: number
  labels_json?: Record<string, unknown> | null
  is_system: boolean
  remark: string
  create_uid: number
  update_uid: number
  create_time: string
  update_time: string
}

export interface EntityFieldOption {
  label: string
  value: string
  image?: string
  color?: string
  disabled?: boolean
  children?: EntityFieldOption[]
  path?: Array<{ id: number; name: string }>
  record?: Record<string, unknown>
}

export interface EntityFieldDTO {
  id: number
  entity_id: number
  field: string
  type: string
  label: string
  validate_json?: Record<string, any>
  options_json?: EntityFieldOption[]
  props_json?: Record<string, any>
  formula_json?: FormulaConfigDTO | null
  default_source: string
  sort: number
  status: number
  is_system: boolean
  create_time?: string
  update_time?: string
}

export interface FormulaConfigDTO {
  id?: string
  target?: string
  name?: string
  expression: string
  result_type?: 'number' | 'string' | 'boolean' | 'date' | 'datetime' | ''
  scale?: number | null
  null_policy?: 'propagate' | 'zero' | ''
  formula_version?: number
  activated_at?: string
  redacted?: boolean
}

export type MasterDetailColumnPermission = 'edit' | 'read' | 'hidden'

export interface MasterDetailSubtableColumnDTO {
  field: string
  permission: MasterDetailColumnPermission
}

export interface MasterDetailSubtableConfigDTO {
  min_rows: number
  max_rows: number
  allow_add: boolean
  allow_delete: boolean
  allow_copy: boolean
  allow_sort: boolean
  columns: MasterDetailSubtableColumnDTO[]
  summary_position: 'none' | 'top' | 'bottom'
  columns_restricted?: boolean
}

export interface EntityRelationDTO {
  id: number
  entity_id: number
  type: 'lookup' | 'master_detail'
  field_id: number
  target_entity_id: number
  relation_name: string
  inverse_relation_name: string
  cascade_delete: boolean
  field_filters_json?: Record<string, any>
  display_fields_json?: string[]
  title_field: string
  sort_json?: Record<string, any>
  subtable_json?: MasterDetailSubtableConfigDTO
  writeback_json?: Record<string, any>
}

export interface EntityDetailDTO {
  entity: EntityDTO
  fields: EntityFieldDTO[]
  relations: EntityRelationDTO[]
  layouts: Array<Record<string, any>>
  acls: Array<Record<string, any>>
  rules?: DesignRule[]
  enabled_count: number
  record_permissions?: { can_view: boolean; can_create: boolean; can_edit: boolean; can_delete: boolean }
}

export interface EntityRolePermission {
  role_id: number
  role_name?: string
  can_view: boolean
  can_create: boolean
  can_edit: boolean
  can_delete: boolean
}

export interface EntityFieldPermission {
  role_id: number
  role_name?: string
  field_id: number
  field?: string
  access: 'hidden' | 'read' | 'edit'
}

export interface EntityPermissionImpact {
  role_id: number
  role_name?: string
  field_id: number
  field: string
  before: string
  after: string
  will_locked: boolean
}

export interface EntityPermissionsDTO {
  entity_id: number
  design_revision: number
  field_acl_enabled: boolean
  roles: EntityRolePermission[]
  acls: EntityRolePermission[]
  field_permissions: EntityFieldPermission[]
  fields: EntityFieldPermission[]
  impact: EntityPermissionImpact[]
}

export interface SaveEntityPermissionsPayload {
  expected_revision: number
  field_acl_enabled: boolean
  acls: EntityRolePermission[]
  field_permissions: EntityFieldPermission[]
  dry_run?: boolean
}

export interface EffectiveFieldPermission {
  field_id: number
  field: string
  label: string
  state: 'hidden' | 'read' | 'edit'
  sources: string[]
}

export interface EffectiveEntityPermission {
  entity_id: number
  target_type: 'user' | 'role'
  user_id: number
  user_name: string
  role_id?: number
  role_name?: string
  operation: 'can_view' | 'can_create' | 'can_edit'
  allowed: boolean
  record_scope: string
  requested_scope: string
  scope_options: string[]
  scope_allowed: boolean
  visible_records: number
  total_records: number
  fields: EffectiveFieldPermission[]
  explanation: string[]
}

export type EntityReferenceState = 'online' | 'draft' | 'history'

export interface EntityReferenceDTO {
  entity_id: number
  field_id?: number
  field: string
  source: 'layout' | 'relation' | 'flow' | 'flow_instance' | 'view' | 'formula' | 'aggregate' | 'rule' | 'unique_rule' | 'automation' | 'title'
  source_id: number
  name: string
  version?: number
  state: EntityReferenceState
  path: string
  jump_url: string
  blocking: boolean
  reason?: string
}

export interface EntityReferencesDTO {
  entity_id: number
  field?: string
  references: EntityReferenceDTO[]
  counts: Record<string, number>
  blocking: Record<string, boolean>
}

export interface EntityRelationGraphEdge {
  relation_id: number
  source_entity_id: number
  source_entity_name: string
  target_entity_id: number
  target_entity_name: string
  type: 'lookup' | 'master_detail'
  field: string
  direction: 'incoming' | 'outgoing'
  cardinality: string
  relation_name: string
  inverse_relation_name: string
  title_field: string
  cascade_delete: boolean
  reference_count: number
}

export interface EntityRelationGraphDTO {
  entity_id: number
  entity_name: string
  outgoing_count: number
  incoming_count: number
  edges: EntityRelationGraphEdge[]
}

export interface RelationCandidatePageDTO {
  relation_id: number
  target_entity_id: number
  target_entity_name: string
  title_field: string
  title_field_label: string
  filters: Record<string, unknown>
  records: {
    total: number
    list: Array<Record<string, unknown>>
  }
}

export interface EntityRulesDTO {
  entity_id: number
  design_revision: number
  rules: DesignRule[]
  validation: DesignCheckResult
}

export interface FieldInputDTO {
  field: string
  type: string
  label: string
  validate_json?: Record<string, unknown>
  options_json?: Array<Record<string, unknown>>
  props_json?: Record<string, unknown>
  formula_json?: FormulaConfigDTO | null
  default_source?: string
  sort?: number
  relation?: Partial<EntityRelationDTO>
}

export interface FieldBatchIssueDTO {
  row: number
  field?: string
  code: string
  severity: 'error' | 'warning' | 'suggestion'
  message: string
}

export interface FieldBatchPreviewDTO {
  entity_id: number
  valid: boolean
  rows: Array<{
    row: number
    field: string
    label?: string
    type?: string
    action: string
    will_add_column: boolean
    warnings: string[]
  }>
  issues: FieldBatchIssueDTO[]
  can_commit: boolean
  mode: string
}

export type EntityLayoutType = 'new' | 'detail' | 'list' | 'mobile'

export interface LayoutFieldDTO {
  field: string
  visible: boolean
  width: 'full' | 'half' | 'third' | 'quarter' | 'twoThirds' | 'threeQuarters'
  placeholder?: string
  summary?: boolean
  group?: string
  columnWidth?: number
  fixed?: 'left' | 'right'
  defaultSort?: 'asc' | 'desc'
  /** 列表字段是否允许点击打开记录详情；未配置时仅展示。 */
  openDetail?: boolean
}

export interface EntityLayoutDTO {
  id: number
  entity_id: number
  layout_type: EntityLayoutType
  name: string
  schema_json?: {
    fields?: LayoutFieldDTO[]
    system_fields_configured?: boolean
    [key: string]: unknown
  } | null
  schema_version?: number
  is_default?: boolean
  create_time?: string
  update_time?: string
}

export type EntityViewType = 'list' | 'kanban' | 'calendar'
export type EntityViewScope = 'personal' | 'shared'
export type EntityViewFilterOperator =
  | 'eq'
  | 'ne'
  | 'contains'
  | 'not_contains'
  | 'in'
  | 'not_in'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'between'
  | 'is_empty'
  | 'is_not_empty'

export interface EntityViewFilterDTO {
  field: string
  operator: EntityViewFilterOperator
  value?: unknown
  values?: unknown[]
  from?: unknown
  to?: unknown
}

export interface EntityViewFilterGroupDTO {
  logic: 'and' | 'or'
  filters: EntityViewFilterDTO[]
}

export interface EntityViewConfigDTO {
  fields: string[]
  filter_logic?: 'and' | 'or'
  filter_groups?: EntityViewFilterGroupDTO[]
  sorts?: Array<{ field: string; direction: 'asc' | 'desc' }>
  group_by?: string[]
  kanban?: { field: string } | null
  calendar?: { date_field: string } | null
}

export interface EntityViewDTO {
  id: number
  entity_id: number
  name: string
  scope: 'default' | EntityViewScope
  owner_uid: number
  view_type: EntityViewType
  config_json: EntityViewConfigDTO
  role_ids: number[]
  is_default: boolean
  available: boolean
  issues: string[]
  field_access: Record<string, 'read' | 'edit'>
  can_edit: boolean
  can_delete: boolean
  can_clone: boolean
  create_uid: number
  update_uid: number
  create_time: string
  update_time: string
}

export interface EntityViewCatalogDTO {
  entity_id: number
  default_view: EntityViewDTO
  views: EntityViewDTO[]
  preferred_view_id: number
}

export interface EntityViewInputDTO {
  name: string
  scope?: EntityViewScope
  view_type: EntityViewType
  config_json: EntityViewConfigDTO
  role_ids?: number[]
  is_default?: boolean
  expected_update_time?: string
}

// fetchEntityLayout 读取实体指定类型的默认布局（不存在时后端返回 404 业务错误）。
export function fetchEntityLayout(entityId: number, layoutType: EntityLayoutType): Promise<EntityLayoutDTO> {
  return http.get(`/entity/${entityId}/layouts/${layoutType}`)
}

/** 管理端读取实体布局，可包含尚未发布的实体。 */
export function fetchAdminEntityLayout(entityId: number, layoutType: EntityLayoutType): Promise<EntityLayoutDTO> {
  return http.get(`/admin/entities/${entityId}/layouts/${layoutType}`)
}

// saveEntityLayout 新增或更新实体指定类型布局；fields 白名单由后端校验。
export function saveEntityLayout(
  entityId: number,
  layoutType: EntityLayoutType,
  data: { name?: string; schema_json: Record<string, unknown>; is_default?: boolean },
): Promise<EntityLayoutDTO> {
  return http.put(`/admin/entities/${entityId}/layouts/${layoutType}`, data)
}

/** 管理端读取列表布局上的共享视图。 */
export function fetchAdminEntityViews(entityId: number): Promise<EntityViewCatalogDTO> {
  return http.get(`/admin/entities/${entityId}/views`)
}

/** 管理端创建共享视图。 */
export function createAdminEntityView(
  entityId: number,
  data: EntityViewInputDTO,
): Promise<EntityViewDTO> {
  return http.post(`/admin/entities/${entityId}/views`, data)
}

/** 管理端修订共享视图。 */
export function updateAdminEntityView(
  entityId: number,
  viewId: number,
  data: EntityViewInputDTO,
): Promise<EntityViewDTO> {
  return http.put(`/admin/entities/${entityId}/views/${viewId}`, data)
}

/** 管理端删除共享视图。 */
export function deleteAdminEntityView(entityId: number, viewId: number) {
  return http.delete(`/admin/entities/${entityId}/views/${viewId}`)
}

/** 管理端复制共享视图，副本不继承原角色授权。 */
export function cloneAdminEntityView(
  entityId: number,
  viewId: number,
  data: Partial<EntityViewInputDTO> = {},
): Promise<EntityViewDTO> {
  return http.post(`/admin/entities/${entityId}/views/${viewId}/clone`, data)
}

/** 管理端设置默认共享视图。 */
export function setDefaultAdminEntityView(
  entityId: number,
  viewId: number,
  expectedUpdateTime?: string,
): Promise<EntityViewDTO> {
  return http.post(`/admin/entities/${entityId}/views/${viewId}/default`, {
    expected_update_time: expectedUpdateTime,
  })
}

/** 应用端读取默认视图和当前账号可见的保存视图。 */
export function fetchEntityViews(entityId: number): Promise<EntityViewCatalogDTO> {
  return http.get(`/entity/${entityId}/views`)
}

/** 保存当前账号的个人视图。 */
export function createEntityView(
  entityId: number,
  data: EntityViewInputDTO,
): Promise<EntityViewDTO> {
  return http.post(`/entity/${entityId}/views`, data)
}

/** 修订当前账号的个人视图。 */
export function updateEntityView(
  entityId: number,
  viewId: number,
  data: EntityViewInputDTO,
): Promise<EntityViewDTO> {
  return http.put(`/entity/${entityId}/views/${viewId}`, data)
}

/** 删除当前账号的个人视图。 */
export function deleteEntityView(entityId: number, viewId: number) {
  return http.delete(`/entity/${entityId}/views/${viewId}`)
}

/** 将可见视图复制为当前账号的个人视图。 */
export function cloneEntityView(
  entityId: number,
  viewId: number,
  name?: string,
): Promise<EntityViewDTO> {
  return http.post(`/entity/${entityId}/views/${viewId}/clone`, { name })
}

/** 设置当前账号的默认个人视图。 */
export function setDefaultEntityView(
  entityId: number,
  viewId: number,
  expectedUpdateTime?: string,
): Promise<EntityViewDTO> {
  return http.post(`/entity/${entityId}/views/${viewId}/default`, {
    expected_update_time: expectedUpdateTime,
  })
}

/** 按保存视图配置读取记录，后端在每次读取时重新应用权限与筛选。 */
export function fetchEntityViewRecords(
  entityId: number,
  viewId: number,
  params: { page?: number; limit?: number; keyword?: string },
): Promise<PageResult<RecordRow>> {
  return http.get(`/entity/${entityId}/views/${viewId}/data`, { params })
}

export interface EntityListItem extends EntityDTO {
  menu_id?: number
  directory_id?: number
  menu_visible?: boolean
  has_unpublished_changes?: boolean
  field_count: number
  creator_name?: string
  updater_name?: string
}

/** 实体管理树节点的名称及导航归属。 */
export interface EntityNavigationItem {
  id: number
  name: string
  module_id: number
  directory_id: number
  menu_id: number
}

/** 获取完整实体目录，独立于表格分页及筛选条件。 */
export function fetchEntityNavigation(): Promise<EntityNavigationItem[]> {
  return http.get('/admin/entities/navigation')
}

export interface PageResult<T> {
  total: number
  list: T[]
}

export function createEntity(data: {
  module_id?: number
  directory_id?: number
  menu_visible?: boolean
  name: string
  api_name: string
  title_field?: string
  acl_mode?: string
  remark?: string
}) {
  return http.post('/admin/entities', data) as Promise<EntityDTO>
}

export async function fetchEntities(params: {
  page?: number
  limit?: number
  keyword?: string
  status?: number
  module_id?: number
  directory_id?: number
  entity_id?: number
}): Promise<PageResult<EntityListItem>> {
  const result = await http.get('/admin/entities', { params }) as PageResult<EntityListItem>
  return {
    total: typeof result?.total === 'number' ? result.total : 0,
    list: Array.isArray(result?.list) ? result.list : [],
  }
}

/** 更新实体所属模块、目录或菜单显示设置。 */
export function updateEntityNavigation(id: number, data: { module_id?: number; directory_id?: number; menu_visible?: boolean }): Promise<{ id: number }> {
  return http.put(`/admin/entities/${id}/navigation`, data)
}

export function fetchEntityDetail(id: number): Promise<EntityDetailDTO> {
  return http.get(`/entity/${id}`)
}

/** 管理端读取实体与字段元数据，仅超级管理员可用。 */
export function fetchAdminEntityDetail(id: number): Promise<EntityDetailDTO> {
  return http.get(`/admin/entities/${id}`)
}

export function validateEntityDesign(
  id: number,
  candidate?: Partial<EntityDetailDTO>,
): Promise<DesignCheckResult> {
  return http.post(`/admin/entities/${id}/validate`, candidate || {})
}

export function fetchEntityPermissions(id: number): Promise<EntityPermissionsDTO> {
  return http.get(`/admin/entities/${id}/permissions`)
}

export function saveEntityPermissions(
  id: number,
  payload: SaveEntityPermissionsPayload,
): Promise<EntityPermissionsDTO> {
  return http.put(`/admin/entities/${id}/permissions`, payload)
}

/** 读取指定用户在某个操作下的有效权限、来源和实际记录范围。 */
export function fetchEffectiveEntityPermission(
  id: number,
  target: { type: 'user' | 'role'; id: number },
  operation: EffectiveEntityPermission['operation'],
  scope: string,
): Promise<EffectiveEntityPermission> {
  return http.get(`/admin/entities/${id}/permissions/effective`, {
    params: {
      ...(target.type === 'role' ? { role_id: target.id } : { uid: target.id }),
      operation,
      scope,
    },
  })
}

/** 读取以当前实体为中心的双向关系图。 */
export function fetchEntityRelationGraph(id: number): Promise<EntityRelationGraphDTO> {
  return http.get(`/admin/entities/${id}/relations/graph`)
}

/** 按目标记录权限与关系过滤条件读取查找候选。 */
export function previewEntityRelation(
  id: number,
  payload: { relation_id: number; keyword?: string; page?: number; limit?: number },
): Promise<RelationCandidatePageDTO> {
  return http.post(`/admin/entities/${id}/relations/preview`, payload)
}

/** 读取实体通用规则和静态检查结果。 */
export function fetchEntityRules(id: number): Promise<EntityRulesDTO> {
  return http.get(`/admin/entities/${id}/rules`)
}

/** 以设计修订号乐观锁保存实体规则。 */
export function saveEntityRules(
  id: number,
  payload: { expected_revision: number; rules: DesignRule[] },
): Promise<EntityRulesDTO> {
  return http.put(`/admin/entities/${id}/rules`, payload)
}

export function updateEntity(
  id: number,
  data: {
    name: string
    title_field?: string
    acl_mode?: string
    remark?: string
    labels_json?: Record<string, unknown>
  },
) {
  return http.put(`/admin/entities/${id}`, data) as Promise<EntityDTO>
}

export interface EntityPublishResult {
  sql?: string[]
  summary: string[]
  validation: DesignCheckResult
  version: number
  warning?: string
}

export function publishEntity(id: number, dryRun = true): Promise<EntityPublishResult> {
  return http.post(`/admin/entities/${id}/publish`, { dry_run: dryRun })
}

export function offlineEntity(id: number) {
  return http.post(`/admin/entities/${id}/offline`)
}

export function addField(
  entityId: number,
  data: {
    field: string
    type: string
    label: string
    validate_json?: Record<string, any>
    options_json?: Array<{ label: string; value: string }>
    props_json?: Record<string, any>
    formula_json?: FormulaConfigDTO | null
    default_source?: string
    sort?: number
    relation?: Partial<EntityRelationDTO>
  },
) {
  return http.post(`/admin/entities/${entityId}/fields`, data) as Promise<EntityFieldDTO>
}

export function updateField(
  fieldId: number,
  data: {
    label: string
    validate_json?: Record<string, any>
    options_json?: Array<{ label: string; value: string }>
    props_json?: Record<string, any>
    formula_json?: FormulaConfigDTO | null
    default_source?: string
    sort?: number
    relation?: Partial<EntityRelationDTO>
  },
) {
  return http.put(`/admin/entities/fields/${fieldId}`, data)
}

export function disableField(fieldId: number) {
  return http.post(`/admin/entities/fields/${fieldId}/disable`)
}

// fetchEntityReferences 获取实体字段在布局、关系、流程、历史版本和在途实例中的定位引用。
export function fetchEntityReferences(
  entityId: number,
  field?: string,
): Promise<EntityReferencesDTO> {
  return http.get(`/admin/entities/${entityId}/references`, {
    params: field ? { field } : undefined,
  })
}

// previewFields 预检一个或多个字段，不写入元数据或执行 DDL。
export function previewFields(
  entityId: number,
  fields: FieldInputDTO[],
): Promise<FieldBatchPreviewDTO> {
  return http.post(`/admin/entities/${entityId}/fields/preview`, { fields })
}

// batchAddFields 在单个事务中创建草稿实体字段。
export function batchAddFields(
  entityId: number,
  fields: FieldInputDTO[],
): Promise<{ fields: EntityFieldDTO[]; count: number }> {
  return http.post(`/admin/entities/${entityId}/fields/batch`, { fields })
}

export type RecordRow = Record<string, any>

export interface MasterDetailCreatedRow {
  client_row_id: string
  id: number
}

export interface MasterDetailSavedRelation {
  relation_id: number
  created: MasterDetailCreatedRow[]
}

export interface MasterDetailSaveResult {
  id: number
  update_time?: string
  details: MasterDetailSavedRelation[]
}

export interface MasterDetailRowChange {
  op: 'create' | 'update' | 'delete'
  id?: number
  update_time?: string
  client_row_id?: string
  sort_no?: number
  fields?: Record<string, unknown>
}

export interface MasterDetailChange {
  relation_id: number
  rows: MasterDetailRowChange[]
}

export interface MasterDetailListDTO {
  summaries?: Array<{ field: string; label: string; value: string | number | null }>
  relation_id: number
  field: string
  target_entity_id: number
  target_entity_name: string
  title_field: string
  fields: EntityFieldDTO[]
  field_access: Record<string, 'read' | 'edit'>
  rows: Array<Record<string, unknown>>
  total: number
  page: number
  limit: number
  row_version_field: string
  subtable: MasterDetailSubtableConfigDTO
}

export interface MasterDetailListResult {
  details: MasterDetailListDTO[]
}

export interface MasterDetailConflict {
  scope: 'master' | 'detail' | 'relation' | 'row'
  relation_id?: number
  row_id?: number
  client_row_id?: string
  current_update_time?: string
}

export async function fetchRecords(
  entityId: number,
  params: { page?: number; limit?: number; keyword?: string; sort?: string; filters?: string },
): Promise<PageResult<RecordRow>> {
  const result = await http.get(`/entity/${entityId}/data`, { params }) as PageResult<RecordRow>
  return {
    total: typeof result?.total === 'number' ? result.total : 0,
    list: Array.isArray(result?.list) ? result.list : [],
  }
}

/** 获取运行时查找关联在当前账号权限、过滤条件和排序交集后的候选记录。 */
export async function fetchLookupCandidates(
  entityId: number,
  relationId: number,
  params: { page?: number; limit?: number; keyword?: string; source_fields?: string } = {},
): Promise<RelationCandidatePageDTO> {
  return http.get(
    `/entity/${entityId}/relations/${relationId}/candidates`,
    { params },
  )
}

export function createRecord(entityId: number, data: Record<string, any>) {
  return http.post(`/entity/${entityId}/data`, { data }) as Promise<{ id: number }>
}

export function fetchRecord(entityId: number, dataId: number): Promise<RecordRow> {
  return http.get(`/entity/${entityId}/data/${dataId}`)
}

export function updateRecord(
  entityId: number,
  dataId: number,
  fields: Record<string, any>,
  updateTime: string | undefined,
) {
  return http.put(`/entity/${entityId}/data/${dataId}`, { fields, update_time: updateTime })
}

export function deleteRecord(entityId: number, dataId: number) {
  return http.delete(`/entity/${entityId}/data/${dataId}`)
}

/** 读取主记录的关联明细列表，可按关系与页码筛选。 */
export function fetchRecordDetails(
  entityId: number,
  dataId: number,
  params: { relation_id?: number; page?: number; limit?: number } = {},
): Promise<MasterDetailListResult> {
  return http.get(`/entity/${entityId}/data/${dataId}/details`, { params })
}

/** 创建主记录并以主从协议原子保存明细。 */
export function createRecordWithDetails(
  entityId: number,
  data: Record<string, unknown>,
  requestId: string,
  details: MasterDetailChange[],
): Promise<MasterDetailSaveResult> {
  return http.post(`/entity/${entityId}/data`, {
    data,
    request_id: requestId,
    details,
  })
}

/** 更新主记录并以主从协议原子保存明细。 */
export function updateRecordWithDetails(
  entityId: number,
  dataId: number,
  fields: Record<string, unknown>,
  updateTime: string,
  requestId: string,
  details: MasterDetailChange[],
): Promise<MasterDetailSaveResult> {
  return http.put(`/entity/${entityId}/data/${dataId}`, {
    fields,
    update_time: updateTime,
    request_id: requestId,
    details,
  })
}

export function restoreRecord(entityId: number, dataId: number) {
  return http.post(`/entity/${entityId}/data/${dataId}/restore`)
}

export interface EntityImportFailedRow {
  row: number
  error: string
}

export interface EntityImportResult {
  total: number
  success: number
  failed: EntityImportFailedRow[]
  record_ids: number[]
  retry_csv?: string
}

export interface EntityDefinitionImportResult {
  entity_id: number
  entity_name: string
  entity_api_name: string
  field_count: number
}

export interface EntityTemplateOptionSelectionDTO {
  field_id: number
  values: string[]
}

export interface EntityTemplateSelectionDTO {
  field_ids: number[]
  options: EntityTemplateOptionSelectionDTO[]
  relation_ids: number[]
  layout_ids: number[]
  rule_keys: string[]
  unique_rule_ids: number[]
  view_ids: number[]
}

export interface EntityTemplateSectionCountsDTO {
  fields: number
  relations: number
  layouts: number
  rules: number
  unique_rules: number
  views: number
}

export interface EntityTemplateSummaryDTO {
  id: number
  name: string
  description: string
  source_entity_id: number
  source_entity_name: string
  source_entity_api_name: string
  revision: number
  counts: EntityTemplateSectionCountsDTO
  create_uid: number
  update_uid: number
  create_time: string
  update_time: string
}

export interface EntityTemplateDetailDTO extends EntityTemplateSummaryDTO {
  definition: {
    title_field: string
    fields: unknown[]
    relations: unknown[]
    layouts: unknown[]
    rules: unknown[]
    unique_rules: unknown[]
    views: unknown[]
  }
}

export interface EntityTemplateSaveInputDTO {
  name: string
  description: string
  selection: EntityTemplateSelectionDTO
}

export interface EntityTemplateInstantiateInputDTO {
  name: string
  api_name: string
  relation_targets: Record<string, string>
}

export interface EntityTemplateIssueDTO {
  code: string
  section: string
  path: string
  message: string
}

export interface EntityTemplateRelationTargetDTO {
  source_api_name: string
  source_name: string
  mapped_api_name: string
  mapped_name: string
}

export interface EntityTemplatePreviewDTO {
  name: string
  api_name: string
  valid: boolean
  issues: EntityTemplateIssueDTO[]
  counts: EntityTemplateSectionCountsDTO
  relation_targets: EntityTemplateRelationTargetDTO[]
}

export interface EntityTemplateInstantiationResultDTO {
  entity_id: number
  entity_name: string
  entity_api_name: string
  status: number
  field_count: number
  relation_count: number
  layout_count: number
  rule_count: number
  unique_rule_count: number
  view_count: number
}

export interface EntityDefinitionRelationMatch {
  target_api_name: string
  entity_id?: number
  entity_name?: string
  status: 'matched' | 'missing' | 'self' | string
  message: string
}

export interface EntityDefinitionPreviewIssue {
  row?: number
  field?: string
  message: string
}

export interface EntityDefinitionPreviewField {
  row: number
  field: string
  label: string
  type: string
  type_label: string
  required: boolean
  options: string[]
  target_api_name: string
  hint: string
  errors: string[]
  relation_match?: EntityDefinitionRelationMatch
}

export interface EntityDefinitionPreview {
  entity_name: string
  entity_api_name: string
  fields: EntityDefinitionPreviewField[]
  issues: EntityDefinitionPreviewIssue[]
}

export interface EntityExportParams {
  keyword?: string
  filters?: string
  sort?: string
  format?: 'xlsx'
}

// exportEntity 按当前列表筛选条件导出实体记录（xlsx 文件流）。
export function exportEntity(entityId: number, params: EntityExportParams = {}): Promise<Blob> {
  return downloadFile(`/entity/${entityId}/export`, {
    keyword: params.keyword,
    filters: params.filters,
    sort: params.sort,
    format: params.format || 'xlsx',
  })
}

// downloadImportTemplate 下载实体导入模板（xlsx 文件流）。
export function downloadImportTemplate(entityId: number, format: 'xlsx' = 'xlsx'): Promise<Blob> {
  return downloadFile(`/entity/${entityId}/import-template`, { format })
}

// importEntity 上传 xlsx/csv 文件批量导入记录，失败行由后端汇总返回。
export function importEntity(entityId: number, file: File): Promise<EntityImportResult> {
  const formData = new FormData()
  formData.append('file', file)
  return http.post(`/entity/${entityId}/import`, formData)
}

// downloadEntityDefinitionTemplate 下载实体定义导入模板（xlsx 文件流）。
export function downloadEntityDefinitionTemplate(): Promise<Blob> {
  return downloadFile('/admin/entities/import-template')
}

// previewEntityDefinition 上传实体定义文件，并可携带当前修改让服务端重新校验。
export function previewEntityDefinition(
  file: File,
  definition?: EntityDefinitionPreview,
): Promise<EntityDefinitionPreview> {
  const formData = new FormData()
  formData.append('file', file)
  if (definition) {
    formData.append('definition', JSON.stringify(definition))
  }
  return http.post('/admin/entities/import/preview', formData)
}

// importEntityDefinition 上传实体定义模板和预览修改，原子创建实体及全部字段。
export function importEntityDefinition(
  file: File,
  definition?: EntityDefinitionPreview,
  moduleId?: number,
  directoryId?: number,
): Promise<EntityDefinitionImportResult> {
  const formData = new FormData()
  formData.append('file', file)
  if (definition) {
    formData.append('definition', JSON.stringify(definition))
  }
  if (moduleId) formData.append('module_id', String(moduleId))
  if (directoryId) formData.append('directory_id', String(directoryId))
  return http.post('/admin/entities/import', formData)
}

// fetchEntityTemplates 返回可复用的实体元数据模板。
export function fetchEntityTemplates(): Promise<EntityTemplateSummaryDTO[]> {
  return http.get('/admin/entity-templates')
}

// fetchEntityTemplate 返回模板完整选择集及定义。
export function fetchEntityTemplate(templateId: number): Promise<EntityTemplateDetailDTO> {
  return http.get(`/admin/entity-templates/${templateId}`)
}

// saveEntityTemplate 将选定字段、选项、关系、布局、规则和共享视图保存为模板。
export function saveEntityTemplate(
  entityId: number,
  data: EntityTemplateSaveInputDTO,
): Promise<EntityTemplateDetailDTO> {
  return http.post(`/admin/entities/${entityId}/templates`, data)
}

// deleteEntityTemplate 删除模板，不影响已经生成的实体。
export function deleteEntityTemplate(templateId: number): Promise<{ deleted: boolean }> {
  return http.delete(`/admin/entity-templates/${templateId}`)
}

// previewEntityTemplateInstantiation 只读检查模板依赖、目标绑定与编码冲突。
export function previewEntityTemplateInstantiation(
  templateId: number,
  data: EntityTemplateInstantiateInputDTO,
): Promise<EntityTemplatePreviewDTO> {
  return http.post(`/admin/entity-templates/${templateId}/instantiate/preview`, data)
}

// instantiateEntityTemplate 使用模板生成新草稿实体。
export function instantiateEntityTemplate(
  templateId: number,
  data: EntityTemplateInstantiateInputDTO,
): Promise<EntityTemplateInstantiationResultDTO> {
  return http.post(`/admin/entity-templates/${templateId}/instantiate`, data)
}

// previewEntityStructureCopy 预览完整结构复制的编码冲突和跨实体关系绑定。
export function previewEntityStructureCopy(
  entityId: number,
  data: EntityTemplateInstantiateInputDTO,
): Promise<EntityTemplatePreviewDTO> {
  return http.post(`/admin/entities/${entityId}/copy/preview`, data)
}

// copyEntityStructure 复制完整结构并生成新草稿，不复制记录、发布状态或角色授权。
export function copyEntityStructure(
  entityId: number,
  data: EntityTemplateInstantiateInputDTO,
): Promise<EntityTemplateInstantiationResultDTO> {
  return http.post(`/admin/entities/${entityId}/copy`, data)
}

export interface UniqueRuleDTO {
  id: number
  entity_id: number
  rule_key: string
  name: string
  fields_json: string[]
  ignore_empty: boolean
  ignore_case: boolean
  include_deleted: boolean
  enabled: boolean
  index_name?: string
}

export interface UniqueRuleInputDTO {
  id?: number
  rule_key: string
  name: string
  fields: string[]
  ignore_empty: boolean
  ignore_case: boolean
  include_deleted: boolean
  enabled: boolean
}

export interface UniqueCheckResultDTO {
  entity_id: number
  rule_key: string
  fields: string[]
  conflict_count: number
  record_count: number
  samples: Array<Record<string, unknown>>
  normalized_fields: string[]
}

export interface ConstraintCandidateDTO {
  validate_json?: Record<string, unknown>
  options_json?: Array<Record<string, unknown>>
  props_json?: Record<string, unknown>
}

export interface ConstraintCheckDTO {
  field_id: number
  field: string
  label: string
  total: number
  null_count: number
  over_length_count: number
  invalid_option_count: number
  precision_incompatible_count: number
  samples: Array<Record<string, unknown>>
}

export interface MaintenanceTaskInputDTO {
  field_id: number
  task_type: 'fill_empty' | 'truncate_text' | 'fix_precision' | string
  config_json: Record<string, unknown>
}

export interface MaintenanceTaskDTO {
  id: number
  entity_id: number
  field_id: number
  task_type: string
  status: string
  config_json?: Record<string, unknown>
  cursor_id: number
  total: number
  processed: number
  failed: number
  message?: string
  create_time?: string
  update_time?: string
}

export interface MaintenanceTaskPreviewDTO {
  mismatched?: number
  field_id: number
  task_type: string
  total: number
  samples: Array<Record<string, unknown>>
}

export interface DependencyNodeDTO {
  id: string
  kind: string
  field?: string
  label: string
}

export interface DependencyEdgeDTO {
  from: string
  to: string
  kind: string
  label?: string
}

export interface DependencyWriterConflictDTO {
  field: string
  label: string
  writers: string[]
}

export interface EntityDependencyGraphDTO {
  entity_id: number
  nodes: DependencyNodeDTO[]
  edges: DependencyEdgeDTO[]
  cycles: string[][]
  conflicts: DependencyWriterConflictDTO[]
}

export function fetchEntityDependencies(entityId: number): Promise<EntityDependencyGraphDTO> {
  return http.get(`/admin/entities/${entityId}/dependencies`)
}

export function fetchUniqueRules(entityId: number): Promise<UniqueRuleDTO[]> {
  return http.get(`/admin/entities/${entityId}/unique-rules`)
}

export function checkUniqueRule(
  entityId: number,
  input: UniqueRuleInputDTO & { sample_limit?: number },
): Promise<UniqueCheckResultDTO> {
  return http.post(`/admin/entities/${entityId}/unique-rules/check`, input)
}

export function saveUniqueRule(
  entityId: number,
  input: UniqueRuleInputDTO,
): Promise<UniqueRuleDTO> {
  return http.post(`/admin/entities/${entityId}/unique-rules`, input)
}

export function deleteUniqueRule(entityId: number, ruleId: number) {
  return http.delete(`/admin/entities/${entityId}/unique-rules/${ruleId}`)
}

export function checkFieldConstraint(
  entityId: number,
  fieldId: number,
  candidate: ConstraintCandidateDTO,
): Promise<ConstraintCheckDTO> {
  return http.post(`/admin/entities/${entityId}/fields/${fieldId}/constraint-check`, candidate)
}

export function fetchMaintenanceTasks(entityId: number): Promise<MaintenanceTaskDTO[]> {
  return http.get(`/admin/entities/${entityId}/maintenance-tasks`)
}

export function previewMaintenanceTask(
  entityId: number,
  input: MaintenanceTaskInputDTO,
): Promise<MaintenanceTaskPreviewDTO> {
  return http.post(`/admin/entities/${entityId}/maintenance-tasks/preview`, input)
}

export function createMaintenanceTask(
  entityId: number,
  input: MaintenanceTaskInputDTO,
): Promise<MaintenanceTaskDTO> {
  return http.post(`/admin/entities/${entityId}/maintenance-tasks`, input)
}

export function runMaintenanceTask(
  entityId: number,
  taskId: number,
  maxBatches = 5,
): Promise<MaintenanceTaskDTO> {
  return http.post(
    `/admin/entities/${entityId}/maintenance-tasks/${taskId}/run`,
    undefined,
    { params: { max_batches: maxBatches } },
  )
}

export type EntitySimulationOperation =
  | 'view'
  | 'create'
  | 'edit'
  | 'delete'
  | 'import'

export interface EntitySimulationInput {
  identity_uid: number
  operation: EntitySimulationOperation
  record_id?: number
  sample?: Record<string, unknown>
  record_scope?: 'own' | 'dept' | 'all'
  fixed_time?: string
}

export interface EntitySimulationCheck {
  kind: 'entity_status' | 'menu' | 'role' | 'record_scope' | 'relation' | string
  code: string
  allowed: boolean
  message: string
}

export interface EntitySimulationField {
  field: string
  title: string
  type: string
  visible: boolean
  editable: boolean
  required: boolean
  reasons: string[]
  has_input: boolean
  input?: unknown
  default?: unknown
  rule_value?: unknown
  formula_value?: unknown
  final?: unknown
  diff?: {
    before?: unknown
    after?: unknown
  }
  generated?: string
  validation: string[]
}

export interface EntitySimulationRelationCheck {
  relation_id: number
  field: string
  target_entity_id: number
  allowed: boolean
  code: string
  message: string
}

export interface EntitySimulationRelationImpact {
  relation_id: number
  parent_record_id: number
  type: string
  name: string
  direction: 'outgoing' | 'incoming' | string
  count: number
  cascade: boolean
  message: string
}

export interface EntitySimulationResult {
  entity_id: number
  operation: EntitySimulationOperation
  identity: {
    uid: number
    name: string
    dept_id: number
    is_super: boolean
  }
  allowed: boolean
  fixed_time: string
  record_scope: {
    configured: string
    requested: string
    allowed: boolean
    message: string
  }
  generated_title?: string
  title_redacted?: boolean
  checks: EntitySimulationCheck[]
  fields: EntitySimulationField[]
  relations: EntitySimulationRelationCheck[]
  delete_impact?: {
    relation_count: number
    record_count: number
    relations: EntitySimulationRelationImpact[]
  }
  validation: DesignCheckResult
  preview_only: boolean
}

export interface EntityFlowSimulationCandidate {
  flow_id: number
  name: string
  api_name: string
  form_mode: 'reference' | 'self'
  status: 0 | 1 | 2
  version: number
  type: number
  description: string
  update_time: string
}

export interface EntityFlowSimulationCandidates {
  entity_id: number
  total: number
  list: EntityFlowSimulationCandidate[]
}

export interface EntityFlowSimulationMappingInput extends EntitySimulationInput {
  field?: string
}

export interface EntityFlowMappedField {
  entity_field: string
  entity_title: string
  flow_field: string
  flow_title: string
}

export type EntityFlowMissingReason =
  | 'entity_simulation_denied'
  | 'hidden_by_field_policy'
  | 'no_visible_value'
  | 'missing_entity_field'

export interface EntityFlowMissingMapping {
  flow_field: string
  flow_title: string
  entity_field?: string
  reason: EntityFlowMissingReason
  message: string
}

export interface EntityFlowUnmappedField {
  entity_field: string
  entity_title: string
  reason: 'not_in_flow_form'
  message: string
}

export interface EntityFlowAffectedPath {
  field: string
  kind: 'condition' | 'field_permission'
  node_id: string
  node_name: string
  node_type: string
  permissions?: string[]
  branch_targets?: string[]
  path_node_ids: string[]
}

export interface EntityFlowSimulationMappingResult {
  entity_id: number
  flow_id: number
  flow_name: string
  flow_status: 0 | 1 | 2
  flow_version: number
  form_mode: 'reference' | 'self'
  identity: EntitySimulationResult['identity']
  fixed_time: string
  focus_field?: string
  entity_allowed: boolean
  form_data: Record<string, unknown>
  mapped_fields: EntityFlowMappedField[]
  missing_mappings: EntityFlowMissingMapping[]
  unmapped_entity_fields: EntityFlowUnmappedField[]
  affected_paths: EntityFlowAffectedPath[]
  preview_only: boolean
}

/** 提交实体只读模拟；服务端不会写记录、流水号或唯一键。 */
export function simulateEntity(
  entityId: number,
  input: EntitySimulationInput,
): Promise<EntitySimulationResult> {
  return http.post(`/admin/entities/${entityId}/simulate`, input)
}

/** 查询引用该实体且当前操作者已获授权的流程。 */
export function fetchEntityFlowSimulationCandidates(
  entityId: number,
): Promise<EntityFlowSimulationCandidates> {
  return http.get(`/entity/${entityId}/simulate/flows`)
}

/** 将实体模拟的可见样例映射为关联流程模拟表单。 */
export function mapEntitySimulationToFlow(
  entityId: number,
  flowId: number,
  input: EntityFlowSimulationMappingInput,
): Promise<EntityFlowSimulationMappingResult> {
  return http.post(`/entity/${entityId}/simulate/flows/${flowId}/mapping`, input)
}

export function enableEntity(id: number): Promise<{ status: string }> {
  return http.post('/admin/entities/' + id + '/enable')
}
