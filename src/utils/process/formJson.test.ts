import { describe, expect, it } from 'vitest'

import type { ProcessFlowNode, ProcessFormJson } from '../../types/process'
import {
  FORM_PALETTE,
  collectFieldSubtreeKeys,
  createFormRule,
  duplicateFormRuleTree,
  getRuleDefaultValueSource,
  getFieldSummary,
  inspectFormJson,
  getRuleFixedDefaultValue,
  getRuleOptions,
  getRuleTextFormat,
  findFieldReferences,
  isRuleRequired,
  normalizeFormJson,
  removeFieldDesignerReferences,
  removeFieldReferences,
  renameFieldReferences,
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

  it('复制树内引用只指向新控件，独立保留外部字段和文本', () => {
    const source = {
      type: 'subform', field: 'items', controlId: 'source',
      children: [
        { type: 'input', field: 'memo', controlId: 'old', props: { displayLogic: { field: 'amount', value: 'amount' } } },
        { type: 'number', field: 'amount', props: { formula: "LEN(memo) + fee + LEN('memo')" } },
      ],
    }
    const copy = duplicateFormRuleTree(source, ['items', 'memo', 'amount', 'fee'])
    const [memo, amount] = copy.rule.children!
    expect(copy.rule.controlId).toBeTruthy()
    expect(copy.rule.controlId).not.toBe('source')
    expect(memo.controlId).not.toBe('old')
    expect(memo.props?.displayLogic).toEqual({ field: amount.field, value: 'amount' })
    expect(amount.props?.formula).toBe(`LEN(${memo.field}) + fee + LEN('memo')`)
    expect(source.children[0].props.displayLogic?.field).toBe('amount')
  })

  it('字面量与字段编码重名不产生依赖，内嵌公式改名只更新变量', () => {
    const current: ProcessFormJson = {
      options: {},
      rule: [{
        type: 'input', field: 'memo', title: '说明',
        props: {
          displayLogic: { all: [{ field: 'category', op: 'eq', value: 'amount' }] },
          dataLinkConfig: { sourceField: 'other', label: 'amount' },
          formula: { expression: "amount + LEN('amount')" },
        },
      }, {
        type: 'number', field: 'total', title: '合计', props: { formula: 'amount * 2' },
      }],
    }
    expect(findFieldReferences(current, [], 'eq')).toEqual([])
    const next = renameFieldReferences(current, [], 'amount', 'cost').formJson
    expect(next.rule[0].props?.formula).toEqual({ expression: "cost + LEN('amount')" })
    expect(next.rule[1].props?.formula).toBe('cost * 2')
    expect(findFieldReferences(next, [], 'amount')).toEqual([])
    const cleaned = removeFieldDesignerReferences(current, 'amount')
    expect(cleaned.rule[0].props?.displayLogic).toEqual(current.rule[0].props?.displayLogic)
    expect(cleaned.rule[0].props?.dataLinkConfig).toEqual(current.rule[0].props?.dataLinkConfig)
    expect(cleaned.rule[0].props?.formula).toBeUndefined()
  })

  it('说明字段摘要兼容 description 和 placeholder', () => {
    expect(getFieldSummary({
      type: 'desc',
      field: 'guide',
      props: { formFieldType: 'desc', description: '配置说明' },
    })).toBe('配置说明')
    expect(getFieldSummary({
      type: 'desc',
      field: 'guide',
      props: { formFieldType: 'desc', placeholder: '须知内容' },
    })).toBe('须知内容')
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

  it('保留 designer 扩展中的联动规则，不从旧设计补造配置', () => {
    const rules = [
      {
        id: 'special_note',
        name: '特殊类型补充说明',
        enabled: true,
        priority: 10,
        trigger: 'field_change',
        when: { field: 'kind', op: 'eq', value: 'special' },
        then: [{ target: 'note', action: 'required', value: true }],
      },
    ]
    const normalized = normalizeFormJson({
      rule: [],
      options: {},
      designer: { schemaVersion: 1, rules, formulas: [] },
    })
    expect(normalized.designer?.rules).toEqual(rules)
    expect(normalized.designer?.formulas).toEqual([])
    expect(normalizeFormJson({ rule: [], options: {} }).designer).toBeUndefined()
  })
})

describe('递归字段复制与子树收集', () => {
  it('为相同类型的后代字段分配不同编码并返回完整映射', () => {
    const source = {
      type: 'subform',
      field: 'items',
      title: '明细',
      props: { formFieldType: 'subform' },
      children: [
        { type: 'input', field: 'item_name', title: '名称', props: { formFieldType: 'input' } },
        { type: 'input', field: 'item_note', title: '备注', props: { formFieldType: 'input' } },
      ],
    }
    const duplicated = duplicateFormRuleTree(source, ['items', 'item_name', 'item_note'])
    expect(duplicated.fieldMap.get('items')).toBe('subform')
    const childKeys = duplicated.rule.children?.map((child) => child.field) || []
    expect(childKeys).toHaveLength(2)
    expect(new Set(childKeys).size).toBe(2)
    expect(duplicated.fieldMap.get('item_name')).toBe(childKeys[0])
    expect(duplicated.fieldMap.get('item_note')).toBe(childKeys[1])
  })

  it('收集父字段与全部后代，供布局同步删除', () => {
    const rules = [{
      type: 'subform',
      field: 'items',
      title: '明细',
      children: [
        { type: 'input', field: 'item_name', title: '名称' },
        {
          type: 'group',
          field: 'nested',
          title: '嵌套',
          children: [{ type: 'input', field: 'item_note', title: '备注' }],
        },
      ],
    }]
    expect(collectFieldSubtreeKeys(rules, 'items')).toEqual([
      'items', 'item_name', 'nested', 'item_note',
    ])
    expect(collectFieldSubtreeKeys(rules, 'none')).toEqual([])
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

describe('designer 规则与公式引用维护', () => {
  const form = (): ProcessFormJson => ({
    rule: [],
    options: {},
    designer: {
      schemaVersion: 1,
      rules: [{
        id: 'probe_rule',
        name: '探针规则',
        enabled: true,
        priority: 1,
        trigger: 'field_change',
        when: {
          all: [
            { field: 'a', op: 'gt', value: 0 },
            { field: 'b', op: 'eq', right_field: 'a' },
          ],
        },
        then: [
          { target: 'b', action: 'set', value: 1 },
          {
            target: 'b',
            action: 'fill_lookup',
            lookup_field: 'a',
            source_field: 'a',
          },
        ],
      }],
      formulas: [{
        id: 'probe_formula',
        name: '探针公式',
        target: 'a',
        expression: "a + LEN('a') + b",
        result_type: 'number',
      }],
    },
  })

  it('查找、改名并保留字符串常量和其他实体来源字段', () => {
    const current = form()
    const refs = findFieldReferences(current, [], 'a')
    expect(refs.map((item) => item.type)).toEqual(
      expect.arrayContaining(['designerRule', 'designerFormula']),
    )

    const renamed = renameFieldReferences(current, [], 'a', 'a2')
    const rule = renamed.formJson.designer?.rules?.[0]
    const formula = (renamed.formJson.designer?.formulas as Array<Record<string, unknown>>)?.[0]
    expect(rule?.when).toEqual({
      all: [
        { field: 'a2', op: 'gt', value: 0 },
        { field: 'b', op: 'eq', right_field: 'a2' },
      ],
    })
    expect(rule?.then).toEqual([
      { target: 'b', action: 'set', value: 1 },
      {
        target: 'b',
        action: 'fill_lookup',
        lookup_field: 'a2',
        source_field: 'a',
      },
    ])
    expect(formula).toMatchObject({
      target: 'a2',
      expression: "a2 + LEN('a') + b",
    })
  })

  it('删除字段时移除所有会形成悬空引用的规则和公式', () => {
    const cleaned = removeFieldDesignerReferences(form(), 'a')
    expect(cleaned.designer?.rules).toEqual([])
    expect(cleaned.designer?.formulas).toEqual([])
    expect(findFieldReferences(cleaned, [], 'a')).toEqual([])
  })

  it('删除字段时同时清理字段内嵌显示逻辑引用', () => {
    const current: ProcessFormJson = {
      options: {},
      rule: [{
        type: 'input',
        field: 'survivor',
        title: '保留字段',
        props: {
          formFieldType: 'input',
          displayLogic: { all: [{ field: 'child', op: 'not_empty' }] },
          formula: { expression: 'LEN(child)' },
          dataLinkConfig: { sourceField: 'child' },
          placeholder: '仍保留',
        },
      }],
    }
    const cleaned = removeFieldDesignerReferences(current, 'child')
    expect(cleaned.rule[0].props).toEqual({
      formFieldType: 'input',
      placeholder: '仍保留',
    })
    expect(findFieldReferences(cleaned, [], 'child')).toEqual([])
  })

  it('表单字段引用清单包含流程抄送条件字段', () => {
    const nodes: ProcessFlowNode[] = [{
      nodeId: 'cc',
      nodeType: 6,
      nodeName: '抄送',
      nodeDisplayName: '抄送',
      nodeFrom: '',
      nodeTo: [],
      nodeProperty: {
        copyerConditionConfig: {
          fields: ['a', 'b'],
          values: { a: 'x', b: 'y' },
        },
      },
    }]
    const refs = findFieldReferences(form(), nodes, 'a')
    expect(refs.some((item) =>
      item.label.includes('抄送节点「抄送」的字段条件'),
    )).toBe(true)
    const renamed = renameFieldReferences(form(), nodes, 'a', 'a2')
    expect(renamed.flowJson[0].nodeProperty?.copyerConditionConfig).toEqual({
      fields: ['a2', 'b'],
      values: { a2: 'x', b: 'y' },
    })
    expect(
      removeFieldReferences(renamed.flowJson, 'a2')[0]
        .nodeProperty?.copyerConditionConfig,
    ).toEqual({ fields: ['b'], values: { b: 'y' } })
  })

  it('清理只有 values 的历史抄送条件配置', () => {
    const nodes: ProcessFlowNode[] = [{
      nodeId: 'cc',
      nodeType: 6,
      nodeName: '抄送',
      nodeDisplayName: '抄送',
      nodeFrom: '',
      nodeTo: [],
      nodeProperty: {
        copyerConditionConfig: { values: { a: 'x', b: 'y' } },
      },
    }]
    expect(findFieldReferences(form(), nodes, 'a').some((item) =>
      item.label.includes('抄送节点「抄送」的字段条件'),
    )).toBe(true)
    const renamed = renameFieldReferences(form(), nodes, 'a', 'a2')
    expect(renamed.flowJson[0].nodeProperty?.copyerConditionConfig).toEqual({
      values: { a2: 'x', b: 'y' },
    })
    expect(
      removeFieldReferences(renamed.flowJson, 'a2')[0]
        .nodeProperty?.copyerConditionConfig,
    ).toEqual({ values: { b: 'y' } })
  })

  it('本地表单检查保留字段编码和精确结构路径', () => {
    const formJson: ProcessFormJson = {
      rule: [
        createFormRule('input', []),
        {
          ...createFormRule('input', ['a']),
          field: 'a',
          title: '重复字段',
        },
      ],
      options: {
        form: { labelWidth: 120, labelPosition: 'left' },
      },
    }
    const findings = inspectFormJson(formJson)
    expect(findings).toEqual(expect.arrayContaining([
      expect.objectContaining({
        field: 'a',
        path: 'form_json.rule[1]',
        message: expect.stringContaining('重复'),
      }),
    ]))
  })
})
