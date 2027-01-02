import type { IconName } from '../../components/icons'
import type {
  FillAssignee,
  FillConfig,
  FlowConditionGroup,
  FlowConditionItem,
  FlowConditionOperator,
  FlowDelayConfig,
  FlowDeptRef,
  FlowExternalRequestConfig,
  FlowExternalResponseMapping,
  FlowLineShape,
  FlowFieldPermission,
  FlowFieldPermissionValue,
  FlowNodeProperty,
  FlowSubflowConfig,
  FlowSubflowOutputMapping,
  FlowUpdateConfig,
  FlowUpdateMapping,
  FlowUpdateMissingStrategy,
  ProcessFlowNode,
  ProcessFormJson,
  ProcessNodeTypeNumeric,
} from '../../types/process'
import { PROCESS_NODE_TYPE } from '../../types/process'
import {
  FORM_FIELD_META,
  getFormFieldDescriptors,
  getRuleField,
  getRuleOptions,
  getRuleTitle,
  isRecord,
  parseMaybeJson,
  removeCopyerConditionFieldReference,
  renameCopyerConditionFieldReference,
  resolveRuleFieldType,
} from './formJson'

export type FlowNodeKey =
  | 'start'
  | 'condition'
  | 'approval'
  | 'handle'
  | 'cc'
  | 'update_data'
  | 'parallel_fork'
  | 'parallel_join'
  | 'delay'
  | 'subflow'
  | 'external_request'
  | 'end'

/** 画布内部使用的流程节点（nodeType 为后端契约数值，type 为界面派生类型） */
export type FlowGraphNode = {
  nodeId: string
  nodeType: ProcessNodeTypeNumeric
  type: FlowNodeKey
  nodeName: string
  nodeDisplayName: string
  nodeFrom: string
  nodeTo: string[]
  nodeX?: number
  nodeY?: number
  nodeProperty: FlowNodeProperty
  extra: Record<string, unknown>
}

/** 复制单个节点时保留业务设置，移除所有跨节点连接和画布连线路径。 */
export function duplicateFlowNode(source: FlowGraphNode, nodes: FlowGraphNode[]): FlowGraphNode {
  const copy = structuredClone(source)
  copy.nodeId = createUniqueNodeId(source.type, [...nodes, source])
  copy.nodeName = source.nodeName + ' 副本'
  copy.nodeDisplayName = copy.nodeName
  copy.nodeFrom = ''
  copy.nodeTo = []
  copy.nodeX = (source.nodeX ?? 0) + 48
  copy.nodeY = (source.nodeY ?? 0) + 48
  const prop = copy.nodeProperty
  for (const key of ['edgeRoutes', 'node_key', 'id', 'settings_json', 'condition_json']) delete copy.extra[key]
  for (const key of ['joinNodeId', 'forkNodeId', 'join_node_id', 'fork_node_id',
    'defaultTransitionNodeId', 'default_transition_node_id', 'conditionNodes',
    'next_node_key', 'else_node_key', 'subflow_config', 'external_request_config']) delete prop[key]
  if (prop.groupConditions) {
    prop.groupConditions.forEach((group, index) => {
      group.groupId = `${copy.nodeId}_group_${index + 1}`
      group.targetNodeId = ''
      delete group.target_node_id
      delete group.nextNodeId
      group.conditionList.forEach((row, i) => { row.id = `${group.groupId}_${i + 1}` })
    })
  }
  if (prop.subflowConfig) {
    prop.subflowConfig.rejectNextNodeId = ''
    prop.subflowConfig.closeNextNodeId = ''
    prop.subflowConfig.timeoutNextNodeId = ''
  }
  if (prop.externalRequestConfig) prop.externalRequestConfig.failureNextNodeId = ''
  return copy
}

export type FlowLayoutDirection = 'horizontal' | 'vertical'

export type FlowNodeSize = {
  width: number
  height: number
}

/** 返回节点在画布上的基础尺寸（发起/结束为圆形，条件为菱形，其余为圆角矩形） */
export const getFlowNodeSize = (type: FlowNodeKey): FlowNodeSize => {
  if (type === 'start' || type === 'end') return { width: 84, height: 84 }
  if (type === 'condition') return { width: 112, height: 84 }
  if (type === 'parallel_fork' || type === 'parallel_join') return { width: 128, height: 84 }
  return { width: 168, height: 64 }
}

/** 画布连线路径上的可拖拽节点（画布坐标系） */
export type FlowEdgePoint = {
  x: number
  y: number
}

/** 连线路径配置：bend 为用户拖拽后的折点 */
export type FlowEdgeRoute = {
  bend?: FlowEdgePoint
}

export type FlowNodeTypeMeta = {
  label: string
  description: string
  icon: IconName
  color: string
  background: string
  defaultName: string
}

export const FLOW_NODE_TYPE_META: Record<FlowNodeKey, FlowNodeTypeMeta> = {
  start: {
    label: '发起',
    description: '流程起点，由提单人填写表单',
    icon: 'play_arrow',
    color: '#ff684a',
    background: '#fff5f0',
    defaultName: '发起人',
  },
  approval: {
    label: '审批',
    description: '由指定人员、角色或部门负责人审批',
    icon: 'task_alt',
    color: '#2f6fed',
    background: '#f2f6ff',
    defaultName: '审批人',
  },
  handle: {
    label: '办理',
    description: '由指定人员补充字段或完成办理事项，完成后继续流转',
    icon: 'assignment',
    color: '#d46b08',
    background: '#fff7e6',
    defaultName: '办理人',
  },
  cc: {
    label: '抄送',
    description: '流程经过时通知指定人员或部门',
    icon: 'mail',
    color: '#0f8a7a',
    background: '#effaf7',
    defaultName: '抄送人',
  },
  condition: {
    label: '条件',
    description: '根据表单字段按条件分支流转',
    icon: 'account_tree',
    color: '#8b5cf6',
    background: '#f7f3ff',
    defaultName: '条件分支',
  },
  update_data: {
    label: '数据更新',
    description: '授权更新单个目标记录的指定字段',
    icon: 'edit',
    color: '#2563eb',
    background: '#eff6ff',
    defaultName: '数据更新',
  },
  parallel_fork: {
    label: '并行分叉',
    description: '一次创建多个独立分支，进入成对汇合节点前可并行办理',
    icon: 'account_tree',
    color: '#7c3aed',
    background: '#f5f0ff',
    defaultName: '并行分叉',
  },
  parallel_join: {
    label: '并行汇合',
    description: '全部分支到达后统一继续后续流程',
    icon: 'link',
    color: '#7c3aed',
    background: '#f5f0ff',
    defaultName: '并行汇合',
  },
  delay: {
    label: '延时',
    description: '等待指定时长或到达指定时刻后继续',
    icon: 'edit',
    color: '#b45309',
    background: '#fff7ed',
    defaultName: '延时等待',
  },
  subflow: {
    label: '子流程',
    description: '同步发起固定发布版本的子流程并映射输出',
    icon: 'account_tree',
    color: '#0f766e',
    background: '#ecfdf5',
    defaultName: '子流程',
  },
  external_request: {
    label: '外部请求',
    description: '调用管理员批准的连接操作，模拟使用样例响应',
    icon: 'link',
    color: '#9a3412',
    background: '#fff7ed',
    defaultName: '外部请求',
  },
  end: {
    label: '结束',
    description: '流程终点，所有审批完成后结束',
    icon: 'check_circle',
    color: '#0f7b3c',
    background: '#f0fbf4',
    defaultName: '结束',
  },
}

export const FLOW_NODE_PALETTE: Array<{ type: FlowNodeKey; label: string; icon: IconName; hint: string }> = [
  { type: 'approval', label: '审批人', icon: 'task_alt', hint: '添加审批节点' },
  { type: 'handle', label: '办理', icon: 'assignment', hint: '添加办理节点' },
  { type: 'update_data', label: '数据更新', icon: 'edit', hint: '添加数据更新节点' },
  { type: 'parallel_fork', label: '并行分叉', icon: 'account_tree', hint: '添加并行分叉节点' },
  { type: 'parallel_join', label: '并行汇合', icon: 'link', hint: '添加并行汇合节点' },
  { type: 'delay', label: '延时', icon: 'edit', hint: '添加延时等待节点' },
  { type: 'subflow', label: '子流程', icon: 'account_tree', hint: '添加子流程节点' },
  { type: 'external_request', label: '外部请求', icon: 'link', hint: '添加外部请求节点' },
  { type: 'condition', label: '条件分支', icon: 'account_tree', hint: '添加条件分支' },
  { type: 'start', label: '发起人', icon: 'play_arrow', hint: '流程起点（唯一）' },
  { type: 'end', label: '结束', icon: 'check_circle', hint: '流程终点（唯一）' },
]

export const FLOW_LINE_SHAPE_OPTIONS: Array<{ value: FlowLineShape; label: string }> = [
  { value: 'curve', label: '曲线' },
  { value: 'straight', label: '直线' },
]

/** 归一化连线形状，缺省使用参考项目的折线/直线样式 */
export const normalizeFlowLineShape = (value: unknown): FlowLineShape =>
  value === 'curve' ? 'curve' : 'straight'

const normalizeFlowEdgePoint = (value: unknown): FlowEdgePoint | null => {
  const parsed = parseMaybeJson(value)
  if (!isRecord(parsed)) return null
  const x = getFiniteNumber(parsed.x)
  const y = getFiniteNumber(parsed.y)
  if (x === undefined || y === undefined) return null
  return { x: Math.round(x), y: Math.round(y) }
}

/** 归一化节点上保存的连线路径配置，非法项会被忽略 */
export const normalizeFlowEdgeRoutes = (value: unknown): Record<string, FlowEdgeRoute> => {
  const parsed = parseMaybeJson(value)
  if (!isRecord(parsed)) return {}
  const routes: Record<string, FlowEdgeRoute> = {}
  Object.entries(parsed).forEach(([edgeId, raw]) => {
    if (!edgeId || !isRecord(raw)) return
    const bend = normalizeFlowEdgePoint(raw.bend)
    if (bend) routes[edgeId] = { bend }
  })
  return routes
}

export const HANDLER_TYPE_OPTIONS: Array<{ value: 1 | 2 | 3 | 4 | 6; label: string; hint: string }> = [
  { value: 4, label: '指定人员 / 角色', hint: '指定一个或多个成员、角色处理' },
  { value: 2, label: '部门负责人', hint: '发起人部门、指定部门或表单部门字段负责人' },
  { value: 1, label: '提单人', hint: '由流程发起人本人处理' },
  { value: 3, label: '自由选择', hint: '运行时由指定节点选择处理人' },
  { value: 6, label: '表单人员控件', hint: '从表单中的人员字段取值' },
]

/** 条件运算符选项 */
export const CONDITION_OPERATOR_OPTIONS: Array<{
  value: FlowConditionOperator
  label: string
}> = [
  { value: 'eq', label: '等于' },
  { value: 'neq', label: '不等于' },
  { value: 'gt', label: '大于' },
  { value: 'gte', label: '大于等于' },
  { value: 'lt', label: '小于' },
  { value: 'lte', label: '小于等于' },
  { value: 'contains', label: '包含' },
  { value: 'not_contains', label: '不包含' },
  { value: 'in', label: '属于' },
  { value: 'empty', label: '为空' },
  { value: 'not_empty', label: '不为空' },
]

export const SYSTEM_CONDITION_FIELDS: Array<{
  field: string
  label: string
  type: 'member' | 'department' | 'input'
}> = [
  { field: 'submitter', label: '提交人', type: 'member' },
  { field: 'submitter_dept', label: '提交人部门', type: 'department' },
  { field: 'submitter_post', label: '提交人岗位', type: 'input' },
]

const OPERATOR_ALIASES: Record<string, FlowConditionOperator> = {
  '=': 'eq',
  '==': 'eq',
  eq: 'eq',
  等于: 'eq',
  '!=': 'neq',
  '<>': 'neq',
  neq: 'neq',
  ne: 'neq',
  不等于: 'neq',
  '>': 'gt',
  gt: 'gt',
  大于: 'gt',
  '>=': 'gte',
  gte: 'gte',
  大于等于: 'gte',
  '<': 'lt',
  lt: 'lt',
  小于: 'lt',
  '<=': 'lte',
  lte: 'lte',
  小于等于: 'lte',
  contains: 'contains',
  包含: 'contains',
  not_contains: 'not_contains',
  不包含: 'not_contains',
  in: 'in',
  属于: 'in',
  empty: 'empty',
  为空: 'empty',
  not_empty: 'not_empty',
  不为空: 'not_empty',
}

const NODE_TYPE_NUMERIC_MAP: Record<string, FlowNodeKey> = {
  '1': 'start',
  '2': 'condition',
  '3': 'condition',
  '4': 'approval',
  '5': 'approval',
  '6': 'cc',
  '7': 'approval',
  '8': 'handle',
  '9': 'update_data',
  '10': 'parallel_fork',
  '11': 'parallel_join',
  '12': 'delay',
  '13': 'subflow',
  '14': 'external_request',
  '99': 'end',
  start: 'start',
  approval: 'approval',
  approve: 'approval',
  cc: 'cc',
  copy: 'cc',
  condition: 'condition',
  gateway: 'condition',
  handle: 'handle',
  update: 'update_data',
  update_data: 'update_data',
  parallel_fork: 'parallel_fork',
  parallel_join: 'parallel_join',
  delay: 'delay',
  timer: 'delay',
  subflow: 'subflow',
  sub_flow: 'subflow',
  external_request: 'external_request',
  external: 'external_request',
  externalRequest: 'external_request',
  fork: 'parallel_fork',
  join: 'parallel_join',
  end: 'end',
}

export const nodeTypeToNumeric = (type: FlowNodeKey): ProcessNodeTypeNumeric => PROCESS_NODE_TYPE[type]

export const numericToNodeType = (value: unknown): FlowNodeKey | null =>
  NODE_TYPE_NUMERIC_MAP[String(value ?? '').trim().toLowerCase()] ?? null

export const getNodeType = (node: ProcessFlowNode): FlowNodeKey => {
  const fromType = numericToNodeType(node.nodeType)
  if (fromType) return fromType
  const prop = getObject(node.nodeProperty)
  if (Array.isArray(prop.groupConditions) || Array.isArray(prop.conditionNodes)) return 'condition'
  return 'approval'
}

const getObject = (value: unknown): Record<string, unknown> => (isRecord(value) ? value : {})

const getString = (value: unknown, fallback = ''): string => {
  if (value === null || value === undefined) return fallback
  return String(value)
}

const getFiniteNumber = (value: unknown): number | undefined => {
  if (value === null || value === undefined || value === '') return undefined
  const numeric = Number(value)
  return Number.isFinite(numeric) ? numeric : undefined
}

const getStringArray = (value: unknown): string[] => {
  const parsed = parseMaybeJson(value)
  if (!Array.isArray(parsed)) return []
  return [...new Set(parsed.map((item) => getString(item).trim()).filter(Boolean))]
}

const normalizeBoolean = (value: unknown, fallback: boolean): boolean => {
  if (value === undefined || value === null || value === '') return fallback
  if (typeof value === 'boolean') return value
  if (value === 1 || value === '1' || value === 'true') return true
  if (value === 0 || value === '0' || value === 'false') return false
  return Boolean(value)
}

export const normalizeAssignees = (value: unknown): FillAssignee[] => {
  const parsed = parseMaybeJson(value)
  if (!Array.isArray(parsed)) return []
  const seen = new Set<string>()
  const result: FillAssignee[] = []
  parsed.forEach((item) => {
    if (!isRecord(item)) return
    const type = Number(item.type ?? 1)
    const targetId = item.targetId ?? item.target_id ?? item.id ?? item.value
    if (![1, 2, 4].includes(type) || targetId === undefined || targetId === null || targetId === '') return
    const key = `${type}-${String(targetId)}`
    if (seen.has(key)) return
    seen.add(key)
    result.push({
      type: type as FillAssignee['type'],
      targetId: typeof targetId === 'number' ? targetId : String(targetId),
      name: getString(item.name ?? item.label ?? item.userName ?? ''),
    })
  })
  return result
}

export const normalizeDeptRefs = (value: unknown): FlowDeptRef[] => {
  const parsed = parseMaybeJson(value)
  if (!Array.isArray(parsed)) return []
  const seen = new Set<number>()
  const result: FlowDeptRef[] = []
  parsed.forEach((item) => {
    let deptId = 0
    let name = ''
    if (isRecord(item)) {
      deptId = Number(item.deptId ?? item.dept_id ?? item.targetId ?? item.id ?? 0)
      name = getString(item.name ?? item.label ?? '')
    } else {
      deptId = Number(item)
    }
    if (!Number.isInteger(deptId) || deptId <= 0 || seen.has(deptId)) return
    seen.add(deptId)
    result.push({ deptId, ...(name ? { name } : {}) })
  })
  return result
}

export const isValidPermission = (value: unknown): value is FlowFieldPermissionValue =>
  value === 'E' || value === 'R' || value === 'H'

const FIELD_PERMISSION_NODE_TYPES = new Set<FlowNodeKey>([
  'start',
  'approval',
  'handle',
  'cc',
])

/** 判断节点是否提供独立的表单字段权限设置。 */
export const nodeSupportsFieldPermissions = (type: FlowNodeKey): boolean =>
  FIELD_PERMISSION_NODE_TYPES.has(type)

/** 归一化字段权限项，兼容 boolean 旧字段并统一输出 E/R/H */
export const normalizeFieldPermissions = (
  value: unknown,
  defaultPerm: FlowFieldPermissionValue,
): FlowFieldPermission[] => {
  const parsed = parseMaybeJson(value)
  if (!Array.isArray(parsed)) return []
  const seen = new Set<string>()
  const result: FlowFieldPermission[] = []
  parsed.forEach((item) => {
    if (!isRecord(item)) return
    const fieldId = getString(item.fieldId ?? item.field_id ?? item.field ?? item.key).trim()
    if (!fieldId || seen.has(fieldId)) return
    seen.add(fieldId)
    let perm: FlowFieldPermissionValue
    const rawPerm = getString(item.perm).toUpperCase()
    if (isValidPermission(rawPerm)) {
      perm = rawPerm
    } else if (item.hidden === true || item.visible === false) {
      perm = 'H'
    } else if (item.editable === true) {
      perm = 'E'
    } else {
      perm = defaultPerm
    }
    result.push({
      fieldId,
      ...(item.fieldName || item.field_name
        ? { fieldName: getString(item.fieldName ?? item.field_name) }
        : {}),
      perm,
      ...(item.allowCreate !== undefined || item.allow_create !== undefined
        ? { allowCreate: Boolean(item.allowCreate ?? item.allow_create) }
        : {}),
    })
  })
  return result
}

