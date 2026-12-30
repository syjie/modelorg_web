import type { EntityFieldDTO } from '../../api/entity'
import type {
  FlowApproverType,
  FlowCondition,
  FlowConditionOp,
  FlowNodeDTO,
  FlowNodeSettings,
  FlowNodeType,
} from '../../api/workflow'
import type { DeptOption, UserOption } from '../../api/system'

export interface EditorNode extends Omit<FlowNodeDTO, 'id' | 'flow_id'> {
  clientId: string
}

export interface NodeTypeMeta {
  text: string
  hint: string
  icon:
    | 'play_arrow'
    | 'task_alt'
    | 'assignment'
    | 'edit'
    | 'mail'
    | 'account_tree'
    | 'link'
    | 'history'
    | 'check_circle'
  defaultName: string
}

export const NODE_TYPE_META: Record<FlowNodeType, NodeTypeMeta> = {
  start: { text: '开始', hint: '流程起点', icon: 'play_arrow', defaultName: '发起' },
  approval: { text: '审批', hint: '审批人处理', icon: 'task_alt', defaultName: '审批' },
  handle: { text: '办理', hint: '办理人补充并完成', icon: 'assignment', defaultName: '办理' },
  cc: { text: '抄送', hint: '抄送通知', icon: 'mail', defaultName: '抄送' },
  condition: { text: '条件', hint: '按字段分流', icon: 'account_tree', defaultName: '条件分支' },
  update_data: { text: '数据更新', hint: '更新目标记录字段', icon: 'edit', defaultName: '数据更新' },
  parallel_fork: { text: '并行分叉', hint: '创建多个并行分支', icon: 'account_tree', defaultName: '并行分叉' },
  parallel_join: { text: '并行汇合', hint: '全部分支完成后继续', icon: 'link', defaultName: '并行汇合' },
  delay: { text: '延时', hint: '等待指定时刻或时长', icon: 'history', defaultName: '延时等待' },
  subflow: { text: '子流程', hint: '同步运行固定发布版本', icon: 'account_tree', defaultName: '子流程' },
  external_request: { text: '外部请求', hint: '调用已批准连接并映射响应', icon: 'link', defaultName: '外部请求' },
  end: { text: '结束', hint: '流程终点', icon: 'check_circle', defaultName: '结束' },
}

export const CONDITION_OP_OPTIONS: Array<{ value: FlowConditionOp; label: string }> = [
  { value: 'eq', label: '等于 (eq)' },
  { value: 'ne', label: '不等于 (ne)' },
  { value: 'gt', label: '大于 (gt)' },
  { value: 'gte', label: '大于等于 (gte)' },
  { value: 'lt', label: '小于 (lt)' },
  { value: 'lte', label: '小于等于 (lte)' },
  { value: 'in', label: '包含于 (in)' },
  { value: 'contains', label: '包含文本 (contains)' },
]

let clientSeq = 0

function nextClientId(): string {
  clientSeq += 1
  return `flow-node-${Date.now()}-${clientSeq}`
}

// fromFlowNode 将接口节点转换为带本地 key 的编辑器节点，避免排序时 React key 抖动。
export function fromFlowNode(node: FlowNodeDTO): EditorNode {
  return {
    clientId: node.id ? `node-${node.id}` : nextClientId(),
    node_key: node.node_key,
    name: node.name,
    type: node.type,
    sort: node.sort,
    approver_type: node.approver_type,
    approver_ids_json: node.approver_ids_json ? [...node.approver_ids_json] : undefined,
    condition_json: node.condition_json ? { ...node.condition_json } : undefined,
    settings_json: node.settings_json ? { ...node.settings_json } : undefined,
  }
}

