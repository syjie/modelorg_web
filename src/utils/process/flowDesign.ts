import type { IconName } from '../../components/icons'
import type {
  FillAssignee,
  FillConfig,
  FlowConditionGroup,
  FlowConditionItem,
  FlowConditionOperator,
  FlowDeptRef,
  FlowLineShape,
  FlowFieldPermission,
  FlowFieldPermissionValue,
  FlowNodeProperty,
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
  resolveRuleFieldType,
} from './formJson'

export type FlowNodeKey = 'start' | 'condition' | 'approval' | 'cc' | 'end'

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

export type FlowLayoutDirection = 'horizontal' | 'vertical'

export type FlowNodeSize = {
  width: number
  height: number
}

/** 返回节点在画布上的基础尺寸（发起/结束为圆形，条件为菱形，其余为圆角矩形） */
export const getFlowNodeSize = (type: FlowNodeKey): FlowNodeSize => {
  if (type === 'start' || type === 'end') return { width: 84, height: 84 }
  if (type === 'condition') return { width: 112, height: 84 }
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
  '99': 'end',
  start: 'start',
  approval: 'approval',
  approve: 'approval',
  cc: 'cc',
  copy: 'cc',
  condition: 'condition',
  gateway: 'condition',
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

/** 按当前表单字段重建节点权限表，保留已有 E/R/H，补齐/剔除字段 */
export const reconcileNodeFieldPermissions = (
  nodes: FlowGraphNode[],
  formJson: ProcessFormJson,
): FlowGraphNode[] => {
  const descriptors = getFormFieldDescriptors(formJson)
  return nodes.map((node) => {
    if (node.type === 'condition' || node.type === 'end') {
      const existing = normalizeFieldPermissions(node.nodeProperty.fieldPrems, 'R')
      const validFields = new Set(descriptors.map((item) => item.field))
      return {
        ...node,
        nodeProperty: {
          ...node.nodeProperty,
          fieldPrems: existing.filter((item) => validFields.has(item.fieldId)),
        },
      }
    }
    const defaultPerm: FlowFieldPermissionValue = node.type === 'start' ? 'E' : 'R'
    const existing = normalizeFieldPermissions(node.nodeProperty.fieldPrems, defaultPerm)
    const existingMap = new Map(existing.map((item) => [item.fieldId, item]))
    const fieldPrems: FlowFieldPermission[] = descriptors.map((descriptor) => {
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
    return {
      ...node,
      nodeProperty: {
        ...node.nodeProperty,
        fieldPrems,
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
      prop.fieldPrems = normalizeFieldPermissions(rawProp.fieldPrems, 'E')
      return prop
    }
    case 'approval': {
      const prop = normalizeApprovalProperty(rawProp, rawNode)
      prop.fieldPrems = normalizeFieldPermissions(rawProp.fieldPrems, 'R')
      return prop
    }
    case 'cc': {
      const prop: FlowNodeProperty = { ...rawProp }
      prop.assigneeList = normalizeAssignees(
        rawProp.assigneeList ?? rawProp.copyerAssigneeList ?? rawProp.handlerTagRoleList,
      )
      prop.fieldPrems = normalizeFieldPermissions(rawProp.fieldPrems, 'R')
      return prop
    }
    case 'condition':
      return normalizeConditionProperty(rawProp, rawNode, nodeTo)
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
  return [...new Set(node.nodeTo.filter(Boolean))]
}

const syncConditionNodeTo = (node: FlowGraphNode): FlowGraphNode => {
  if (node.type !== 'condition') return node
  const targets = getOutgoingTargets(node)
  return { ...node, nodeTo: targets }
}

const recomputeNodeFrom = (nodes: FlowGraphNode[]): FlowGraphNode[] => {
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
      const previousTargets = getOutgoingTargets(afterNode)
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
      if (!node.nodeTo.includes(nodeId)) return node
      removedEdgeIds.push(`${node.nodeId}-to-${nodeId}`)
      return removeRoutes(
        { ...node, nodeTo: node.nodeTo.filter((id) => id !== nodeId) },
        removedEdgeIds,
      )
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
  kind: 'linear' | 'condition' | 'default'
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

/** 校验填单设置（保存/发布共用，发布时已发布不可改；保存时接口会再次校验） */
export const validateFillConfig = (fill: FillConfig): string[] => {
  const errors: string[] = []
  const personnel = fill.personnel
  if (
    personnel.scope === 'specific' &&
    personnel.scopeUserIds.length === 0 &&
    personnel.scopeDepartmentIds.length === 0
  ) {
    errors.push('填单范围选择「特定对象」时，至少选择一名成员或一个部门')
  }
  if (
    personnel.detailView === 'specific' &&
    personnel.detailViewUserIds.length === 0 &&
    personnel.detailViewDepartmentIds.length === 0
  ) {
    errors.push('明细查看权限选择「特定成员」时，至少选择一名成员或一个部门')
  }
  if (
    personnel.appDetailDownload &&
    personnel.appDetailDownloadScope === 'specific' &&
    personnel.appDetailDownloadUserIds.length === 0 &&
    personnel.appDetailDownloadDepartmentIds.length === 0
  ) {
    errors.push('应用端明细下载选择「特定成员」时，至少选择一名成员或一个部门')
  }
  const settings = fill.fillSettings
  if (settings.totalCount < 0 || settings.perUserLimit < 0 || settings.dailyLimit < 0) {
    errors.push('填写数量限制不能为负数')
  }
  if (fill.submitSettings.redirectType === 'url' && !fill.submitSettings.redirectUrl.trim()) {
    errors.push('提交后跳转选择「其他网页」时必须填写网页地址')
  }
  if (
    fill.submitSettings.redirectType === 'url' &&
    fill.submitSettings.redirectUrl.trim() &&
    !/^https?:\/\//i.test(fill.submitSettings.redirectUrl.trim())
  ) {
    errors.push('提交后跳转网页地址需以 http:// 或 https:// 开头')
  }
  return errors
}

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

/** 校验流程节点，mode=publish 时执行完整发布校验 */
export const validateFlowNodes = (
  nodes: FlowGraphNode[],
  formJson: ProcessFormJson,
  mode: 'save' | 'publish' = 'publish',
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
    if (node.type === 'approval') {
      const prop = node.nodeProperty
      const handlerType = prop.handlerType ?? 4
      if (![1, 2, 3, 4, 6].includes(handlerType)) {
        issues.push(`审批节点「${node.nodeName}」的审批人类型不合法`)
      }
      if (handlerType === 2) {
        if (publish && prop.deptSourceType === 2 && !(prop.customDepts || []).length) {
          issues.push(`审批节点「${node.nodeName}」未选择指定部门负责人`)
        }
        if (
          prop.deptSourceType === 3 &&
          (prop.formDeptFieldId
            ? formFieldMap.get(prop.formDeptFieldId)?.type !== 'department'
            : publish)
        ) {
          issues.push(`审批节点「${node.nodeName}」请选择表单中的部门字段`)
        }
      }
      if (publish && handlerType === 4 && !(prop.assigneeList || []).length) {
        issues.push(`审批节点「${node.nodeName}」未配置审批人`)
      }
      if (publish && handlerType === 3 && !(prop.assigneeList || []).length) {
        issues.push(`审批节点「${node.nodeName}」自由选择处理人需要配置可选处理人`)
      }
      if (handlerType === 6) {
        const memberFieldIds = prop.formMemberFieldIds || []
        if (publish && !memberFieldIds.length) {
          issues.push(`审批节点「${node.nodeName}」未选择表单人员字段`)
        }
        memberFieldIds.forEach((fieldId) => {
          if (formFieldMap.get(fieldId)?.type !== 'member') {
            issues.push(`审批节点「${node.nodeName}」引用的表单字段「${fieldId}」不是人员控件`)
          }
        })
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
    const approvals = nodes.filter((node) => node.type === 'approval')
    if (starts.length !== 1) {
      issues.push(`流程必须有且仅有一个发起节点（当前 ${starts.length} 个）`)
    }
    if (!ends.length) {
      issues.push('流程必须包含结束节点')
    }
    if (!approvals.length) {
      issues.push('流程至少需要一个审批节点')
    }
    if (starts.length === 1 && ends.length >= 1) {
      const reachable = new Set<string>()
      const queue = [starts[0].nodeId]
      const byId = new Map(nodes.map((node) => [node.nodeId, node]))
      while (queue.length) {
        const current = queue.shift() as string
        if (reachable.has(current)) continue
        reachable.add(current)
        getOutgoingTargets(byId.get(current) as FlowGraphNode).forEach((target) => {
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
  if (node.type === 'condition') {
    return {
      groupRelation: prop.groupRelation !== false,
      defaultTransitionNodeId: getString(prop.defaultTransitionNodeId),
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
    return prop
  }
  const fieldPrems = (prop.fieldPrems as FlowFieldPermission[] | undefined) || []
  prop.fieldPrems = fieldPrems.map((perm) => ({
    fieldId: perm.fieldId,
    ...(perm.fieldName ? { fieldName: perm.fieldName } : {}),
    perm: perm.perm,
    ...(perm.allowCreate !== undefined ? { allowCreate: Boolean(perm.allowCreate) } : {}),
  }))
  if (node.type === 'approval') {
    prop.handlerType = prop.handlerType ?? 4
    prop.assigneeList = normalizeAssignees(prop.assigneeList)
    prop.enableCountersign = Boolean(prop.enableCountersign)
    prop.allowReject = prop.allowReject !== false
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
  if (node.type === 'cc') {
    prop.assigneeList = normalizeAssignees(prop.assigneeList)
  }
  return prop
}

/** 导出符合后端契约的 flow_json */
export const toProcessFlowJson = (
  nodes: FlowGraphNode[],
  formJson: ProcessFormJson,
): ProcessFlowNode[] => {
  const reconciled = reconcileNodeFieldPermissions(nodes, formJson)
  const normalized = recomputeNodeFrom(reconciled.map((node) => (node.type === 'condition' ? syncConditionNodeTo(node) : node)))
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

/** 检查表单字段是否被流程节点引用（供删除/改类型提示） */
export const getFlowFieldReferenceLabels = (
  nodes: FlowGraphNode[],
  fieldId: string,
): string[] => {
  const refs: string[] = []
  nodes.forEach((node) => {
    const perms = node.nodeProperty.fieldPrems || []
    if (perms.some((perm) => perm.fieldId === fieldId)) {
      refs.push(`节点「${node.nodeName}」的字段权限`)
    }
    if (node.type === 'condition') {
      ;(node.nodeProperty.groupConditions || []).forEach((group, index) => {
        if ((group.conditionList || []).some((item) => item.field === fieldId)) {
          refs.push(`条件节点「${node.nodeName}」的条件组「${group.groupName || index + 1}」`)
        }
      })
    }
    if (
      node.type === 'approval' &&
      ((node.nodeProperty.formMemberFieldIds || []).includes(fieldId) ||
        node.nodeProperty.formDeptFieldId === fieldId)
    ) {
      refs.push(`审批节点「${node.nodeName}」的表单字段引用`)
    }
  })
  return refs
}

/** 从节点属性中移除已删除字段引用 */
export const removeFieldFromFlowNodes = (nodes: FlowGraphNode[], fieldId: string): FlowGraphNode[] =>
  nodes.map((node) => {
    const prop: FlowNodeProperty = { ...node.nodeProperty }
    if (Array.isArray(prop.fieldPrems)) {
      prop.fieldPrems = prop.fieldPrems.filter((perm) => perm.fieldId !== fieldId)
    }
    if (node.type === 'condition' && Array.isArray(prop.groupConditions)) {
      prop.groupConditions = prop.groupConditions.map((group) => ({
        ...group,
        conditionList: (group.conditionList || []).filter((item) => item.field !== fieldId),
      }))
    }
    if (prop.formDeptFieldId === fieldId) prop.formDeptFieldId = ''
    if (Array.isArray(prop.formMemberFieldIds)) {
      prop.formMemberFieldIds = prop.formMemberFieldIds.filter((id) => id !== fieldId)
    }
    return { ...node, nodeProperty: prop }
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
