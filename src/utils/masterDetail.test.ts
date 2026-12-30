import { describe, expect, it } from 'vitest'

import type { MasterDetailListDTO } from '../api/entity'
import {
  asMasterDetailConflict,
  assignMasterDetailSortOrder,
  buildMasterDetailChange,
  type MasterDetailLocalRow,
  validateMasterDetailRow,
} from './masterDetail'
import { defaultMasterDetailSubtableConfig } from './subtableConfig'

describe('masterDetail protocol helpers', () => {
  it('preserves explicit clears through JSON serialization and omits protected fields', () => {
    const change = buildMasterDetailChange(7, [{
      key: 'row', id: 1, updateTime: '2026-12-24T10:00:00Z',
      original: { amount: 5, date: '2026-12-24', choice: 'one', owner: 1 },
      values: { amount: undefined, date: undefined, choice: undefined, owner: 2 },
    }], [], new Set(['amount', 'date', 'choice']))
    expect(JSON.parse(JSON.stringify(change)).rows[0].fields).toEqual({
      amount: null, date: null, choice: null,
    })
  })

  it('builds create, update and delete operations with idempotent row identifiers', () => {
    const rows: MasterDetailLocalRow[] = [
      {
        key: 'new',
        clientRowId: 'tmp-1',
        original: {},
        values: { name: '新增', amount: 10 },
      },
      {
        key: 'existing',
        id: 9,
        updateTime: '2026-12-24T10:00:00+08:00',
        original: { name: '旧值' },
        values: { name: '新值' },
      },
    ]
    const removed: MasterDetailLocalRow[] = [{
      key: 'removed',
      id: 11,
      updateTime: '2026-12-24T10:01:00+08:00',
      original: { name: '待删除' },
      values: { name: '待删除' },
    }]
    expect(buildMasterDetailChange(7, rows, removed)).toEqual({
      relation_id: 7,
      rows: [
        {
          op: 'create',
          client_row_id: 'tmp-1',
          fields: { name: '新增', amount: 10 },
        },
        {
          op: 'update',
          id: 9,
          update_time: '2026-12-24T10:00:00+08:00',
          fields: { name: '新值' },
        },
        {
          op: 'delete',
          id: 11,
          update_time: '2026-12-24T10:01:00+08:00',
        },
      ],
    })
  })

  it('parses conflict locator payloads and rejects unrelated data', () => {
    const list: MasterDetailListDTO = {
      relation_id: 3,
      field: 'items',
      target_entity_id: 4,
      target_entity_name: '明细',
      title_field: 'name',
      fields: [],
      field_access: {},
      rows: [],
      total: 0,
      page: 1,
      limit: 100,
      row_version_field: 'update_time',
      subtable: defaultMasterDetailSubtableConfig(),
    }
    expect(list.relation_id).toBe(3)
    expect(asMasterDetailConflict({
      scope: 'detail',
      relation_id: 3,
      row_id: 12,
      client_row_id: 'tmp',
      current_update_time: '2026-12-24T10:00:00+08:00',
    })).toEqual({
      scope: 'detail',
      relation_id: 3,
      row_id: 12,
      client_row_id: 'tmp',
      current_update_time: '2026-12-24T10:00:00+08:00',
    })
    expect(asMasterDetailConflict({ scope: 'unknown' })).toBeNull()
  })

  it('emits sort_no for reordered existing rows and sorted creates', () => {
    const rows: MasterDetailLocalRow[] = [
      {
        key: 'existing',
        id: 9,
        updateTime: '2026-12-24T10:00:00+08:00',
        original: { name: '原值' },
        values: { name: '原值' },
        sortNo: 4,
        originalSortNo: 1,
      },
      {
        key: 'new',
        clientRowId: 'tmp-2',
        original: {},
        values: { name: '新行' },
        sortNo: 3,
      },
    ]
    expect(buildMasterDetailChange(7, rows, [])).toEqual({
      relation_id: 7,
      rows: [
        {
          op: 'update',
          id: 9,
          update_time: '2026-12-24T10:00:00+08:00',
          sort_no: 4,
        },
        {
          op: 'create',
          client_row_id: 'tmp-2',
          sort_no: 3,
          fields: { name: '新行' },
        },
      ],
    })
  })

  it('filters read-only fields from create and update payloads', () => {
    const rows: MasterDetailLocalRow[] = [
      {
        key: 'new',
        clientRowId: 'tmp-3',
        original: {},
        values: {
          name: '新行',
          locked: '服务端只读值',
          total: '10.00',
        },
      },
      {
        key: 'existing',
        id: 9,
        updateTime: '2026-12-24T10:00:00+08:00',
        original: { name: '旧值', locked: '只读旧值' },
        values: { name: '新值', locked: '只读新值' },
      },
    ]

    expect(buildMasterDetailChange(
      7,
      rows,
      [],
      new Set(['name']),
    )).toEqual({
      relation_id: 7,
      rows: [
        {
          op: 'create',
          client_row_id: 'tmp-3',
          fields: { name: '新行' },
        },
        {
          op: 'update',
          id: 9,
          update_time: '2026-12-24T10:00:00+08:00',
          fields: { name: '新值' },
        },
      ],
    })
  })

  it('reassigns a contiguous server sort range without mutating local rows', () => {
    const rows: MasterDetailLocalRow[] = [
      { key: 'a', original: {}, values: {}, sortNo: 5 },
      { key: 'b', original: {}, values: {}, sortNo: 9 },
      { key: 'c', original: {}, values: {} },
    ]
    const ordered = assignMasterDetailSortOrder(rows)
    expect(ordered.map((row) => row.sortNo)).toEqual([5, 6, 7])
    expect(rows.map((row) => row.sortNo)).toEqual([5, 9, undefined])
  })

  it('validates required, text and numeric cell constraints inline', () => {
    const fields = [
      {
        id: 1,
        entity_id: 2,
        field: 'name',
        type: 'input',
        label: '名称',
        validate_json: { required: true, min_length: 2, max_length: 4 },
        default_source: '',
        sort: 1,
        status: 1,
        is_system: false,
      },
      {
        id: 2,
        entity_id: 2,
        field: 'amount',
        type: 'number',
        label: '金额',
        validate_json: { min_value: '1', max_value: '10' },
        default_source: '',
        sort: 2,
        status: 1,
        is_system: false,
      },
    ]
    expect(validateMasterDetailRow(fields, { name: '', amount: 0 })).toEqual({
      name: '名称必填',
      amount: '金额不能小于 1',
    })
    expect(validateMasterDetailRow(fields, { name: 'A', amount: 11 })).toEqual({
      name: '名称至少输入 2 个字符',
      amount: '金额不能大于 10',
    })
    expect(validateMasterDetailRow(fields, { name: '合法', amount: 5 })).toEqual({})
  })
})