/** 按表单字段重建一份权限列表，并同步父子字段的可见与可编辑聚合状态。 */
export const reconcileFieldPermissions = (
  descriptors: ReturnType<typeof getFormFieldDescriptors>,
  value: unknown,
  defaultPerm: FlowFieldPermissionValue,
): FlowFieldPermission[] => {
  const existing = normalizeFieldPermissions(value, defaultPerm)
  const existingMap = new Map(existing.map((item) => [item.fieldId, item]))
  const permissions: FlowFieldPermission[] = descriptors.map((descriptor) => {
    const previous = existingMap.get(descriptor.field)
    return {
      fieldId: descriptor.field,
      fieldName: descriptor.label,
      perm: previous?.perm && isValidPermission(previous.perm) ? previous.perm : defaultPerm,
      ...(descriptor.type === 'lookup'
        ? { allowCreate: Boolean(previous?.allowCreate) }
        : previous?.allowCreate !== undefined
          ? { allowCreate: Boolean(previous.allowCreate) }
          : {}),
    }
  })

  const permissionMap = new Map(permissions.map((item) => [item.fieldId, item]))
  const parentMap = new Map(
    descriptors.map((descriptor) => [descriptor.field, descriptor.parentField]),
  )
  const childrenMap = new Map<string, string[]>()
  descriptors.forEach((descriptor) => {
    if (!descriptor.parentField) return
    const children = childrenMap.get(descriptor.parentField) || []
    children.push(descriptor.field)
    childrenMap.set(descriptor.parentField, children)
  })
  const depthOf = (fieldId: string): number => {
    let depth = 0
    let parentField = parentMap.get(fieldId)
    const visited = new Set<string>([fieldId])
    while (parentField && !visited.has(parentField)) {
      visited.add(parentField)
      depth += 1
      parentField = parentMap.get(parentField)
    }
    return depth
  }

  ;[...childrenMap.keys()]
    .sort((left, right) => depthOf(right) - depthOf(left))
    .forEach((parentField) => {
      const parent = permissionMap.get(parentField)
      const children = (childrenMap.get(parentField) || [])
        .map((fieldId) => permissionMap.get(fieldId))
        .filter((item): item is FlowFieldPermission => Boolean(item))
      if (!parent || children.length === 0) return
      if (children.every((item) => item.perm === 'H')) {
        parent.perm = 'H'
      } else if (children.some((item) => item.perm === 'E')) {
        parent.perm = 'E'
      } else {
        parent.perm = 'R'
      }
    })

  return permissions
}

/**
 * 按当前表单字段整理已显式配置的节点权限。
 * 缺失或空数组表示沿用旧口径，查看和原样保存时不得补写默认值。
 */
export const reconcileNodeFieldPermissions = (
  nodes: FlowGraphNode[],
  formJson: ProcessFormJson,
): FlowGraphNode[] => {
  const descriptors = getFormFieldDescriptors(formJson)
  return nodes.map((node) => {
    const rawPermissions = node.nodeProperty.fieldPrems
    if (!Array.isArray(rawPermissions) || rawPermissions.length === 0) {
      return node
    }
    const defaultPerm: FlowFieldPermissionValue = node.type === 'start' ? 'E' : 'R'
    const descriptorMap = new Map(descriptors.map((item) => [item.field, item]))
    const explicit = normalizeFieldPermissions(rawPermissions, defaultPerm)
      .filter((item) => descriptorMap.has(item.fieldId))
    return {
      ...node,
      nodeProperty: {
        ...node.nodeProperty,
        fieldPrems: explicit,
      },
    }
  })
}

const normalizeConditionOperator = (raw: unknown): FlowConditionOperator => {
  const text = getString(raw).trim()
  return OPERATOR_ALIASES[text] ?? OPERATOR_ALIASES[text.toLowerCase()] ?? 'eq'
}

const normalizeConditionValue = (
  op: FlowConditionOperator,
  rawValue: unknown,
  rawCondition: Record<string, unknown>,
): unknown => {
  if (op === 'empty' || op === 'not_empty') return undefined
  let value = rawValue
  if (value === undefined && rawCondition.zdy1 !== undefined) {
    value = rawCondition.zdy1
  }
  if ((value === undefined || value === '') && Array.isArray(rawCondition.selectedItems)) {
    value = rawCondition.selectedItems
      .map((item) => (isRecord(item) ? item.targetId ?? item.id ?? item.value : item))
      .filter((item) => item !== undefined && item !== null && item !== '')
  }
  if (op === 'in' && !Array.isArray(value)) {
    if (typeof value === 'string' && value.includes(',')) {
      return value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
    }
    return value === undefined || value === null || value === '' ? [] : [value]
  }
  if (Array.isArray(value)) {
    return value.map((item) => (isRecord(item) ? item.targetId ?? item.id ?? item.value : item))
  }
  return value
}

const normalizeConditionList = (value: unknown, defaults: { fieldType?: string } = {}): FlowConditionItem[] => {
  const parsed = parseMaybeJson(value)
  if (!Array.isArray(parsed)) return []
  const result: FlowConditionItem[] = []
  parsed.forEach((raw, index) => {
    if (!isRecord(raw)) return
    const field = getString(raw.field ?? raw.key ?? raw.columnDbName ?? raw.column_db_name).trim()
    const op = normalizeConditionOperator(raw.op ?? raw.optType ?? raw.operator)
    const normalizedValue = normalizeConditionValue(op, raw.value, raw)
    result.push({
      id: getString(raw.id, `condition_${index + 1}_${Date.now().toString(36)}`),
      field,
      ...(raw.label ? { label: getString(raw.label) } : {}),
      ...(raw.type || defaults.fieldType
        ? { type: getString(raw.type ?? defaults.fieldType) }
        : {}),
      op,
      ...(op === 'empty' || op === 'not_empty' ? {} : { value: normalizedValue }),
    })
  })
  return result
}

export const normalizeConditionGroups = (
  value: unknown,
  fallbackTargets: { first?: string; second?: string } = {},
): FlowConditionGroup[] => {
  const parsed = parseMaybeJson(value)
  if (!Array.isArray(parsed)) return []
  const result: FlowConditionGroup[] = []
  parsed.forEach((raw, index) => {
    if (!isRecord(raw)) return
    const conditionSource = raw.conditionList ?? raw.conditions
    const weightRaw = Number(raw.weight ?? 1)
    const weight = Number.isFinite(weightRaw) && weightRaw >= 0 ? Math.round(weightRaw) : 1
    const targetNodeId = getString(raw.targetNodeId ?? raw.target_node_id ?? raw.nextNodeId).trim()
    let conditionList = normalizeConditionList(conditionSource)
    if (!conditionList.length && Array.isArray(raw.conditionList)) {
      conditionList = normalizeConditionList(raw.conditionList)
    }
    result.push({
      groupId: getString(raw.groupId ?? raw.id, `group_${index + 1}_${Date.now().toString(36)}`),
      groupName: getString(raw.groupName ?? raw.name, `条件组${index + 1}`),
      weight,
      condRelation: normalizeBoolean(raw.condRelation ?? raw.cond_relation, true),
      conditionList,
      targetNodeId:
        targetNodeId || (index === 0 ? getString(fallbackTargets.first) : index === 1 ? getString(fallbackTargets.second) : ''),
      ...(raw.lineShape !== undefined
        ? { lineShape: normalizeFlowLineShape(raw.lineShape) }
        : {}),
    })
  })
  return result
}

const CORE_NODE_KEYS = new Set([
  'nodeId',
  'nodeType',
  'nodeName',
  'nodeDisplayName',
  'nodeFrom',
  'nodeTo',
  'nodeX',
  'nodeY',
  'nodeProperty',
])

const DEFAULT_HANDLER_PROPERTY: FlowNodeProperty = {
  handlerType: 4,
  assigneeList: [],
  enableCountersign: false,
  allowReject: true,
  fieldPrems: [],
}

const normalizeApprovalProperty = (
  rawProp: Record<string, unknown>,
  rawNode: Record<string, unknown>,
): FlowNodeProperty => {
  const prop: FlowNodeProperty = { ...rawProp }
  const legacyApproverType = getString(rawProp.approver_type ?? rawNode.approver_type).trim()
  const rawHandlerType = Number(rawProp.handlerType ?? 0)
  let handlerType: 1 | 2 | 3 | 4 | 6 | undefined
  if ([1, 2, 3, 4, 6].includes(rawHandlerType)) {
    handlerType = rawHandlerType as 1 | 2 | 3 | 4 | 6
  }
  let assigneeList = normalizeAssignees(
    rawProp.assigneeList ?? rawProp.handlerTagRoleList ?? rawProp.copyerAssigneeList,
  )
  const legacyIds = [
    ...getStringArray(rawProp.approver_ids_json),
    ...(Array.isArray(rawProp.approver_ids_json)
      ? rawProp.approver_ids_json.map((item) => getString(item))
      : []),
  ]
    .map((item) => Number(item))
    .filter((item) => Number.isInteger(item) && item > 0)
  const uniqueLegacyIds = [...new Set(legacyIds)]

  if (handlerType === undefined) {
    if (rawProp.groupConditions) {
      handlerType = 4
    } else if (legacyApproverType === 'user') {
      handlerType = 4
      if (!assigneeList.length) {
        assigneeList = uniqueLegacyIds.map((id) => ({ type: 1, targetId: id, name: `用户 #${id}` }))
      }
    } else if (legacyApproverType === 'role') {
      handlerType = 4
      if (!assigneeList.length) {
        assigneeList = uniqueLegacyIds.map((id) => ({ type: 2, targetId: id, name: `角色 #${id}` }))
      }
    } else if (legacyApproverType === 'dept_leader') {
      handlerType = 2
      prop.deptSourceType = 2
      if (!Array.isArray(prop.customDepts) && uniqueLegacyIds.length) {
        prop.customDepts = uniqueLegacyIds.map((id) => ({ deptId: id }))
      }
    } else if (legacyApproverType === 'initiator_dept_leader') {
      handlerType = 2
      prop.deptSourceType = 1
    } else if (assigneeList.length) {
      handlerType = 4
    } else {
      handlerType = DEFAULT_HANDLER_PROPERTY.handlerType
    }
  }

  if (handlerType === 2) {
    const deptSource = Number(rawProp.deptSourceType ?? 1)
    prop.deptSourceType = ([1, 2, 3, 4].includes(deptSource) ? deptSource : 1) as 1 | 2 | 3 | 4
    prop.customDepts = normalizeDeptRefs(rawProp.customDepts)
    prop.formDeptFieldId = getString(rawProp.formDeptFieldId).trim()
  } else if (rawProp.deptSourceType !== undefined) {
    prop.deptSourceType = Number(rawProp.deptSourceType) as 1 | 2 | 3 | 4
  }

  if (handlerType === 4) {
    assigneeList = assigneeList.length
      ? assigneeList
      : uniqueLegacyIds.map((id) => ({
          type: legacyApproverType === 'role' ? 2 : 1,
          targetId: id,
          name: `${legacyApproverType === 'role' ? '角色' : '用户'} #${id}`,
        }))
  }
  prop.handlerType = handlerType
  if (handlerType === 4) {
    prop.assigneeList = assigneeList.filter(
      (item) => item.type === 1 || item.type === 2 || item.type === 4,
    )
  } else if (handlerType === 6) {
    prop.assigneeList = []
    prop.formMemberFieldIds = getStringArray(rawProp.formMemberFieldIds)
  } else {
    prop.assigneeList = assigneeList.filter((item) => item.type === 1)
  }
  prop.handlerTagRoleList = undefined
  delete prop.handlerTagRoleList
  prop.enableCountersign = normalizeBoolean(rawProp.enableCountersign, false)
  prop.allowReject = normalizeBoolean(
    rawProp.allowReject ?? rawProp.allow_reject,
    true,
  )
  const timeout = getFiniteNumber(rawProp.timeoutHours ?? rawProp.timeout_hours)
  if (timeout !== undefined && timeout >= 0) {
    prop.timeoutHours = timeout
  } else {
    delete prop.timeoutHours
  }
  delete prop.timeout_hours
  delete prop.approver_type
  delete prop.approver_ids_json
  return prop
}

const normalizeUpdateConfig = (value: unknown): FlowUpdateConfig => {
  const raw = getObject(parseMaybeJson(value))
  const targetID = getFiniteNumber(raw.target_entity_id ?? raw.targetEntityId)
  const rawMapping = parseMaybeJson(raw.mapping)
  const mapping: FlowUpdateMapping[] = []
  if (Array.isArray(rawMapping)) {
    rawMapping.forEach((item) => {
      if (!isRecord(item)) return
      const target = getString(item.target).trim()
      if (!target) return
      const rawSource = getObject(parseMaybeJson(item.source))
      const kind = getString(rawSource.kind).trim()
      const sourceKind =
        kind === 'field' || kind === 'system' || kind === 'literal' ? kind : 'field'
      const missingRaw = getString(item.missing).trim()
      const missing =
        missingRaw === 'default' || missingRaw === 'skip' ? missingRaw : 'error'
      const source: FlowUpdateMapping['source'] = { kind: sourceKind }
      if (sourceKind === 'field') source.field = getString(rawSource.field).trim()
      if (sourceKind === 'system') source.name = getString(rawSource.name).trim()
      if (sourceKind === 'literal' && rawSource.value !== undefined) {
        source.value = rawSource.value
      }
      mapping.push({
        target,
        ...(item.type ? { type: getString(item.type) } : {}),
        source,
        missing,
        ...(missing === 'default' && item.default !== undefined
          ? { default: item.default }
          : {}),
      })
    })
  }
  return {
    ...(targetID !== undefined && targetID > 0
      ? { target_entity_id: Math.trunc(targetID) }
      : {}),
    record_ref: getString(raw.record_ref ?? raw.recordRef).trim() || 'current',
    mapping,
  }
}

const normalizeConditionProperty = (
  rawProp: Record<string, unknown>,
  rawNode: Record<string, unknown>,
  nodeTo: string[],
): FlowNodeProperty => {
  const prop: FlowNodeProperty = { ...rawProp }
  const existingGroups = parseMaybeJson(rawProp.groupConditions)
  let groups = normalizeConditionGroups(existingGroups, {
    first: nodeTo[0],
    second: nodeTo[1],
  })
  const legacyCondition = isRecord(rawNode.condition_json) ? rawNode.condition_json : null
  if (!groups.length && legacyCondition) {
    const legacySettings = getObject(rawNode.settings_json)
    const nextKey = getString(legacySettings.next_node_key ?? nodeTo[0]).trim()
    const elseKey = getString(legacySettings.else_node_key ?? nodeTo[1]).trim()
    const condition = normalizeConditionList([legacyCondition])
    groups = [
      {
        groupId: 'group_1',
        groupName: '条件组1',
        weight: 1,
        condRelation: true,
        conditionList: condition,
        targetNodeId: nextKey,
      },
    ]
    if (elseKey) {
      prop.defaultTransitionNodeId = elseKey
    }
  }
  prop.groupRelation = normalizeBoolean(rawProp.groupRelation, true)
  prop.groupConditions = groups
  if (rawProp.defaultTransitionLineShape !== undefined) {
    prop.defaultTransitionLineShape = normalizeFlowLineShape(
      rawProp.defaultTransitionLineShape,
    )
  } else {
    delete prop.defaultTransitionLineShape
  }
  const defaultTarget = getString(
    rawProp.defaultTransitionNodeId ?? rawProp.default_transition_node_id,
    nodeTo.length > 1 ? nodeTo[nodeTo.length - 1] : '',
  ).trim()
  if (defaultTarget) {
    prop.defaultTransitionNodeId = defaultTarget
  } else {
    prop.defaultTransitionNodeId = ''
  }
  if (!groups.length) {
    prop.groupConditions = [
      {
        groupId: `group_1_${Date.now().toString(36)}`,
        groupName: '条件组1',
        weight: 1,
        condRelation: true,
        conditionList: [],
        targetNodeId: '',
      },
    ]
  }
  return prop
}

const normalizeDelayConfig = (value: unknown): FlowDelayConfig => {
  const raw = isRecord(value) ? value : {}
  const timingMode =
    getString(raw.timingMode ?? raw.timing_mode).trim() === 'absolute'
      ? 'absolute'
      : 'duration'
  const duration = Number(raw.durationSeconds ?? raw.duration_seconds ?? 0)
  return {
    timingMode,
    durationSeconds: Number.isFinite(duration) && duration > 0 ? Math.floor(duration) : 0,
    dueAt: getString(raw.dueAt ?? raw.due_at).trim(),
  }
}

const normalizeSubflowOutputMapping = (
  value: unknown,
): FlowSubflowOutputMapping[] => {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!isRecord(item)) return []
    const source = getString(item.source).trim()
    const target = getString(item.target).trim()
    if (!source && !target) return []
    const missing = getString(item.missing).trim()
    const strategy =
      missing === 'skip' || missing === 'default' ? missing : 'error'
    return [{
      source,
      target,
      missing: strategy,
      ...(strategy === 'default' && item.default !== undefined
        ? { default: item.default }
        : {}),
    }]
  })
}

const normalizeSubflowConfig = (value: unknown): FlowSubflowConfig => {
  const raw = isRecord(value) ? value : {}
  const flowID = Number(raw.flowId ?? raw.flow_id ?? 0)
  const versionID = Number(raw.flowVersionId ?? raw.flow_version_id ?? 0)
  const timeout = Number(raw.timeoutSeconds ?? raw.timeout_seconds ?? 0)
  const inputSource = raw.inputMapping ?? raw.input_mapping
  const inputMapping = Array.isArray(inputSource)
    ? normalizeUpdateConfig({ mapping: inputSource }).mapping
    : []
  return {
    ...(Number.isInteger(flowID) && flowID > 0 ? { flowId: flowID } : {}),
    ...(Number.isInteger(versionID) && versionID > 0
      ? { flowVersionId: versionID }
      : {}),
    inputMapping,
    outputMapping: normalizeSubflowOutputMapping(
      raw.outputMapping ?? raw.output_mapping,
    ),
    rejectNextNodeId: getString(
      raw.rejectNextNodeId ??
        raw.reject_next_node_id ??
        raw.onReject ??
        raw.on_reject,
    ).trim(),
    closeNextNodeId: getString(
      raw.closeNextNodeId ??
        raw.close_next_node_id ??
        raw.onClose ??
        raw.on_close,
    ).trim(),
    timeoutNextNodeId: getString(
      raw.timeoutNextNodeId ??
        raw.timeout_next_node_id ??
        raw.onTimeout ??
        raw.on_timeout,
    ).trim(),
    timeoutSeconds:
      Number.isFinite(timeout) && timeout > 0 ? Math.floor(timeout) : 0,
  }
}

const normalizeExternalResponseMapping = (
  value: unknown,
): FlowExternalResponseMapping[] => {
  const parsed = parseMaybeJson(value)
  if (!Array.isArray(parsed)) return []
  return parsed.flatMap((item) => {
    if (!isRecord(item)) return []
    const source = getString(item.source).trim()
    const target = getString(item.target).trim()
    if (!source && !target) return []
    const missingRaw = getString(item.missing).trim()
    const missing: FlowUpdateMissingStrategy =
      missingRaw === 'default' || missingRaw === 'skip' ? missingRaw : 'error'
    return [{
      source,
      target,
      missing,
      ...(missing === 'default' && item.default !== undefined
        ? { default: item.default }
        : {}),
    }]
  })
}

