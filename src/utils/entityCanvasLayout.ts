import type { EntityFieldDTO, EntityLayoutDTO, LayoutFieldDTO } from '../api/entity'
import type { DraftDesign } from '../api/entityDraft'
import { collectLayoutFields, findLayoutNodeByField, parseFormLayout, type FormLayout, type FormLayoutNode } from './process/formLayout'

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
  const saved = parseFormLayout(layout?.schema_json?.form_layout, ['title', ...fields])
  if (saved.layout) return saved.layout
  const entries = layout?.schema_json?.fields
  const visible = entries === undefined
    ? [...(design.entity.title_field === 'title' && design.entity.status !== 0 ? ['title'] : []), ...fields]
    : entries.filter(entry => entry.visible !== false && (entry.field === 'title' || fields.includes(entry.field))).map(entry => entry.field)
  return {
    version: 1,
    nodes: visible.map(code => ({
      id: 'field_' + (enabled.find(field => field.field === code)?.id ?? 'title'),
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
  const hidden = (layout?.schema_json?.fields || []).filter(item => !placed.includes(item.field) && (item.field === 'title' || design.fields.some(field => field.field === item.field && field.status === 1)))
    .map(item => ({ ...item, visible: false }))
  const schema = { ...layout?.schema_json, fields: [...entries, ...hidden], form_layout: tree }
  const next = { id: 0, entity_id: design.entity.id, layout_type: 'new', name: '默认新建布局', is_default: true, ...layout, schema_json: schema }
  let layouts = layout ? design.layouts.map(item => item.id === layout.id && item.layout_type === 'new' ? next : item) : [...design.layouts, next]
  if (detail && (detail.schema_json?.inherit_form === true || !Object.keys(detail.schema_json || {}).length)) {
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

export function placeBeside(tree: FormLayout, target: string, source: FormLayoutNode, right: boolean): FormLayout {
  return editSiblings(tree, target, (nodes, index) => {
    if (source.type !== 'field' || nodes[index].type !== 'field') return [...nodes.slice(0, index + 1), source, ...nodes.slice(index + 1)]
    // Find the row occupied by the target, using the same 24-column packing as the runtime.
    let rowStart = 0
    let used = 0
    for (let i = 0; i <= index; i++) {
      const span = nodes[i].span ?? 24
      if (used + span > 24 || used === 24) { rowStart = i; used = 0 }
      used += span
    }
    let rowEnd = index + 1
    while (rowEnd < nodes.length && used + (nodes[rowEnd].span ?? 24) <= 24) {
      used += nodes[rowEnd].span ?? 24
      rowEnd++
    }
    const row = nodes.slice(rowStart, rowEnd)
    if (row.length >= 4 || row.some(node => node.type !== 'field')) {
      return [...nodes.slice(0, rowEnd), { ...source, span: 24 }, ...nodes.slice(rowEnd)]
    }
    row.splice(index - rowStart + Number(right), 0, source)
    return [...nodes.slice(0, rowStart), ...row.map(node => ({ ...node, span: 24 / row.length })), ...nodes.slice(rowEnd)]
  })
}

/** Preserve a row's geometry when a placed field is removed. */
export function removeCanvasField(tree: FormLayout, code: string): FormLayout {
  const node = findLayoutNodeByField(tree, code)
  if (!node) return tree
  return editSiblings(tree, node.id, (nodes, index) => {
    let start = 0, used = 0
    for (let i = 0; i <= index; i++) {
      const span = nodes[i].span ?? 24
      if (used === 24 || used + span > 24) { start = i; used = 0 }
      used += span
    }
    let end = index + 1
    while (end < nodes.length && used + (nodes[end].span ?? 24) <= 24) used += nodes[end++].span ?? 24
    const row = nodes.slice(start, end).filter(item => item.id !== node.id)
    return [...nodes.slice(0, start), ...row.map(item => ({ ...item, span: row.length ? 24 / row.length : 24 })), ...nodes.slice(end)]
  })
}

export function equalizeCanvasRow(tree: FormLayout, id: string): FormLayout {
  return editSiblings(tree, id, (nodes, index) => {
    let start = 0, used = 0
    for (let i = 0; i <= index; i++) {
      const span = nodes[i].span ?? 24
      if (used === 24 || used + span > 24) { start = i; used = 0 }
      used += span
    }
    let end = index + 1
    while (end < nodes.length && used + (nodes[end].span ?? 24) <= 24) used += nodes[end++].span ?? 24
    return [...nodes.slice(0, start), ...nodes.slice(start, end).map(item => ({ ...item, span: 24 / (end - start) })), ...nodes.slice(end)]
  })
}
