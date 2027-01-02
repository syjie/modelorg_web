import type { EntityFieldDTO, EntityLayoutDTO, LayoutFieldDTO } from '../api/entity'
import type { DraftDesign } from '../api/entityDraft'
import { RECORD_SYSTEM_CODES, recordSystemField } from './recordSystemFields'
import { collectLayoutFields, collectNodeIds, findLayoutNode, findLayoutNodeByField, insertLayoutNode, parseFormLayout, type FormLayout, type FormLayoutNode } from './process/formLayout'

export type CanvasDropPosition = 'before' | 'after' | 'left' | 'right'

export interface CanvasPlacement {
  container?: string
  target?: string
  position: CanvasDropPosition
  mobile?: boolean
}

export const WIDTH_SPAN: Record<LayoutFieldDTO['width'], number> = {
  full: 24, half: 12, third: 8, quarter: 6, twoThirds: 16, threeQuarters: 18,
}

export function widthForSpan(span = 24): LayoutFieldDTO['width'] {
  return (Object.keys(WIDTH_SPAN) as LayoutFieldDTO['width'][]).reduce((closest, width) =>
    Math.abs(WIDTH_SPAN[width] - span) < Math.abs(WIDTH_SPAN[closest] - span) ? width : closest, 'full')
}

export function entityLayout(design: DraftDesign, type: EntityLayoutDTO['layout_type']): EntityLayoutDTO | undefined {
  return design.layouts.find(layout => layout.layout_type === type) as EntityLayoutDTO | undefined
}

export function canvasLayout(design: DraftDesign): FormLayout {
  const layout = entityLayout(design, 'new')
  const enabled = design.fields.filter(field => field.status === 1)
  const fields = enabled.map(field => field.field)
  const saved = parseFormLayout(layout?.schema_json?.form_layout, ['title', ...fields, ...RECORD_SYSTEM_CODES])
  if (saved.layout) return saved.layout
  const entries = layout?.schema_json?.fields
  const visible = entries === undefined
    ? [...(design.entity.title_field === 'title' && design.entity.status !== 0 ? ['title'] : []), ...fields]
    : entries.filter(entry => entry.visible !== false && (entry.field === 'title' || fields.includes(entry.field) || recordSystemField(entry.field))).map(entry => entry.field)
  return {
    version: 1,
    nodes: visible.map(code => ({
      id: 'field_' + (enabled.find(field => field.field === code)?.id ?? recordSystemField(code)?.id ?? 'title'),
      type: 'field',
      field: code,
      span: WIDTH_SPAN[entries?.find(entry => entry.field === code)?.width || 'full'],
    })),
    mobile: { columns: 1 },
  }
}

export function updateCanvasLayout(design: DraftDesign, tree: FormLayout): DraftDesign {
  const layout = entityLayout(design, 'new')
  const detail = entityLayout(design, 'detail')
  const placed = collectLayoutFields(tree)
  const entries = placed.map(field => ({
    ...layout?.schema_json?.fields?.find(item => item.field === field),
    field, visible: true, width: widthForSpan(findLayoutNodeByField(tree, field)?.span),
  }))
  const hidden = (layout?.schema_json?.fields || []).filter(item => !placed.includes(item.field) && (item.field === 'title' || recordSystemField(item.field) || design.fields.some(field => field.field === item.field && field.status === 1)))
    .map(item => ({ ...item, visible: false }))
  const schema = { ...layout?.schema_json, fields: [...entries, ...hidden], form_layout: tree }
  const next = { id: 0, entity_id: design.entity.id, layout_type: 'new', name: '默认新建布局', is_default: true, ...layout, schema_json: schema }
  let layouts = layout ? design.layouts.map(item => item.id === layout.id && item.layout_type === 'new' ? next : item) : [...design.layouts, next]
  if (!detail && placed.some(recordSystemField)) {
    layouts = [...layouts, { id: 0, entity_id: design.entity.id, layout_type: 'detail', name: '默认详情布局', is_default: true,
      schema_json: { fields: entries, form_layout: tree, inherit_form: true } }]
  } else if (detail && (detail.schema_json?.inherit_form === true || !Object.keys(detail.schema_json || {}).length)) {
    layouts = layouts.map(item => item.layout_type === 'detail' && item.id === detail.id
      ? { ...item, schema_json: { ...detail.schema_json, fields: entries, form_layout: tree, inherit_form: true } } : item)
  }
  return { ...design, layouts }
}

