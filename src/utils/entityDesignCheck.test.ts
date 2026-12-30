import { expect, it } from 'vitest'

import type { EntityDetailDTO, EntityLayoutDTO } from '../api/entity'
import { collectEntityLocalIssues } from './entityDesignCheck'

const detail = {
  entity: {
    id: 1,
    name: '测试实体',
    api_name: 'test',
    title_field: 'title',
    acl_mode: 'all',
    status: 1,
  },
  fields: [
    { id: 1, field: 'amount', label: '金额', status: 1 },
  ],
  relations: [],
  layouts: [],
  acls: [],
  field_acls: [],
} as unknown as EntityDetailDTO

const layout = (fields: NonNullable<EntityLayoutDTO['schema_json']>['fields']): EntityLayoutDTO => ({
  id: 1,
  entity_id: 1,
  layout_type: 'detail',
  name: '详情',
  schema_json: { fields },
} as unknown as EntityLayoutDTO)

it('内置标题列为合法布局字段', () => {
  const issues = collectEntityLocalIssues(detail, [layout([{ field: 'title', visible: true, width: 'full' }])])
  expect(issues).toEqual([])
})

it('三个重复布局绑定只报告一条问题', () => {
  const issues = collectEntityLocalIssues(detail, [layout([
    { field: 'amount', visible: true, width: 'full' },
    { field: 'amount', visible: true, width: 'full' },
    { field: 'amount', visible: true, width: 'full' },
  ])])
  expect(issues.filter((item) => item.rule === 'local.layout.field_duplicate')).toHaveLength(1)
})