const normalizeExternalRequestConfig = (
  value: unknown,
): FlowExternalRequestConfig => {
  const raw = isRecord(value) ? value : {}
  const connectionID = getFiniteNumber(raw.connectionId ?? raw.connection_id)
  const operationID = getFiniteNumber(raw.operationId ?? raw.operation_id)
  const timeoutRaw = raw.timeoutSeconds ?? raw.timeout_seconds
  const timeout = timeoutRaw === undefined ? 5 : Number(timeoutRaw)
  const requestSource = parseMaybeJson(
    raw.requestMapping ?? raw.request_mapping,
  )
  return {
    ...(connectionID !== undefined && connectionID > 0
      ? { connectionId: Math.trunc(connectionID) }
      : {}),
    ...(operationID !== undefined && operationID > 0
      ? { operationId: Math.trunc(operationID) }
      : {}),
    timeoutSeconds: Number.isFinite(timeout) ? Math.trunc(timeout) : 0,
    requestMapping: Array.isArray(requestSource)
      ? normalizeUpdateConfig({ mapping: requestSource }).mapping
      : [],
    responseMapping: normalizeExternalResponseMapping(
      raw.responseMapping ?? raw.response_mapping,
    ),
    failureMode:
      getString(raw.failureMode ?? raw.failure_mode).trim() || 'pause',
    failureNextNodeId: getString(
      raw.failureNextNodeId ??
        raw.failure_next_node_id ??
        raw.onFailure,
    ).trim(),
  }
}

const normalizeNodeProperty = (
  rawPropValue: unknown,
  rawNode: Record<string, unknown>,
  type: FlowNodeKey,
  nodeTo: string[],
): FlowNodeProperty => {
  const rawProp = getObject(parseMaybeJson(rawPropValue))
  switch (type) {
    case 'start': {
      const prop: FlowNodeProperty = { ...rawProp }
      prop.allowWithdrawOneNode = normalizeBoolean(rawProp.allowWithdrawOneNode, true)
      prop.allowWithdrawMultipleNodes = normalizeBoolean(rawProp.allowWithdrawMultipleNodes, false)
      prop.allowPromoterUrge = normalizeBoolean(rawProp.allowPromoterUrge, true)
      if (Array.isArray(rawProp.fieldPrems)) {
        prop.fieldPrems = normalizeFieldPermissions(rawProp.fieldPrems, 'E')
      } else {
        delete prop.fieldPrems
      }
      return prop
    }
    case 'approval': {
      const prop = normalizeApprovalProperty(rawProp, rawNode)
      if (Array.isArray(rawProp.fieldPrems)) {
        prop.fieldPrems = normalizeFieldPermissions(rawProp.fieldPrems, 'R')
      } else {
        delete prop.fieldPrems
      }
      return prop
    }
    case 'handle': {
      const prop = normalizeApprovalProperty(rawProp, rawNode)
      prop.requiredFields = getStringArray(rawProp.requiredFields ?? rawProp.required_fields)
      if (Array.isArray(rawProp.fieldPrems)) {
        prop.fieldPrems = normalizeFieldPermissions(rawProp.fieldPrems, 'R')
      } else {
        delete prop.fieldPrems
      }
      return prop
    }
    case 'cc': {
      const prop: FlowNodeProperty = { ...rawProp }
      prop.assigneeList = normalizeAssignees(
        rawProp.assigneeList ?? rawProp.copyerAssigneeList ?? rawProp.handlerTagRoleList,
      )
      if (Array.isArray(rawProp.fieldPrems)) {
        prop.fieldPrems = normalizeFieldPermissions(rawProp.fieldPrems, 'R')
      } else {
        delete prop.fieldPrems
      }
      return prop
    }
    case 'condition':
      return normalizeConditionProperty(rawProp, rawNode, nodeTo)
    case 'update_data': {
      const prop: FlowNodeProperty = { ...rawProp }
      prop.updateConfig = normalizeUpdateConfig(rawProp.updateConfig ?? rawProp.update_config)
      delete prop.update_config
      return prop
    }
    case 'delay': {
      const prop: FlowNodeProperty = { ...rawProp }
      prop.delayConfig = normalizeDelayConfig(
        rawProp.delayConfig ?? rawProp.delay_config,
      )
      delete prop.delay_config
      return prop
    }
    case 'subflow': {
      const prop: FlowNodeProperty = { ...rawProp }
      prop.subflowConfig = normalizeSubflowConfig(
        rawProp.subflowConfig ?? rawProp.subflow_config,
      )
      delete prop.subflow_config
      return prop
    }
    case 'external_request': {
      const prop: FlowNodeProperty = {}
      ;['transitionLineShape', 'defaultTransitionLineShape'].forEach((key) => {
        if (rawProp[key] !== undefined) prop[key] = rawProp[key]
      })
      prop.externalRequestConfig = normalizeExternalRequestConfig(
        rawProp.externalRequestConfig ?? rawProp.external_request_config,
      )
      return prop
    }
    case 'parallel_fork':
    case 'parallel_join': {
      const prop: FlowNodeProperty = { ...rawProp }
      const joinMode = rawProp.joinMode ?? rawProp.join_mode
      if (joinMode !== undefined) {
        prop.joinMode = joinMode as string
      } else {
        delete prop.joinMode
      }
      const requiredCount = rawProp.requiredCount ?? rawProp.required_count
      if (requiredCount !== undefined) {
        prop.requiredCount = requiredCount
      } else {
        delete prop.requiredCount
      }
      const pairedKey =
        type === 'parallel_fork'
          ? getString(rawProp.joinNodeId ?? rawProp.join_node_id).trim()
          : getString(rawProp.forkNodeId ?? rawProp.fork_node_id).trim()
      if (type === 'parallel_fork') {
        if (pairedKey) prop.joinNodeId = pairedKey
        else delete prop.joinNodeId
        delete prop.forkNodeId
      } else {
        if (pairedKey) prop.forkNodeId = pairedKey
        else delete prop.forkNodeId
        delete prop.joinNodeId
      }
      delete prop.join_mode
      delete prop.required_count
      delete prop.join_node_id
      delete prop.fork_node_id
      return prop
    }
    case 'end':
      return { ...rawProp }
    default:
      return { ...rawProp }
  }
}

const normalizeNode = (raw: unknown): FlowGraphNode | null => {
  if (!isRecord(raw)) return null
  const nodeId = getString(raw.nodeId ?? raw.node_id ?? raw.node_key ?? raw.id).trim()
  if (!nodeId) return null
  const type = numericToNodeType(raw.nodeType ?? raw.node_type ?? raw.type) ?? 'approval'
  const nodeTo = getStringArray(raw.nodeTo ?? raw.node_to)
  const rawNodeName = getString(raw.nodeName ?? raw.name ?? raw.nodeDisplayName).trim()
  const nodeName = rawNodeName || FLOW_NODE_TYPE_META[type].defaultName
  const nodeDisplayName = getString(raw.nodeDisplayName ?? raw.node_display_name).trim() || nodeName
  const nodeX = getFiniteNumber(raw.nodeX ?? raw.node_x)
  const nodeY = getFiniteNumber(raw.nodeY ?? raw.node_y)
  const nodeProperty = normalizeNodeProperty(raw.nodeProperty ?? raw.node_property, raw, type, nodeTo)
  const extra: Record<string, unknown> = {}
  Object.entries(raw).forEach(([key, value]) => {
    if (!CORE_NODE_KEYS.has(key)) {
      extra[key] = value
    }
  })
  return {
    nodeId,
    nodeType: nodeTypeToNumeric(type),
    type,
    nodeName,
    nodeDisplayName,
    nodeFrom: getString(raw.nodeFrom ?? raw.node_from).trim(),
    nodeTo,
    nodeX,
    nodeY,
    nodeProperty,
    extra,
  }
}

const getPrimaryOutgoingTargets = (node: FlowGraphNode): string[] => {
  if (node.type === 'condition') {
    return getOutgoingTargets(node)
  }
  return [...new Set(node.nodeTo.filter(Boolean))]
}

const getOutgoingTargets = (node: FlowGraphNode): string[] => {
  if (node.type === 'condition') {
    const prop = node.nodeProperty
    const targets: string[] = []
    ;(prop.groupConditions || []).forEach((group) => {
      if (group.targetNodeId) targets.push(group.targetNodeId)
    })
    if (prop.defaultTransitionNodeId) targets.push(prop.defaultTransitionNodeId)
    return [...new Set(targets.filter(Boolean))]
  }
  const targets = [...node.nodeTo.filter(Boolean)]
  if (node.type === 'subflow') {
    const config = node.nodeProperty.subflowConfig
    ;[
      config?.rejectNextNodeId,
      config?.closeNextNodeId,
      config?.timeoutNextNodeId,
    ].forEach((target) => {
      if (target) targets.push(target)
    })
  }
  if (
    node.type === 'external_request' &&
    node.nodeProperty.externalRequestConfig?.failureMode === 'route' &&
    node.nodeProperty.externalRequestConfig.failureNextNodeId
  ) {
    targets.push(node.nodeProperty.externalRequestConfig.failureNextNodeId)
  }
  return [...new Set(targets.filter(Boolean))]
}