export function fieldNode(field: EntityFieldDTO): FormLayoutNode {
  return { id: 'field_' + field.id, type: 'field', field: field.field, span: 24 }
}

/** 对同级节点执行一次编辑，保持其他容器及稳定节点 ID。 */
export function editSiblings(tree: FormLayout, id: string, update: (nodes: FormLayoutNode[], index: number) => FormLayoutNode[]): FormLayout {
  const visit = (nodes: FormLayoutNode[]): FormLayoutNode[] => {
    const index = nodes.findIndex(node => node.id === id)
    if (index >= 0) return update(nodes, index)
    return nodes.map(node => {
      if (node.type === 'field') return node
      if (node.type === 'tabs' || node.type === 'steps') return {
        ...node, sections: node.sections.map(section => ({ ...section, children: visit(section.children) })),
      }
      if (node.type === 'table') return {
        ...node, columns: node.columns.map(column => ({ ...column, children: visit(column.children) })),
      }
      return { ...node, children: visit(node.children) }
    })
  }
  return { ...tree, nodes: visit(tree.nodes) }
}

/** 查找节点直接所在的分组或页签，表单外层返回 undefined。 */
export function canvasParentOf(tree: FormLayout, target: string): string | undefined {
  const visit = (nodes: FormLayoutNode[], parent?: string): { id?: string } | undefined => {
    for (const node of nodes) {
      if (node.id === target) return { id: parent }
      if (node.type === 'tabs' || node.type === 'steps') {
        for (const section of node.sections) {
          const found = visit(section.children, section.id)
          if (found) return found
        }
      } else if (node.type === 'table') {
        for (const column of node.columns) {
          const found = visit(column.children, column.id)
          if (found) return found
        }
      } else if (node.type !== 'field') {
        const found = visit(node.children, node.id)
        if (found) return found
      }
    }
  }
  return visit(tree.nodes)?.id
}

/** 依据实体布局的容器约束判断落点，并防止容器被移进自身。 */
export function canPlaceCanvasNode(tree: FormLayout, type: FormLayoutNode['type'], container?: string, sourceId?: string): boolean {
  if (!container) return true
  if (sourceId) {
    const source = findLayoutNode(tree, sourceId)
    if (source && collectNodeIds({ version: 1, nodes: [source] }).has(container)) return false
  }
  const parent = findLayoutNode(tree, container)
  if (parent) {
    if (parent.type === 'group') return type === 'field' && parent.description === undefined && !parent.reference
    if (parent.type === 'collapse' || parent.type === 'grid') return type === 'field'
    return false
  }
  return collectNodeIds(tree).has(container) && (type === 'field' || type === 'group' || type === 'collapse')
}

/** 计算画布中指定节点所在行的起止区间，结束位置不包含在内。 */
export function canvasRowBounds(nodes: FormLayoutNode[], index: number): { start: number; end: number } {
  const span = (node: FormLayoutNode) => node.type === 'field' ? node.span ?? 24 : 24
  let start = 0
  let used = 0
  for (let i = 0; i <= index; i++) {
    const width = span(nodes[i])
    if (used + width > 24) {
      start = i
      used = 0
    }
    used += width
  }
  let end = index + 1
  while (end < nodes.length && used + span(nodes[end]) <= 24) used += span(nodes[end++])
  return { start, end }
}

function equalSpans(nodes: FormLayoutNode[]): FormLayoutNode[] {
  if (!nodes.length) return []
  const base = Math.floor(24 / nodes.length)
  const remainder = 24 % nodes.length
  return nodes.map((node, index) => ({ ...node, span: base + Number(index < remainder) }))
}

