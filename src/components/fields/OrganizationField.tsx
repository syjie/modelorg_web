import { TreeSelect } from 'antd'
import type { EntityFieldOption } from '../../api/entity'

interface OrganizationNode {
  value: string
  title: string
  label: string
  selectable: boolean
  disabled?: boolean
  children: OrganizationNode[]
}

/** Builds the authenticated candidate hierarchy with stable department IDs. */
export function organizationTree(options: EntityFieldOption[], member: boolean): OrganizationNode[] {
  const roots: OrganizationNode[] = []
  const nodes = new Map<string, OrganizationNode>()
  for (const option of options) {
    let children = roots
    for (const department of option.path || []) {
      const key = member ? 'dept:' + department.id : String(department.id)
      let node = nodes.get(key)
      if (!node) {
        node = { value: key, title: department.name, label: department.name, selectable: false, children: [] }
        nodes.set(key, node)
        children.push(node)
      }
      children = node.children
    }
    const existing = member ? undefined : nodes.get(option.value)
    if (existing) {
      existing.selectable = !option.disabled
      existing.label = option.label
      existing.disabled = option.disabled
    } else {
      children.push({ value: option.value, title: option.label, label: option.label, selectable: !option.disabled, disabled: option.disabled, children: [] })
    }
  }
  return roots
}

/** Managed personnel and department selector uses a searchable organization tree. */
export default function OrganizationField({ options, member, multiple, value, disabled, loading, placeholder, onChange }: {
  options: EntityFieldOption[]; member: boolean; multiple: boolean; value: unknown; disabled?: boolean; loading?: boolean; placeholder?: string; onChange?: (value: unknown) => void
}) {
  const selected = Array.isArray(value) ? value.map(String) : value == null || value === '' ? [] : [String(value)]
  const tree = organizationTree(options, member)
  for (const id of selected) if (!options.some(option => option.value === id)) {
    tree.push({ value: id, title: id + '（历史值）', label: id + '（历史值）', selectable: false, children: [] })
  }
  return <TreeSelect<string | string[]> treeData={tree} multiple={multiple} value={multiple ? selected : selected[0]}
    treeNodeLabelProp="label" treeNodeFilterProp="label" showSearch allowClear disabled={disabled} loading={loading}
    treeDefaultExpandAll style={{ width: '100%' }} placeholder={placeholder || '请选择'}
    onChange={next => onChange?.(multiple ? (Array.isArray(next) ? next.map(Number) : []) : next == null ? undefined : Number(next))} />
}
