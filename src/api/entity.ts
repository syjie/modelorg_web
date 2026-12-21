import http, { downloadFile } from './http'

export interface EntityDTO {
  id: number
  name: string
  api_name: string
  title_field: string
  acl_mode: 'private' | 'dept' | 'all'
  acl_uid_json?: number[] | null
  status: 0 | 1 | 2
  version: number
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
  children?: EntityFieldOption[]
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
  default_source: string
  sort: number
  status: number
  is_system: boolean
  create_time?: string
  update_time?: string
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
  writeback_json?: Record<string, any>
}

export interface EntityDetailDTO {
  entity: EntityDTO
  fields: EntityFieldDTO[]
  relations: EntityRelationDTO[]
  layouts: Array<Record<string, any>>
  acls: Array<Record<string, any>>
  enabled_count: number
}

export type EntityLayoutType = 'new' | 'detail' | 'list' | 'mobile'

export interface LayoutFieldDTO {
  field: string
  visible: boolean
  width: 'full' | 'half' | 'third'
}

export interface EntityLayoutDTO {
  id: number
  entity_id: number
  layout_type: EntityLayoutType
  name: string
  schema_json?: {
    fields?: LayoutFieldDTO[]
    [key: string]: unknown
  } | null
  schema_version?: number
  is_default?: boolean
  create_time?: string
  update_time?: string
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

export interface EntityListItem extends EntityDTO {
  field_count: number
}

export interface PageResult<T> {
  total: number
  list: T[]
}

export function createEntity(data: {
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
}): Promise<PageResult<EntityListItem>> {
  const result = await http.get('/admin/entities', { params }) as PageResult<EntityListItem>
  return {
    total: typeof result?.total === 'number' ? result.total : 0,
    list: Array.isArray(result?.list) ? result.list : [],
  }
}

export function fetchEntityDetail(id: number): Promise<EntityDetailDTO> {
  return http.get(`/entity/${id}`)
}

/** 管理端读取实体与字段元数据，仅超级管理员可用。 */
export function fetchAdminEntityDetail(id: number): Promise<EntityDetailDTO> {
  return http.get(`/admin/entities/${id}`)
}

export function updateEntity(
  id: number,
  data: { name: string; title_field?: string; acl_mode?: string; remark?: string },
) {
  return http.put(`/admin/entities/${id}`, data) as Promise<EntityDTO>
}

export function publishEntity(id: number, dryRun = true): Promise<{ sql?: string[]; version: number; warning?: string }> {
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

export type RecordRow = Record<string, any>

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

export interface EntityImportFailedRow {
  row: number
  error: string
}

export interface EntityImportResult {
  total: number
  success: number
  failed: EntityImportFailedRow[]
  record_ids: number[]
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
