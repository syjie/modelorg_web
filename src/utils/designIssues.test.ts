import { describe, expect, it } from 'vitest'

import type { DesignIssue } from '../api/design'
import {
  dedupeDesignIssues,
  designIssueKey,
  mergeDesignIssueResults,
  sortDesignIssues,
} from './designIssues'

const issue = (patch: Partial<DesignIssue>): DesignIssue => ({
  rule: 'local.form.invalid',
  severity: 'error',
  step: 'form',
  message: '问题',
  ...patch,
})

describe('设计问题统一排序与合并', () => {
  it('包含字段 ID 的完整对象标识不会合并同一编码的不同字段', () => {
    const first = issue({ field_id: 1, field: 'same', path: 'same' })
    const second = issue({ field_id: 2, field: 'same', path: 'same' })
    expect(designIssueKey(first)).not.toBe(designIssueKey(second))
    expect(mergeDesignIssueResults([first], [second], { complete: true })).toHaveLength(2)
  })

  it('合并后仍按等级、阶段、画布自然顺序排列', () => {
    const previous = [
      issue({
        rule: 'flow_warning',
        severity: 'warning',
        step: 'flow',
        path: 'flow_json[10].node',
      }),
    ]
    const current = [
      issue({ path: 'form_json.rule[10]' }),
      issue({
        rule: 'fill_error',
        step: 'fill',
        path: 'fill_json.fillSettings',
      }),
      issue({ path: 'form_json.rule[2]' }),
    ]
    const merged = mergeDesignIssueResults(previous, current, { complete: true })
    expect(merged.map((item) => item.path)).toEqual([
      'form_json.rule[2]',
      'form_json.rule[10]',
      'fill_json.fillSettings',
      'flow_json[10].node',
    ])
  })

  it('直接传入面板的问题也按规则排序', () => {
    const sorted = sortDesignIssues([
      issue({ rule: 'base_warning', severity: 'warning', step: 'base', path: 'base.b' }),
      issue({ rule: 'permission_error', severity: 'error', step: 'permissions', path: 'permissions.a' }),
      issue({ rule: 'form_error', severity: 'error', step: 'form', path: 'form_json.rule[2]' }),
    ])
    expect(sorted.map((item) => item.rule)).toEqual(['permission_error', 'form_error', 'base_warning'])
    expect(sorted.map((item) => item.step)).toEqual(['permissions', 'form', 'base'])
  })

  it('当前批次和面板统计都按完整对象标识去重', () => {
    const duplicate = issue({ field_id: 8, field: 'amount', path: 'fields.amount' })
    expect(dedupeDesignIssues([duplicate, { ...duplicate }])).toHaveLength(1)
    const merged = mergeDesignIssueResults([duplicate], [duplicate, { ...duplicate }], { complete: true })
    expect(merged).toHaveLength(1)
    expect(merged[0].status).toBe('open')
  })
})
