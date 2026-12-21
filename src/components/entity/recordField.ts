import type { EntityFieldDTO } from '../../api/entity'

/** 系统标准记录标题列，布局设计器与运行时列表/表单共用。 */
export const TITLE_FIELD: EntityFieldDTO = {
  id: -1,
  entity_id: -1,
  field: 'title',
  type: 'input',
  label: '标题',
  default_source: '',
  sort: 0,
  status: 1,
  is_system: true,
}
