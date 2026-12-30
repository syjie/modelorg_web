/** 填单设置 - 人员权限范围 */
export type FillPersonnelScope = 'all' | 'specific'

/** 填单设置 - 明细查看权限 */
export type FillDetailView = 'disabled' | 'all' | 'specific'

/** 填单设置 - 分派对象类型：1 成员、2 标签、4 部门 */
export type FillAssigneeType = 1 | 2 | 4

/** 填单设置 - 分派对象 */
export type FillAssignee = {
  type: FillAssigneeType
  targetId: number | string
  name: string
  avatarUrl?: string
}

/** 画布连线形状：曲线或直线 */
export type FlowLineShape = 'curve' | 'straight'

/** 部门负责人节点引用的自定义部门 */
export type FlowDeptRef = {
  deptId: number
  name?: string
}

/** 填单设置 - 人员权限 */
export type FillPersonnelConfig = {
  scope: FillPersonnelScope
  scopeUserIds: number[]
  scopeDepartmentIds: number[]
  scopeAssigneeList: FillAssignee[]
  enableRelevant: boolean
  allowFreeSelectRelevant: boolean
  defaultRelevantUserIds: number[]
  defaultRelevantDepartmentIds: number[]
  defaultRelevantAssigneeList: FillAssignee[]
  detailView: FillDetailView
  detailViewUserIds: number[]
  detailViewDepartmentIds: number[]
  detailViewAssigneeList: FillAssignee[]
  appDetailDownload: boolean
  appDetailDownloadScope: FillPersonnelScope
  appDetailDownloadUserIds: number[]
  appDetailDownloadDepartmentIds: number[]
  appDetailDownloadAssigneeList: FillAssignee[]
  appDataReport: boolean
}

type FillPersonnelInput = Partial<FillPersonnelConfig> & {
  appDetailView?: FillPersonnelScope
  appDetailViewUserIds?: number[]
  appDetailViewDepartmentIds?: number[]
  appDetailViewAssigneeList?: FillAssignee[]
}

type FillConfigInput = Omit<Partial<FillConfig>, 'personnel'> & {
  personnel?: FillPersonnelInput
}

/** 填单设置 - 填写规则与限制 */
export type FillSettingsConfig = {
  effectiveTime: [string, string] | null
  fillTimeLimit: string
  totalCount: number
  perUserLimit: number
  dailyLimit: number
  dailyLimitUnit: string
  restrictions: {
    allowDraft: boolean
    allowAlbumUpload: boolean
    imageWatermark: boolean
    allowDeleteSubmitted: boolean
    allowAnonymous: boolean
  }
}

/** 填单设置 - 提交跳转类型 */
export type FillSubmitRedirectType = 'system' | 'url'

/** 填单设置 - 提交后系统页面 */
export type FillSubmitSystemPage =
  | 'home'
  | 'todo'
  | 'submitted'
  | 'quickStart'
  | 'fillPage'
  | 'formDetail'

/** 填单设置 - 数据提交 */
export type FillSubmitSettingsConfig = {
  redirectType: FillSubmitRedirectType
  systemPage: FillSubmitSystemPage
  redirectUrl: string
}

/** 填单设置 - 打印设置 */
export type FillPrintSettingsConfig = {
  enableAppDetailPrint: boolean
}

/** 填单设置 - 通知方式 */
export type FillNotificationMethod = 'site' | 'wecom' | 'email'

/** 填单设置 - 提醒设置 */
export type FillRemindSettingsConfig = {
  notifyRelevantOnSubmit: boolean
  notifyRelevantOnApproved: boolean
  notificationMethods: FillNotificationMethod[]
}

/** 填单设置 - 高级设置 */
export type FillAdvancedSettingsConfig = {
  allowMentionToAddRelevant: boolean
  showReadRecords: boolean
  allowSubmitterClosePending: boolean
  allowSubmitterCopyForm: boolean
}

/** 完整填单设置（对应 fill_json） */
export type FillConfig = {
  personnel: FillPersonnelConfig
  fillSettings: FillSettingsConfig
  submitSettings: FillSubmitSettingsConfig
  printSettings: FillPrintSettingsConfig
  remindSettings: FillRemindSettingsConfig
  advancedSettings: FillAdvancedSettingsConfig
}