const RFC3339_WITH_ZONE_PATTERN =
  /^(\d{4})-([01]\d)-([0-3]\d)T([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/

const isValidRFC3339WithZone = (value: string): boolean => {
  const match = RFC3339_WITH_ZONE_PATTERN.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12) return false
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const monthDays = [
    31,
    leapYear ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ]
  return day >= 1 && day <= monthDays[month - 1]
}

const syncConditionNodeTo = (node: FlowGraphNode): FlowGraphNode => {
  if (node.type !== 'condition') return node
  const targets = getOutgoingTargets(node)
  return { ...node, nodeTo: targets }
}

export const recomputeNodeFrom = (nodes: FlowGraphNode[]): FlowGraphNode[] => {
  const incoming = new Map<string, string[]>()
  nodes.forEach((node) => {
    getOutgoingTargets(node).forEach((targetId) => {
      const list = incoming.get(targetId) || []
      if (!list.includes(node.nodeId)) list.push(node.nodeId)
      incoming.set(targetId, list)
    })
  })
  return nodes.map((node) => {
    if (node.type === 'start') {
      return { ...node, nodeFrom: '' }
    }
    const sources = incoming.get(node.nodeId) || []
    return { ...node, nodeFrom: sources[0] || '' }
  })
}

/** 返回可作为下一节点的候选节点：可任意选择，但排除自身与流程开始节点 */
export const getAvailableNextTargets = (
  nodes: FlowGraphNode[],
  nodeId: string,
): FlowGraphNode[] =>
  nodes.filter((node) => node.nodeId !== nodeId && node.type !== 'start')

const AUTO_LAYOUT_NODE_WIDTH = 168
const AUTO_LAYOUT_NODE_HEIGHT = 84
const AUTO_LAYOUT_PADDING_X = 56
const AUTO_LAYOUT_PADDING_Y = 56
const AUTO_LAYOUT_COL_GAP = 44
const AUTO_LAYOUT_ROW_GAP = 48

/** 返回发起节点的第二个节点 ID（即流程实际进入的第一个节点） */
export const getSecondFlowNodeId = (nodes: FlowGraphNode[]): string => {
  const byId = new Map(nodes.map((node) => [node.nodeId, node]))
  const first = nodes.find((node) => node.type === 'start') || nodes[0]
  if (!first) return ''
  return (
    getOutgoingTargets(first).find(
      (targetId) => targetId !== first.nodeId && byId.has(targetId),
    ) || ''
  )
}

/**
 * 根据发起节点的第二个节点位置判断画布方向：
 * 第二个节点主要位于右方时横向布局，位于下方时纵向布局。
 */
export const getFlowLayoutDirection = (nodes: FlowGraphNode[]): FlowLayoutDirection => {
  const positioned = nodes.filter(
    (node) => node.nodeX !== undefined && node.nodeY !== undefined,
  )
  if (positioned.length < 2) return 'horizontal'
  const first = nodes.find((node) => node.type === 'start') || positioned[0]
  if (!first || first.nodeX === undefined || first.nodeY === undefined) return 'horizontal'
  const byId = new Map(nodes.map((node) => [node.nodeId, node]))
  const secondId = getSecondFlowNodeId(nodes)
  const second =
    (secondId ? byId.get(secondId) : undefined) ||
    positioned.find((node) => node.nodeId !== first.nodeId)
  if (!second || second.nodeX === undefined || second.nodeY === undefined) {
    return 'horizontal'
  }
  const firstSize = getFlowNodeSize(first.type)
  const secondSize = getFlowNodeSize(second.type)
  const dx = Math.abs(
    second.nodeX + secondSize.width / 2 - (first.nodeX + firstSize.width / 2),
  )
  const dy = Math.abs(
    second.nodeY + secondSize.height / 2 - (first.nodeY + firstSize.height / 2),
  )
  return dy > dx ? 'vertical' : 'horizontal'
}

const getFlowLayers = (nodes: FlowGraphNode[]): Map<number, FlowGraphNode[]> => {
  const byId = new Map(nodes.map((node) => [node.nodeId, node]))
  const adjacency = new Map<string, string[]>()
  const indegree = new Map<string, number>()
  nodes.forEach((node) => {
    adjacency.set(node.nodeId, getOutgoingTargets(node).filter((target) => byId.has(target)))
    indegree.set(node.nodeId, 0)
  })
  adjacency.forEach((targets) => {
    targets.forEach((target) => {
      indegree.set(target, (indegree.get(target) || 0) + 1)
    })
  })
  const depth = new Map<string, number>()
  const queue = nodes
    .filter((node) => (indegree.get(node.nodeId) || 0) === 0)
    .sort((left, right) => {
      if (left.type === 'start') return -1
      if (right.type === 'start') return 1
      return 0
    })
    .map((node) => node.nodeId)
  queue.forEach((id) => depth.set(id, 0))
  let guard = 0
  while (queue.length && guard < nodes.length * nodes.length + 10) {
    guard += 1
    const sourceId = queue.shift() as string
    const currentDepth = depth.get(sourceId) || 0
    adjacency.get(sourceId)?.forEach((targetId) => {
      depth.set(targetId, Math.max(depth.get(targetId) || 0, currentDepth + 1))
      indegree.set(targetId, (indegree.get(targetId) || 0) - 1)
      if ((indegree.get(targetId) || 0) === 0) queue.push(targetId)
    })
  }
  const endNodes = nodes.filter((node) => node.type === 'end')
  const maxNonEndDepth = Math.max(
    -1,
    ...nodes
      .filter((node) => node.type !== 'end')
      .map((node) => depth.get(node.nodeId) ?? 0),
  )
  nodes.forEach((node) => {
    if (!depth.has(node.nodeId)) {
      depth.set(node.nodeId, node.type === 'end' ? maxNonEndDepth + 1 : 0)
    }
  })
  endNodes.forEach((node) => {
    depth.set(node.nodeId, Math.max(depth.get(node.nodeId) || 0, maxNonEndDepth + 1))
  })
  const layers = new Map<number, FlowGraphNode[]>()
  nodes.forEach((node) => {
    const level = depth.get(node.nodeId) || 0
    const list = layers.get(level) || []
    list.push(node)
    layers.set(level, list)
  })
  return layers
}

const orderFlowLayer = (
  layer: FlowGraphNode[],
  nodes: FlowGraphNode[],
): FlowGraphNode[] =>
  layer.slice().sort((left, right) => {
    if (left.type === 'end') return 1
    if (right.type === 'end') return -1
    if (left.type === 'condition') return -1
    if (right.type === 'condition') return 1
    return nodes.indexOf(left) - nodes.indexOf(right)
  })

/** 基于连线自动布局（方向由第二个节点位置决定；缺少坐标或全部为 0 时生效） */
export const layoutFlowNodes = (nodes: FlowGraphNode[]): FlowGraphNode[] => {
  if (!nodes.length) return nodes
  const hasExplicitCoordinates = (
    node: FlowGraphNode,
  ): node is FlowGraphNode & { nodeX: number; nodeY: number } =>
    node.nodeX !== undefined &&
    node.nodeY !== undefined &&
    (Math.abs(node.nodeX) > 0.001 || Math.abs(node.nodeY) > 0.001)
  const hasUsableCoordinates = nodes.some(hasExplicitCoordinates)
  if (hasUsableCoordinates && nodes.every(hasExplicitCoordinates)) {
    return nodes
  }
  const layers = getFlowLayers(nodes)
  const maxLayerCount = Math.max(
    1,
    ...Array.from(layers.values()).map((layer) => layer.length),
  )
  const direction = getFlowLayoutDirection(nodes)
  const horizontalStep = AUTO_LAYOUT_NODE_WIDTH + AUTO_LAYOUT_COL_GAP
  const verticalStep = AUTO_LAYOUT_NODE_HEIGHT + AUTO_LAYOUT_ROW_GAP
  const maxLayerWidth =
    maxLayerCount * AUTO_LAYOUT_NODE_WIDTH + (maxLayerCount - 1) * AUTO_LAYOUT_COL_GAP
  const maxLayerHeight =
    maxLayerCount * AUTO_LAYOUT_NODE_HEIGHT + (maxLayerCount - 1) * AUTO_LAYOUT_ROW_GAP
  const centerX = AUTO_LAYOUT_PADDING_X + maxLayerWidth / 2
  const centerY = AUTO_LAYOUT_PADDING_Y + maxLayerHeight / 2
  const positions = new Map<string, { x: number; y: number }>()
  Array.from(layers.entries())
    .sort(([left], [right]) => left - right)
    .forEach(([level, layer]) => {
      const ordered = orderFlowLayer(layer, nodes)
      if (direction === 'horizontal') {
        const layerHeight =
          ordered.length * AUTO_LAYOUT_NODE_HEIGHT +
          Math.max(0, ordered.length - 1) * AUTO_LAYOUT_ROW_GAP
        const startY = centerY - layerHeight / 2
        ordered.forEach((node, index) => {
          const size = getFlowNodeSize(node.type)
          const slotCenterY =
            startY +
            index * verticalStep +
            AUTO_LAYOUT_NODE_HEIGHT / 2
          positions.set(node.nodeId, {
            x: AUTO_LAYOUT_PADDING_X + level * horizontalStep,
            y: Math.round(slotCenterY - size.height / 2),
          })
        })
      } else {
        const layerWidth = ordered.reduce((sum, node, index) => {
          const size = getFlowNodeSize(node.type)
          return sum + size.width + (index > 0 ? AUTO_LAYOUT_COL_GAP : 0)
        }, 0)
        let cursorX = centerX - layerWidth / 2
        ordered.forEach((node) => {
          const size = getFlowNodeSize(node.type)
          positions.set(node.nodeId, {
            x: Math.round(cursorX),
            y: AUTO_LAYOUT_PADDING_Y + level * verticalStep,
          })
          cursorX += size.width + AUTO_LAYOUT_COL_GAP
        })
      }
    })
  return nodes.map((node) => {
    const position = positions.get(node.nodeId)
    return {
      ...node,
      nodeX: position?.x ?? AUTO_LAYOUT_PADDING_X,
      nodeY: position?.y ?? AUTO_LAYOUT_PADDING_Y,
    }
  })
}

/**
 * 按指定方向重排节点：保留发起节点和第二节点的主要拖拽方向，
 * 其余节点按连线层级重新排布，用于用户把第二个节点拖到上方/下方时切换横纵布局。
 */
export const arrangeFlowNodesByDirection = (
  nodes: FlowGraphNode[],
  direction: FlowLayoutDirection,
  anchor: { nodeId?: string; position?: FlowEdgePoint } = {},
): FlowGraphNode[] => {
  if (!nodes.length) return nodes
  const byId = new Map(nodes.map((node) => [node.nodeId, node]))
  const start = nodes.find((node) => node.type === 'start') || nodes[0]
  const startPos = {
    x: start.nodeX ?? AUTO_LAYOUT_PADDING_X,
    y: start.nodeY ?? AUTO_LAYOUT_PADDING_Y,
  }
  const startSize = getFlowNodeSize(start.type)
  const centerX = startPos.x + startSize.width / 2
  const centerY = startPos.y + startSize.height / 2
  const horizontalStep = AUTO_LAYOUT_NODE_WIDTH + AUTO_LAYOUT_COL_GAP
  const verticalStep = AUTO_LAYOUT_NODE_HEIGHT + AUTO_LAYOUT_ROW_GAP
  const secondId = anchor.nodeId || getSecondFlowNodeId(nodes)
  const second = secondId ? byId.get(secondId) : undefined
  const secondAnchorPos =
    anchor.position ??
    (second && second.nodeX !== undefined && second.nodeY !== undefined
      ? { x: second.nodeX, y: second.nodeY }
      : undefined)
  const hasSecond = Boolean(second && secondId !== start.nodeId && second.type !== 'start')
  const secondX = hasSecond
    ? Math.max(startPos.x + horizontalStep, secondAnchorPos?.x ?? startPos.x + horizontalStep)
    : startPos.x + horizontalStep
  const secondY = hasSecond
    ? Math.max(startPos.y + verticalStep, secondAnchorPos?.y ?? startPos.y + verticalStep)
    : startPos.y + verticalStep
  const layers = getFlowLayers(nodes)
  const positions = new Map<string, { x: number; y: number }>()
  positions.set(start.nodeId, startPos)
  Array.from(layers.entries())
    .sort(([left], [right]) => left - right)
    .forEach(([level, layer]) => {
      const ordered = orderFlowLayer(layer, nodes).filter(
        (node) => node.nodeId !== start.nodeId,
      )
      if (!ordered.length) return
      const effectiveLevel = Math.max(1, level)
      if (direction === 'horizontal') {
        const layerHeight =
          ordered.length * AUTO_LAYOUT_NODE_HEIGHT +
          Math.max(0, ordered.length - 1) * AUTO_LAYOUT_ROW_GAP
        const startY = centerY - layerHeight / 2
        const layerX =
          effectiveLevel === 1
            ? secondX
            : secondX + (effectiveLevel - 1) * horizontalStep
        ordered.forEach((node, index) => {
          const size = getFlowNodeSize(node.type)
          const slotCenterY =
            startY + index * verticalStep + AUTO_LAYOUT_NODE_HEIGHT / 2
          positions.set(node.nodeId, {
            x: Math.round(layerX),
            y: Math.round(slotCenterY - size.height / 2),
          })
        })
        return
      }
      const layerY =
        effectiveLevel === 1
          ? secondY
          : secondY + (effectiveLevel - 1) * verticalStep
      const layerWidth = ordered.reduce((sum, node, index) => {
        const size = getFlowNodeSize(node.type)
        return sum + size.width + (index > 0 ? AUTO_LAYOUT_COL_GAP : 0)
      }, 0)
      let cursorX = centerX - layerWidth / 2
      ordered.forEach((node) => {
        const size = getFlowNodeSize(node.type)
        positions.set(node.nodeId, {
          x: Math.round(cursorX),
          y: Math.round(layerY),
        })
        cursorX += size.width + AUTO_LAYOUT_COL_GAP
      })
    })
  let minX = Number.POSITIVE_INFINITY
  nodes.forEach((node) => {
    const position = positions.get(node.nodeId)
    if (position) minX = Math.min(minX, position.x)
  })
  if (Number.isFinite(minX) && minX < 12) {
    const shiftX = 12 - minX
    positions.forEach((position) => {
      position.x += shiftX
    })
  }
  return nodes.map((node) => {
    const position = positions.get(node.nodeId)
    if (!position) return node
    return {
      ...node,
      nodeX: position.x,
      nodeY: position.y,
    }
  })
}

const findOpenNodePosition = (
  nodes: FlowGraphNode[],
  anchor?: FlowGraphNode,
): { x: number; y: number } => {
  const baseX = anchor?.nodeX ?? AUTO_LAYOUT_PADDING_X
  const baseY = anchor?.nodeY ?? AUTO_LAYOUT_PADDING_Y
  const horizontalStep = AUTO_LAYOUT_NODE_WIDTH + AUTO_LAYOUT_COL_GAP
  const verticalStep = AUTO_LAYOUT_NODE_HEIGHT + AUTO_LAYOUT_ROW_GAP
  const direction = getFlowLayoutDirection(nodes)
  const primaryX = direction === 'horizontal' ? horizontalStep : 0
  const primaryY = direction === 'horizontal' ? 0 : verticalStep
  const secondaryX = direction === 'horizontal' ? 0 : horizontalStep
  const secondaryY = direction === 'horizontal' ? verticalStep : 0
  const collides = (x: number, y: number) =>
    nodes.some((node) => {
      const nodeX = node.nodeX ?? AUTO_LAYOUT_PADDING_X
      const nodeY = node.nodeY ?? AUTO_LAYOUT_PADDING_Y
      return Math.abs(nodeX - x) < horizontalStep && Math.abs(nodeY - y) < verticalStep
    })
  const lanes = [0, 1, -1, 2, -2, 3, -3]
  for (let step = 1; step <= nodes.length + 2; step += 1) {
    for (const lane of lanes) {
      const x = Math.round(baseX + primaryX * step + secondaryX * lane)
      const y = Math.round(baseY + primaryY * step + secondaryY * lane)
      if (x < AUTO_LAYOUT_PADDING_X || y < AUTO_LAYOUT_PADDING_Y) continue
      if (!collides(x, y)) return { x, y }
    }
  }
  return { x: baseX, y: baseY }
}

const convertLegacyNodes = (legacyNodes: unknown): FlowGraphNode[] => {
  if (!Array.isArray(legacyNodes)) return []
  const sorted = legacyNodes
    .filter(isRecord)
    .slice()
    .sort((left, right) => Number(left.sort ?? 0) - Number(right.sort ?? 0))
  const converted: FlowGraphNode[] = []
  sorted.forEach((raw, index) => {
    const type = numericToNodeType(raw.type ?? raw.nodeType) ?? 'approval'
    const nodeId = getString(raw.node_key ?? raw.nodeId ?? raw.id).trim()
    if (!nodeId) return
    const settings = getObject(raw.settings_json)
    const nextKey = getString(settings.next_node_key ?? settings.nextNodeKey).trim()
    const elseKey = getString(settings.else_node_key ?? settings.elseNodeKey).trim()
    const nextInList = getString(
      sorted[index + 1]?.node_key ?? sorted[index + 1]?.nodeId ?? sorted[index + 1]?.id,
    ).trim()
    let nodeTo: string[] = []
    if (type === 'condition') {
      nodeTo = [nextKey || nextInList, elseKey].filter(Boolean)
    } else if (type === 'end') {
      nodeTo = []
    } else {
      nodeTo = [nextKey || nextInList].filter(Boolean)
    }
    const rawNode: Record<string, unknown> = {
      ...raw,
      nodeId,
      nodeType: nodeTypeToNumeric(type),
      nodeName: raw.name ?? raw.nodeName,
      nodeTo,
    }
    const rawProp: Record<string, unknown> = {
      ...getObject(raw.settings_json),
      ...(raw.approver_type ? { approver_type: raw.approver_type } : {}),
      ...(raw.approver_ids_json ? { approver_ids_json: raw.approver_ids_json } : {}),
      ...(raw.condition_json ? {} : {}),
    }
    if (type === 'condition' && isRecord(raw.condition_json)) {
      rawProp.groupConditions = [
        {
          groupId: 'group_1',
          groupName: '条件组1',
          weight: 1,
          condRelation: true,
          targetNodeId: nextKey || nextInList,
          conditionList: [raw.condition_json],
        },
      ]
      rawProp.defaultTransitionNodeId = elseKey
    }
    if (type === 'approval') {
      const settingsTimeout = getFiniteNumber(settings.timeout_hours)
      if (settingsTimeout !== undefined) rawProp.timeoutHours = settingsTimeout
      if (settings.allow_reject !== undefined) rawProp.allowReject = settings.allow_reject
    }
    converted.push({
      nodeId,
      nodeType: nodeTypeToNumeric(type),
      type,
      nodeName: getString(raw.name ?? raw.nodeName, FLOW_NODE_TYPE_META[type].defaultName),
      nodeDisplayName: getString(raw.name ?? raw.nodeName, FLOW_NODE_TYPE_META[type].defaultName),
      nodeFrom: '',
      nodeTo,
      nodeProperty: normalizeNodeProperty(rawProp, rawNode, type, nodeTo),
      extra: {},
    })
  })
  return separatedLegacyNodes(converted)
}

const separatedLegacyNodes = (nodes: FlowGraphNode[]): FlowGraphNode[] => {
  const result = nodes.slice()
  if (!result.some((node) => node.type === 'start')) {
    const firstTarget = result[0]?.nodeId || 'end'
    result.unshift({
      nodeId: 'start',
      nodeType: PROCESS_NODE_TYPE.start,
      type: 'start',
      nodeName: '发起人',
      nodeDisplayName: '发起人',
      nodeFrom: '',
      nodeTo: [firstTarget],
      nodeProperty: normalizeNodeProperty({}, {}, 'start', [firstTarget]),
      extra: {},
    })
  }
  if (!result.some((node) => node.type === 'end')) {
    const endId = 'end'
    result.push({
      nodeId: endId,
      nodeType: PROCESS_NODE_TYPE.end,
      type: 'end',
      nodeName: '结束',
      nodeDisplayName: '结束',
      nodeFrom: '',
      nodeTo: [],
      nodeProperty: {},
      extra: {},
    })
    const terminals = result.filter(
      (node) => node.type !== 'end' && getOutgoingTargets(node).length === 0,
    )
    terminals.forEach((node) => {
      if (node.type === 'condition') {
        node.nodeProperty.defaultTransitionNodeId = endId
        node.nodeTo = [...new Set([...getOutgoingTargets(node), endId])]
      } else {
        node.nodeTo = [endId]
      }
    })
  }
  return result
}

const ensureEndNode = (nodes: FlowGraphNode[]): FlowGraphNode[] => {
  if (nodes.some((node) => node.type === 'end')) return nodes
  const next = nodes.slice()
  const endId = next.some((node) => node.nodeId === 'end') ? 'end_1' : 'end'
  const endNode: FlowGraphNode = {
    nodeId: endId,
    nodeType: PROCESS_NODE_TYPE.end,
    type: 'end',
    nodeName: '结束',
    nodeDisplayName: '结束',
    nodeFrom: '',
    nodeTo: [],
    nodeProperty: {},
    extra: {},
  }
  next.push(endNode)
  const terminals = next.filter((node) => node.type !== 'end' && getOutgoingTargets(node).length === 0)
  terminals.forEach((node) => {
    if (node.type === 'condition') {
      node.nodeProperty = { ...node.nodeProperty, defaultTransitionNodeId: endId }
      node.nodeTo = [...new Set([...getOutgoingTargets(node), endId])]
    } else {
      node.nodeTo = [endId]
    }
  })
  return next
}

/** 归一化 flow_json（兼容旧 nodes 与字符串 JSON） */
export const normalizeFlowJson = (rawFlow: unknown, legacyNodes?: unknown): FlowGraphNode[] => {
  const parsed = parseMaybeJson(rawFlow)
  let source: unknown[] = []
  if (Array.isArray(parsed)) {
    source = parsed
  } else if (isRecord(parsed)) {
    for (const candidate of [parsed.nodes, parsed.formData, parsed.flowNodes, parsed.flow_nodes]) {
      const candidateParsed = parseMaybeJson(candidate)
      if (Array.isArray(candidateParsed)) {
        source = candidateParsed
        break
      }
    }
  }
  let nodes = source
    .map(normalizeNode)
    .filter((node): node is FlowGraphNode => Boolean(node))
  if (!nodes.length) {
    nodes = convertLegacyNodes(legacyNodes)
  }
  if (!nodes.length) {
    nodes = createDefaultFlowNodes()
  }
  nodes = ensureEndNode(nodes).map((node) => {
    const withTo = node.type === 'condition' ? syncConditionNodeTo(node) : node
    return withTo
  })
  nodes = recomputeNodeFrom(nodes)
  return layoutFlowNodes(nodes)
}

/** 新建流程默认节点：发起 → 审批 → 结束 */
export const createDefaultFlowNodes = (): FlowGraphNode[] => [
  {
    nodeId: 'start',
    nodeType: PROCESS_NODE_TYPE.start,
    type: 'start',
    nodeName: '发起人',
    nodeDisplayName: '发起人',
    nodeFrom: '',
    nodeTo: ['approval'],
    nodeX: 56,
    nodeY: 56,
    nodeProperty: {
      allowWithdrawOneNode: true,
      allowWithdrawMultipleNodes: false,
      allowPromoterUrge: true,
      fieldPrems: [],
    },
    extra: {},
  },
  {
    nodeId: 'approval',
    nodeType: PROCESS_NODE_TYPE.approval,
    type: 'approval',
    nodeName: '审批人',
    nodeDisplayName: '审批人',
    nodeFrom: 'start',
    nodeTo: ['end'],
    nodeX: 268,
    nodeY: 66,
    nodeProperty: {
      ...DEFAULT_HANDLER_PROPERTY,
      assigneeList: [],
      fieldPrems: [],
    },
    extra: {},
  },
  {
    nodeId: 'end',
    nodeType: PROCESS_NODE_TYPE.end,
    type: 'end',
    nodeName: '结束',
    nodeDisplayName: '结束',
    nodeFrom: 'approval',
    nodeTo: [],
    nodeX: 480,
    nodeY: 56,
    nodeProperty: {},
    extra: {},
  },
]

const createUniqueNodeId = (type: FlowNodeKey, nodes: FlowGraphNode[]): string => {
  const base =
    type === 'start'
      ? 'start'
      : type === 'end'
        ? 'end'
        : type === 'approval'
          ? 'approval'
          : type === 'handle'
            ? 'handle'
            : type === 'update_data'
              ? 'update'
              : type === 'parallel_fork'
                ? 'fork'
                : type === 'parallel_join'
                  ? 'join'
                  : type === 'delay'
                    ? 'delay'
                    : type === 'subflow'
                      ? 'subflow'
                      : type === 'external_request'
                        ? 'external'
          : type === 'cc'
            ? 'cc'
            : 'condition'
  const used = new Set(nodes.map((node) => node.nodeId))
  if (!used.has(base)) return base
  let index = 2
  while (used.has(`${base}_${index}`)) index += 1
  return `${base}_${index}`
}

const createNewNodeObject = (
  type: FlowNodeKey,
  nodes: FlowGraphNode[],
  x?: number,
  y?: number,
): FlowGraphNode => {
  const nodeId = createUniqueNodeId(type, nodes)
  const meta = FLOW_NODE_TYPE_META[type]
  const nodeProperty: FlowNodeProperty =
    type === 'approval'
      ? {
          ...DEFAULT_HANDLER_PROPERTY,
          assigneeList: [],
          fieldPrems: [],
        }
      : type === 'handle'
        ? {
            ...DEFAULT_HANDLER_PROPERTY,
            assigneeList: [],
            allowReject: false,
            requiredFields: [],
            fieldPrems: [],
          }
        : type === 'update_data'
          ? {
              updateConfig: {
                record_ref: 'current',
                mapping: [],
              },
            }
        : type === 'delay'
          ? {
              delayConfig: {
                timingMode: 'duration',
                durationSeconds: 3600,
                dueAt: '',
              },
            }
        : type === 'subflow'
          ? {
              subflowConfig: {
                inputMapping: [],
                outputMapping: [],
                rejectNextNodeId: '',
                closeNextNodeId: '',
                timeoutNextNodeId: '',
                timeoutSeconds: 0,
              },
            }
        : type === 'external_request'
          ? {
              externalRequestConfig: {
                timeoutSeconds: 5,
                requestMapping: [],
                responseMapping: [],
                failureMode: 'pause',
                failureNextNodeId: '',
              },
            }
        : type === 'parallel_fork' || type === 'parallel_join'
          ? {
              joinMode: 'all',
              requiredCount: 0,
              ...(type === 'parallel_fork'
                ? { joinNodeId: '' }
                : { forkNodeId: '' }),
            }
      : type === 'start'
        ? normalizeNodeProperty({}, {}, 'start', [])
        : type === 'condition'
          ? {
              groupRelation: true,
              defaultTransitionNodeId: '',
              groupConditions: [
                {
                  groupId: `group_1_${Date.now().toString(36)}`,
                  groupName: '条件组1',
                  weight: 1,
                  condRelation: true,
                  conditionList: [],
                  targetNodeId: '',
                },
              ],
            }
          : type === 'cc'
            ? { assigneeList: [], fieldPrems: [] }
            : {}
  return {
    nodeId,
    nodeType: nodeTypeToNumeric(type),
    type,
    nodeName: meta.defaultName,
    nodeDisplayName: meta.defaultName,
    nodeFrom: '',
    nodeTo: type === 'end' ? [] : ['end'],
    ...(x !== undefined ? { nodeX: x } : {}),
    ...(y !== undefined ? { nodeY: y } : {}),
    nodeProperty,
    extra: {},
  }
}

/** 添加节点并自动接入流程，返回新节点列表与节点 ID */
export const addFlowNode = (
  nodes: FlowGraphNode[],
  type: FlowNodeKey,
  placement: { afterNodeId?: string; x?: number; y?: number } = {},
): { nodes: FlowGraphNode[]; addedNodeId: string } => {
  if ((type === 'start' || type === 'end') && nodes.some((node) => node.type === type)) {
    return { nodes, addedNodeId: '' }
  }
  const endNode = nodes.find((node) => node.type === 'end')
  const endId = endNode?.nodeId || 'end'
  const newNode = createNewNodeObject(type, nodes, placement.x, placement.y)
  const next = nodes.map((node) => ({
    ...node,
    nodeProperty: { ...node.nodeProperty },
    nodeTo: [...node.nodeTo],
  }))
  const afterNode =
    next.find((node) => node.nodeId === placement.afterNodeId && node.type !== 'end') ||
    next
      .slice()
      .reverse()
      .find((node) => node.type !== 'end' && node.type !== 'start')
  if (afterNode?.type === 'parallel_fork') {
    return { nodes, addedNodeId: '' }
  }
  if (newNode.nodeX === undefined || newNode.nodeY === undefined) {
    const position = findOpenNodePosition(next, afterNode)
    newNode.nodeX = position.x
    newNode.nodeY = position.y
  }
  const insertIndex = Math.max(0, next.findIndex((node) => node.type === 'end'))
  if (type === 'start') {
    newNode.nodeTo = [next.find((node) => node.type !== 'start' && node.type !== 'end')?.nodeId || endId]
    next.unshift(newNode)
  } else if (type === 'end') {
    const terminals = next.filter((node) => node.type !== 'end' && getOutgoingTargets(node).length === 0)
    terminals.forEach((node) => {
      if (node.type === 'condition') {
        node.nodeProperty = { ...node.nodeProperty, defaultTransitionNodeId: newNode.nodeId }
        node.nodeTo = [...new Set([...getOutgoingTargets(node), newNode.nodeId])]
      } else {
        node.nodeTo = [newNode.nodeId]
      }
    })
    next.push(newNode)
  } else {
    if (afterNode) {
      const previousTargets = getPrimaryOutgoingTargets(afterNode)
      if (afterNode.type === 'condition') {
        const emptyGroup = (afterNode.nodeProperty.groupConditions || []).find((group) => !group.targetNodeId)
        if (emptyGroup) {
          emptyGroup.targetNodeId = newNode.nodeId
        } else {
          afterNode.nodeProperty.defaultTransitionNodeId = newNode.nodeId
        }
        newNode.nodeTo = [endId]
        afterNode.nodeTo = [...new Set([...getOutgoingTargets(afterNode), newNode.nodeId])]
      } else {
        afterNode.nodeTo = [newNode.nodeId]
        newNode.nodeTo = previousTargets.length ? previousTargets : [endId]
      }
    } else {
      newNode.nodeTo = [endId]
      const lastBeforeEnd = next[Math.max(0, insertIndex - 1)]
      if (lastBeforeEnd && lastBeforeEnd.type !== 'start') {
        if (lastBeforeEnd.type === 'condition') {
          lastBeforeEnd.nodeProperty = {
            ...lastBeforeEnd.nodeProperty,
            defaultTransitionNodeId: newNode.nodeId,
          }
          lastBeforeEnd.nodeTo = [...new Set([...getOutgoingTargets(lastBeforeEnd), newNode.nodeId])]
        } else {
          lastBeforeEnd.nodeTo = [newNode.nodeId]
        }
      }
    }
    next.splice(insertIndex, 0, newNode)
  }
  return { nodes: recomputeNodeFrom(next), addedNodeId: newNode.nodeId }
}

/** 删除节点及其前后连线，不自动桥接（开始/结束节点不可删除） */
export const deleteFlowNode = (nodes: FlowGraphNode[], nodeId: string): FlowGraphNode[] => {
  const target = nodes.find((node) => node.nodeId === nodeId)
  if (!target || target.type === 'start' || target.type === 'end') return nodes
  const next = nodes
    .filter((node) => node.nodeId !== nodeId)
    .map((node) => {
      const removedEdgeIds: string[] = []
      if (node.type === 'condition') {
        const groups = (node.nodeProperty.groupConditions || []).map((group) => {
          const removed = group.targetNodeId === nodeId
          if (removed) removedEdgeIds.push(`${node.nodeId}-group-${group.groupId}`)
          return {
            ...group,
            targetNodeId: removed ? '' : group.targetNodeId,
            conditionList: (group.conditionList || []).filter((item) => item.field !== nodeId),
          }
        })
        const removedDefault = node.nodeProperty.defaultTransitionNodeId === nodeId
        if (removedDefault) removedEdgeIds.push(`${node.nodeId}-default`)
        const defaultTransitionNodeId = removedDefault
          ? ''
          : node.nodeProperty.defaultTransitionNodeId
        const updated: FlowGraphNode = {
          ...node,
          nodeProperty: { ...node.nodeProperty, groupConditions: groups, defaultTransitionNodeId },
        }
        return removeRoutes(syncConditionNodeTo(updated), removedEdgeIds)
      }
      const removedLinear = node.nodeTo.includes(nodeId)
      if (removedLinear) {
        removedEdgeIds.push(`${node.nodeId}-to-${nodeId}`)
      }
      let updated: FlowGraphNode = removedLinear
        ? { ...node, nodeTo: node.nodeTo.filter((id) => id !== nodeId) }
        : node
      if (node.type === 'subflow' && node.nodeProperty.subflowConfig) {
        const config = node.nodeProperty.subflowConfig
        const rejectRemoved = config.rejectNextNodeId === nodeId
        const closeRemoved = config.closeNextNodeId === nodeId
        const timeoutRemoved = config.timeoutNextNodeId === nodeId
        if (rejectRemoved) {
          removedEdgeIds.push(`${node.nodeId}-subflow-reject`)
        }
        if (closeRemoved) {
          removedEdgeIds.push(`${node.nodeId}-subflow-close`)
        }
        if (timeoutRemoved) {
          removedEdgeIds.push(`${node.nodeId}-subflow-timeout`)
        }
        if (rejectRemoved || closeRemoved || timeoutRemoved) {
          updated = {
            ...updated,
            nodeProperty: {
              ...updated.nodeProperty,
              subflowConfig: {
                ...config,
                rejectNextNodeId: rejectRemoved
                  ? ''
                  : config.rejectNextNodeId,
                closeNextNodeId: closeRemoved
                  ? ''
                  : config.closeNextNodeId,
                timeoutNextNodeId: timeoutRemoved
                  ? ''
                  : config.timeoutNextNodeId,
              },
            },
          }
        }
      }
      if (
        node.type === 'external_request' &&
        node.nodeProperty.externalRequestConfig?.failureNextNodeId === nodeId
      ) {
        removedEdgeIds.push(`${node.nodeId}-external-failure`)
        updated = {
          ...updated,
          nodeProperty: {
            ...updated.nodeProperty,
            externalRequestConfig: {
              ...node.nodeProperty.externalRequestConfig,
              failureNextNodeId: '',
            },
          },
        }
      }
      if (updated === node) return node
      return removeRoutes(updated, removedEdgeIds)
    })
  return recomputeNodeFrom(next)
}

const removeRoutes = (node: FlowGraphNode, edgeIds: string[]): FlowGraphNode => {
  if (!node.extra.edgeRoutes || edgeIds.length === 0) return node
  const routes = normalizeFlowEdgeRoutes(node.extra.edgeRoutes)
  edgeIds.forEach((edgeId) => delete routes[edgeId])
  const extra = { ...node.extra }
  if (Object.keys(routes).length > 0) {
    extra.edgeRoutes = routes
  } else {
    delete extra.edgeRoutes
  }
  return { ...node, extra }
}

export const updateFlowNode = (
  nodes: FlowGraphNode[],
  nodeId: string,
  updater: (node: FlowGraphNode) => FlowGraphNode,
): FlowGraphNode[] => {
  const next = nodes.map((node) => {
    if (node.nodeId !== nodeId) return node
    const updated = updater(node)
    return updated.type === 'condition' ? syncConditionNodeTo(updated) : updated
  })
  return recomputeNodeFrom(next)
}

/** 更新普通节点的下一节点（线性连线） */
export const setNodeNextTarget = (
  nodes: FlowGraphNode[],
  nodeId: string,
  targetNodeId: string,
): FlowGraphNode[] =>
  updateFlowNode(nodes, nodeId, (node) => {
    if (node.type === 'end') return node
    if (node.type === 'parallel_fork') {
      return {
        ...node,
        nodeTo: targetNodeId
          ? [...new Set([...node.nodeTo.filter(Boolean), targetNodeId])]
          : [],
      }
    }
    return { ...node, nodeTo: targetNodeId ? [targetNodeId] : [] }
  })

/** 更新普通节点出线的画布形状 */
export const setNodeLineShape = (
  nodes: FlowGraphNode[],
  nodeId: string,
  lineShape: FlowLineShape,
): FlowGraphNode[] =>
  updateFlowNode(nodes, nodeId, (node) => {
    if (node.type === 'condition' || node.type === 'end') return node
    return {
      ...node,
      nodeProperty: { ...node.nodeProperty, transitionLineShape: lineShape },
    }
  })

/** 更新条件节点某个条件组的流转目标 */
export const setConditionBranchTarget = (
  nodes: FlowGraphNode[],
  nodeId: string,
  groupId: string,
  targetNodeId: string,
): FlowGraphNode[] =>
  updateFlowNode(nodes, nodeId, (node) => {
    if (node.type !== 'condition') return node
    const groups = (node.nodeProperty.groupConditions || []).map((group) =>
      group.groupId === groupId ? { ...group, targetNodeId } : group,
    )
    return { ...node, nodeProperty: { ...node.nodeProperty, groupConditions: groups } }
  })

/** 更新条件节点默认（else）分支目标 */
export const setConditionDefaultTarget = (
  nodes: FlowGraphNode[],
  nodeId: string,
  targetNodeId: string,
): FlowGraphNode[] =>
  updateFlowNode(nodes, nodeId, (node) => {
    if (node.type !== 'condition') return node
    return {
      ...node,
      nodeProperty: { ...node.nodeProperty, defaultTransitionNodeId: targetNodeId },
    }
  })

/** 更新条件节点某个条件组出线的画布形状 */
export const setConditionBranchLineShape = (
  nodes: FlowGraphNode[],
  nodeId: string,
  groupId: string,
  lineShape: FlowLineShape,
): FlowGraphNode[] =>
  updateFlowNode(nodes, nodeId, (node) => {
    if (node.type !== 'condition') return node
    const groups = (node.nodeProperty.groupConditions || []).map((group) =>
      group.groupId === groupId ? { ...group, lineShape } : group,
    )
    return { ...node, nodeProperty: { ...node.nodeProperty, groupConditions: groups } }
  })

/** 更新条件节点默认分支出线的画布形状 */
export const setConditionDefaultLineShape = (
  nodes: FlowGraphNode[],
  nodeId: string,
  lineShape: FlowLineShape,
): FlowGraphNode[] =>
  updateFlowNode(nodes, nodeId, (node) => {
    if (node.type !== 'condition') return node
    return {
      ...node,
      nodeProperty: { ...node.nodeProperty, defaultTransitionLineShape: lineShape },
    }
  })

export type FlowCanvasEdge = {
  id: string
  source: string
  target: string
  label?: string
  kind:
    | 'linear'
    | 'condition'
    | 'default'
    | 'subflow-reject'
    | 'subflow-close'
    | 'subflow-timeout'
    | 'external-failure'
  lineShape: FlowLineShape
  route?: FlowEdgeRoute
}

export const getFlowEdges = (nodes: FlowGraphNode[]): FlowCanvasEdge[] => {
  const nodeMap = new Map(nodes.map((node) => [node.nodeId, node]))
  const edges: FlowCanvasEdge[] = []
  const seen = new Set<string>()
  const pushEdge = (edge: FlowCanvasEdge) => {
    const key = `${edge.source}->${edge.target}:${edge.kind}:${edge.label || ''}`
    if (seen.has(key) || !nodeMap.has(edge.target) || edge.source === edge.target) return
    seen.add(key)
    const route = normalizeFlowEdgeRoutes(nodeMap.get(edge.source)?.extra.edgeRoutes)[edge.id]
    if (route) edge.route = route
    edges.push(edge)
  }
  nodes.forEach((node) => {
    if (node.type === 'condition') {
      const prop = node.nodeProperty
      ;(prop.groupConditions || []).forEach((group, index) => {
        if (group.targetNodeId) {
          pushEdge({
            id: `${node.nodeId}-group-${group.groupId}`,
            source: node.nodeId,
            target: group.targetNodeId,
            label: group.groupName || `条件${index + 1}`,
            kind: 'condition',
            lineShape: normalizeFlowLineShape(group.lineShape),
          })
        }
      })
      if (prop.defaultTransitionNodeId) {
        pushEdge({
          id: `${node.nodeId}-default`,
          source: node.nodeId,
          target: prop.defaultTransitionNodeId,
          label: '其他情况',
          kind: 'default',
          lineShape: normalizeFlowLineShape(prop.defaultTransitionLineShape),
        })
      }
      node.nodeTo.forEach((targetId) => {
        const covered = getOutgoingTargets(node).includes(targetId)
        if (!covered) {
          pushEdge({
            id: `${node.nodeId}-to-${targetId}`,
            source: node.nodeId,
            target: targetId,
            kind: 'linear',
            lineShape: 'straight',
          })
        }
      })
    } else {
      node.nodeTo.forEach((targetId) => {
        pushEdge({
          id: `${node.nodeId}-to-${targetId}`,
          source: node.nodeId,
          target: targetId,
          kind: 'linear',
          lineShape: normalizeFlowLineShape(node.nodeProperty.transitionLineShape),
        })
      })
      if (node.type === 'subflow' && node.nodeProperty.subflowConfig) {
        const config = node.nodeProperty.subflowConfig
        ;[
          {
            kind: 'subflow-reject' as const,
            field: 'reject',
            label: '驳回走向',
            target: config.rejectNextNodeId,
          },
          {
            kind: 'subflow-close' as const,
            field: 'close',
            label: '关闭走向',
            target: config.closeNextNodeId,
          },
          {
            kind: 'subflow-timeout' as const,
            field: 'timeout',
            label: '超时走向',
            target: config.timeoutNextNodeId,
          },
        ].forEach((item) => {
          if (!item.target) return
          pushEdge({
            id: `${node.nodeId}-subflow-${item.field}`,
            source: node.nodeId,
            target: item.target,
            label: item.label,
            kind: item.kind,
            lineShape: normalizeFlowLineShape(
              node.nodeProperty.transitionLineShape,
            ),
          })
        })
      }
      if (node.type === 'external_request') {
        const config = node.nodeProperty.externalRequestConfig
        if (config?.failureMode === 'route' && config.failureNextNodeId) {
          pushEdge({
            id: `${node.nodeId}-external-failure`,
            source: node.nodeId,
            target: config.failureNextNodeId,
            label: '失败走向',
            kind: 'external-failure',
            lineShape: normalizeFlowLineShape(
              node.nodeProperty.transitionLineShape,
            ),
          })
        }
      }
    }
  })
  return edges
}

/** 删除画布连线：线性连线移除流转关系，条件连线清空分支目标并清理折点配置 */
export const deleteFlowEdge = (
  nodes: FlowGraphNode[],
  edge: Pick<FlowCanvasEdge, 'id' | 'source' | 'target' | 'kind'>,
): FlowGraphNode[] => {
  const next = nodes.map((node) => {
    if (node.nodeId !== edge.source) return node
    const routes = normalizeFlowEdgeRoutes(node.extra.edgeRoutes)
    delete routes[edge.id]
    const extra = { ...node.extra }
    if (Object.keys(routes).length > 0) {
      extra.edgeRoutes = routes
    } else {
      delete extra.edgeRoutes
    }
    if (node.type === 'condition') {
      if (edge.kind === 'condition') {
        const groups = (node.nodeProperty.groupConditions || []).map((group) => {
          const groupEdgeId = `${node.nodeId}-group-${group.groupId}`
          return groupEdgeId === edge.id ? { ...group, targetNodeId: '' } : group
        })
        return syncConditionNodeTo({
          ...node,
          nodeProperty: { ...node.nodeProperty, groupConditions: groups },
          extra,
        })
      }
      if (edge.kind === 'default') {
        return syncConditionNodeTo({
          ...node,
          nodeProperty: { ...node.nodeProperty, defaultTransitionNodeId: '' },
          extra,
        })
      }
      return syncConditionNodeTo({
        ...node,
        nodeTo: node.nodeTo.filter((targetId) => targetId !== edge.target),
        extra,
      })
    }
    if (node.type === 'subflow' && node.nodeProperty.subflowConfig) {
      const config = node.nodeProperty.subflowConfig
      if (edge.kind === 'subflow-reject') {
        return {
          ...node,
          nodeProperty: {
            ...node.nodeProperty,
            subflowConfig: { ...config, rejectNextNodeId: '' },
          },
          extra,
        }
      }
      if (edge.kind === 'subflow-close') {
        return {
          ...node,
          nodeProperty: {
            ...node.nodeProperty,
            subflowConfig: { ...config, closeNextNodeId: '' },
          },
          extra,
        }
      }
      if (edge.kind === 'subflow-timeout') {
        return {
          ...node,
          nodeProperty: {
            ...node.nodeProperty,
            subflowConfig: { ...config, timeoutNextNodeId: '' },
          },
          extra,
        }
      }
    }
    if (
      node.type === 'external_request' &&
      node.nodeProperty.externalRequestConfig &&
      edge.kind === 'external-failure'
    ) {
      return {
        ...node,
        nodeProperty: {
          ...node.nodeProperty,
          externalRequestConfig: {
            ...node.nodeProperty.externalRequestConfig,
            failureNextNodeId: '',
          },
        },
        extra,
      }
    }
    if (edge.kind === 'linear') {
      return {
        ...node,
        nodeTo: node.nodeTo.filter((targetId) => targetId !== edge.target),
        extra,
      }
    }
    return { ...node, extra }
  })
  return recomputeNodeFrom(next)
}

/** 获取可配置字段（含条件使用的系统字段） */
export const getConditionFieldOptions = (formJson: ProcessFormJson) => {
  const fields = getFormFieldDescriptors(formJson).map((descriptor) => ({
    field: descriptor.field,
    label: descriptor.label,
    type: descriptor.type,
    options: descriptor.options,
    system: false,
  }))
  const systemFields = SYSTEM_CONDITION_FIELDS.map((item) => ({
    field: item.field,
    label: item.label,
    type: item.type,
    options: [],
    system: true,
  }))
  return [...fields, ...systemFields]
}

export const getOperatorsForFieldType = (fieldType: string | undefined): FlowConditionOperator[] => {
  switch (fieldType) {
    case 'number':
    case 'calculate':
    case 'stat':
    case 'rate':
    case 'date':
    case 'datetime':
      return ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'empty', 'not_empty']
    case 'select':
    case 'radio':
    case 'switch':
    case 'attachment':
    case 'lookup':
      return ['eq', 'neq', 'empty', 'not_empty']
    case 'checkbox':
      return ['contains', 'not_contains', 'in', 'empty', 'not_empty']
    case 'member':
    case 'department':
      return ['eq', 'neq', 'contains', 'not_contains', 'empty', 'not_empty']
    case 'input':
    case 'textarea':
    default:
      return ['eq', 'neq', 'contains', 'not_contains', 'empty', 'not_empty']
  }
}

