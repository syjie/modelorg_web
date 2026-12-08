import http from './http'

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

export interface EntityFieldDTO {
  id: number
  entity_id: number
  field: string
  type: string
  label: string
  validate_json?: Record<string, any>
  options_json?: Array<{ label: string; value: string }>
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
  return http.post('/entity', data) as Promise<EntityDTO>
}

export function fetchEntities(params: {
  page?: number
  limit?: number
  keyword?: string
  status?: number
}): Promise<PageResult<EntityListItem>> {
  return http.get('/entity', { params })
}

export function fetchEntityDetail(id: number): Promise<EntityDetailDTO> {
  return http.get(`/entity/${id}`)
}

export function updateEntity(
  id: number,
  data: { name: string; title_field?: string; acl_mode?: string; remark?: string },
) {
  return http.put(`/entity/${id}`, data) as Promise<EntityDTO>
}

export function publishEntity(id: number, dryRun = true): Promise<{ sql?: string[]; version: number; warning?: string }> {
  return http.post(`/entity/${id}/publish`, { dry_run: dryRun })
}

export function offlineEntity(id: number) {
  return http.post(`/entity/${id}/offline`)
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
  return http.post(`/entity/${entityId}/fields`, data) as Promise<EntityFieldDTO>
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
  return http.put(`/entity/fields/${fieldId}`, data)
}

export function disableField(fieldId: number) {
  return http.post(`/entity/fields/${fieldId}/disable`)
}

export type RecordRow = Record<string, any>

export function fetchRecords(
  entityId: number,
  params: { page?: number; limit?: number; keyword?: string; sort?: string; filters?: string },
): Promise<PageResult<RecordRow>> {
  return http.get(`/entity/${entityId}/data`, { params })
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