/** 表单元数据规则（form-create 兼容格式） */
export type ProcessFormRule = Record<string, unknown> & {
  type?: string
  field?: string
  title?: string
  value?: unknown
  props?: Record<string, unknown>
  validate?: Array<Record<string, unknown>>
  children?: ProcessFormRule[]
}

/** 表单设计全局配置 */
export type ProcessFormOptions = {
  form?: {
    labelWidth?: number
    labelPosition?: string
  }
  formTitleStyle?: Record<string, unknown>
  fieldTitleStyle?: Record<string, unknown>
  description?: string
  richTextHtml?: string
  attachments?: unknown[]
  attachmentFileIds?: unknown[]
  [key: string]: unknown
}

/** 表单设计协议（对应 form_json） */
export type ProcessFormJson = {
  rule: ProcessFormRule[]
  options: ProcessFormOptions
  designer?: {
    schemaVersion?: number
    rules?: DesignRule[]
    [key: string]: unknown
  }
}

/** 字段权限：E 可编辑、R 只读、H 隐藏 */
export type FlowFieldPermissionValue = 'E' | 'R' | 'H'

/** 节点字段权限项 */
export type FlowFieldPermission = {
  fieldId: string
  fieldName?: string
  perm: FlowFieldPermissionValue
  allowCreate?: boolean
  [key: string]: unknown
}

/** 条件运算符（后端契约口径） */
export type FlowConditionOperator =
  | 'eq'
  | 'neq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'contains'
  | 'not_contains'
  | 'in'
  | 'empty'
  | 'not_empty'

export type FlowConditionSelectedItem = {
  type?: FillAssigneeType
  targetId: number | string
  name: string
}

/** 条件行（标准字段对齐后端契约，保留参考项目旧键用于兼容读取） */
export type FlowConditionItem = {
  id: string
  field: string
  label?: string
  type?: string
  op: FlowConditionOperator
  value?: unknown
  key?: string
  optType?: string
  zdy1?: unknown
  zdy2?: unknown
  selectedItems?: FlowConditionSelectedItem[]
  [key: string]: unknown
}

/** 条件组 */
export type FlowConditionGroup = {
  groupId: string
  groupName?: string
  weight: number
  condRelation: boolean
  conditionList: FlowConditionItem[]
  targetNodeId?: string
  lineShape?: FlowLineShape
  [key: string]: unknown
}

/** 审批人计算类型 */
export type FlowApproverType =
  | 'user'
  | 'role'
  | 'dept_leader'
  | 'initiator_dept_leader'

/** 多人审批策略 */
export type FlowMultiApproverStrategy = 'all' | 'any' | 'sequential'

/** 数据更新节点映射来源类型 */
export type FlowUpdateSourceKind = 'field' | 'system' | 'literal'

/** 数据更新节点缺值处理策略 */
export type FlowUpdateMissingStrategy = 'error' | 'default' | 'skip'

/** 数据更新节点字段映射 */
export type FlowUpdateMapping = {
  target: string
  type?: string
  source: {
    kind: FlowUpdateSourceKind
    field?: string
    name?: string
    value?: unknown
  }
  missing: FlowUpdateMissingStrategy
  default?: unknown
}

/** 数据更新节点配置：只保存实体与映射元数据，不保存目标记录业务值 */
export type FlowUpdateConfig = {
  target_entity_id?: number
  record_ref?: string
  mapping: FlowUpdateMapping[]
}

/** 延时节点配置 */
export type FlowDelayConfig = {
  timingMode: 'duration' | 'absolute'
  durationSeconds: number
  dueAt: string
}

/** 子流程输出字段映射 */
export type FlowSubflowOutputMapping = {
  source: string
  target: string
  missing: FlowUpdateMissingStrategy
  default?: unknown
}

/** 子流程同步等待配置：发布版本与字段映射均固定在父流程快照中 */
export type FlowSubflowConfig = {
  flowId?: number
  flowVersionId?: number
  inputMapping: FlowUpdateMapping[]
  outputMapping: FlowSubflowOutputMapping[]
  rejectNextNodeId: string
  closeNextNodeId: string
  timeoutNextNodeId: string
  timeoutSeconds: number
}