// toSaveNodes 去掉本地字段并重新编号 sort，生成全量替换请求体。
export function toSaveNodes(nodes: EditorNode[]): FlowNodeDTO[] {
  return nodes.map((node, index) => {
    const result: FlowNodeDTO = {
      node_key: node.node_key,
      name: node.name,
      type: node.type,
      sort: index,
    }
    if (node.approver_type) {
      result.approver_type = node.approver_type
    }
    if (node.approver_ids_json && node.approver_ids_json.length > 0) {
      result.approver_ids_json = node.approver_ids_json
    }
    if (node.condition_json) {
      result.condition_json = node.condition_json
    }
    if (node.settings_json) {
      const settings: FlowNodeSettings = {}
      if (node.settings_json.timeout_hours != null) {
        settings.timeout_hours = node.settings_json.timeout_hours
      }
      if (node.settings_json.allow_reject != null) {
        settings.allow_reject = node.settings_json.allow_reject
      }
      if (node.settings_json.next_node_key) {
        settings.next_node_key = node.settings_json.next_node_key
      }
      if (node.settings_json.else_node_key) {
        settings.else_node_key = node.settings_json.else_node_key
      }
      if (Object.keys(settings).length > 0) {
        result.settings_json = settings
      }
    }
    return result
  })
}

function uniqueNodeKey(existing: FlowNodeDTO[], type: FlowNodeType): string {
  const used = new Set(existing.map((node) => node.node_key))
  if (!used.has(type)) {
    return type
  }
  let index = 1
  while (used.has(`${type}_${index}`)) {
    index += 1
  }
  return `${type}_${index}`
}

// createDefaultNode 根据节点类型生成默认配置（审批默认指定用户，条件默认取首个启用字段）。
export function createDefaultNode(
  type: FlowNodeType,
  existing: FlowNodeDTO[],
  fields: EntityFieldDTO[] = [],
): EditorNode {
  const node: EditorNode = {
    clientId: nextClientId(),
    node_key: uniqueNodeKey(existing, type),
    name: NODE_TYPE_META[type].defaultName,
    type,
    sort: existing.length,
  }
  if (type === 'approval') {
    node.approver_type = 'user'
    node.approver_ids_json = []
    node.settings_json = { allow_reject: true }
  } else if (type === 'cc') {
    node.approver_type = 'user'
    node.approver_ids_json = []
  } else if (type === 'condition') {
    node.condition_json = { field: fields[0]?.field || '', op: 'eq', value: '' }
    node.settings_json = { next_node_key: '', else_node_key: '' }
  }
  return node
}

// validateNodesForSave 保存前校验节点标识、名称与唯一性。
export function validateNodesForSave(nodes: EditorNode[]): string | null {
  if (nodes.length === 0) {
    return '至少保留一个流程节点'
  }
  const keys = new Set<string>()
  for (const node of nodes) {
    if (!node.node_key.trim()) {
      return '节点标识不能为空'
    }
    if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(node.node_key.trim())) {
      return `节点标识「${node.node_key}」不合法：字母开头，仅允许字母/数字/下划线`
    }
    if (!node.name.trim()) {
      return `节点「${node.node_key}」名称不能为空`
    }
    if (keys.has(node.node_key.trim())) {
      return `节点标识「${node.node_key}」重复`
    }
    keys.add(node.node_key.trim())
  }
  return null
}

// validateNodesForPublish 发布前按契约校验必需节点、审批人及条件配置。
export function validateNodesForPublish(nodes: EditorNode[]): string | null {
  const baseError = validateNodesForSave(nodes)
  if (baseError) {
    return baseError
  }
  const types = new Set(nodes.map((node) => node.type))
  if (!types.has('start')) {
    return '发布流程前必须包含开始节点'
  }
  if (!types.has('approval')) {
    return '发布流程前至少需要一个审批节点'
  }
  if (!types.has('end')) {
    return '发布流程前必须包含结束节点'
  }
  for (const node of nodes) {
    if (node.type === 'approval' && node.approver_type === 'user') {
      if (!node.approver_ids_json || node.approver_ids_json.length === 0) {
        return `审批节点「${node.name}」未配置审批人`
      }
    }
    if (node.type === 'condition') {
      if (!node.condition_json?.field) {
        return `条件节点「${node.name}」未配置判断字段`
      }
    }
  }
  return null
}

