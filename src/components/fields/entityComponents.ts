import type { EntityFieldDTO } from '../../api/entity'
import type { FieldType } from './types'

export interface EntityComponent {
  key: string
  label: string
  group: string
  type?: FieldType
  props?: Record<string, unknown>
  validation?: Record<string, unknown>
  unavailable?: boolean
}

/** 实体画布组件目录。显示组件复用字段存储和运行态控件。 */
export const ENTITY_COMPONENTS: EntityComponent[] = [
  { key: 'input', label: '单行文本', group: '文本', type: 'input', validation: { max_length: 255 } },
  { key: 'textarea', label: '多行文本', group: '文本', type: 'textarea', props: { rows: 3 }, validation: { max_length: 2000 } },
  { key: 'richtext', label: '富文本', group: '文本', type: 'richtext', props: { richtext_format: 'html_v1', editor_height: 160 } },
  { key: 'mobile', label: '手机', group: '文本', type: 'input', props: { formFieldType: 'phone' }, validation: { format: 'phone' } },
  { key: 'telephone', label: '电话', group: '文本', type: 'input', props: { formFieldType: 'telephone' }, validation: { format: 'landline' } },
  { key: 'email', label: '邮箱', group: '文本', type: 'input', props: { formFieldType: 'email' }, validation: { format: 'email' } },
  { key: 'url', label: '网址', group: '文本', type: 'input', props: { formFieldType: 'url' }, validation: { format: 'url', max_length: 255 } },
  { key: 'number', label: '数字', group: '数值', type: 'number', props: { scale: 2 } },
  { key: 'currency', label: '金额', group: '数值', type: 'number', props: { scale: 2, numeric_format: 'currency', currency: 'CNY', thousands: true } },
  { key: 'percent', label: '百分比', group: '数值', type: 'number', props: { precision: 28, scale: 10, display_scale: 2, numeric_format: 'percent' } },
  { key: 'calculate', label: '计算式', group: '数值', type: 'number', props: { formFieldType: 'calculate', scale: 2 } },
  { key: 'stat', label: '统计', group: '数值', type: 'number', props: { formFieldType: 'stat', scale: 2 } },
  { key: 'radio', label: '单选', group: '选择', type: 'radio' },
  { key: 'checkbox', label: '多选', group: '选择', type: 'checkbox' },
  { key: 'select', label: '下拉选择', group: '选择', type: 'select' },
  { key: 'switch', label: '开关', group: '选择', type: 'switch' },
  { key: 'date', label: '日期', group: '日期与时间', type: 'date' },
  { key: 'time', label: '时间', group: '日期与时间', type: 'time' },
  { key: 'datetime', label: '日期时间', group: '日期与时间', type: 'datetime' },
  { key: 'datetimerange', label: '日期时间范围', group: '日期与时间', type: 'datetimerange' },
  { key: 'member', label: '人员', group: '组织与业务', type: 'member' },
  { key: 'department', label: '部门', group: '组织与业务', type: 'department' },
  { key: 'serial', label: '自动编号', group: '组织与业务', type: 'serial', props: { digits: 4, date_format: 'Ymd' } },
  { key: 'region', label: '省市区', group: '组织与业务', type: 'region', props: { region_level: 3 } },
  { key: 'attachment', label: '附件', group: '组织与业务', type: 'attachment' },
  { key: 'image', label: '图片', group: '组织与业务', type: 'attachment', props: { accept: 'image/jpeg,image/png,image/webp' } },
  { key: 'signature', label: '手写签名', group: '组织与业务', type: 'signature', props: { formFieldType: 'signature', signature_mode: 'handwritten', allow_stored_signature: true } },
  { key: 'lookup', label: '关联记录', group: '关联与子表', type: 'lookup' },
  { key: 'masterDetail', label: '子表', group: '关联与子表', type: 'masterDetail' },
  { key: 'group', label: '分组', group: '布局' },
  { key: 'description', label: '说明文字', group: '布局' },
  { key: 'tabs', label: '标签页', group: '布局' },
]

/** 识别新版组件和可兼容的旧字段。 */
export function entityComponentOf(field: EntityFieldDTO): EntityComponent | undefined {
  const key = field.props_json?.designer_component
  if (typeof key === 'string') return ENTITY_COMPONENTS.find(component => component.key === key)
  if (field.props_json?.formFieldType === 'phone') return ENTITY_COMPONENTS.find(component => component.key === 'mobile')
  const type = field.props_json?.formFieldType || field.type
  return ENTITY_COMPONENTS.find(component => component.key === type && component.type === field.type)
}