export const createConditionGroup = (existing: FlowConditionGroup[]): FlowConditionGroup => {
  const index = existing.length + 1
  return {
    groupId: `group_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    groupName: `条件组${index}`,
    weight: index,
    condRelation: true,
    conditionList: [],
    targetNodeId: '',
  }
}

export const createConditionItem = (fieldType = 'input', field = ''): FlowConditionItem => {
  const allowed = getOperatorsForFieldType(fieldType)
  return {
    id: `cond_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    field,
    type: fieldType,
    op: allowed[0] || 'eq',
    value: '',
  }
}

export const getConditionValueText = (item: FlowConditionItem): string => {
  if (item.op === 'empty' || item.op === 'not_empty') {
    return '（无需填写）'
  }
  if (Array.isArray(item.value)) {
    return item.value.map((value) => String(value)).join('、')
  }
  if (item.value === null || item.value === undefined || item.value === '') {
    return '未填写'
  }
  return String(item.value)
}

export const getNodeSummary = (
  node: FlowGraphNode,
  fieldLabelMap: Map<string, string>,
  userNameMap?: Map<string, string>,
  roleNameMap?: Map<string, string>,
  deptNameMap?: Map<string, string>,
): string => {
  if (node.type === 'start') return '提单人填写表单并发起流程'
  if (node.type === 'end') return '流程完成并归档'
  if (node.type === 'handle') {
    const actorSummary = getNodeSummary(
      { ...node, type: 'approval' },
      fieldLabelMap,
      userNameMap,
      roleNameMap,
      deptNameMap,
    )
    const requiredCount = (node.nodeProperty.requiredFields || []).length
    return `${actorSummary} · 必填 ${requiredCount} 项`
  }
  if (node.type === 'update_data') {
    const config = node.nodeProperty.updateConfig
    const mappingCount = config?.mapping?.length || 0
    return config?.target_entity_id
      ? `更新实体 #${config.target_entity_id} · ${mappingCount} 条字段映射`
      : '数据更新（未配置目标实体）'
  }
  if (node.type === 'delay') {
    const config = node.nodeProperty.delayConfig
    if (config?.timingMode === 'absolute') {
      return config.dueAt
        ? `等待到 ${config.dueAt}`
        : '延时等待（未指定时刻）'
    }
    return config?.durationSeconds
      ? `等待 ${config.durationSeconds} 秒`
      : '延时等待（未配置时长）'
  }
  if (node.type === 'subflow') {
    const config = node.nodeProperty.subflowConfig
    if (!config?.flowId) return '子流程（未选择流程）'
    if (!config.flowVersionId) return `子流程 #${config.flowId}（未固定发布版本）`
    return `同步子流程 #${config.flowId} · 版本 #${config.flowVersionId}`
  }
  if (node.type === 'external_request') {
    const config = node.nodeProperty.externalRequestConfig
    if (!config?.connectionId || !config.operationId) {
      return '外部请求（未配置连接或操作）'
    }
    const failure = config.failureMode === 'route'
      ? `失败转 ${config.failureNextNodeId || '未配置节点'}`
      : '失败暂停'
    return `连接 #${config.connectionId} · 操作 #${config.operationId} · 超时 ${config.timeoutSeconds} 秒 · ${failure}`
  }
  if (node.type === 'parallel_fork') {
    const targetCount = getOutgoingTargets(node).length
    return targetCount > 1
      ? `并行创建 ${targetCount} 个分支 · 全部完成后汇合`
      : `并行分叉（需至少 2 个分支，当前 ${targetCount} 个）`
  }
  if (node.type === 'parallel_join') {
    return node.nodeProperty.forkNodeId
      ? `等待分叉节点「${node.nodeProperty.forkNodeId}」的全部分支`
      : '等待成对分叉的全部分支完成'
  }
  if (node.type === 'approval') {
    const prop = node.nodeProperty
    const handlerType = prop.handlerType ?? 4
    if (handlerType === 1) return '提单人处理'
    if (handlerType === 2) {
      if (prop.deptSourceType === 2) {
        const names = (prop.customDepts || []).map((item) => {
          const key = String(item.deptId)
          return deptNameMap?.get(key) || item.name || `部门 #${item.deptId}`
        })
        return names.length ? `部门负责人：${names.join('、')}` : '部门负责人（未选择部门）'
      }
      if (prop.deptSourceType === 3) {
        return prop.formDeptFieldId
          ? `表单部门负责人：${fieldLabelMap.get(prop.formDeptFieldId) || prop.formDeptFieldId}`
          : '表单部门负责人（未选择字段）'
      }
      if (prop.deptSourceType === 4) return '上一节点处理人部门负责人'
      return '发起人部门负责人'
    }
    if (handlerType === 6) {
      const ids = prop.formMemberFieldIds || []
      return ids.length
        ? `表单人员：${ids.map((id) => fieldLabelMap.get(id) || id).join('、')}`
        : '表单人员控件（未选择字段）'
    }
    if (handlerType === 3) return '运行时自由选择处理人'
    const assignees = prop.assigneeList || []
    if (!assignees.length) return '指定人员 / 角色（未配置）'
    return assignees
      .map((item) => {
        const key = String(item.targetId)
        if (item.type === 2) return `角色：${roleNameMap?.get(key) || item.name || `#${item.targetId}`}`
        if (item.type === 4) return `部门：${deptNameMap?.get(key) || item.name || `#${item.targetId}`}`
        return `成员：${userNameMap?.get(key) || item.name || `#${item.targetId}`}`
      })
      .join('、')
  }
  if (node.type === 'cc') {
    const assignees = node.nodeProperty.assigneeList || []
    if (!assignees.length) return '抄送对象（未配置）'
    return assignees
      .map((item) => {
        const key = String(item.targetId)
        if (item.type === 2) return `角色：${roleNameMap?.get(key) || item.name || `#${item.targetId}`}`
        if (item.type === 4) return `部门：${deptNameMap?.get(key) || item.name || `#${item.targetId}`}`
        return `成员：${userNameMap?.get(key) || item.name || `#${item.targetId}`}`
      })
      .join('、')
  }
  const groups = node.nodeProperty.groupConditions || []
  if (!groups.length) return '条件分支（未配置）'
  const conditions = groups.flatMap((group) => group.conditionList || [])
  if (!conditions.length) return '条件分支（未配置条件）'
  return `${groups.length} 个条件组 · ${conditions.length} 个条件`
}

