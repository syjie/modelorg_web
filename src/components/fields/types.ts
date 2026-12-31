import type { EntityFieldDTO, EntityFieldOption } from '../../api/entity'

// 实体字段的存储类型；表单设计器中的展示控件会归一到这些类型，并在 props_json 保留原控件类型。
export type FieldType =
  | 'input'
  | 'textarea'
  | 'richtext'
  | 'number'
  | 'date'
  | 'datetime'
  | 'time'
  | 'datetimerange'
  | 'select'
  | 'radio'
  | 'switch'
  | 'checkbox'
  | 'cascader'
  | 'member'
  | 'department'
  | 'region'
  | 'location'
  | 'serial'
  | 'dataSource'
  | 'attachment'
  | 'signature'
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
  { type: 'datetimerange', label: '日期时间范围', group: '基础' },
  { type: 'select', label: '下拉选择', group: '选择' },
  { type: 'radio', label: '单选', group: '选择' },
  { type: 'switch', label: '开关', group: '选择' },
  { type: 'checkbox', label: '多选', group: '选择' },
  { type: 'member', label: '成员', group: '组织' },
  { type: 'department', label: '部门', group: '组织' },
  { type: 'region', label: '区域', group: '组织' },
  { type: 'location', label: '定位', group: '组织' },
  { type: 'serial', label: '流水号', group: '系统' },
  { type: 'signature', label: '手写签名', group: '系统' },
  { type: 'attachment', label: '附件', group: '系统' },
  { type: 'lookup', label: '关联记录', group: '关联' },
  { type: 'masterDetail', label: '子表', group: '关联' },
]

export const FIELD_TYPE_LABEL: Record<string, string> = {
  ...Object.fromEntries(FIELD_TYPES.map((item) => [item.type, item.label])),
  cascader: '两级下拉',
  dataSource: '数据源',
}

export type FieldOption = EntityFieldOption

/** 返回字段在运行态应使用的控件类型（优先使用设计器保存的 formFieldType）。 */
export function runtimeFieldType(field: EntityFieldDTO): string {
  const declared = field.props_json?.formFieldType
  const type = typeof declared === 'string' && declared.trim() ? declared.trim() : field.type
  if (type === 'formLink' || type === 'master_detail') {
    return type === 'formLink' ? 'lookup' : 'masterDetail'
  }
  return type
}

export function isMultiValue(field: EntityFieldDTO): boolean {
  const type = runtimeFieldType(field)
  return (
    type === 'checkbox' ||
    type === 'imageCheckbox' ||
    type === 'cascader' ||
    type === 'datetimerange' ||
    type === 'attachment' ||
    !!field.props_json?.multiple
  )
}

export function fieldOptions(field: EntityFieldDTO): FieldOption[] {
  return field.options_json || []
}

export function isEditableType(type: string): boolean {
  return type !== 'serial' && type !== 'attachment' && type !== 'masterDetail'
}

const FORM_READONLY_TYPES = new Set(['serial', 'stat', 'calculate', 'masterDetail', 'subform'])
const INLINE_READONLY_TYPES = new Set([
  ...FORM_READONLY_TYPES,
  'attachment',
  'signature',
  'electronicSignature',
])

/** 字段是否为实体级持久化计算字段。 */
export function isComputedField(field: EntityFieldDTO): boolean {
  const aggregate = field.props_json?.aggregate
  return Boolean(
    (field.formula_json &&
      (field.formula_json.expression || field.formula_json.redacted)) ||
    (aggregate && typeof aggregate === 'object'),
  )
}

/** 字段是否允许在填单表单中编辑。 */
export function isFormEditableField(field: EntityFieldDTO): boolean {
  return !isComputedField(field) && !FORM_READONLY_TYPES.has(runtimeFieldType(field))
}

/** 字段是否应出现在填单表单中；计算字段以只读值展示。 */
export function isFormVisibleField(field: EntityFieldDTO): boolean {
  return isComputedField(field) || !FORM_READONLY_TYPES.has(runtimeFieldType(field))
}

/** 字段是否适合在列表单元格内直接编辑。 */
export function isInlineEditableField(field: EntityFieldDTO): boolean {
  return !isComputedField(field) && !INLINE_READONLY_TYPES.has(runtimeFieldType(field))
}
