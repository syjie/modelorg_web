import type { EntityFieldDTO } from '../../api/entity'

// 一期字段类型（19 种，与实施方案第七节映射表一致）
export type FieldType =
  | 'input'
  | 'textarea'
  | 'richtext'
  | 'number'
  | 'date'
  | 'datetime'
  | 'time'
  | 'select'
  | 'radio'
  | 'switch'
  | 'checkbox'
  | 'member'
  | 'department'
  | 'region'
  | 'location'
  | 'serial'
  | 'attachment'
  | 'lookup'
  | 'masterDetail'

export const FIELD_TYPES: Array<{ type: FieldType; label: string; group: string }> = [
  { type: 'input', label: '单行文本', group: '基础' },
  { type: 'textarea', label: '多行文本', group: '基础' },
  { type: 'richtext', label: '富文本', group: '基础' },
  { type: 'number', label: '数字', group: '基础' },
  { type: 'date', label: '日期', group: '基础' },
  { type: 'datetime', label: '日期时间', group: '基础' },
  { type: 'time', label: '时间', group: '基础' },
  { type: 'select', label: '下拉选择', group: '选择' },
  { type: 'radio', label: '单选', group: '选择' },
  { type: 'switch', label: '开关', group: '选择' },
  { type: 'checkbox', label: '多选', group: '选择' },
  { type: 'member', label: '成员', group: '组织' },
  { type: 'department', label: '部门', group: '组织' },
  { type: 'region', label: '区域', group: '组织' },
  { type: 'location', label: '定位', group: '组织' },
  { type: 'serial', label: '流水号', group: '系统' },
  { type: 'attachment', label: '附件', group: '系统' },
  { type: 'lookup', label: '关联记录', group: '关联' },
  { type: 'masterDetail', label: '子表', group: '关联' },
]

export const FIELD_TYPE_LABEL: Record<string, string> = Object.fromEntries(
  FIELD_TYPES.map((t) => [t.type, t.label]),
)

export function isMultiValue(field: EntityFieldDTO): boolean {
  return (
    field.type === 'checkbox' ||
    field.type === 'attachment' ||
    !!field.props_json?.multiple
  )
}

export function fieldOptions(field: EntityFieldDTO): Array<{ label: string; value: string }> {
  return field.options_json || []
}

export function isEditableType(type: string): boolean {
  return type !== 'serial' && type !== 'attachment' && type !== 'masterDetail'
}