/** 外部响应字段映射 */
export type FlowExternalResponseMapping = {
  source: string
  target: string
  missing: FlowUpdateMissingStrategy
  default?: unknown
}

/** 外部请求节点配置：只保存连接、操作和映射元数据，不保存凭证或业务报文 */
export type FlowExternalRequestConfig = {
  connectionId?: number
  operationId?: number
  timeoutSeconds: number
  requestMapping: FlowUpdateMapping[]
  responseMapping: FlowExternalResponseMapping[]
  failureMode: string
  failureNextNodeId: string
}

/** 节点扩展属性 */
export type FlowNodeProperty = Record<string, unknown> & {
  handlerType?: 1 | 2 | 3 | 4 | 6
  assigneeList?: FillAssignee[]
  handlerTagRoleList?: FillAssignee[]
  deptSourceType?: 1 | 2 | 3 | 4
  customDepts?: FlowDeptRef[]
  formDeptFieldId?: string
  enableCountersign?: boolean
  timeoutHours?: number
  allowReject?: boolean
  requiredFields?: string[]
  updateConfig?: FlowUpdateConfig
  delayConfig?: FlowDelayConfig
  subflowConfig?: FlowSubflowConfig
  externalRequestConfig?: FlowExternalRequestConfig
  joinMode?: string
  requiredCount?: unknown
  joinNodeId?: string
  forkNodeId?: string
  copyerAssigneeList?: FillAssignee[]
  copyerConditionConfig?: Record<string, unknown>
  formMemberFieldIds?: string[]
  approver_type?: FlowApproverType
  approver_ids_json?: Array<number | string>
  approver_role_ids?: Array<number | string>
  approver_dept_ids?: Array<number | string>
  multi_strategy?: FlowMultiApproverStrategy
  fieldPrems?: FlowFieldPermission[]
  groupRelation?: boolean
  groupConditions?: FlowConditionGroup[]
  defaultTransitionNodeId?: string
  defaultTransitionLineShape?: FlowLineShape
  transitionLineShape?: FlowLineShape
  isDefault?: 0 | 1
  allowWithdrawOneNode?: boolean
  allowWithdrawMultipleNodes?: boolean
  allowPromoterUrge?: boolean
}

/** 流程节点数值类型（与后端契约一致） */
export const PROCESS_NODE_TYPE = {
  start: 1,
  condition: 3,
  approval: 4,
  cc: 6,
  handle: 8,
  update_data: 9,
  parallel_fork: 10,
  parallel_join: 11,
  delay: 12,
  subflow: 13,
  external_request: 14,
  end: 99,
} as const

export type ProcessNodeTypeNumeric = (typeof PROCESS_NODE_TYPE)[keyof typeof PROCESS_NODE_TYPE]

/** 流程设计节点（flow_json 单节点） */
export type ProcessFlowNode = {
  nodeId: string
  nodeType: ProcessNodeTypeNumeric
  nodeName?: string
  nodeDisplayName?: string
  nodeFrom?: string
  nodeTo?: string[]
  nodeWeight?: number
  nodeX?: number
  nodeY?: number
  nodeWidth?: number
  nodeHeight?: number
  nodeProperty?: FlowNodeProperty | null
  nodeEndConfig?: Record<string, unknown>
  [key: string]: unknown
}

/** 完整流程设置保存载荷 */
export type ProcessDefinitionPayload = {
  id?: number
  name: string
  form_json: ProcessFormJson
  fill_json: FillConfig
  flow_json: ProcessFlowNode[]
  icon?: string
  bg_color?: string
  group_id?: number | null
  type?: number | string
  description?: string
}

/** 流程设计详情（接口返回可为平铺或嵌套在 definition 中） */
export type ProcessDefinitionDetail = {
  id: number
  name: string
  desc?: string
  description?: string
  group_id?: number | null
  type?: number | string
  icon?: string
  bg_color?: string
  form_json?: unknown
  fill_json?: unknown
  flow_json?: unknown
  is_current?: boolean
}