// formatConditionValue 将条件值转成输入框文本。
export function formatConditionValue(value: unknown): string {
  if (Array.isArray(value)) {
    return value.map((item) => String(item)).join(',')
  }
  if (value != null && typeof value === 'object') {
    return JSON.stringify(value)
  }
  return value == null ? '' : String(value)
}

function coerceScalar(value: unknown, fieldType?: string): unknown {
  if (fieldType === 'number') {
    const numeric = Number(value)
    return Number.isNaN(numeric) ? value : numeric
  }
  if (fieldType === 'switch') {
    if (typeof value === 'boolean') {
      return value
    }
    if (value === 'true' || value === '1' || value === '是') {
      return true
    }
    if (value === 'false' || value === '0' || value === '否') {
      return false
    }
  }
  return value
}

// normalizeConditionValue 保存时按操作符和字段类型还原条件值类型。
export function normalizeConditionValue(
  value: unknown,
  op: FlowConditionOp,
  fieldType?: string,
): unknown {
  if (op === 'in') {
    if (Array.isArray(value)) {
      return value.map((item) => coerceScalar(item, fieldType))
    }
    const text = String(value ?? '').trim()
    if (!text) {
      return []
    }
    try {
      const parsed: unknown = JSON.parse(text)
      if (Array.isArray(parsed)) {
        return parsed.map((item) => coerceScalar(item, fieldType))
      }
    } catch {
      // 非 JSON 时按逗号分隔处理。
    }
    return text
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
      .map((item) => coerceScalar(item, fieldType))
  }
  return coerceScalar(value, fieldType)
}

// normalizeNodeForSave 将条件节点的文本值按字段类型转换后写入节点。
export function normalizeNodeForSave(node: EditorNode, fields: EntityFieldDTO[]): EditorNode {
  if (node.type !== 'condition' || !node.condition_json) {
    return node
  }
  const field = fields.find((item) => item.field === node.condition_json?.field)
  return {
    ...node,
    condition_json: {
      field: node.condition_json.field,
      op: node.condition_json.op,
      value: normalizeConditionValue(node.condition_json.value, node.condition_json.op, field?.type),
    },
  }
}

// approverSummary 生成节点列表中审批人/抄送人的中文摘要。
export function approverSummary(
  node: FlowNodeDTO,
  users: UserOption[],
  depts: DeptOption[],
): string {
  if (!node.approver_type) {
    return '未配置处理人'
  }
  const ids = node.approver_ids_json || []
  switch (node.approver_type) {
    case 'user':
      if (ids.length === 0) {
        return '指定用户（未选择）'
      }
      return `指定用户：${ids
        .map((id) => {
          const user = users.find((item) => item.id === id)
          return user ? user.nickname || user.username : `#${id}`
        })
        .join('、')}`
    case 'role':
      return ids.length > 0 ? `指定角色：${ids.map((id) => `#${id}`).join('、')}` : '指定角色（未填写）'
    case 'dept_leader': {
      const dept = depts.find((item) => item.id === ids[0])
      return dept ? `部门负责人：${dept.name}` : ids[0] ? `部门负责人：#${ids[0]}` : '指定部门负责人（未选择）'
    }
    case 'initiator_dept_leader':
      return '发起人部门负责人'
    default:
      return '未配置处理人'
  }
}

// conditionSummary 生成条件节点的中文摘要。
export function conditionSummary(node: FlowNodeDTO, fields: EntityFieldDTO[]): string {
  const condition: FlowCondition | undefined = node.condition_json
  if (!condition) {
    return '未配置条件'
  }
  const field = fields.find((item) => item.field === condition.field)
  const op = CONDITION_OP_OPTIONS.find((item) => item.value === condition.op)?.label || condition.op
  return `${field?.label || condition.field || '字段'} ${op} ${formatConditionValue(condition.value) || '（空）'}`
}

export const APPROVER_TYPES: FlowApproverType[] = [
  'user',
  'role',
  'dept_leader',
  'initiator_dept_leader',
]