export interface FillConfigValidationFinding {
  message: string
  path: string
}

/** 校验填单设置，并保留可直接聚焦的配置路径。 */
export const inspectFillConfig = (fill: FillConfig): FillConfigValidationFinding[] => {
  const findings: FillConfigValidationFinding[] = []
  const personnel = fill.personnel
  if (
    personnel.scope === 'specific' &&
    personnel.scopeUserIds.length === 0 &&
    personnel.scopeDepartmentIds.length === 0
  ) {
    findings.push({
      message: '填单范围选择「特定对象」时，至少选择一名成员或一个部门',
      path: 'fill_json.personnel.scopeAssigneeList',
    })
  }
  if (
    personnel.detailView === 'specific' &&
    personnel.detailViewUserIds.length === 0 &&
    personnel.detailViewDepartmentIds.length === 0
  ) {
    findings.push({
      message: '明细查看权限选择「特定成员」时，至少选择一名成员或一个部门',
      path: 'fill_json.personnel.detailViewAssigneeList',
    })
  }
  if (
    personnel.appDetailDownload &&
    personnel.appDetailDownloadScope === 'specific' &&
    personnel.appDetailDownloadUserIds.length === 0 &&
    personnel.appDetailDownloadDepartmentIds.length === 0
  ) {
    findings.push({
      message: '应用端明细下载选择「特定成员」时，至少选择一名成员或一个部门',
      path: 'fill_json.personnel.appDetailDownloadAssigneeList',
    })
  }
  const settings = fill.fillSettings
  for (const [key, path] of [
    ['totalCount', 'fill_json.fillSettings.totalCount'],
    ['perUserLimit', 'fill_json.fillSettings.perUserLimit'],
    ['dailyLimit', 'fill_json.fillSettings.dailyLimit'],
  ] as const) {
    if (settings[key] < 0) {
      findings.push({ message: '填写数量限制不能为负数', path })
    }
  }
  if (fill.submitSettings.redirectType === 'url' && !fill.submitSettings.redirectUrl.trim()) {
    findings.push({
      message: '提交后跳转选择「其他网页」时必须填写网页地址',
      path: 'fill_json.submitSettings.redirectUrl',
    })
  }
  if (
    fill.submitSettings.redirectType === 'url' &&
    fill.submitSettings.redirectUrl.trim() &&
    !/^https?:\/\//i.test(fill.submitSettings.redirectUrl.trim())
  ) {
    findings.push({
      message: '提交后跳转网页地址需以 http:// 或 https:// 开头',
      path: 'fill_json.submitSettings.redirectUrl',
    })
  }
  return findings
}

/** 校验填单设置（保存/发布共用，发布时已发布不可改；保存时接口会再次校验） */
export const validateFillConfig = (fill: FillConfig): string[] =>
  inspectFillConfig(fill).map((finding) => finding.message)

const validateConditionNode = (
  node: FlowGraphNode,
  formFieldMap: Map<string, { label: string; type: string }>,
  issues: string[],
  publish: boolean,
): void => {
  const groups = node.nodeProperty.groupConditions || []
  if (!groups.length) {
    if (publish) {
      issues.push(`条件节点「${node.nodeName}」至少需要一个条件组`)
    }
    return
  }
  groups.forEach((group, groupIndex) => {
    const label = group.groupName || `条件组${groupIndex + 1}`
    const conditions = group.conditionList || []
    if (!conditions.length && publish) {
      issues.push(`条件节点「${node.nodeName}」的「${label}」至少配置一个条件`)
    }
    conditions.forEach((condition) => {
      if (!condition.field) {
        if (publish) {
          issues.push(`条件节点「${node.nodeName}」的「${label}」存在未选择字段的条件`)
        }
        return
      }
      if (!formFieldMap.has(condition.field)) {
        issues.push(`条件节点「${node.nodeName}」引用了不存在的字段「${condition.field}」`)
      }
      if (
        publish &&
        condition.op !== 'empty' &&
        condition.op !== 'not_empty' &&
        (condition.value === undefined ||
          condition.value === null ||
          condition.value === '' ||
          (Array.isArray(condition.value) && condition.value.length === 0))
      ) {
        issues.push(`条件节点「${node.nodeName}」的「${label}」有条件的比较值未填写`)
      }
    })
    if (!group.targetNodeId && publish) {
      issues.push(`条件节点「${node.nodeName}」的「${label}」未配置流转目标`)
    }
  })
  if (!node.nodeProperty.defaultTransitionNodeId && publish) {
    issues.push(`条件节点「${node.nodeName}」未配置默认流转目标`)
  }
}

const hasCycle = (nodes: FlowGraphNode[]): boolean => {
  const adjacency = new Map<string, string[]>()
  nodes.forEach((node) => adjacency.set(node.nodeId, getOutgoingTargets(node)))
  const state = new Map<string, 0 | 1 | 2>()
  const visit = (nodeId: string): boolean => {
    const current = state.get(nodeId) || 0
    if (current === 1) return true
    if (current === 2) return false
    state.set(nodeId, 1)
    for (const target of adjacency.get(nodeId) || []) {
      if (adjacency.has(target) && visit(target)) return true
    }
    state.set(nodeId, 2)
    return false
  }
  return nodes.some((node) => visit(node.nodeId))
}

type ParallelAnalysisRegion = {
  fork: FlowGraphNode
  join: FlowGraphNode
  targets: string[]
  branches: Array<Set<string>>
}

const analyzeParallelNodes = (
  nodes: FlowGraphNode[],
  sourceEntityId?: number,
  sourceFieldIds: string[] = [],
): { regions: ParallelAnalysisRegion[]; issues: string[] } => {
  const issues: string[] = []
  const byId = new Map(nodes.map((node) => [node.nodeId, node]))
  const forks = nodes.filter((node) => node.type === 'parallel_fork')
  const joins = nodes.filter((node) => node.type === 'parallel_join')
  const regions: ParallelAnalysisRegion[] = []
  const joinOwners = new Map<string, string>()
  const memberOwners = new Map<string, string>()
  forks.forEach((fork) => {
    const targets = [...new Set(getOutgoingTargets(fork))]
    if (targets.length < 2) {
      issues.push(`分叉节点「${fork.nodeName}」至少需要两个分支出口`)
      return
    }
    const terminals = new Set<string>()
    const branches: Array<Set<string>> = []
    let branchInvalid = false
    targets.forEach((target) => {
      const members = new Set<string>()
      const queue = [target]
      const visited = new Set<string>()
      while (queue.length) {
        const key = queue.shift() as string
        if (visited.has(key)) continue
        visited.add(key)
        const node = byId.get(key)
        if (!node) {
          branchInvalid = true
          continue
        }
        if (node.type === 'parallel_join') {
          terminals.add(key)
          continue
        }
        if (node.type === 'end') {
          terminals.add(`end:${key}`)
          continue
        }
        if (node.type === 'parallel_fork') {
          issues.push(`当前版本不支持并行区内嵌套分叉节点「${node.nodeName}」`)
          branchInvalid = true
          continue
        }
        members.add(key)
        const next = getOutgoingTargets(node)
        if (!next.length) terminals.add(`end:${key}`)
        else queue.push(...next)
      }
      branches.push(members)
    })
    if (branchInvalid) return
    if (terminals.size !== 1) {
      issues.push(
        [...terminals].some((terminal) => terminal.startsWith('end:'))
          ? `分叉节点「${fork.nodeName}」存在提前结束或未闭合的分支`
          : `分叉节点「${fork.nodeName}」的各分支未进入同一个汇合节点`,
      )
      return
    }
    const terminal = [...terminals][0]
    const join = byId.get(terminal)
    if (!join || join.type !== 'parallel_join') {
      issues.push(`分叉节点「${fork.nodeName}」存在提前结束或未闭合的分支`)
      return
    }
    for (let first = 0; first < branches.length; first += 1) {
      for (let second = first + 1; second < branches.length; second += 1) {
        for (const member of branches[first]) {
          if (branches[second].has(member)) {
            const shared = byId.get(member)
            issues.push(
              `分叉节点「${fork.nodeName}」的两个分支在汇合前提前合并到「${shared?.nodeName || member}」`,
            )
            return
          }
        }
      }
    }
    const members = new Set(branches.flatMap((branchMembers) => [...branchMembers]))
    nodes.forEach((source) => {
      getOutgoingTargets(source).forEach((target) => {
        if (
          members.has(target) &&
          source.nodeId !== fork.nodeId &&
          !members.has(source.nodeId)
        ) {
          issues.push(
            `节点「${source.nodeName}」不能从并行区外跳入分支节点「${byId.get(target)?.nodeName || target}」`,
          )
        }
        if (
          target === join.nodeId &&
          source.nodeId !== fork.nodeId &&
          !members.has(source.nodeId)
        ) {
          issues.push(`节点「${source.nodeName}」不能从并行区外跳入汇合节点「${join.nodeName}」`)
        }
      })
    })
    if (fork.nodeProperty.joinMode && fork.nodeProperty.joinMode !== 'all') {
      issues.push(`分叉节点「${fork.nodeName}」当前仅支持全部分支完成`)
    }
    if (join.nodeProperty.joinMode && join.nodeProperty.joinMode !== 'all') {
      issues.push(`汇合节点「${join.nodeName}」当前仅支持全部分支完成`)
    }
    const requiredCountIssue = (
      node: FlowGraphNode,
      branchCount: number,
    ): string | null => {
      const raw = node.nodeProperty.requiredCount
      if (raw === undefined || raw === null) return null
      if (
        typeof raw !== 'number' ||
        !Number.isInteger(raw) ||
        raw < 0
      ) {
        return `节点「${node.nodeName}」的 requiredCount 必须是非负整数`
      }
      if (raw !== 0 && raw !== branchCount) {
        return `节点「${node.nodeName}」的完成数量必须等于分支数 ${branchCount}`
      }
      return null
    }
    const forkCountIssue = requiredCountIssue(fork, targets.length)
    if (forkCountIssue) issues.push(forkCountIssue)
    const joinCountIssue = requiredCountIssue(join, targets.length)
    if (joinCountIssue) issues.push(joinCountIssue)
    if (fork.nodeProperty.joinNodeId && fork.nodeProperty.joinNodeId !== join.nodeId) {
      issues.push(`分叉节点「${fork.nodeName}」配置的汇合节点与实际配对不一致`)
    }
    if (join.nodeProperty.forkNodeId && join.nodeProperty.forkNodeId !== fork.nodeId) {
      issues.push(`汇合节点「${join.nodeName}」配置的分叉节点与实际配对不一致`)
    }
    if (joinOwners.has(join.nodeId)) {
      issues.push(`汇合节点「${join.nodeName}」不能同时配对多个分叉节点`)
    }
    joinOwners.set(join.nodeId, fork.nodeId)
    for (const members of branches) {
      for (const member of members) {
        if (memberOwners.has(member)) {
          issues.push(
            `节点「${byId.get(member)?.nodeName || member}」同时位于多个并行区`,
          )
        }
        memberOwners.set(member, fork.nodeId)
      }
    }
    const writesByBranch = branches.map((members) => {
      const writes = new Set<string>()
      members.forEach((member) => {
        const node = byId.get(member)
        if (!node) return
        if (node.type === 'approval' || node.type === 'handle') {
          const fieldPermissions = node.nodeProperty.fieldPrems || []
          if (fieldPermissions.length === 0) {
            sourceFieldIds.forEach((fieldId) => writes.add(`field:${fieldId}`))
          } else {
            fieldPermissions.forEach((permission) => {
              if (permission.perm === 'E' && permission.fieldId) {
                writes.add(`field:${permission.fieldId}`)
              }
            })
          }
        }
        if (node.type === 'update_data') {
          const config = node.nodeProperty.updateConfig
          ;(node.nodeProperty.updateConfig?.mapping || []).forEach((mapping) => {
            if (mapping.target) {
              const targetEntityId = config?.target_entity_id || 0
              writes.add(
                sourceEntityId && targetEntityId === sourceEntityId
                  ? `field:${mapping.target}`
                  : `entity:${targetEntityId}:${mapping.target}`,
              )
            }
          })
        }
        if (node.type === 'external_request') {
          ;(
            node.nodeProperty.externalRequestConfig?.responseMapping || []
          ).forEach((mapping) => {
            if (mapping.target) {
              writes.add(`field:${mapping.target}`)
            }
          })
        }
      })
      return writes
    })
    const writeOwners = new Map<string, number>()
    writesByBranch.forEach((writes, branchIndex) => {
      writes.forEach((field) => {
        const owner = writeOwners.get(field)
        if (owner !== undefined && owner !== branchIndex) {
          const label = field.startsWith('entity:')
            ? field.split(':').slice(2).join(':')
            : field.replace(/^field:/, '')
          issues.push(
            `并行区「${fork.nodeName} → ${join.nodeName}」的多个分支都会写字段「${label}」`,
          )
        } else {
          writeOwners.set(field, branchIndex)
        }
      })
    })
    regions.push({ fork, join, targets, branches })
  })
  joins.forEach((join) => {
    if (!joinOwners.has(join.nodeId)) {
      issues.push(`汇合节点「${join.nodeName}」没有唯一的成对分叉节点`)
    }
  })
  return { regions, issues }
}