/** 填单设置默认值（与参考项目 FillConfig 严格对齐） */
export const defaultFillConfig = (): FillConfig => ({
  personnel: {
    scope: 'all',
    scopeUserIds: [],
    scopeDepartmentIds: [],
    scopeAssigneeList: [],
    enableRelevant: true,
    allowFreeSelectRelevant: false,
    defaultRelevantUserIds: [],
    defaultRelevantDepartmentIds: [],
    defaultRelevantAssigneeList: [],
    detailView: 'disabled',
    detailViewUserIds: [],
    detailViewDepartmentIds: [],
    detailViewAssigneeList: [],
    appDetailDownload: false,
    appDetailDownloadScope: 'all',
    appDetailDownloadUserIds: [],
    appDetailDownloadDepartmentIds: [],
    appDetailDownloadAssigneeList: [],
    appDataReport: false,
  },
  fillSettings: {
    effectiveTime: null,
    fillTimeLimit: 'none',
    totalCount: 0,
    perUserLimit: 0,
    dailyLimit: 0,
    dailyLimitUnit: 'day',
    restrictions: {
      allowDraft: true,
      allowAlbumUpload: true,
      imageWatermark: false,
      allowDeleteSubmitted: false,
      allowAnonymous: false,
    },
  },
  submitSettings: {
    redirectType: 'system',
    systemPage: 'submitted',
    redirectUrl: '',
  },
  printSettings: {
    enableAppDetailPrint: true,
  },
  remindSettings: {
    notifyRelevantOnSubmit: true,
    notifyRelevantOnApproved: true,
    notificationMethods: ['site', 'wecom'],
  },
  advancedSettings: {
    allowMentionToAddRelevant: true,
    showReadRecords: false,
    allowSubmitterClosePending: true,
    allowSubmitterCopyForm: true,
  },
})

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const parseMaybeJson = (value: unknown): unknown => {
  let parsed = value
  for (let index = 0; index < 2 && typeof parsed === 'string'; index += 1) {
    const text = parsed.trim()
    if (!text) return null
    try {
      parsed = JSON.parse(text)
    } catch {
      return parsed
    }
  }
  return parsed
}

const normalizeIds = (value: unknown): number[] =>
  Array.isArray(value)
    ? [...new Set(value.map((item) => Number(item)).filter((item) => Number.isFinite(item)))]
    : []

const normalizeAssignees = (value: unknown): FillAssignee[] => {
  const parsed = parseMaybeJson(value)
  if (!Array.isArray(parsed)) return []
  const seen = new Set<string>()
  const result: FillAssignee[] = []
  for (const item of parsed) {
    if (!isRecord(item)) continue
    const type = Number(item.type ?? 1)
    const targetId = item.targetId ?? item.target_id ?? item.id
    if (![1, 2, 4].includes(type) || targetId === undefined || targetId === null || targetId === '') continue
    const key = `${type}-${String(targetId)}`
    if (seen.has(key)) continue
    seen.add(key)
    result.push({
      type: type as FillAssigneeType,
      targetId: typeof targetId === 'number' ? targetId : String(targetId),
      name: String(item.name ?? item.label ?? item.userName ?? ''),
      ...(item.avatarUrl ? { avatarUrl: String(item.avatarUrl) } : {}),
    })
  }
  return result
}

const normalizeIdsOrList = (
  ids: unknown,
  list: FillAssignee[],
  type: FillAssigneeType,
  legacy?: unknown,
): number[] => {
  const source = Array.isArray(ids) ? ids : legacy
  if (Array.isArray(source)) {
    return normalizeIds(source).filter((id) => Number.isInteger(id) && id > 0)
  }
  return normalizeIds(
    list.filter((item) => item.type === type).map((item) => item.targetId),
  ).filter((id) => Number.isInteger(id) && id > 0)
}