function asCanvasRow(node: FormLayoutNode): FormLayoutNode {
  return node.type === 'field' ? { ...node, span: 24 } : node
}

/** 在目标行前后插入独立行，保持原行中的字段顺序及宽度。 */
export function placeCanvasRow(tree: FormLayout, target: string, source: FormLayoutNode, after: boolean): FormLayout {
  return editSiblings(tree, target, (nodes, index) => {
    const { start, end } = canvasRowBounds(nodes, index)
    const at = after ? end : start
    return [...nodes.slice(0, at), asCanvasRow(source), ...nodes.slice(at)]
  })
}

export function placeBeside(tree: FormLayout, target: string, source: FormLayoutNode, right: boolean): FormLayout {
  return editSiblings(tree, target, (nodes, index) => {
    const { start, end } = canvasRowBounds(nodes, index)
    const row = nodes.slice(start, end)
    if (source.type !== 'field' || row.length >= 4 || row.some(node => node.type !== 'field')) {
      const at = right ? end : start
      return [...nodes.slice(0, at), asCanvasRow(source), ...nodes.slice(at)]
    }
    row.splice(index - start + Number(right), 0, source)
    return [...nodes.slice(0, start), ...equalSpans(row), ...nodes.slice(end)]
  })
}

/** 将新节点插到指定行或容器，沿用同一套落点约束。 */
export function insertCanvasNode(tree: FormLayout, source: FormLayoutNode, placement: CanvasPlacement): FormLayout {
  const { target, position, mobile } = placement
  if (target && !findLayoutNode(tree, target)) return tree
  const container = target ? canvasParentOf(tree, target) : placement.container
  if (!canPlaceCanvasNode(tree, source.type, container, source.id) || findLayoutNode(tree, source.id)) return tree
  if (!target) return insertLayoutNode(tree, asCanvasRow(source), container)
  if (position === 'left' || position === 'right') return placeBeside(tree, target, source, position === 'right')
  if (mobile) return editSiblings(tree, target, (nodes, index) => {
    const at = index + Number(position === 'after')
    return [...nodes.slice(0, at), asCanvasRow(source), ...nodes.slice(at)]
  })
  return placeCanvasRow(tree, target, source, position === 'after')
}

/** 原子移动画布节点，携带整棵子树及字段配置，非法落点保留原布局。 */
export function moveCanvasNode(tree: FormLayout, sourceId: string, placement: CanvasPlacement): FormLayout {
  const source = findLayoutNode(tree, sourceId)
  if (!source || placement.target === sourceId) return tree
  const container = placement.target ? canvasParentOf(tree, placement.target) : placement.container
  if (!canPlaceCanvasNode(tree, source.type, container, sourceId)) return tree
  const detached = source.type === 'field' ? removeCanvasField(tree, source.field)
    : editSiblings(tree, sourceId, (nodes, index) => [...nodes.slice(0, index), ...nodes.slice(index + 1)])
  const next = insertCanvasNode(detached, source, { ...placement, container })
  return findLayoutNode(next, sourceId) ? next : tree
}

/** Preserve a row's geometry when a placed field is removed. */
export function removeCanvasField(tree: FormLayout, code: string): FormLayout {
  const node = findLayoutNodeByField(tree, code)
  if (!node) return tree
  return editSiblings(tree, node.id, (nodes, index) => {
    const { start, end } = canvasRowBounds(nodes, index)
    const row = nodes.slice(start, end).filter(item => item.id !== node.id)
    return [...nodes.slice(0, start), ...equalSpans(row), ...nodes.slice(end)]
  })
}

export function equalizeCanvasRow(tree: FormLayout, id: string): FormLayout {
  return editSiblings(tree, id, (nodes, index) => {
    const { start, end } = canvasRowBounds(nodes, index)
    return [...nodes.slice(0, start), ...equalSpans(nodes.slice(start, end)), ...nodes.slice(end)]
  })
}
