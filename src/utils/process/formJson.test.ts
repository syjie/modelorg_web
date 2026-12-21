import { describe, expect, it } from 'vitest'

import {
  FORM_PALETTE,
  createFormRule,
  getRuleDefaultValueSource,
  getRuleFixedDefaultValue,
  getRuleOptions,
  getRuleTextFormat,
  isRuleRequired,
  normalizeFormJson,
  resolveRuleFieldType,
  setRuleDefaultValueSource,
  setRuleFixedDefaultValue,
  setRuleRequired,
  setRuleTextFormat,
} from './formJson'

describe('formJson 默认值来源与文本格式', () => {
  it('兼容中文来源并写回后端编码', () => {
    const rule = createFormRule('input', [])
    const departmentRule = setRuleDefaultValueSource(rule, '填单人部门')
    expect(getRuleDefaultValueSource(departmentRule)).toBe('filler_dept')
    expect(departmentRule.props?.defaultValueSource).toBe('filler_dept')

    const dateRule = setRuleDefaultValueSource(rule, '填写前一天')
    expect(dateRule.props?.defaultValueSource).toBe('date_prev')

    const formatted = setRuleTextFormat(rule, '邮箱')
    expect(getRuleTextFormat(formatted)).toBe('email')
    expect(formatted.validate).toEqual([{ format: 'email' }])
  })

  it('固定值兼容多键写入，切换来源时清理旧值', () => {
    const rule = setRuleFixedDefaultValue(createFormRule('input', []), '默认值')
    expect(rule.value).toBe('默认值')
    expect(getRuleFixedDefaultValue(rule)).toBe('默认值')
    expect(rule.props).toMatchObject({
      defaultValueSource: 'fixed',
      customDefaultValue: '默认值',
      default_value: '默认值',
    })

    const cleared = setRuleDefaultValueSource(rule, '')
    expect(getRuleDefaultValueSource(cleared)).toBe('')
    expect(cleared.value).toBe('')
    expect(cleared.props).toHaveProperty('defaultValueSource', '')
    expect(cleared.props).not.toHaveProperty('customDefaultValue')
    expect(cleared.props).not.toHaveProperty('default_value')
    expect(cleared.props).not.toHaveProperty('defaultValue')
  })

  it('显式清空保留后端信号且归一化不丢失，历史未配置字段不伪造清空', () => {
    const configured = setRuleDefaultValueSource(createFormRule('input', []), 'filler_dept')
    const decorated = setRuleTextFormat(setRuleRequired(configured, true), 'email')
    const cleared = setRuleDefaultValueSource(decorated, '无')

    expect(cleared.props).toHaveProperty('defaultValueSource', '')
    expect(cleared.value).toBe('')
    expect(isRuleRequired(cleared)).toBe(true)
    expect(getRuleTextFormat(cleared)).toBe('email')

    const normalized = normalizeFormJson({
      rule: [cleared],
      options: {},
    })
    expect(normalized.rule[0].props).toHaveProperty('defaultValueSource', '')
    expect(getRuleDefaultValueSource(normalized.rule[0])).toBe('')

    const historical = normalizeFormJson({
      rule: [
        {
          type: 'input',
          field: 'reason',
          title: '事由',
          props: { formFieldType: 'input' },
          validate: [],
        },
      ],
      options: {},
    })
    expect(historical.rule[0].props).not.toHaveProperty('defaultValueSource')
    expect(getRuleDefaultValueSource(historical.rule[0])).toBe('')
  })

  it('归一化 email / telephone 控件类型并保留格式校验', () => {
    const form = normalizeFormJson({
      rule: [
        { type: 'email', field: 'mail', title: '邮箱' },
        { type: 'telephone', field: 'phone', title: '手机号' },
      ],
      options: {},
    })
    expect(form.rule[0].props?.formFieldType).toBe('email')
    expect(form.rule[1].props?.formFieldType).toBe('telephone')
    expect(getRuleTextFormat(form.rule[0])).toBe('email')
    expect(getRuleTextFormat(form.rule[1])).toBe('phone')
  })
})

describe('表单设计器控件库', () => {
  const expectedTypes = [
    'input',
    'textarea',
    'radio',
    'checkbox',
    'imageRadio',
    'imageCheckbox',
    'select',
    'cascader',
    'number',
    'email',
    'phone',
    'telephone',
    'location',
    'region',
    'date',
    'time',
    'datetime',
    'datetimerange',
    'rate',
    'scan',
    'desc',
    'attachment',
    'stat',
    'calculate',
    'divider',
    'serial',
    'signature',
    'subform',
    'dataSource',
    'electronicSignature',
    'lookup',
    'department',
    'member',
  ] as const

  it('包含参考设计器的全部字段组件且不重复', () => {
    const paletteTypes = FORM_PALETTE.flatMap((group) => group.items.map((item) => item.type))
    expect(new Set(paletteTypes).size).toBe(paletteTypes.length)
    expectedTypes.forEach((type) => expect(paletteTypes).toContain(type))
  })

  it('每种组件都能创建并归一化为同一设计类型', () => {
    FORM_PALETTE.flatMap((group) => group.items).forEach((item) => {
      const rule = createFormRule(item.type, [])
      const normalized = normalizeFormJson({ rule: [rule], options: {} }).rule[0]
      expect(resolveRuleFieldType(normalized)).toBe(item.type)
      expect(normalized.props?.formFieldType).toBe(item.type)
      if (item.type === 'datetimerange') {
        expect(normalized.props?.type).toBe('datetimerange')
      }
      if (item.type === 'cascader') {
        expect(getRuleOptions(normalized)[0]?.children).toHaveLength(2)
      }
    })
  })
})
