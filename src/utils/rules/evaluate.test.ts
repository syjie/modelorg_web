import { describe, expect, it } from 'vitest'

import type { DesignRule } from '../../types/rules'
import {
  applyLookupWriteback,
  baseFieldStates,
  evaluateRuntimeRules,
  lookupRecordsOf,
  operatorsForFieldType,
  safeJumpTarget,
} from './evaluate'

describe('运行时联动规则', () => {
  it('选项交集为空时后续规则不能重新开放候选', () => {
    const rules: DesignRule[] = ['a', 'b', 'a'].map((option, index) => ({
      id: String(index), name: '限制', enabled: true, priority: index + 1,
      when: { field: 'kind', op: 'eq', value: 'special' },
      then: [{ target: 'choice', action: 'filter_options', value: [option] }],
    }))
    const result = evaluateRuntimeRules(
      { kind: 'special' }, baseFieldStates([{ field: 'kind' }, { field: 'choice' }]), rules, ['field_change'],
    )
    expect(result.states.choice.options).toEqual([])
  })

  it('限制选项兼容设计器保存的逗号分隔字符串', () => {
    const rules: DesignRule[] = [{
      id: 'legacy', name: '限制选项', enabled: true, priority: 1,
      when: { field: 'kind', op: 'eq', value: 'special' },
      then: [{ target: 'choice', action: 'filter_options', value: 'A, B, ' }],
    }]
    const result = evaluateRuntimeRules(
      { kind: 'special' },
      baseFieldStates([{ field: 'kind' }, { field: 'choice' }]),
      rules,
      ['field_change'],
    )
    expect(result.states.choice.options).toEqual(['A', 'B'])
  })
  it('按依赖拓扑求值且优先级数字小者写入胜出', () => {
    const rules: DesignRule[] = [
      {
        id: 'consumer', name: '消费', enabled: true, priority: 1,
        when: { field: 'b', op: 'eq', value: 1 },
        then: [{ target: 'c', action: 'set', value: 'reached' }],
      },
      {
        id: 'writer', name: '写入', enabled: true, priority: 20,
        when: { field: 'a', op: 'eq', value: 1 },
        then: [{ target: 'b', action: 'set', value: 1 }],
      },
      {
        id: 'loser', name: '低优先级', enabled: true, priority: 30,
        when: { field: 'a', op: 'eq', value: 1 },
        then: [{ target: 'b', action: 'set', value: 2 }],
      },
    ]
    const result = evaluateRuntimeRules(
      { a: 1 },
      baseFieldStates([{ field: 'a' }, { field: 'b' }, { field: 'c' }]),
      rules,
      ['field_change'],
    )
    expect(result.values.b).toBe(1)
    expect(result.values.c).toBe('reached')
  })

  it('显隐往返不解除基础必填，也不暴露基础隐藏字段', () => {
    const rules: DesignRule[] = [
      {
        id: 'hide', name: '隐藏', enabled: true, priority: 1,
        when: { field: 'kind', op: 'eq', value: 'special' },
        then: [
          { target: 'note', action: 'visible', value: false },
          { target: 'secret', action: 'visible', value: true },
        ],
      },
    ]
    const base = {
      ...baseFieldStates([
        { field: 'kind' },
        { field: 'note', validate_json: { required: true } },
      ]),
      secret: { visible: false, required: false, readonly: false },
    }
    const hidden = evaluateRuntimeRules({ kind: 'special' }, base, rules, ['field_change'])
    expect(hidden.states.note.required).toBe(false)
    expect(hidden.states.secret.visible).toBe(false)
    const normal = evaluateRuntimeRules({ kind: 'normal' }, base, rules, ['field_change'])
    expect(normal.states.note.visible).toBe(true)
    expect(normal.states.note.required).toBe(true)
  })

  it('支持系统变量、入口隔离和选择时复制', () => {
    const rules: DesignRule[] = [
      {
        id: 'click', name: '点击', enabled: true, priority: 1, trigger: 'button_click',
        when: { left: { kind: 'variable', variable: 'current_user_id' }, op: 'eq', right: { kind: 'constant', value: 7 } },
        then: [{ target: 'result', action: 'set', value: 'clicked' }],
      },
      {
        id: 'submit', name: '提交', enabled: true, priority: 2, trigger: 'submit',
        when: { left: { kind: 'variable', variable: 'current_user_id' }, op: 'eq', right: { kind: 'constant', value: 7 } },
        then: [{ target: 'result', action: 'set', value: 'submitted' }],
      },
    ]
    const result = evaluateRuntimeRules(
      {},
      baseFieldStates([{ field: 'result' }]),
      rules,
      ['submit'],
      { current_user_id: 7 },
    )
    expect(result.values.result).toBe('submitted')
    const copied = applyLookupWriteback(
      { source_amount: 12.5 },
      { amount: 'source_amount' },
      { amount: '' },
    )
    expect(copied.amount).toBe(12.5)
    const filledDefault = applyLookupWriteback(
      { source_amount: 20 },
      { amount: 'source_amount' },
      { amount: 12.5 },
    )
    expect(filledDefault.amount).toBe(12.5)
    const overwritten = applyLookupWriteback(
      { source_amount: 20 },
      { amount: { source_field: 'source_amount', overwrite: true } },
      { amount: 12.5 },
    )
    expect(overwritten.amount).toBe(20)
    const increased = applyLookupWriteback(
      { source_amount: '0.20' },
      { amount: { source_field: 'source_amount', operator: 'increase' } },
      { amount: '0.10' },
    )
    expect(increased.amount).toBe('0.3')
    const decreased = applyLookupWriteback(
      { source_amount: '0.20' },
      { amount: { source_field: 'source_amount', operator: 'decrease' } },
      { amount: '' },
    )
    expect(decreased.amount).toBe('-0.2')
  })

  it('按字段类型收敛操作符', () => {
    expect(operatorsForFieldType('number')).toContain('between')
    expect(operatorsForFieldType('number')).not.toContain('contains')
    expect(operatorsForFieldType('select')).toContain('in')
  })

  it('关联带出读取 lookup_field，并据此参与运行拓扑排序', () => {
    const rules: DesignRule[] = [
      {
        id: 'fill', name: '带出', enabled: true, priority: 1,
        when: { field: 'go', op: 'eq', value: 1 },
        then: [{
          target: 'name',
          action: 'fill_lookup',
          lookup_field: 'lookup',
          source_field: 'name',
          overwrite: true,
        }],
      },
      {
        id: 'change-lookup', name: '换关联', enabled: true, priority: 20,
        when: { field: 'go', op: 'eq', value: 1 },
        then: [{ target: 'lookup', action: 'set', value: 2 }],
      },
    ]
    const result = evaluateRuntimeRules(
      { go: 1, lookup: 1 },
      baseFieldStates([{ field: 'go' }, { field: 'lookup' }, { field: 'name' }]),
      rules,
      ['field_change'],
      {},
      lookupRecordsOf({
        10: [{ value: '1', record: { name: 'A' } }, { value: '2', record: { name: 'B' } }],
        11: [{ value: '2', record: { name: '其他实体' } }],
      }, [{ id: 10, field: 'lookup' }, { id: 11, field: 'other' }]),
    )
    expect(result.values.name).toBe('B')
    expect(result.trace.map((item) => item.rule_id)).toEqual(['change-lookup', 'fill'])
  })

  it('大额小数条件不经过 Number 比较', () => {
    const rules: DesignRule[] = [{
      id: 'decimal-compare', name: '金额比较', enabled: true, priority: 1,
      when: { field: 'amount', op: 'gt', value: '99999999999999.989' },
      then: [{ target: 'result', action: 'set', value: 'matched' }],
    }]
    const result = evaluateRuntimeRules(
      { amount: '99999999999999.99' },
      baseFieldStates([{ field: 'amount' }, { field: 'result' }]),
      rules,
      ['field_change'],
    )
    expect(result.values.result).toBe('matched')
  })

  it('节点字段策略非空时未列出的字段按后端语义默认只读', () => {
    const constrained = baseFieldStates(
      [{ field: 'editable' }, { field: 'unlisted' }],
      { editable: 'E' },
    )
    expect(constrained.editable.readonly).toBe(false)
    expect(constrained.unlisted.readonly).toBe(true)
    expect(constrained.unlisted.visible).toBe(true)

    const unrestricted = baseFieldStates(
      [{ field: 'unlisted' }],
      {},
    )
    expect(unrestricted.unlisted.readonly).toBe(false)
  })

  it('跳转只记录首个合法站内地址且不污染字段状态', () => {
    const rules: DesignRule[] = [
      {
        id: 'jump', name: '去任务页', enabled: true, priority: 1,
        trigger: 'field_change',
        when: { field: 'go', op: 'eq', value: 'yes' },
        then: [
          { target: '', action: 'jump', value: ' /app/tasks ' },
          { target: '', action: 'jump', value: 'https://evil.example' },
        ],
      },
    ]
    const base = baseFieldStates([{ field: 'go' }, { field: 'note' }])
    const result = evaluateRuntimeRules(
      { go: 'yes', note: 'keep' },
      base,
      rules,
      ['field_change'],
    )
    expect(result.jump).toBe('/app/tasks')
    expect(result.jumpTrigger).toBe('field_change')
    expect(result.values.note).toBe('keep')
    expect(result.states.note).toEqual(base.note)

    for (const target of [
      '',
      'https://evil.example',
      '//evil.example',
      '/\\evil.example',
      '/app/tasks\nnext',
      '/app/tasks\u007f',
      `/${'a'.repeat(2048)}`,
    ]) {
      expect(safeJumpTarget(target)).toBeUndefined()
    }
  })
})
