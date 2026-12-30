import { describe, expect, it } from 'vitest'

import type { EntityFieldDTO } from '../api/entity'
import {
  defaultMasterDetailSubtableConfig,
  effectiveSubtableColumns,
  moveSubtableColumn,
  normalizeMasterDetailSubtableConfig,
  subtableConfigIssues,
} from './subtableConfig'

function field(fieldName: string, overrides: Partial<EntityFieldDTO> = {}): EntityFieldDTO {
  return {
    id: fieldName.length,
    entity_id: 2,
    field: fieldName,
    type: 'input',
    label: fieldName,
    default_source: '',
    sort: 1,
    status: 1,
    is_system: false,
    ...overrides,
  }
}

describe('subtable config helpers', () => {
  it('normalizes missing or invalid JSON to server-compatible defaults', () => {
    expect(defaultMasterDetailSubtableConfig()).toEqual({
      min_rows: 0,
      max_rows: 0,
      allow_add: true,
      allow_delete: true,
      allow_copy: true,
      allow_sort: true,
      columns: [],
      summary_position: 'bottom',
    })
    expect(normalizeMasterDetailSubtableConfig({
      min_rows: -1,
      max_rows: 9999,
      allow_add: false,
      columns: [
        { field: ' name ', permission: 'read' },
        { field: 'name', permission: 'hidden' },
        { field: '', permission: 'edit' },
      ],
      summary_position: 'left',
    })).toMatchObject({
      min_rows: 0,
      max_rows: 2000,
      allow_add: false,
      columns: [{ field: 'name', permission: 'read' }],
      summary_position: 'bottom',
    })
  })

  it('treats empty columns as all editable and partial columns as a whitelist', () => {
    const fields = [
      field('name'),
      field('amount', { type: 'number', label: '金额' }),
      field('secret', { label: '隐藏列' }),
      field('nested', { type: 'masterDetail' }),
      field('disabled', { status: 0 }),
    ]
    const defaults = defaultMasterDetailSubtableConfig()
    expect(effectiveSubtableColumns(defaults, fields)).toEqual([
      { field: 'name', label: 'name', permission: 'edit' },
      { field: 'amount', label: '金额', permission: 'edit' },
      { field: 'secret', label: '隐藏列', permission: 'edit' },
    ])
    expect(effectiveSubtableColumns({
      ...defaults,
      columns: [{ field: 'amount', permission: 'read' }],
    }, fields)).toEqual([
      { field: 'amount', label: '金额', permission: 'read' },
      { field: 'name', label: 'name', permission: 'hidden' },
      { field: 'secret', label: '隐藏列', permission: 'hidden' },
    ])
    expect(effectiveSubtableColumns({
      ...defaults,
      columns_restricted: true,
    }, fields)).toEqual([
      { field: 'name', label: 'name', permission: 'hidden' },
      { field: 'amount', label: '金额', permission: 'hidden' },
      { field: 'secret', label: '隐藏列', permission: 'hidden' },
    ])
    expect(normalizeMasterDetailSubtableConfig({
      columns: [],
      columns_restricted: true,
    }).columns_restricted).toBe(true)
  })

  it('moves configured columns within bounds without mutating input', () => {
    const columns = [
      { field: 'name', permission: 'edit' as const },
      { field: 'amount', permission: 'read' as const },
      { field: 'note', permission: 'hidden' as const },
    ]
    expect(moveSubtableColumn(columns, 'amount', -1).map((item) => item.field))
      .toEqual(['amount', 'name', 'note'])
    expect(moveSubtableColumn(columns, 'amount', 1).map((item) => item.field))
      .toEqual(['name', 'note', 'amount'])
    expect(moveSubtableColumn(columns, 'name', -1)).toEqual(columns)
    expect(columns.map((item) => item.field)).toEqual(['name', 'amount', 'note'])
  })

  it('reports row range, missing fields and nested-column errors', () => {
    const fields = [
      field('name'),
      field('nested', { type: 'masterDetail' }),
    ]
    expect(subtableConfigIssues({
      min_rows: 3,
      max_rows: 2,
      columns: [
        { field: 'missing', permission: 'edit' },
        { field: 'nested', permission: 'read' },
      ],
    }, fields)).toEqual([
      '最少行数不能大于最多行数',
      '子表列 missing 不存在或已停用',
      '子表列 nested 不能再次嵌套主从明细',
    ])
  })
})
