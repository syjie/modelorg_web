import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { DesignRule } from '../../types/rules'
import RuleDesigner, { type RuleFieldOption } from './RuleDesigner'

const fields: RuleFieldOption[] = [
  { value: 'amount', label: '金额', type: 'number', writable: true },
  { value: 'choice', label: '类别', type: 'select', writable: true },
  { value: 'note', label: '说明', type: 'input', writable: true },
]

const rules: DesignRule[] = [
  {
    id: 'amount_rule', name: '金额拦截', enabled: true, priority: 30,
    when: { field: 'amount', op: 'gt', value: 100 },
    then: [{ target: 'note', action: 'hint', value: '金额过大' }],
  },
  {
    id: 'choice_rule', name: '类别提示', enabled: true, priority: 10,
    when: { field: 'choice', op: 'eq', value: 'special' },
    then: [{ target: 'note', action: 'required', value: true }],
  },
  {
    id: 'filter_rule', name: '缩窄类别', enabled: true, priority: 20,
    when: { field: 'amount', op: 'gt', value: 0 },
    then: [{ target: 'choice', action: 'filter_options', value: 'A,B' }],
  },
]

afterEach(cleanup)

describe('RuleDesigner', () => {
  it.each(['form', 'entity'] as const)('新增 %s 动作默认显示是且实际保存 true', (mode) => {
    const onChange = vi.fn()
    render(<RuleDesigner mode={mode} fields={fields} rules={[{ ...rules[0], then: [], else: [] }]} onChange={onChange} />)
    fireEvent.click(screen.getAllByRole('button', { name: '添加动作' })[0])
    const changed = onChange.mock.calls[onChange.mock.calls.length - 1]?.[0] as DesignRule[]
    expect(changed[0].then[0]).toEqual({ target: 'amount', action: mode === 'form' ? 'visible' : 'required', value: true })
  })

  it('支持按名称或引用字段搜索规则', () => {
    render(<RuleDesigner mode="form" fields={fields} rules={rules} onChange={vi.fn()} />)
    const search = screen.getByLabelText('搜索规则')
    fireEvent.change(search, { target: { value: '金额' } })
    expect(screen.getAllByLabelText(/规则\d+名称/).map((input) => (input as HTMLInputElement).value))
      .toEqual(['金额拦截', '缩窄类别'])

    fireEvent.change(search, { target: { value: '类别提示' } })
    expect((screen.getByLabelText(/规则\d+名称/) as HTMLInputElement).value).toBe('类别提示')
    expect(screen.getAllByLabelText(/规则\d+名称/)).toHaveLength(1)
  })

  it('按优先级排序并允许上下移动规则及对应优先级', () => {
    const onChange = vi.fn()
    const lastRules = () => onChange.mock.calls[onChange.mock.calls.length - 1]?.[0] as DesignRule[]
    render(<RuleDesigner mode="form" fields={fields} rules={rules} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: '按优先级排序' }))
    expect(lastRules().map((rule) => rule.id)).toEqual([
      'choice_rule', 'filter_rule', 'amount_rule',
    ])

    onChange.mockClear()
    const firstSection = screen.getByDisplayValue('金额拦截').closest('section')!
    fireEvent.click(within(firstSection).getByRole('button', { name: /下\s*移/ }))
    const moved = lastRules()
    expect(moved.map((rule) => rule.id)).toEqual(['choice_rule', 'amount_rule', 'filter_rule'])
    expect(moved[1].priority).toBe(10)
    expect(moved[0].priority).toBe(30)
  })

  it('限制选项输入保留逗号分隔原文供本地与后端一致解析', () => {
    const onChange = vi.fn()
    render(<RuleDesigner mode="form" fields={fields} rules={[rules[2]]} onChange={onChange} />)
    const input = screen.getByDisplayValue('A,B')
    fireEvent.change(input, { target: { value: 'A, B, C' } })
    const changed = onChange.mock.calls[onChange.mock.calls.length - 1]?.[0] as DesignRule[]
    expect(changed[0].then[0].value).toBe('A, B, C')
  })

  it('限制选项已保存为数组时以逗号文本回显和编辑', () => {
    const onChange = vi.fn()
    const arrayRule: DesignRule = {
      ...rules[2],
      then: [{ target: 'choice', action: 'filter_options', value: ['A', 'B'] }],
    }
    render(<RuleDesigner mode="form" fields={fields} rules={[arrayRule]} onChange={onChange} />)
    const input = screen.getByDisplayValue('A,B')
    expect(input).toBeTruthy()
    fireEvent.change(input, { target: { value: 'A, C' } })
    const changed = onChange.mock.calls[onChange.mock.calls.length - 1]?.[0] as DesignRule[]
    expect(changed[0].then[0].value).toBe('A, C')
  })

  it('跳转动作显式提示站内地址错误并支持实体规则', () => {
    const onChange = vi.fn()
    const jumpRule: DesignRule = {
      id: 'jump', name: '提交后跳转', enabled: true, priority: 10,
      trigger: 'button_click',
      when: { field: 'amount', op: 'gt', value: 0 },
      then: [{ target: '', action: 'jump', value: '//evil.example' }],
    }
    const { rerender } = render(
      <RuleDesigner mode="entity" fields={fields} rules={[jumpRule]} onChange={onChange} />,
    )
    const input = screen.getByLabelText('跳转地址') as HTMLInputElement
    expect(input.value).toBe('//evil.example')
    expect(screen.getByRole('alert').textContent).toContain('以 / 开头')

    fireEvent.change(input, { target: { value: '/app/tasks' } })
    const changed = onChange.mock.calls[onChange.mock.calls.length - 1]?.[0] as DesignRule[]
    expect(changed[0].then[0]).toMatchObject({
      target: '',
      action: 'jump',
      value: '/app/tasks',
    })
    rerender(
      <RuleDesigner mode="entity" fields={fields} rules={changed} onChange={onChange} />,
    )
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