/** 校验流程节点，mode=publish 时执行完整发布校验 */
export const validateFlowNodes = (
  nodes: FlowGraphNode[],
  formJson: ProcessFormJson,
  mode: 'save' | 'publish' = 'publish',
  options: { sourceEntityId?: number; currentFlowId?: number } = {},
): string[] => {
  const issues: string[] = []
  if (!nodes.length) {
    issues.push('流程节点不能为空')
    return issues
  }
  const idSet = new Set<string>()
  nodes.forEach((node) => {
    if (!node.nodeId.trim()) {
      issues.push('节点 ID 不能为空')
    } else if (idSet.has(node.nodeId)) {
      issues.push(`节点 ID「${node.nodeId}」重复`)
    }
    idSet.add(node.nodeId)
    if (!node.nodeName.trim()) {
      issues.push(`节点「${node.nodeId}」名称不能为空`)
    }
  })
  const formDescriptors = getFormFieldDescriptors(formJson)
  const sourceFieldIds = [...new Set(formDescriptors.map((item) => item.field))]
  const formFieldMap = new Map(
    formDescriptors.map((descriptor) => [descriptor.field, { label: descriptor.label, type: descriptor.type }]),
  )
  SYSTEM_CONDITION_FIELDS.forEach((item) => {
    formFieldMap.set(item.field, { label: item.label, type: item.type })
  })
  const publish = mode === 'publish'
  nodes.forEach((node) => {
    getOutgoingTargets(node).forEach((target) => {
      if (!idSet.has(target)) {
        issues.push(`节点「${node.nodeName}」连线指向不存在的节点「${target}」`)
      }
    })
    const fieldPrems = node.nodeProperty.fieldPrems || []
    fieldPrems.forEach((perm) => {
      if (!perm.fieldId) {
        issues.push(`节点「${node.nodeName}」存在未指定字段的权限配置`)
      } else if (!formFieldMap.has(perm.fieldId)) {
        issues.push(`节点「${node.nodeName}」字段权限引用了不存在的字段「${perm.fieldId}」`)
      }
      if (!isValidPermission(perm.perm)) {
        issues.push(`节点「${node.nodeName}」字段「${perm.fieldId}」权限必须为 E/R/H`)
      }
    })
    if (node.type === 'approval' || node.type === 'handle') {
      const prop = node.nodeProperty
      const handlerType = prop.handlerType ?? 4
      const nodeLabel = node.type === 'handle' ? '办理节点' : '审批节点'
      if (![1, 2, 3, 4, 6].includes(handlerType)) {
        issues.push(`${nodeLabel}「${node.nodeName}」的处理人类型不合法`)
      }
      if (handlerType === 2) {
        if (publish && prop.deptSourceType === 2 && !(prop.customDepts || []).length) {
          issues.push(`${nodeLabel}「${node.nodeName}」未选择指定部门负责人`)
        }
        if (
          prop.deptSourceType === 3 &&
          (prop.formDeptFieldId
            ? formFieldMap.get(prop.formDeptFieldId)?.type !== 'department'
            : publish)
        ) {
          issues.push(`${nodeLabel}「${node.nodeName}」请选择表单中的部门字段`)
        }
      }
      if (publish && handlerType === 4 && !(prop.assigneeList || []).length) {
        issues.push(`${nodeLabel}「${node.nodeName}」未配置处理人`)
      }
      if (publish && handlerType === 3 && !(prop.assigneeList || []).length) {
        issues.push(`${nodeLabel}「${node.nodeName}」自由选择处理人需要配置可选处理人`)
      }
      if (handlerType === 6) {
        const memberFieldIds = prop.formMemberFieldIds || []
        if (publish && !memberFieldIds.length) {
          issues.push(`${nodeLabel}「${node.nodeName}」未选择表单人员字段`)
        }
        memberFieldIds.forEach((fieldId) => {
          if (formFieldMap.get(fieldId)?.type !== 'member') {
            issues.push(`${nodeLabel}「${node.nodeName}」引用的表单字段「${fieldId}」不是人员控件`)
          }
        })
      }
      if (node.type === 'handle') {
        const requiredFields = prop.requiredFields || []
        requiredFields.forEach((fieldId) => {
          if (!formFieldMap.has(fieldId)) {
            issues.push(`办理节点「${node.nodeName}」引用了不存在的必填字段「${fieldId}」`)
          }
        })
      }
    }
    if (node.type === 'update_data') {
      const config = node.nodeProperty.updateConfig
      if (!config?.target_entity_id) {
        issues.push(`数据更新节点「${node.nodeName}」未选择目标实体`)
      }
      if (publish && !(config?.mapping || []).length) {
        issues.push(`数据更新节点「${node.nodeName}」至少需要一条字段映射`)
      }
      ;(config?.mapping || []).forEach((mapping, index) => {
        if (!mapping.target) {
          issues.push(`数据更新节点「${node.nodeName}」第 ${index + 1} 条映射未选择目标字段`)
        }
        if (mapping.source.kind === 'field' && !mapping.source.field) {
          issues.push(`数据更新节点「${node.nodeName}」第 ${index + 1} 条映射未选择来源字段`)
        } else if (
          mapping.source.kind === 'field' &&
          mapping.source.field &&
          !formFieldMap.has(mapping.source.field)
        ) {
          issues.push(
            `数据更新节点「${node.nodeName}」第 ${index + 1} 条映射引用了不存在的来源字段「${mapping.source.field}」`,
          )
        }
        if (mapping.source.kind === 'system' && !mapping.source.name) {
          issues.push(`数据更新节点「${node.nodeName}」第 ${index + 1} 条映射未选择系统值`)
        }
      })
      const recordRef = config?.record_ref || 'current'
      if (
        recordRef !== 'current' &&
        !/^id:\d+$/.test(recordRef) &&
        !/^field:.+/.test(recordRef)
      ) {
        issues.push(`数据更新节点「${node.nodeName}」目标记录定位方式不合法`)
      }
      if (recordRef.startsWith('field:')) {
        const fieldId = recordRef.slice('field:'.length)
        if (!formFieldMap.has(fieldId)) {
          issues.push(`数据更新节点「${node.nodeName}」目标记录定位字段「${fieldId}」不存在`)
        }
      }
    }
    if (node.type === 'delay') {
      const config = node.nodeProperty.delayConfig
      if (!config || !['duration', 'absolute'].includes(config.timingMode)) {
        issues.push(`延时节点「${node.nodeName}」计时方式不合法`)
      } else if (config.timingMode === 'duration' && config.durationSeconds <= 0) {
        issues.push(`延时节点「${node.nodeName}」等待时长必须大于 0 秒`)
      } else if (config.timingMode === 'absolute') {
        if (!config.dueAt || !isValidRFC3339WithZone(config.dueAt)) {
          issues.push(`延时节点「${node.nodeName}」未配置合法的指定时刻`)
        }
      }
    }
    if (node.type === 'subflow') {
      const config = node.nodeProperty.subflowConfig
      if (!config?.flowId) {
        issues.push(`子流程节点「${node.nodeName}」未选择流程`)
      }
      if (!config?.flowVersionId) {
        issues.push(`子流程节点「${node.nodeName}」未选择固定发布版本`)
      }
      if (options.currentFlowId && config?.flowId === options.currentFlowId) {
        issues.push(`子流程节点「${node.nodeName}」不能直接调用当前流程`)
      }
      ;(config?.inputMapping || []).forEach((mapping, index) => {
        if (!mapping.target) {
          issues.push(
            `子流程节点「${node.nodeName}」第 ${index + 1} 条输入映射未选择子流程字段`,
          )
        }
        if (mapping.source.kind === 'field' && !mapping.source.field) {
          issues.push(
            `子流程节点「${node.nodeName}」第 ${index + 1} 条输入映射未选择父流程来源字段`,
          )
        }
        if (
          mapping.source.kind === 'field' &&
          mapping.source.field &&
          !formFieldMap.has(mapping.source.field)
        ) {
          issues.push(
            `子流程节点「${node.nodeName}」第 ${index + 1} 条输入映射来源字段不存在`,
          )
        }
      })
      ;(config?.outputMapping || []).forEach((mapping, index) => {
        if (!mapping.source) {
          issues.push(
            `子流程节点「${node.nodeName}」第 ${index + 1} 条输出映射未选择子流程字段`,
          )
        }
        if (!mapping.target) {
          issues.push(
            `子流程节点「${node.nodeName}」第 ${index + 1} 条输出映射未选择父流程目标字段`,
          )
        } else if (!formFieldMap.has(mapping.target)) {
          issues.push(
            `子流程节点「${node.nodeName}」第 ${index + 1} 条输出映射目标字段不存在`,
          )
        }
      })
      if ((config?.timeoutSeconds || 0) < 0) {
        issues.push(`子流程节点「${node.nodeName}」超时时间不能小于 0`)
      }
      const routes = [
        config?.rejectNextNodeId,
        config?.closeNextNodeId,
        config?.timeoutNextNodeId,
      ]
      const startNodeIDs = new Set(
        nodes.filter((item) => item.type === 'start').map((item) => item.nodeId),
      )
      routes.forEach((route) => {
        if (
          route &&
          (!idSet.has(route) || route === node.nodeId || startNodeIDs.has(route))
        ) {
          issues.push(
            `子流程节点「${node.nodeName}」的失败走向节点「${route}」不存在、指向自身或开始节点`,
          )
        }
      })
    }
    if (node.type === 'external_request') {
      const config = node.nodeProperty.externalRequestConfig
      if (!config?.connectionId) {
        issues.push(`外部请求节点「${node.nodeName}」未选择连接`)
      }
      if (!config?.operationId) {
        issues.push(`外部请求节点「${node.nodeName}」未选择操作`)
      }
      if (
        !Number.isInteger(config?.timeoutSeconds) ||
        (config?.timeoutSeconds || 0) < 1 ||
        (config?.timeoutSeconds || 0) > 60
      ) {
        issues.push(`外部请求节点「${node.nodeName}」超时时间必须在 1 到 60 秒之间`)
      }
      if (!(config?.requestMapping || []).length) {
        issues.push(`外部请求节点「${node.nodeName}」至少需要一条请求字段映射`)
      }
      ;(config?.requestMapping || []).forEach((mapping, index) => {
        if (!mapping.target) {
          issues.push(
            `外部请求节点「${node.nodeName}」第 ${index + 1} 条请求映射未选择目标字段`,
          )
        }
        if (mapping.source.kind === 'field' && !mapping.source.field) {
          issues.push(
            `外部请求节点「${node.nodeName}」第 ${index + 1} 条请求映射未选择来源字段`,
          )
        }
        if (
          mapping.source.kind === 'field' &&
          mapping.source.field &&
          !formFieldMap.has(mapping.source.field)
        ) {
          issues.push(
            `外部请求节点「${node.nodeName}」第 ${index + 1} 条请求映射来源字段不存在`,
          )
        }
        if (!['error', 'default', 'skip'].includes(mapping.missing)) {
          issues.push(
            `外部请求节点「${node.nodeName}」第 ${index + 1} 条请求映射缺值策略不合法`,
          )
        }
        if (mapping.missing === 'default' && mapping.default == null) {
          issues.push(
            `外部请求节点「${node.nodeName}」第 ${index + 1} 条请求映射缺少默认值`,
          )
        }
      })
      ;(config?.responseMapping || []).forEach((mapping, index) => {
        if (!mapping.source) {
          issues.push(
            `外部请求节点「${node.nodeName}」第 ${index + 1} 条响应映射未填写来源字段`,
          )
        }
        if (!mapping.target) {
          issues.push(
            `外部请求节点「${node.nodeName}」第 ${index + 1} 条响应映射未选择目标字段`,
          )
        } else if (!formFieldMap.has(mapping.target)) {
          issues.push(
            `外部请求节点「${node.nodeName}」第 ${index + 1} 条响应映射目标字段不存在`,
          )
        }
        if (!['error', 'default', 'skip'].includes(mapping.missing)) {
          issues.push(
            `外部请求节点「${node.nodeName}」第 ${index + 1} 条响应映射缺值策略不合法`,
          )
        }
        if (mapping.missing === 'default' && mapping.default == null) {
          issues.push(
            `外部请求节点「${node.nodeName}」第 ${index + 1} 条响应映射缺少默认值`,
          )
        }
      })
      if (!['pause', 'route'].includes(config?.failureMode || '')) {
        issues.push(`外部请求节点「${node.nodeName}」失败处理方式不合法`)
      } else if (config?.failureMode === 'route') {
        const startNodeIDs = new Set(
          nodes
            .filter((item) => item.type === 'start')
            .map((item) => item.nodeId),
        )
        const route = config.failureNextNodeId
        if (
          !route ||
          !idSet.has(route) ||
          route === node.nodeId ||
          startNodeIDs.has(route)
        ) {
          issues.push(
            `外部请求节点「${node.nodeName}」的失败走向节点「${route || '未配置'}」不存在、指向自身或开始节点`,
          )
        }
      }
    }
    if (node.type === 'cc' && publish && !(node.nodeProperty.assigneeList || []).length) {
      issues.push(`抄送节点「${node.nodeName}」未配置抄送对象`)
    }
    if (node.type === 'condition') {
      validateConditionNode(node, formFieldMap, issues, publish)
    }
    if (node.nodeType !== PROCESS_NODE_TYPE.start && node.nodeType !== PROCESS_NODE_TYPE.end) {
      if (!node.nodeFrom && node.type !== 'approval' && node.type !== 'cc' && node.type !== 'condition') {
        // 非开始节点无入边在发布时由可达性/环检测体现
      }
    }
  })
  if (publish) {
    const starts = nodes.filter((node) => node.type === 'start')
    const ends = nodes.filter((node) => node.type === 'end')
    const approvals = nodes.filter(
      (node) => node.type === 'approval' || node.type === 'handle',
    )
    if (starts.length !== 1) {
      issues.push(`流程必须有且仅有一个发起节点（当前 ${starts.length} 个）`)
    }
    if (!ends.length) {
      issues.push('流程必须包含结束节点')
    }
    if (!approvals.length) {
      issues.push('流程至少需要一个审批或办理节点')
    }
    if (starts.length === 1 && ends.length >= 1) {
      const reachable = new Set<string>()
      const queue = [starts[0].nodeId]
      const byId = new Map(nodes.map((node) => [node.nodeId, node]))
      while (queue.length) {
        const current = queue.shift() as string
        if (reachable.has(current)) continue
        reachable.add(current)
        const currentNode = byId.get(current)
        if (!currentNode) continue
        getOutgoingTargets(currentNode).forEach((target) => {
          if (!reachable.has(target)) queue.push(target)
        })
      }
      nodes
        .filter((node) => !reachable.has(node.nodeId))
        .forEach((node) => {
          issues.push(`节点「${node.nodeName}」无法从发起节点到达`)
        })
    }
    if (hasCycle(nodes)) {
      issues.push('流程连线存在循环，请检查节点流转目标')
    }
    issues.push(
      ...analyzeParallelNodes(nodes, options.sourceEntityId, sourceFieldIds).issues,
    )
  }
  return [...new Set(issues)]
}

const sanitizeConditionGroups = (groups: FlowConditionGroup[]): Array<Record<string, unknown>> =>
  groups.map((group, index) => ({
    groupId: group.groupId || `group_${index + 1}`,
    groupName: group.groupName || `条件组${index + 1}`,
    weight: Number.isFinite(Number(group.weight)) && Number(group.weight) >= 0 ? Math.round(Number(group.weight)) : 1,
    condRelation: group.condRelation !== false,
    targetNodeId: group.targetNodeId || '',
    ...(group.lineShape !== undefined
      ? { lineShape: normalizeFlowLineShape(group.lineShape) }
      : {}),
    conditionList: (group.conditionList || [])
      .filter((condition) => condition.field)
      .map((condition) => {
        const item: Record<string, unknown> = {
          field: condition.field,
          op: condition.op,
        }
        if (condition.op !== 'empty' && condition.op !== 'not_empty') {
          item.value = condition.value
        }
        return item
      }),
  }))

const sanitizeNodeProperty = (node: FlowGraphNode): Record<string, unknown> => {
  const prop: Record<string, unknown> = { ...node.nodeProperty }
  const hasFieldPermissions = Array.isArray(prop.fieldPrems)
  const fieldPrems = hasFieldPermissions
    ? ((prop.fieldPrems as FlowFieldPermission[] | undefined) || []).map((perm) => ({
        fieldId: perm.fieldId,
        ...(perm.fieldName ? { fieldName: perm.fieldName } : {}),
        perm: perm.perm,
        ...(perm.allowCreate !== undefined
          ? { allowCreate: Boolean(perm.allowCreate) }
          : {}),
      }))
    : []
  if (node.type === 'condition') {
    return {
      groupRelation: prop.groupRelation !== false,
      defaultTransitionNodeId: getString(prop.defaultTransitionNodeId),
      ...(hasFieldPermissions ? { fieldPrems } : {}),
      ...(prop.defaultTransitionLineShape !== undefined
        ? {
            defaultTransitionLineShape: normalizeFlowLineShape(
              prop.defaultTransitionLineShape,
            ),
          }
        : {}),
      groupConditions: sanitizeConditionGroups(node.nodeProperty.groupConditions || []),
    }
  }
  if (node.type === 'end') {
    return hasFieldPermissions ? { ...prop, fieldPrems } : prop
  }
  if (hasFieldPermissions) prop.fieldPrems = fieldPrems
  if (node.type === 'approval' || node.type === 'handle') {
    prop.handlerType = prop.handlerType ?? 4
    prop.assigneeList = normalizeAssignees(prop.assigneeList)
    prop.enableCountersign = Boolean(prop.enableCountersign)
    if (node.type === 'handle') {
      prop.allowReject = false
      prop.requiredFields = getStringArray(prop.requiredFields)
    } else {
      prop.allowReject = prop.allowReject !== false
      delete prop.requiredFields
    }
    if (prop.timeoutHours !== undefined && Number.isFinite(Number(prop.timeoutHours))) {
      prop.timeoutHours = Number(prop.timeoutHours)
    } else {
      delete prop.timeoutHours
    }
    if (prop.handlerType === 2) {
      prop.deptSourceType = prop.deptSourceType ?? 1
      prop.customDepts = normalizeDeptRefs(prop.customDepts)
      if (!prop.formDeptFieldId) delete prop.formDeptFieldId
    } else {
      delete prop.deptSourceType
      delete prop.customDepts
      delete prop.formDeptFieldId
    }
    if (prop.handlerType === 6) {
      prop.assigneeList = []
      prop.formMemberFieldIds = getStringArray(prop.formMemberFieldIds)
    } else {
      delete prop.formMemberFieldIds
    }
    if (prop.handlerType === 1) {
      prop.assigneeList = []
    }
  }
  if (node.type === 'update_data') {
    prop.updateConfig = normalizeUpdateConfig(prop.updateConfig)
    delete prop.update_config
  } else {
    delete prop.updateConfig
    delete prop.update_config
  }
  if (node.type === 'delay') {
    prop.delayConfig = normalizeDelayConfig(prop.delayConfig)
    delete prop.delay_config
  } else {
    delete prop.delayConfig
    delete prop.delay_config
  }
  if (node.type === 'subflow') {
    prop.subflowConfig = normalizeSubflowConfig(prop.subflowConfig)
    delete prop.subflow_config
  } else {
    delete prop.subflowConfig
    delete prop.subflow_config
  }
  if (node.type === 'external_request') {
    prop.externalRequestConfig = normalizeExternalRequestConfig(
      prop.externalRequestConfig,
    )
    delete prop.external_request_config
  } else {
    delete prop.externalRequestConfig
    delete prop.external_request_config
  }
  if (node.type === 'parallel_fork' || node.type === 'parallel_join') {
    if (prop.joinMode === undefined) delete prop.joinMode
    if (prop.requiredCount === undefined) delete prop.requiredCount
    if (node.type === 'parallel_fork') {
      const joinNodeId = getString(prop.joinNodeId).trim()
      if (joinNodeId) prop.joinNodeId = joinNodeId
      else delete prop.joinNodeId
      delete prop.forkNodeId
    } else {
      const forkNodeId = getString(prop.forkNodeId).trim()
      if (forkNodeId) prop.forkNodeId = forkNodeId
      else delete prop.forkNodeId
      delete prop.joinNodeId
    }
  } else {
    delete prop.joinMode
    delete prop.requiredCount
    delete prop.joinNodeId
    delete prop.forkNodeId
  }
  if (node.type === 'cc') {
    prop.assigneeList = normalizeAssignees(prop.assigneeList)
  }
  return prop
}

