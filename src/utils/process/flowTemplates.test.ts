import { describe, expect, it } from 'vitest'
import type { ProcessFormJson } from '../../types/process'
import { createDefaultFlowNodes, getFlowEdges } from './flowDesign'
import { captureFragment, insertFragment, requiredBindings } from './flowTemplates'
import { collectLayoutFields, parseFormLayout } from './formLayout'

const source: ProcessFormJson = {
  options: {},
  rule: [
    { field: 'price', type: 'number', value: 123 },
    { field: 'total', type: 'number' },
  ],
  designer: {
    formulas: [{ target: 'total', expression: 'price * rate' }],
    layout: { version: 1, nodes: [{ type: 'group', title: '费用', id: 'group', children: [
      { type: 'field', field: 'price', id: 'a' }, { type: 'field', field: 'total', id: 'b' },
    ] }] },
  },
}

describe('流程片段模板', () => {
  it.each(['fields', 'layout'] as const)('重复插入 %s 时分配新标识并重写公式', (kind) => {
    const fragment = captureFragment(kind, kind === 'layout' ? ['group'] : ['price', 'total'], source, [])
    expect(JSON.stringify(fragment)).not.toContain('123')
    expect(requiredBindings(fragment, kind)).toEqual(['field:rate'])
    expect(() => insertFragment(fragment, kind, {}, source, [], '')).toThrow('请先绑定')
    const insert = (form: ProcessFormJson) => insertFragment(fragment, kind, { 'field:rate': 'price' }, form, [], '').form
    const first = insert(source)
    const second = insert(first)
    const keys = second.rule.map((rule) => String(rule.field))
    expect(new Set(keys).size).toBe(6)
    expect(first.rule).toHaveLength(4)
    expect(second.designer?.formulas).toContainEqual({ target: keys[5], expression: keys[4] + ' * price' })
    const parsed = parseFormLayout(second.designer?.layout, keys)
    expect(parsed.issues).toEqual([])
    expect(collectLayoutFields(parsed.layout)).toEqual(keys)
    expect(source.rule[0].value).toBe(123)
  })

  it('模板重复插入时控件标识与字段编码均不冲突，并改写字符串公式', () => {
    const templateSource: ProcessFormJson = {
      options: {},
      rule: [
        { field: 'price', type: 'number', controlId: 'price-control',
          props: { formula: "LEN('price') + price" } },
      ],
      designer: {
        formulas: [{ target: 'price', expression: 'price * 2' }],
      },
    }
    const fragment = captureFragment('fields', ['price'], templateSource, [])
    const first = insertFragment(fragment, 'fields', {}, templateSource, [], '').form
    const second = insertFragment(fragment, 'fields', {}, first, [], '').form
    const ids = second.rule.map((rule) => String(rule.controlId))
    expect(new Set(ids).size).toBe(3)
    expect(ids.filter((id) => id === 'price-control')).toHaveLength(1)
    const copied = second.rule[1]
    expect(copied.props?.formula).toBe(`LEN('price') + ${String(copied.field)}`)
    const formulas = second.designer?.formulas as Array<Record<string, unknown>>
    expect(formulas?.[1]).toEqual({
      target: copied.field,
      expression: `${String(copied.field)} * 2`,
    })
    expect(templateSource.rule[0].controlId).toBe('price-control')
  })

  it('重绑人员部门角色与字段权限，插入节点不改变原节点', () => {
    const nodes = createDefaultFlowNodes()
    nodes[1].nodeProperty.assigneeList = [{ type: 1, targetId: 5, name: '旧人员' }]
    nodes[1].nodeProperty.customDepts = [{ deptId: 4 }]
    nodes[1].nodeProperty.approver_role_ids = [9]
    nodes[1].nodeProperty.fieldPrems = [{ fieldId: 'price', perm: 'E' }]
    const fragment = captureFragment('nodes', ['approval'], source, nodes)
    expect(requiredBindings(fragment, 'nodes').sort()).toEqual(['dept:4', 'field:price', 'role:9', 'user:5'])
    const result = insertFragment(fragment, 'nodes', {
      'dept:4': '14', 'field:price': 'total', 'role:9': '19', 'user:5': '15',
    }, source, nodes, 'start')
    const inserted = result.nodes.find((node) => node.nodeId.startsWith('node_'))!
    expect(inserted.nodeTo).toEqual(['approval'])
    expect(inserted.nodeProperty.assigneeList?.[0].targetId).toBe(15)
    expect(inserted.nodeProperty.customDepts?.[0].deptId).toBe(14)
    expect(inserted.nodeProperty.approver_role_ids).toEqual([19])
    expect(inserted.nodeProperty.fieldPrems?.[0].fieldId).toBe('total')
    expect(nodes[0].nodeTo).toEqual(['approval'])
  })

  it('分支内部连线重映射并将外部出口接回原后继', () => {
    const nodes = createDefaultFlowNodes()
    const fragment = captureFragment('branch', ['gate', 'approval'], source, [
      { ...nodes[1], nodeId: 'gate', type: 'condition', nodeType: 3, nodeTo: ['approval', 'end'],
        nodeProperty: { defaultTransitionNodeId: 'end', groupConditions: [
          { groupId: 'original', weight: 1, condRelation: true, conditionList: [], targetNodeId: 'approval' },
        ] } },
      nodes[1],
    ])
    const result = insertFragment(fragment, 'branch', {}, source, nodes, 'approval')
    const gate = result.nodes.find((node) => node.type === 'condition')!
    expect(gate.nodeProperty.defaultTransitionNodeId).toBe('end')
    expect(gate.nodeProperty.groupConditions?.[0].groupId).not.toBe('original')
    expect(gate.nodeProperty.groupConditions?.[0].targetNodeId).toBe(gate.nodeTo[0])
    expect(gate.nodeTo[0]).not.toBe('approval')
    const exits = getFlowEdges(result.nodes).filter((edge) => edge.target === 'end')
    expect(exits.map((edge) => edge.source).sort()).toEqual([gate.nodeId, gate.nodeTo[0]].sort())
  })
})
