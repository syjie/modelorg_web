import { describe, expect, it } from 'vitest'

import type { EntityFieldDTO } from '../../api/entity'
import { mapLegacyPageEvents } from './legacyPageEvents'

const fields: EntityFieldDTO[] = [
  {
    id: 1,
    entity_id: 1,
    field: 'name',
    type: 'input',
    label: '名称',
    default_source: '',
    sort: 1,
    status: 1,
    is_system: false,
  },
  {
    id: 2,
    entity_id: 1,
    field: 'remark',
    type: 'textarea',
    label: '备注',
    default_source: '',
    sort: 2,
    status: 1,
    is_system: false,
  },
  {
    id: 3,
    entity_id: 1,
    field: 'disabled',
    type: 'input',
    label: '停用字段',
    default_source: '',
    sort: 3,
    status: 0,
    is_system: false,
  },
]

describe('legacy page event mapping', () => {
  it('maps supported actions to rule triggers and stable field codes', () => {
    const result = mapLegacyPageEvents([
      {
        id: 'e1',
        category: 'page_load',
        trigger: 'page_load',
        action: '提示:name=请填写完整名称',
      },
      {
        id: 'e2',
        category: 'field_change',
        trigger: 'field_change',
        action: '隐藏:remark',
      },
      {
        id: 'e3',
        category: 'validation',
        trigger: 'before_save',
        action: '必填:1',
      },
      {
        id: 'e4',
        category: 'button_click',
        trigger: 'custom_action',
        action: '跳转:/app/tasks',
      },
      {
        id: 'e5',
        category: 'field_change',
        trigger: 'field_change',
        action: '设置:name=默认值',
      },
      {
        id: 'e6',
        category: 'field_change',
        trigger: 'field_change',
        action: '清空:remark',
      },
    ], fields)

    expect(result.map((item) => item.status)).toEqual([
      'mapped', 'mapped', 'mapped', 'mapped', 'mapped', 'mapped',
    ])
    expect(result[0].targetTrigger).toBe('page_load')
    expect(result[0].actions).toEqual([
      { target: 'name', action: 'hint', value: '请填写完整名称' },
    ])
    expect(result[0].summaries[0]).toContain('请填写完整名称')
    expect(result[1].actions).toEqual([
      { target: 'remark', action: 'visible', value: false },
    ])
    expect(result[2].targetTrigger).toBe('submit')
    expect(result[2].actions).toEqual([
      { target: 'name', action: 'required', value: true },
    ])
    expect(result[3].targetTrigger).toBe('button_click')
    expect(result[3].actions).toEqual([
      { target: '', action: 'jump', value: '/app/tasks' },
    ])
    expect(result[4].actions).toEqual([
      { target: 'name', action: 'set', value: '默认值' },
    ])
    expect(result[5].actions).toEqual([
      { target: 'remark', action: 'clear' },
    ])
  })

  it('keeps unsupported actions and invalid field/jump targets as original configs', () => {
    const events = [
      {
        id: 'unknown',
        category: 'button_click',
        trigger: 'button_click',
        action: '刷新摘要信息',
      },
      {
        id: 'missing',
        category: 'page_load',
        trigger: 'page_load',
        action: '提示:missing=说明',
      },
      {
        id: 'disabled',
        category: 'field_change',
        trigger: 'field_change',
        action: '只读:disabled',
      },
      {
        id: 'unsafe',
        category: 'button_click',
        trigger: 'button_click',
        action: '跳转://evil.example/path',
      },
      {
        id: 'trigger',
        category: 'validation',
        trigger: 'page_load',
        action: '必填:name',
      },
    ]
    const result = mapLegacyPageEvents(events, fields)

    expect(result.every((item) => item.status === 'unconverted')).toBe(true)
    result.forEach((item, index) => {
      expect(item.event).toEqual(events[index])
      expect(item.reason).toBeTruthy()
      expect(item.actions).toEqual([])
    })
    expect(result[0].reason).toContain('无法转换动作')
    expect(result[1].reason).toContain('不存在')
    expect(result[2].reason).toContain('停用')
    expect(result[3].reason).toContain('合法')
    expect(result[4].reason).toContain('不匹配')
  })
})
