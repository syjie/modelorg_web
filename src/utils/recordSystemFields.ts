import type { EntityFieldDTO, EntityLayoutDTO, LayoutFieldDTO, RecordRow } from '../api/entity'
import { formatDateTime } from './format'

/** Record metadata is virtual layout-only data, never persisted as business fields. */
export const RECORD_SYSTEM_FIELDS: readonly EntityFieldDTO[] = [
  { id: -10001, field: 'id', type: 'number', label: 'ID' },
  { id: -10002, field: 'create_uid', type: 'member', label: '创建人' },
  { id: -10003, field: 'create_time', type: 'datetime', label: '创建时间' },
  { id: -10004, field: 'update_uid', type: 'member', label: '更新人' },
  { id: -10005, field: 'update_time', type: 'datetime', label: '更新时间' },
].map((field, index) => ({
  ...field, entity_id: -1, default_source: '', sort: index, status: 1, is_system: true,
}))

export const RECORD_SYSTEM_CODES = RECORD_SYSTEM_FIELDS.map(field => field.field)

export function recordSystemField(code: string): EntityFieldDTO | undefined {
  return RECORD_SYSTEM_FIELDS.find(field => field.field === code)
}

export function systemFieldText(code: string, row?: RecordRow | null): string {
  if (!row) return '保存后自动生成'
  const value = row[code]
  if (value == null || value === '' || value === 0 || value === '0') return '—'
  if (code === 'create_time' || code === 'update_time') return formatDateTime(String(value))
  if (code === 'create_uid' || code === 'update_uid') return String(row.__record_system_labels?.[code] || `#${value}`)
  return String(value)
}

const legacyStart: LayoutFieldDTO = { field: 'id', visible: true, width: 'full', columnWidth: 80 }
const legacyEnd: LayoutFieldDTO[] = [
  { field: 'create_uid', visible: true, width: 'full', columnWidth: 90 },
  { field: 'update_time', visible: true, width: 'full', columnWidth: 170 },
]

/** Legacy layouts had three hard-coded columns; preserve them until deliberately configured. */
export function hasExplicitSystemColumns(layout?: Pick<EntityLayoutDTO, 'schema_json'> | null): boolean {
  return layout?.schema_json?.system_fields_configured === true ||
    !!layout?.schema_json?.fields?.some(item => recordSystemField(item.field))
}

export function listLayoutFields(layout: Pick<EntityLayoutDTO, 'schema_json'> | null | undefined, fields: EntityFieldDTO[]): LayoutFieldDTO[] {
  const configured = layout?.schema_json?.fields
  const base = Array.isArray(configured) ? configured : [
    { field: 'title', visible: true, width: 'full' as const },
    ...fields.filter(field => field.status === 1 && field.field !== 'title' && !recordSystemField(field.field)).map(field => ({
      field: field.field, visible: true, width: 'full' as const,
    })),
  ]
  return hasExplicitSystemColumns(layout) ? base : [legacyStart, ...base, ...legacyEnd]
}
