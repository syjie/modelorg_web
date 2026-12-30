import type { FormFragment, Fragment, TemplateKind } from '../../api/flowTemplates'
import type { ProcessFormJson, ProcessFormRule } from '../../types/process'
import { collectAllFieldKeys, isRecord, scanFormulaIdentifiers } from './formJson'
import { collectLayoutFields, createFormLayoutFromFields, parseFormLayout } from './formLayout'
import { layoutFlowNodes, recomputeNodeFrom, type FlowGraphNode } from './flowDesign'

export type Bindings = Record<string, string>
export const isFormKind = (kind: TemplateKind) => kind === 'fields' || kind === 'layout'
const unique = (prefix: string) => prefix + '_' + crypto.randomUUID().replace(/-/g, '').slice(0, 16)

export function captureFragment(kind: TemplateKind, selected: string[], form: ProcessFormJson, nodes: FlowGraphNode[]): Fragment {
  if (!selected.length) throw new Error('请选择要保存的设计项')
  if (!isFormKind(kind)) {
    const items = nodes.filter((node) => selected.includes(node.nodeId))
    if (kind === 'branch' && !items.some((node) => node.type === 'condition')) throw new Error('分支模板需要条件节点')
    checkEntry(items)
    return { items: structuredClone(items) }
  }
  const layout = parseFormLayout(form.designer?.layout, collectAllFieldKeys(form.rule)).layout
  const items = selected.map((key): FormFragment => {
    const root = kind === 'layout' ? layout?.nodes.find((node) => node.id === key) : undefined
    if (kind === 'layout' && !root) throw new Error('找不到布局片段')
    const names = root ? collectLayoutFields({ version: 1, nodes: [root] }) : [key]
    const fields = form.rule.filter((rule) => names.includes(String(rule.field)))
    if (names.length !== fields.length) throw new Error('片段引用了缺失字段')
    return { field: key, fields, layout: root, rules: [], formulas: [] }
  })
  const internal = new Set(collectAllFieldKeys(items.flatMap((item) => item.fields)))
  items[0].rules = (form.designer?.rules || []).filter((rule) =>
    [...rule.then, ...(rule.else || [])].some((action) => internal.has(action.target)))
  const formulas = form.designer?.formulas
  if (Array.isArray(formulas)) {
    items[0].formulas = formulas.filter((value) => isRecord(value) && internal.has(String(value.target)))
  }
  const result = structuredClone(items)
  const stripValues = (fields: ProcessFormRule[]) => fields.forEach((rule) => {
    delete rule.value
    if (rule.children) stripValues(rule.children)
  })
  result.forEach((item) => stripValues(item.fields))
  return { items: result }
}

function checkEntry(nodes: FlowGraphNode[]) {
  if (!nodes.length || nodes.some((node) => ['start', 'end'].includes(node.type))) throw new Error('请选择审批、抄送或条件节点')
  const targets = new Set(nodes.flatMap((node) => node.nodeTo))
  const entries = nodes.filter((node) => !targets.has(node.nodeId))
  if (entries.length !== 1) throw new Error('模板节点必须组成一个连通且只有一个入口的片段')
  const visited = new Set<string>()
  const walk = (node: FlowGraphNode) => {
    if (visited.has(node.nodeId)) return
    visited.add(node.nodeId)
    nodes.filter((next) => node.nodeTo.includes(next.nodeId)).forEach(walk)
  }
  walk(entries[0])
  if (visited.size !== nodes.length) throw new Error('模板中存在不连通的节点')
  return entries[0]
}

const fieldKeys = new Set(['field', 'fieldId', 'field_id', 'right_field', 'target', 'sourceField',
  'targetField', 'targetFieldId', 'sourceFieldId', 'formDeptFieldId', 'formMemberFieldIds', 'lookup_field', 'relation_field'])
const personKeys = new Set(['approver_ids_json', 'userId', 'user_id', 'uid'])
const deptKeys = new Set(['deptId', 'dept_id', 'approver_dept_ids'])