/** 归一化 fill_json，补齐参考项目全部缺省字段并兼容旧字段 */
export const normalizeFillConfig = (config: unknown): FillConfig => {
  const defaults = defaultFillConfig()
  const parsed = parseMaybeJson(config)
  const source: FillConfigInput = isRecord(parsed) ? (parsed as FillConfigInput) : {}
  const personnelSource: FillPersonnelInput = isRecord(source.personnel)
    ? (source.personnel as FillPersonnelInput)
    : {}
  const {
    appDetailView,
    appDetailViewUserIds,
    appDetailViewDepartmentIds,
    appDetailViewAssigneeList,
    ...personnelRest
  } = personnelSource

  const scopeAssigneeList = normalizeAssignees(personnelRest.scopeAssigneeList)
  const defaultRelevantAssigneeList = normalizeAssignees(personnelRest.defaultRelevantAssigneeList)
  const detailViewAssigneeList = normalizeAssignees(personnelRest.detailViewAssigneeList)
  const appDetailDownloadAssigneeList = normalizeAssignees(
    personnelRest.appDetailDownloadAssigneeList ?? appDetailViewAssigneeList,
  )

  const remindSource: Partial<FillRemindSettingsConfig> = isRecord(source.remindSettings)
    ? (source.remindSettings as Partial<FillRemindSettingsConfig>)
    : {}
  const notificationOptions: FillNotificationMethod[] = ['site', 'wecom', 'email']
  const notificationMethods = Array.isArray(remindSource.notificationMethods)
    ? notificationOptions.filter((method) =>
        (remindSource.notificationMethods as unknown[]).includes(method),
      )
    : defaults.remindSettings.notificationMethods

  const fillSettingsSource: Partial<FillSettingsConfig> = isRecord(source.fillSettings)
    ? (source.fillSettings as Partial<FillSettingsConfig>)
    : {}
  const restrictionsSource: Partial<FillSettingsConfig['restrictions']> = isRecord(
    fillSettingsSource.restrictions,
  )
    ? (fillSettingsSource.restrictions as Partial<FillSettingsConfig['restrictions']>)
    : {}
  const submitSource: Partial<FillSubmitSettingsConfig> = isRecord(source.submitSettings)
    ? (source.submitSettings as Partial<FillSubmitSettingsConfig>)
    : {}
  const printSource: Partial<FillPrintSettingsConfig> = isRecord(source.printSettings)
    ? (source.printSettings as Partial<FillPrintSettingsConfig>)
    : {}
  const advancedSource: Partial<FillAdvancedSettingsConfig> = isRecord(source.advancedSettings)
    ? (source.advancedSettings as Partial<FillAdvancedSettingsConfig>)
    : {}

  const effectiveTime = Array.isArray(fillSettingsSource.effectiveTime)
    ? (fillSettingsSource.effectiveTime as unknown[])
        .slice(0, 2)
        .map((item) => (item == null ? '' : String(item))) as [string, string]
    : defaults.fillSettings.effectiveTime

  return {
    personnel: {
      ...defaults.personnel,
      ...personnelRest,
      scope: personnelRest.scope === 'specific' ? 'specific' : 'all',
      scopeAssigneeList,
      scopeUserIds: normalizeIdsOrList(
        personnelRest.scopeUserIds,
        scopeAssigneeList,
        1,
      ),
      scopeDepartmentIds: normalizeIdsOrList(
        personnelRest.scopeDepartmentIds,
        scopeAssigneeList,
        4,
      ),
      defaultRelevantAssigneeList,
      defaultRelevantUserIds: normalizeIdsOrList(
        personnelRest.defaultRelevantUserIds,
        defaultRelevantAssigneeList,
        1,
      ),
      defaultRelevantDepartmentIds: normalizeIdsOrList(
        personnelRest.defaultRelevantDepartmentIds,
        defaultRelevantAssigneeList,
        4,
      ),
      detailView:
        personnelRest.detailView === 'all' || personnelRest.detailView === 'specific'
          ? personnelRest.detailView
          : 'disabled',
      detailViewAssigneeList,
      detailViewUserIds: normalizeIdsOrList(
        personnelRest.detailViewUserIds,
        detailViewAssigneeList,
        1,
      ),
      detailViewDepartmentIds: normalizeIdsOrList(
        personnelRest.detailViewDepartmentIds,
        detailViewAssigneeList,
        4,
      ),
      appDetailDownloadScope:
        personnelRest.appDetailDownloadScope === 'specific' ||
        (personnelRest.appDetailDownloadScope === undefined && appDetailView === 'specific')
          ? 'specific'
          : 'all',
      appDetailDownloadAssigneeList,
      appDetailDownloadUserIds: normalizeIdsOrList(
        personnelRest.appDetailDownloadUserIds,
        appDetailDownloadAssigneeList,
        1,
        appDetailViewUserIds,
      ),
      appDetailDownloadDepartmentIds: normalizeIdsOrList(
        personnelRest.appDetailDownloadDepartmentIds,
        appDetailDownloadAssigneeList,
        4,
        appDetailViewDepartmentIds,
      ),
      enableRelevant:
        typeof personnelRest.enableRelevant === 'boolean'
          ? personnelRest.enableRelevant
          : defaults.personnel.enableRelevant,
      allowFreeSelectRelevant:
        typeof personnelRest.allowFreeSelectRelevant === 'boolean'
          ? personnelRest.allowFreeSelectRelevant
          : defaults.personnel.allowFreeSelectRelevant,
      appDetailDownload:
        typeof personnelRest.appDetailDownload === 'boolean'
          ? personnelRest.appDetailDownload
          : defaults.personnel.appDetailDownload,
      appDataReport:
        typeof personnelRest.appDataReport === 'boolean'
          ? personnelRest.appDataReport
          : defaults.personnel.appDataReport,
    },
    fillSettings: {
      ...defaults.fillSettings,
      ...fillSettingsSource,
      effectiveTime,
      fillTimeLimit: String(fillSettingsSource.fillTimeLimit ?? defaults.fillSettings.fillTimeLimit),
      totalCount: Number(fillSettingsSource.totalCount ?? defaults.fillSettings.totalCount) || 0,
      perUserLimit: Number(fillSettingsSource.perUserLimit ?? defaults.fillSettings.perUserLimit) || 0,
      dailyLimit: Number(fillSettingsSource.dailyLimit ?? defaults.fillSettings.dailyLimit) || 0,
      dailyLimitUnit: String(fillSettingsSource.dailyLimitUnit ?? defaults.fillSettings.dailyLimitUnit),
      restrictions: {
        ...defaults.fillSettings.restrictions,
        ...restrictionsSource,
      },
    },
    submitSettings: {
      ...defaults.submitSettings,
      ...submitSource,
      redirectType: submitSource.redirectType === 'url' ? 'url' : 'system',
      systemPage: (submitSource.systemPage as FillSubmitSystemPage | undefined) ?? defaults.submitSettings.systemPage,
      redirectUrl: String(submitSource.redirectUrl ?? defaults.submitSettings.redirectUrl),
    },
    printSettings: {
      ...defaults.printSettings,
      ...printSource,
      enableAppDetailPrint:
        typeof printSource.enableAppDetailPrint === 'boolean'
          ? printSource.enableAppDetailPrint
          : defaults.printSettings.enableAppDetailPrint,
    },
    remindSettings: {
      ...defaults.remindSettings,
      ...remindSource,
      notifyRelevantOnSubmit:
        typeof remindSource.notifyRelevantOnSubmit === 'boolean'
          ? remindSource.notifyRelevantOnSubmit
          : defaults.remindSettings.notifyRelevantOnSubmit,
      notifyRelevantOnApproved:
        typeof remindSource.notifyRelevantOnApproved === 'boolean'
          ? remindSource.notifyRelevantOnApproved
          : defaults.remindSettings.notifyRelevantOnApproved,
      notificationMethods,
    },
    advancedSettings: {
      ...defaults.advancedSettings,
      ...advancedSource,
      allowMentionToAddRelevant:
        typeof advancedSource.allowMentionToAddRelevant === 'boolean'
          ? advancedSource.allowMentionToAddRelevant
          : defaults.advancedSettings.allowMentionToAddRelevant,
      showReadRecords:
        typeof advancedSource.showReadRecords === 'boolean'
          ? advancedSource.showReadRecords
          : defaults.advancedSettings.showReadRecords,
      allowSubmitterClosePending:
        typeof advancedSource.allowSubmitterClosePending === 'boolean'
          ? advancedSource.allowSubmitterClosePending
          : defaults.advancedSettings.allowSubmitterClosePending,
      allowSubmitterCopyForm:
        typeof advancedSource.allowSubmitterCopyForm === 'boolean'
          ? advancedSource.allowSubmitterCopyForm
          : defaults.advancedSettings.allowSubmitterCopyForm,
    },
  }
}
import type { DesignRule } from './rules'
