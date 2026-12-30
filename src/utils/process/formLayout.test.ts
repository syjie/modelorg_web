import { describe, expect, it } from 'vitest'

import {
  collectLayoutFields,
  createFormLayoutFromFields,
  createLayoutContainerNode,
  dissolveLayoutNode,
  duplicateLayoutField,
  duplicateLayoutFields,
  findLayoutNode,
  findLayoutNodeByField,
  getFormLayoutDeviceSettings,
  insertLayoutNode,
  moveLayoutNodeBefore,
  moveLayoutNodeToContainer,
  parseFormLayout,
  renameLayoutField,
  updateLayoutNode,
  updateLayoutNodeSpan,
  updateFormLayoutSettings,
  type FormLayout,
} from './formLayout'

const layoutWithTabs = (): FormLayout => ({
  version: 1,
  nodes: [{
    id: 'tabs',
    type: 'tabs',
    sections: [
      { id: 'tab_1', title: '基本信息', children: [
        { id: 'grid', type: 'grid', children: [
          { id: 'field_amount', type: 'field', field: 'amount', span: 12 },
        ] },
      ] },
      { id: 'tab_2', title: '补充信息', children: [
        { id: 'field_note', type: 'field', field: 'note' },
      ] },
    ],
  }],
})

describe('form container layout', () => {
  it('validates recursive layout references and rejects duplicate or missing fields', () => {
    const valid = parseFormLayout(layoutWithTabs(), ['amount', 'note'])
    expect(valid.issues).toEqual([])
    expect(valid.layout).not.toBeNull()
    expect(collectLayoutFields(valid.layout)).toEqual(['amount', 'note'])

    const duplicate = parseFormLayout({
      version: 1,
      nodes: [
        { id: 'one', type: 'field', field: 'amount' },
        { id: 'two', type: 'field', field: 'amount' },
      ],
    }, ['amount'])
    expect(duplicate.layout).toBeNull()
    expect(duplicate.issues.join(' ')).toContain('重复绑定')

    const missing = parseFormLayout({
      version: 1,
      nodes: [{ id: 'one', type: 'field', field: 'unknown' }],
    }, ['amount'])
    expect(missing.layout).toBeNull()
    expect(missing.issues.join(' ')).toContain('不存在的字段')
  })

  it('uses strict primitive types for version, span, column width, and collapse state', () => {
    const invalidLayouts: unknown[] = [
      { version: '1', nodes: [] },
      { version: 1, nodes: [{ id: 'field', type: 'field', field: 'amount', span: '12' }] },
      { version: 1, nodes: [{ id: 'field', type: 'field', field: 'amount', span: true }] },
      {
        version: 1,
        nodes: [{
          id: 'collapse',
          type: 'collapse',
          title: '分组',
          children: [],
        }],
      },
      {
        version: 1,
        nodes: [{
          id: 'collapse',
          type: 'collapse',
          title: '分组',
          defaultOpen: 'true',
          children: [],
        }],
      },
      {
        version: 1,
        nodes: [{
          id: 'table',
          type: 'table',
          columns: [{ id: 'column', title: '列', children: [] }],
        }],
      },
    ]
    invalidLayouts.forEach((raw) => {
      const result = parseFormLayout(raw, ['amount'])
      expect(result.layout).toBeNull()
      expect(result.issues.length).toBeGreaterThan(0)
    })
  })

  it('collects recursive fields once without changing flat field definitions', () => {
    const flat = createFormLayoutFromFields(['amount', 'note', 'amount'])
    expect(flat.nodes.map((node) => node.type === 'field' && node.field)).toEqual([
      'amount', 'note',
    ])
    const tabs = createLayoutContainerNode('tabs', flat)
    expect(tabs.type).toBe('tabs')
    if (tabs.type === 'tabs') {
      expect(new Set(tabs.sections.map((section) => section.id)).size).toBe(2)
    }
    const nested = insertLayoutNode(flat, tabs)
    expect(collectLayoutFields(nested)).toEqual(['amount', 'note'])
    expect(flat.nodes).toHaveLength(2)
  })

  it('moves nodes into sections and before siblings while preventing container cycles', () => {
    const initial = layoutWithTabs()
    const moved = moveLayoutNodeToContainer(initial, 'field_amount', 'tab_2')
    if (moved.nodes[0].type !== 'tabs') throw new Error('tabs missing')
    expect(moved.nodes[0].sections[0].children).toHaveLength(1)
    expect(moved.nodes[0].sections[0].children[0].type).toBe('grid')
    expect(moved.nodes[0].sections[1].children.map((node) =>
      node.type === 'field' ? node.field : '')).toEqual(['note', 'amount'])

    const reordered = moveLayoutNodeBefore(moved, 'field_note', 'tabs')
    expect(reordered.nodes[0].type).toBe('field')
    if (reordered.nodes[1].type !== 'tabs') throw new Error('tabs missing')
    expect(reordered.nodes[1].sections[1].children.map((node) =>
      node.type === 'field' ? node.field : '')).toEqual(['amount'])

    const cycle = moveLayoutNodeToContainer(initial, 'tabs', 'grid')
    expect(cycle).toBe(initial)

    expect(moveLayoutNodeToContainer(initial, 'tabs', 'tab_1')).toBe(initial)
    expect(moveLayoutNodeToContainer(initial, 'tabs', 'tab_2')).toBe(initial)
    expect(moveLayoutNodeToContainer(initial, 'field_amount', 'unknown')).toBe(initial)
  })

  it('supports grid resizing, field remapping, duplication, and dissolving containers', () => {
    const initial = layoutWithTabs()
    const resized = updateLayoutNodeSpan(initial, 'field_amount', 18)
    if (resized.nodes[0].type !== 'tabs') throw new Error('tabs missing')
    const grid = resized.nodes[0].sections[0].children[0]
    expect(grid.type === 'grid' && grid.children[0].span).toBe(18)

    const renamed = renameLayoutField(initial, 'amount', 'total')
    expect(collectLayoutFields(renamed)).toEqual(['total', 'note'])
    const duplicated = duplicateLayoutField(renamed, 'total', 'field_total_copy', 'total_copy')
    expect(collectLayoutFields(duplicated)).toEqual(['total', 'total_copy', 'note'])

    let sequence = 1
    const duplicatedTree = duplicateLayoutFields(
      initial,
      new Map([['amount', 'amount_copy'], ['note', 'note_copy']]),
      () => `copy_${sequence++}`,
    )
    expect(collectLayoutFields(duplicatedTree)).toEqual([
      'amount', 'amount_copy', 'note', 'note_copy',
    ])
    expect(new Set(collectLayoutFields(duplicatedTree)).size).toBe(4)

    const dissolved = dissolveLayoutNode(initial, 'tabs')
    expect(collectLayoutFields(dissolved)).toEqual(['amount', 'note'])
    expect(JSON.stringify(dissolved)).not.toContain('"type":"tabs"')
  })

  it('updates and finds nested container nodes', () => {
    const initial = layoutWithTabs()
    const updated = updateLayoutNode(initial, 'tabs', (node) =>
      node.type === 'tabs' ? { ...node, span: 18 } : node,
    )
    const tabs = findLayoutNode(updated, 'tabs')
    expect(tabs?.span).toBe(18)
    expect(findLayoutNode(updated, 'missing')).toBeNull()
  })

  it('validates device settings and mobile span overrides', () => {
    const parsed = parseFormLayout({
      version: 1,
      desktop: { gap: 20, labelPosition: 'top', labelWidth: 140 },
      mobile: { columns: 2, gap: 8, labelPosition: 'right', labelWidth: 100 },
      nodes: [{
        id: 'grid',
        type: 'grid',
        children: [
          { id: 'amount', type: 'field', field: 'amount', mobileSpan: 1 },
          { id: 'note', type: 'field', field: 'note', mobileSpan: 2 },
        ],
      }],
    }, ['amount', 'note'])
    expect(parsed.issues).toEqual([])
    expect(getFormLayoutDeviceSettings(parsed.layout, 'desktop')).toEqual({
      columns: 24,
      gap: 20,
      labelPosition: 'top',
      labelWidth: 140,
    })
    expect(getFormLayoutDeviceSettings(parsed.layout, 'mobile')).toEqual({
      columns: 2,
      gap: 8,
      labelPosition: 'right',
      labelWidth: 100,
    })
    const field = parsed.layout && findLayoutNodeByField(parsed.layout, 'amount')
    expect(field?.mobileSpan).toBe(1)

    const invalid = parseFormLayout({
      version: 1,
      mobile: { columns: 2 },
      nodes: [{ id: 'amount', type: 'field', field: 'amount', mobileSpan: 3 }],
    }, ['amount'])
    expect(invalid.layout).toBeNull()
    expect(invalid.issues.join(' ')).toContain('手机宽度')
  })

  it('rejects every malformed container, identifier, and multi-device branch', () => {
    const duplicateNodeId = {
      version: 1,
      nodes: [
        { id: 'same', type: 'field', field: 'amount' },
        { id: 'same', type: 'field', field: 'note' },
      ],
    }
    const duplicateSectionId = {
      version: 1,
      nodes: [{
        id: 'tabs',
        type: 'tabs',
        sections: [
          { id: 'tabs', title: '第一页', children: [] },
          { id: 'second', title: '第二页', children: [] },
        ],
      }],
    }
    const duplicateColumnId = {
      version: 1,
      nodes: [{
        id: 'table',
        type: 'table',
        columns: [
          { id: 'table', title: '第一列', width: 120, children: [] },
          { id: 'second', title: '第二列', width: 120, children: [] },
        ],
      }],
    }
    const cases: Array<{ name: string; raw: unknown; fields?: string[] }> = [
      { name: '重复节点标识', raw: duplicateNodeId, fields: ['amount', 'note'] },
      { name: '重复分区标识', raw: duplicateSectionId },
      { name: '重复表格列标识', raw: duplicateColumnId },
      {
        name: '未知节点类型',
        raw: { version: 1, nodes: [{ id: 'unknown', type: 'unknown' }] },
      },
      {
        name: '空标签页分区',
        raw: { version: 1, nodes: [{ id: 'tabs', type: 'tabs', sections: [] }] },
      },
      {
        name: '空分步骤分区',
        raw: { version: 1, nodes: [{ id: 'steps', type: 'steps', sections: [] }] },
      },
      {
        name: '空表格列',
        raw: { version: 1, nodes: [{ id: 'table', type: 'table', columns: [] }] },
      },
      {
        name: '手机列数过小',
        raw: { version: 1, mobile: { columns: 0 }, nodes: [] },
      },
      {
        name: '手机列数过大',
        raw: { version: 1, mobile: { columns: 5 }, nodes: [] },
      },
      {
        name: '桌面间距越界',
        raw: { version: 1, desktop: { gap: 49 }, nodes: [] },
      },
      {
        name: '手机间距越界',
        raw: { version: 1, mobile: { gap: -1 }, nodes: [] },
      },
      {
        name: '桌面标题宽度越界',
        raw: { version: 1, desktop: { labelWidth: 59 }, nodes: [] },
      },
      {
        name: '手机标题宽度越界',
        raw: { version: 1, mobile: { labelWidth: 241 }, nodes: [] },
      },
      {
        name: '桌面标题位置非法',
        raw: { version: 1, desktop: { labelPosition: 'bottom' }, nodes: [] },
      },
      {
        name: '手机标题位置非法',
        raw: { version: 1, mobile: { labelPosition: 'center' }, nodes: [] },
      },
      {
        name: '桌面设置不是对象',
        raw: { version: 1, desktop: [], nodes: [] },
      },
      {
        name: '手机设置不是对象',
        raw: { version: 1, mobile: 'wide', nodes: [] },
      },
    ]
    cases.forEach(({ name, raw, fields = ['amount'] }) => {
      const result = parseFormLayout(raw, fields)
      expect(result.layout, name).toBeNull()
      expect(result.issues.length, name).toBeGreaterThan(0)
    })
  })

  it('rejects layouts beyond the depth and node-count limits', () => {
    let deep: unknown = { id: 'field_deep', type: 'field', field: 'amount' }
    for (let index = 32; index >= 1; index -= 1) {
      deep = { id: `grid_${index}`, type: 'grid', children: [deep] }
    }
    const tooDeep = parseFormLayout({ version: 1, nodes: [deep] }, ['amount'])
    expect(tooDeep.layout).toBeNull()
    expect(tooDeep.issues.join(' ')).toContain('32 层')

    const fields = Array.from({ length: 2001 }, (_, index) => `field_${index}`)
    const tooMany = parseFormLayout({
      version: 1,
      nodes: fields.map((field, index) => ({
        id: `node_${index}`,
        type: 'field',
        field,
      })),
    }, fields)
    expect(tooMany.layout).toBeNull()
    expect(tooMany.issues.join(' ')).toContain('2000')
  })

  it('defaults mobile to one column and clamps overrides when columns shrink', () => {
    const layout: FormLayout = {
      version: 1,
      mobile: { columns: 3 },
      nodes: [{ id: 'amount', type: 'field', field: 'amount', mobileSpan: 3 }],
    }
    expect(getFormLayoutDeviceSettings(layout, 'mobile').columns).toBe(3)
    expect(getFormLayoutDeviceSettings(null, 'mobile').columns).toBe(1)
    const updated = updateFormLayoutSettings(layout, { mobile: { columns: 2 } })
    expect(updated.mobile?.columns).toBe(2)
    expect(updated.nodes[0].mobileSpan).toBe(2)
  })
})