function prepare(fragment: Fragment, kind: TemplateKind, bindings: Bindings, exit = '') {
  const items = fragment.items
  const formItems = isFormKind(kind) ? items as FormFragment[] : []
  const flowItems = isFormKind(kind) ? [] : items as FlowGraphNode[]
  const internal = new Map(collectAllFieldKeys(formItems.flatMap((item) => item.fields)).map((key) => [key, unique('field')]))
  const nodeIds = new Map(flowItems.map((node) => [node.nodeId, unique('node')]))
  const identity = new Map<string, string>()
  const missing = new Set<string>()
  const bind = (type: string, original: string) => {
    const key = type + ':' + original
    if (!bindings[key]) missing.add(key)
    return bindings[key] || original
  }
  const field = (name: string) => internal.get(name) || bind('field', name)
  const rewrite = (value: unknown, key = '', parent: Record<string, unknown> = {}): unknown => {
    if (Array.isArray(value)) return value.map((item) => rewrite(item, key, parent))
    if (isRecord(value)) {
      const copy = Object.fromEntries(Object.entries(value).map(([name, raw]) => [name, rewrite(raw, name, value)]))
      if ('targetId' in value || 'deptId' in value) {
        delete copy.name
        delete copy.avatarUrl
      }
      return copy
    }
    if ((typeof value !== 'string' && typeof value !== 'number') || value === '') return value
    const raw = String(value)
    if (key === 'targetId' || personKeys.has(key) || deptKeys.has(key) || key === 'approver_role_ids') {
      const type = deptKeys.has(key) || (key === 'targetId' && Number(parent.type) === 4) ? 'dept' :
        key === 'approver_role_ids' || (key === 'targetId' && Number(parent.type) === 2) ? 'role' : 'user'
      return Number(bind(type, raw))
    }
    if (key === 'nodeFrom') return nodeIds.get(raw) || ''
    if (['nodeTo', 'nodeId', 'targetNodeId', 'defaultTransitionNodeId'].includes(key)) return nodeIds.get(raw) || exit
    if (key === 'controlId') return unique('control')
    if (key === 'groupId' || (key === 'id' && typeof value === 'string')) {
      if (!identity.has(raw)) identity.set(raw, unique('item'))
      return identity.get(raw)
    }
    if (key === 'expression' || key === 'formula') {
      let result = ''
      let cursor = 0
      scanFormulaIdentifiers(raw, (word, start, end, call) => {
        if (call || /^(true|false|null)$/i.test(word)) return
        result += raw.slice(cursor, start) + field(word)
        cursor = end
      })
      return result + raw.slice(cursor)
    }
    if (fieldKeys.has(key) || (key === 'key' && 'op' in parent)) return field(raw)
    return value
  }
  const forms = formItems.map(({ fields, layout, formulas, rules }) =>
    rewrite({ fields, layout, formulas, rules }) as Omit<FormFragment, 'field'>)
  const nodes = flowItems.map((node) => rewrite(node) as FlowGraphNode)
  return { forms, nodes, missing: [...missing] }
}

export const requiredBindings = (fragment: Fragment, kind: TemplateKind) => prepare(fragment, kind, {}).missing

export function insertFragment(fragment: Fragment, kind: TemplateKind, bindings: Bindings,
  form: ProcessFormJson, nodes: FlowGraphNode[], after: string) {
  const anchor = nodes.find((node) => node.nodeId === after)
  const exit = anchor?.nodeTo[0] || ''
  const prepared = prepare(fragment, kind, bindings, exit)
  if (prepared.missing.length) throw new Error('请先绑定外部引用：' + prepared.missing.join('、'))
  if (isFormKind(kind)) {
    const keys = collectAllFieldKeys(form.rule)
    const fields = prepared.forms.flatMap((item) => item.fields)
    const current = parseFormLayout(form.designer?.layout, keys).layout || createFormLayoutFromFields(keys)
    const inserted = prepared.forms.flatMap((item) => item.layout ? [item.layout] :
      createFormLayoutFromFields(collectAllFieldKeys(item.fields)).nodes.map((node) => ({ ...node, id: unique('layout') })))
    const formulas = Array.isArray(form.designer?.formulas) ? form.designer.formulas : []
    return { nodes, form: {
      ...form, rule: [...form.rule, ...fields],
      designer: {
        ...form.designer, layout: { ...current, nodes: [...current.nodes, ...inserted] },
        rules: [...(form.designer?.rules || []), ...prepared.forms.flatMap((item) => item.rules)],
        formulas: [...formulas, ...prepared.forms.flatMap((item) => item.formulas)],
      },
    } }
  }
  if (!anchor || anchor.type === 'condition' || anchor.nodeTo.length !== 1) throw new Error('请选择有一条出线的非条件节点')
  const entry = checkEntry(prepared.nodes)
  const inserted = prepared.nodes.map((node) => ({
    ...node, nodeFrom: node === entry ? after : node.nodeFrom,
    nodeTo: node.nodeTo.length ? node.nodeTo : [exit],
  }))
  const next = nodes.map((node) => {
    if (node === anchor) return { ...node, nodeTo: [entry.nodeId] }
    return node
  })
  return { form, nodes: layoutFlowNodes(recomputeNodeFrom([...next, ...inserted])) }
}