/** 导出符合后端契约的 flow_json */
export const toProcessFlowJson = (
  nodes: FlowGraphNode[],
  _formJson: ProcessFormJson,
): ProcessFlowNode[] => {
  const normalized = recomputeNodeFrom(
    nodes.map((node) =>
      node.type === 'condition' ? syncConditionNodeTo(node) : node,
    ),
  )
  return normalized.map((node) => {
    const property = sanitizeNodeProperty(node)
    const nodeTo = node.type === 'condition' ? getOutgoingTargets(node) : [...new Set(node.nodeTo.filter(Boolean))]
    return {
      ...node.extra,
      nodeId: node.nodeId,
      nodeType: node.nodeType,
      nodeName: node.nodeName,
      nodeDisplayName: node.nodeDisplayName || node.nodeName,
      nodeFrom: node.nodeFrom,
      nodeTo,
      ...(node.nodeX !== undefined ? { nodeX: Math.round(node.nodeX) } : {}),
      ...(node.nodeY !== undefined ? { nodeY: Math.round(node.nodeY) } : {}),
      nodeProperty: property as FlowNodeProperty,
    }
  })
}

/** 流程字段引用：稳定标识和可直接定位的节点属性路径。 */
export type FlowFieldReferenceProperty =
  | 'permissions'
  | 'condition'
  | 'approver'
  | 'required'
  | 'mapping'

export type FlowReferenceFocus = {
  nodeId: string
  path: string
  property?: FlowFieldReferenceProperty
  nonce: number
}

/** 将后端返回的原始属性路径归类到节点检查器的语义配置区。 */
export const getFlowReferenceProperty = (
  path: string,
): FlowFieldReferenceProperty | undefined => {
  if (path.includes('fieldPrems')) return 'permissions'
  if (
    path.includes('groupConditions') ||
    path.includes('copyerConditionConfig') ||
    /(?:^|[._])conditions?(?:\[|\.|$)/i.test(path)
  ) {
    return 'condition'
  }
  if (
    path.includes('requiredFields') ||
    path.includes('required_fields')
  ) {
    return 'required'
  }
  if (
    path.includes('updateConfig') ||
    path.includes('subflowConfig') ||
    path.includes('externalRequestConfig') ||
    /(?:mapping|record_ref|lookup_field|sourceField|targetField|source_field|target_field)/i.test(path)
  ) {
    return 'mapping'
  }
  if (
    /(assignee|approver|handler|formDeptFieldId|formMemberFieldIds|form_dept_field_id|form_member_field_ids|roleId|memberId)/i.test(path)
  ) {
    return 'approver'
  }
  return undefined
}

export type FlowFieldReference = {
  fieldId: string
  label: string
  nodeId: string
  nodeName: string
  property: FlowFieldReferenceProperty
  path: string
  detail: string
}

/** 建立流程字段的结构化引用索引，覆盖条件、审批人来源、字段权限和抄送配置。 */
export const getFlowFieldReferences = (
  nodes: FlowGraphNode[],
  fieldId: string,
): FlowFieldReference[] => {
  const refs: FlowFieldReference[] = []
  nodes.forEach((node) => {
    const permissions = node.nodeProperty.fieldPrems || []
    const permission = permissions.find((item) => item.fieldId === fieldId)
    if (permission) {
      refs.push({
        fieldId,
        label: `节点「${node.nodeName}」的字段权限`,
        nodeId: node.nodeId,
        nodeName: node.nodeName,
        property: 'permissions',
        path: 'nodeProperty.fieldPrems',
        detail: `当前权限：${permission.perm}`,
      })
    }
    if (node.type === 'condition') {
      ;(node.nodeProperty.groupConditions || []).forEach((group, groupIndex) => {
        ;(group.conditionList || []).forEach((item, conditionIndex) => {
          if (item.field !== fieldId) return
          refs.push({
            fieldId,
            label: `条件节点「${node.nodeName}」的条件组「${group.groupName || groupIndex + 1}」`,
            nodeId: node.nodeId,
            nodeName: node.nodeName,
            property: 'condition',
            path: `nodeProperty.groupConditions[${groupIndex}].conditionList[${conditionIndex}]`,
            detail: `条件：${item.op}`,
          })
        })
      })
    }
    if (
      (node.type === 'approval' || node.type === 'handle') &&
      node.nodeProperty.formDeptFieldId === fieldId
    ) {
      refs.push({
        fieldId,
        label: `审批节点「${node.nodeName}」的部门负责人来源`,
        nodeId: node.nodeId,
        nodeName: node.nodeName,
        property: 'approver',
        path: 'nodeProperty.formDeptFieldId',
        detail: '从表单部门字段解析负责人',
      })
    }
    if (
      (node.type === 'approval' || node.type === 'handle') &&
      (node.nodeProperty.formMemberFieldIds || []).includes(fieldId)
    ) {
      refs.push({
        fieldId,
        label: `审批节点「${node.nodeName}」的人员来源`,
        nodeId: node.nodeId,
        nodeName: node.nodeName,
        property: 'approver',
        path: 'nodeProperty.formMemberFieldIds',
        detail: '从表单人员字段解析审批人',
      })
    }
    if (node.type === 'handle' && (node.nodeProperty.requiredFields || []).includes(fieldId)) {
      refs.push({
        fieldId,
        label: `办理节点「${node.nodeName}」的必填字段`,
        nodeId: node.nodeId,
        nodeName: node.nodeName,
        property: 'required',
        path: 'nodeProperty.requiredFields',
        detail: '办理完成前必须填写',
      })
    }
    ;(node.nodeProperty.updateConfig?.mapping || []).forEach((mapping, index) => {
      if (mapping.source.kind !== 'field' || mapping.source.field !== fieldId) return
      refs.push({
        fieldId,
        label: `数据更新节点「${node.nodeName}」的字段映射`,
        nodeId: node.nodeId,
        nodeName: node.nodeName,
        property: 'mapping',
        path: `nodeProperty.updateConfig.mapping[${index}].source.field`,
        detail: `映射到 ${mapping.target || '未选择目标字段'}`,
      })
    })
    if (node.type === 'subflow') {
      ;(node.nodeProperty.subflowConfig?.inputMapping || []).forEach((mapping, index) => {
        if (mapping.source.kind !== 'field' || mapping.source.field !== fieldId) return
        refs.push({
          fieldId,
          label: `子流程节点「${node.nodeName}」的输入映射`,
          nodeId: node.nodeId,
          nodeName: node.nodeName,
          property: 'mapping',
          path: `nodeProperty.subflowConfig.inputMapping[${index}].source.field`,
          detail: `映射到子流程字段 ${mapping.target || '未选择字段'}`,
        })
      })
      ;(node.nodeProperty.subflowConfig?.outputMapping || []).forEach((mapping, index) => {
        if (mapping.target !== fieldId) return
        refs.push({
          fieldId,
          label: `子流程节点「${node.nodeName}」的输出映射`,
          nodeId: node.nodeId,
          nodeName: node.nodeName,
          property: 'mapping',
          path: `nodeProperty.subflowConfig.outputMapping[${index}].target`,
          detail: `来自子流程字段 ${mapping.source || '未选择字段'}`,
        })
      })
    }
    if (node.type === 'external_request') {
      ;(node.nodeProperty.externalRequestConfig?.requestMapping || []).forEach(
        (mapping, index) => {
          if (mapping.source.kind !== 'field' || mapping.source.field !== fieldId) {
            return
          }
          refs.push({
            fieldId,
            label: `外部请求节点「${node.nodeName}」的请求映射`,
            nodeId: node.nodeId,
            nodeName: node.nodeName,
            property: 'mapping',
            path: `nodeProperty.externalRequestConfig.requestMapping[${index}].source.field`,
            detail: `发送到外部字段 ${mapping.target || '未选择字段'}`,
          })
        },
      )
      ;(
        node.nodeProperty.externalRequestConfig?.responseMapping || []
      ).forEach((mapping, index) => {
        if (mapping.target !== fieldId) return
        refs.push({
          fieldId,
          label: `外部请求节点「${node.nodeName}」的响应映射`,
          nodeId: node.nodeId,
          nodeName: node.nodeName,
          property: 'mapping',
          path: `nodeProperty.externalRequestConfig.responseMapping[${index}].target`,
          detail: `来自外部响应字段 ${mapping.source || '未选择字段'}`,
        })
      })
    }
    if (node.nodeProperty.updateConfig?.record_ref === `field:${fieldId}`) {
      refs.push({
        fieldId,
        label: `数据更新节点「${node.nodeName}」的记录定位`,
        nodeId: node.nodeId,
        nodeName: node.nodeName,
        property: 'mapping',
        path: 'nodeProperty.updateConfig.record_ref',
        detail: '用该字段定位目标记录',
      })
    }
    const copyerConfig = node.nodeProperty.copyerConditionConfig
    const copyerFields = copyerConfig && Array.isArray(copyerConfig.fields)
      ? copyerConfig.fields
      : []
    const fieldIndex = copyerFields.findIndex((value) => String(value) === fieldId)
    const hasCopyerValue = Boolean(
      copyerConfig &&
      isRecord(copyerConfig.values) &&
      Object.prototype.hasOwnProperty.call(copyerConfig.values, fieldId),
    )
    if (fieldIndex >= 0 || hasCopyerValue) {
      refs.push({
        fieldId,
        label: `抄送节点「${node.nodeName}」的字段条件`,
        nodeId: node.nodeId,
        nodeName: node.nodeName,
        property: 'condition',
        path: fieldIndex >= 0
          ? `nodeProperty.copyerConditionConfig.fields[${fieldIndex}]`
          : `nodeProperty.copyerConditionConfig.values.${fieldId}`,
        detail: '抄送条件引用',
      })
    }
  })
  return refs
}

/** 检查表单字段是否被流程节点引用（供删除/改类型提示） */
export const getFlowFieldReferenceLabels = (
  nodes: FlowGraphNode[],
  fieldId: string,
): string[] => getFlowFieldReferences(nodes, fieldId).map((item) => item.label)

/** 从节点属性中移除已删除字段引用 */
export const removeFieldFromFlowNodes = (nodes: FlowGraphNode[], fieldId: string): FlowGraphNode[] =>
  nodes.map((node) => {
    const prop: FlowNodeProperty = { ...node.nodeProperty }
    if (Array.isArray(prop.fieldPrems)) {
      prop.fieldPrems = prop.fieldPrems.filter((perm) =>
        String(perm.fieldId ?? perm.field_id ?? perm.field ?? '') !== fieldId,
      )
    }
    if (Array.isArray(prop.groupConditions)) {
      prop.groupConditions = prop.groupConditions.map((group) => ({
        ...group,
        conditionList: (group.conditionList || []).filter((item) =>
          String(item.field ?? item.key ?? '') !== fieldId,
        ),
      }))
    }
    if (prop.formDeptFieldId === fieldId) prop.formDeptFieldId = ''
    if (Array.isArray(prop.formMemberFieldIds)) {
      prop.formMemberFieldIds = prop.formMemberFieldIds.filter((id) => id !== fieldId)
    }
    if (Array.isArray(prop.requiredFields)) {
      prop.requiredFields = prop.requiredFields.filter((id) => id !== fieldId)
    }
    if (prop.updateConfig) {
      prop.updateConfig = {
        ...prop.updateConfig,
        ...(prop.updateConfig.record_ref === `field:${fieldId}`
          ? { record_ref: 'field:' }
          : {}),
        mapping: prop.updateConfig.mapping.map((mapping) =>
          mapping.source.kind === 'field' && mapping.source.field === fieldId
            ? { ...mapping, source: { ...mapping.source, field: '' } }
            : mapping,
        ),
      }
    }
    if (node.type === 'subflow' && prop.subflowConfig) {
      prop.subflowConfig = {
        ...prop.subflowConfig,
        inputMapping: (prop.subflowConfig.inputMapping || []).map((mapping) =>
          mapping.source.kind === 'field' && mapping.source.field === fieldId
            ? { ...mapping, source: { ...mapping.source, field: '' } }
            : mapping,
        ),
        outputMapping: (prop.subflowConfig.outputMapping || []).map((mapping) =>
          mapping.target === fieldId ? { ...mapping, target: '' } : mapping,
        ),
      }
    }
    if (node.type === 'external_request' && prop.externalRequestConfig) {
      prop.externalRequestConfig = {
        ...prop.externalRequestConfig,
        requestMapping: (prop.externalRequestConfig.requestMapping || []).map(
          (mapping) =>
            mapping.source.kind === 'field' && mapping.source.field === fieldId
              ? { ...mapping, source: { ...mapping.source, field: '' } }
              : mapping,
        ),
        responseMapping: (
          prop.externalRequestConfig.responseMapping || []
        ).map((mapping) =>
          mapping.target === fieldId ? { ...mapping, target: '' } : mapping,
        ),
      }
    }
    if (isRecord(prop.copyerConditionConfig)) {
      prop.copyerConditionConfig = removeCopyerConditionFieldReference(
        prop.copyerConditionConfig,
        fieldId,
      )
    }
    const extra = { ...node.extra }
    if (
      isRecord(extra.condition_json) &&
      String(extra.condition_json.field ?? extra.condition_json.key ?? '') === fieldId
    ) {
      delete extra.condition_json
    }
    return { ...node, nodeProperty: prop, extra }
  })

/** 字段标识改名后同步节点中的条件、权限和表单字段引用 */
export const renameFieldInFlowNodes = (
  nodes: FlowGraphNode[],
  oldField: string,
  newField: string,
): FlowGraphNode[] =>
  nodes.map((node) => {
    const prop: FlowNodeProperty = { ...node.nodeProperty }
    if (Array.isArray(prop.fieldPrems)) {
      prop.fieldPrems = prop.fieldPrems.map((perm) =>
        perm.fieldId === oldField ? { ...perm, fieldId: newField } : perm,
      )
    }
    if (node.type === 'condition' && Array.isArray(prop.groupConditions)) {
      prop.groupConditions = prop.groupConditions.map((group) => ({
        ...group,
        conditionList: (group.conditionList || []).map((item) =>
          item.field === oldField ? { ...item, field: newField } : item,
        ),
      }))
    }
    if (prop.formDeptFieldId === oldField) prop.formDeptFieldId = newField
    if (Array.isArray(prop.formMemberFieldIds)) {
      prop.formMemberFieldIds = prop.formMemberFieldIds.map((id) => (id === oldField ? newField : id))
    }
    if (Array.isArray(prop.requiredFields)) {
      prop.requiredFields = prop.requiredFields.map((id) =>
        id === oldField ? newField : id,
      )
    }
    if (prop.updateConfig) {
      prop.updateConfig = {
        ...prop.updateConfig,
        ...(prop.updateConfig.record_ref === `field:${oldField}`
          ? { record_ref: `field:${newField}` }
          : {}),
        mapping: prop.updateConfig.mapping.map((mapping) =>
          mapping.source.kind === 'field' && mapping.source.field === oldField
            ? { ...mapping, source: { ...mapping.source, field: newField } }
            : mapping,
        ),
      }
    }
    if (node.type === 'subflow' && prop.subflowConfig) {
      prop.subflowConfig = {
        ...prop.subflowConfig,
        inputMapping: (prop.subflowConfig.inputMapping || []).map((mapping) =>
          mapping.source.kind === 'field' && mapping.source.field === oldField
            ? { ...mapping, source: { ...mapping.source, field: newField } }
            : mapping,
        ),
        outputMapping: (prop.subflowConfig.outputMapping || []).map((mapping) =>
          mapping.target === oldField ? { ...mapping, target: newField } : mapping,
        ),
      }
    }
    if (node.type === 'external_request' && prop.externalRequestConfig) {
      prop.externalRequestConfig = {
        ...prop.externalRequestConfig,
        requestMapping: (prop.externalRequestConfig.requestMapping || []).map(
          (mapping) =>
            mapping.source.kind === 'field' &&
            mapping.source.field === oldField
              ? { ...mapping, source: { ...mapping.source, field: newField } }
              : mapping,
        ),
        responseMapping: (
          prop.externalRequestConfig.responseMapping || []
        ).map((mapping) =>
          mapping.target === oldField
            ? { ...mapping, target: newField }
            : mapping,
        ),
      }
    }
    if (isRecord(prop.copyerConditionConfig)) {
      prop.copyerConditionConfig = renameCopyerConditionFieldReference(
        prop.copyerConditionConfig,
        oldField,
        newField,
      )
    }
    return { ...node, nodeProperty: prop }
  })

/** 将纯规则类型名映射为展示标签 */
export const getFieldTypeLabel = (type: string): string => {
  if (type in FORM_FIELD_META) {
    return FORM_FIELD_META[type as keyof typeof FORM_FIELD_META].label
  }
  return type
}

/** 提取表单规则字段给 UI 展示（保留嵌套） */
export const describeFormRules = (formJson: ProcessFormJson) =>
  formJson.rule.map((rule, index) => ({
    index,
    field: getRuleField(rule),
    title: getRuleTitle(rule),
    type: resolveRuleFieldType(rule),
    options: getRuleOptions(rule),
  }))
