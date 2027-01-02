import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  App,
  Button,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Tag,
  Tooltip,
} from 'antd'

import type { EntityFieldOption, EntityListItem } from '../../api/entity'
import { getEntityDraft, previewEntityDraft, publishEntityDraft } from '../../api/entityDraft'
import { fetchEntities } from '../../api/entity'
import type { DesignCheckResult, DesignIssue } from '../../api/design'
import { ApiError } from '../../api/http'
import type { DeptOption, RoleDTO, UserOption } from '../../api/system'
import { fetchDepts, fetchRoles, fetchUsers } from '../../api/system'
import type {
  FlowDefinitionDetailDTO,
  FlowDraft,
  FlowReleasePlan,
  FlowDesignVersionDTO,
  FlowSimulationResult,
  SaveFlowDesignPayload,
} from '../../api/workflow'
import {
  fetchFlowDefinitionDetail,
  getFlowDraft,
  openFlowDraft,
  previewFlowDraft,
  publishFlowDraft,
  restoreFlowDraft,
  saveFlowDraft,
  offlineFlowDefinition,
  publishFlowDefinition,
  rollbackFlowDefinitionVersion,
  saveFlowDesign,
  validateFlowDesign,
} from '../../api/workflow'
import DesignIssuePanel from '../../components/design/DesignIssuePanel'
import Icon, { isIconName, type IconName } from '../../components/icons'
import { useUndoRedo } from '../../hooks/useUndoRedo'
import {
  clearDesignBackups,
  downloadDesignBackup,
  serializeDesignBackup,
} from '../../utils/process/designBackup'
import { useAuthStore } from '../../store/auth'
import TemplateLibrary from './components/TemplateLibrary'
import type { FillConfig, ProcessFormJson, ProcessFormRule } from '../../types/process'
import { defaultFillConfig, normalizeFillConfig } from '../../types/process'
import { errorMessage } from '../../utils/error'
import { hasVisibleDesignOverlay } from '../../utils/designOverlay'
import {
  initialDesignIssueFilters,
  markDesignIssuesStale,
  mergeDesignIssueResults,
} from '../../utils/designIssues'
import { normalizeDefaultSource, normalizeTextFormat } from '../../utils/fieldConfig'
import { FLOW_DEFINITION_STATUS_META } from '../../utils/flowStatus'
import {
  createFormRule,
  getFormFieldDescriptors,
  inspectFormJson,
  isRecord,
  normalizeFormJson,
  resolveRuleFieldType,
  setRuleDefaultValueSource,
  setRuleFixedDefaultValue,
  setRuleTextFormat,
  validateFormJson,
  type FormFieldType,
} from '../../utils/process/formJson'
import type {
  FlowFieldReferenceProperty,
  FlowGraphNode,
  FlowReferenceFocus,
} from '../../utils/process/flowDesign'
import {
  duplicateFlowNode,
  getFlowReferenceProperty,
  getOperatorsForFieldType,
  inspectFillConfig,
  normalizeFlowJson,
  removeFieldFromFlowNodes,
  renameFieldInFlowNodes,
  toProcessFlowJson,
  validateFillConfig,
  validateFlowNodes,
} from '../../utils/process/flowDesign'
import {
  simulationEdgeStates,
  simulationNodeStates,
} from '../../utils/process/flowSimulation'
import FillDesigner from './components/fill/FillDesigner'
import FlowDesigner from './components/FlowDesigner'
import FlowSimulationDrawer from './components/FlowSimulationDrawer'
import FormDesigner from './components/FormDesigner'
import PermissionMatrixDrawer from './components/PermissionMatrixDrawer'
import VersionHistoryDrawer from './components/VersionHistoryDrawer'
import { FlowReleaseSummary } from './components/FlowDesignChanges'
import FormPreviewDrawer from './components/FormPreviewDrawer'

function formForDesignSave(form: ProcessFormJson): ProcessFormJson {
  const normalized = normalizeFormJson(form)
  const clean = (rules: ProcessFormRule[]) => {
    for (const rule of rules) {
      const config = rule.props?.subtable_config
      if (config && typeof config === 'object' && !Array.isArray(config)) {
        const copy: Record<string, unknown> = { ...config }
        delete copy.columns_restricted
        rule.props = { ...rule.props, subtable_config: copy }
      }
      if (rule.children) clean(rule.children)
    }
  }
  clean(normalized.rule)
  return normalized
}

export function collectLocalFlowIssues(
  form: ProcessFormJson,
  fill: FillConfig,
  flowType: number,
  nodes: FlowGraphNode[],
  sourceEntityId?: number,
  currentFlowId?: number,
): DesignIssue[] {
  const normalizedForm = formForDesignSave(form)
  const normalizedFill = normalizeFillConfig(fill)
  const issues: DesignIssue[] = []
  inspectFormJson(normalizedForm).forEach((finding) => {
    issues.push({
      rule: 'local.form.invalid',
      severity: 'error',
      step: 'form',
      field: finding.field,
      path: finding.path,
      message: finding.message,
    })
  })
  inspectFillConfig(normalizedFill).forEach((finding) => {
    issues.push({
      rule: 'local.fill.invalid',
      severity: 'error',
      step: 'fill',
      path: finding.path,
      message: finding.message,
    })
  })
  if (flowType === 2) {
    validateFlowNodes(nodes, normalizedForm, 'save', {
      sourceEntityId,
      currentFlowId,
    }).forEach((message, index) => {
      const nodeIndex = nodes.findIndex(
        (node) =>
          message.includes(`「${node.nodeName}」`) ||
          message.includes(`「${node.nodeId}」`),
      )
      const node = nodeIndex >= 0 ? nodes[nodeIndex] : undefined
      const field = message.match(/字段(?:「|“)([^」”]+)[」”]/)?.[1]
      let property = 'nodeProperty'
      if (message.includes('字段权限') || message.includes('权限必须为')) {
        property = 'nodeProperty.fieldPrems'
      } else if (message.includes('条件')) {
        property = 'nodeProperty.groupConditions'
      } else if (message.includes('处理人') || message.includes('人员字段')) {
        property = 'nodeProperty.assignee'
      } else if (message.includes('数据更新')) {
        property = 'nodeProperty.updateConfig'
      } else if (message.includes('必填字段')) {
        property = 'nodeProperty.requiredFields'
      } else if (message.includes('超时') || message.includes('逾期')) {
        property = 'nodeProperty.timeout'
      }
      issues.push({
        rule: 'local.flow.invalid',
        severity: 'error',
        step: 'flow',
        field,
        node_id: node?.nodeId,
        path: node
          ? `flow_json[${nodeIndex}].${property}`
          : `flow_json.local[${index}]`,
        message,
      })
    })
  }
  return issues
}

const DESIGN_STEPS = [
  { key: 'form', label: '表单设计' },
  { key: 'fill', label: '填单设置' },
  { key: 'flow', label: '流程设定' },
] as const

const ICON_PRESETS: Array<{ name: IconName; label: string }> = [
  { name: 'account_tree', label: '流程' },
  { name: 'assignment', label: '审批' },
  { name: 'receipt_long', label: '单据' },
  { name: 'folder_open', label: '项目' },
  { name: 'payments', label: '财务' },
  { name: 'science', label: '实验' },
  { name: 'campaign', label: '营销' },
]

const BG_COLOR_PRESETS = ['#1677ff', '#ff684a', '#0f8a7a', '#8b5cf6', '#f59e0b', '#181c25']

const ENTITY_TYPE_TO_FORM: Record<string, FormFieldType> = {
  input: 'input',
  textarea: 'textarea',
  number: 'number',
  date: 'date',
  time: 'time',
  datetime: 'datetime',
  datetimerange: 'datetimerange',
  select: 'select',
  radio: 'radio',
  checkbox: 'checkbox',
  cascader: 'cascader',
  switch: 'switch',
  member: 'member',
  department: 'department',
  region: 'region',
  location: 'location',
  serial: 'serial',
  dataSource: 'dataSource',
  attachment: 'attachment',
  lookup: 'lookup',
  masterDetail: 'subform',
}

const resolveEntityFieldFormType = (
  entityType: string,
  propsJson?: Record<string, unknown>,
): FormFieldType => {
  const declared = propsJson?.formFieldType
  if (typeof declared === 'string' && declared) {
    return resolveRuleFieldType({ props: { ...propsJson, formFieldType: declared } })
  }
  return ENTITY_TYPE_TO_FORM[entityType] || 'input'
}

export const formJsonFromEntityFields = (
  fields: Array<{
    field: string
    type: string
    label: string
    sort?: number
    status?: number
    validate_json?: Record<string, unknown>
    options_json?: EntityFieldOption[]
    props_json?: Record<string, unknown>
    default_source?: string
  }>,
): ProcessFormJson => {
  const enabled = fields
    .filter((field) => field.status === undefined || field.status === 1)
    .slice()
    .sort((left, right) => Number(left.sort ?? 0) - Number(right.sort ?? 0))
  const existingFields: string[] = []
  const rules: ProcessFormRule[] = enabled.map((field) => {
    const formType = resolveEntityFieldFormType(field.type, field.props_json)
    const baseRule = createFormRule(formType, existingFields)
    existingFields.push(field.field)
    const props: Record<string, unknown> = {
      ...(baseRule.props || {}),
      ...(field.props_json || {}),
      formFieldType: formType,
    }
    if (field.options_json?.length) {
      props.options = field.options_json.map((item) => ({ ...item }))
    }
    const validate: Array<Record<string, unknown>> = []
    const validateSource = field.validate_json || {}
    if (validateSource.required) {
      validate.push({ required: true, message: `请填写${field.label}`, trigger: 'blur' })
    }
    if (validateSource.max_length !== undefined) {
      validate.push({
        max: Number(validateSource.max_length),
        message: `最多输入 ${String(validateSource.max_length)} 个字符`,
        trigger: 'blur',
      })
    }
    if (validateSource.min_length !== undefined) {
      validate.push({
        min: Number(validateSource.min_length),
        message: `至少输入 ${String(validateSource.min_length)} 个字符`,
        trigger: 'blur',
      })
    }
    if (validateSource.pattern) {
      validate.push({ pattern: String(validateSource.pattern), message: '格式不正确', trigger: 'blur' })
    }
    const textFormat = normalizeTextFormat(validateSource.format)
    if (textFormat) {
      validate.push({ format: textFormat })
    }
    let rule: ProcessFormRule = {
      ...baseRule,
      field: field.field,
      title: field.label || field.field,
      props,
      validate,
      ...(field.options_json?.length
        ? { options: field.options_json.map((item) => ({ ...item })) }
        : {}),
    }
    const defaultSource = normalizeDefaultSource(field.default_source)
    if (defaultSource) {
      rule = setRuleDefaultValueSource(rule, defaultSource)
      if (defaultSource === 'fixed') {
        const rawProps = field.props_json || {}
        const fixedValue =
          rawProps.default_value ?? rawProps.customDefaultValue ?? rawProps.defaultValue
        if (fixedValue !== undefined) {
          rule = setRuleFixedDefaultValue(rule, fixedValue)
        }
      }
    }
    if (textFormat) {
      rule = setRuleTextFormat(rule, textFormat)
    }
    return rule
  })
  return {
    rule: rules,
    options: {
      form: { labelWidth: 120, labelPosition: 'left' },
    },
  }
}

interface ApplyDetailOptions {
  initial?: boolean
  preserveNodeId?: string | null
  fallback?: {
    name: string
    icon: string
    description: string
    groupId: number
    flowType: 1 | 2
    bgColor: string
    formJson: ProcessFormJson
    fillJson: FillConfig
    nodes: FlowGraphNode[]
  }
}

interface DesignUndoSnapshot {
  formJson: ProcessFormJson
  fillJson: FillConfig
  nodes: FlowGraphNode[]
  name: string
  icon: string
  description: string
  groupId: number
  flowType: 1 | 2
  bgColor: string
}

interface LocalDesignBackup {
  savedAt: string
  draftRevision?: number
  baselineVersion: number
  design: DesignUndoSnapshot
}

const removeLocalDesignBackup = (key: string) => {
  if (!key) return
  try {
    window.localStorage.removeItem(key)
  } catch (error) {
    console.warn('清理本地设计副本失败', error)
  }
}

const cleanupFlowRefsForFieldType = (
  nodes: FlowGraphNode[],
  field: string,
  nextType: FormFieldType,
): FlowGraphNode[] =>
  nodes.map((node) => {
    const prop = { ...node.nodeProperty }
    if (node.type === 'condition' && prop.groupConditions) {
      const allowed = getOperatorsForFieldType(nextType)
      prop.groupConditions = prop.groupConditions.map((group) => ({
        ...group,
        conditionList: group.conditionList.map((item) => {
          if (item.field !== field) return item
          const op = allowed.includes(item.op) ? item.op : allowed[0] || 'eq'
          return {
            ...item,
            type: nextType,
            op,
            value: op === 'empty' || op === 'not_empty' ? undefined : '',
          }
        }),
      }))
    }
    if (node.type === 'approval' || node.type === 'handle') {
      if (prop.formDeptFieldId === field && nextType !== 'department') {
        prop.formDeptFieldId = ''
      }
      if (Array.isArray(prop.formMemberFieldIds) && nextType !== 'member') {
        prop.formMemberFieldIds = prop.formMemberFieldIds.filter((item) => item !== field)
      }
    }
    return { ...node, nodeProperty: prop }
  })

const extractErrorNodeIds = (error: unknown): string[] => {
  const data = error instanceof ApiError ? error.data : null
  if (!data || typeof data !== 'object' || Array.isArray(data)) return []
  const rawList = (data as { error_nodes?: unknown }).error_nodes
  if (!Array.isArray(rawList)) return []
  const nodeIds = rawList
    .map((item) => {
      if (typeof item === 'string') return item.trim()
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        const record = item as Record<string, unknown>
        return String(record.node_id ?? record.nodeId ?? record.id ?? '').trim()
      }
      return ''
    })
    .filter(Boolean)
  return [...new Set(nodeIds)]
}

/** 流程设计页：表单设计 → 填单设置 → 流程设定 */
export default function FlowDesign() {
  const { id } = useParams()
  const flowId = Number(id)
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { message, modal } = App.useApp()
  const currentUserId = useAuthStore((state) => state.user?.uid || 0)

  const [detail, setDetail] = useState<FlowDefinitionDetailDTO | null>(null)
  const [draft, setDraft] = useState<FlowDraft | null>(null)
  const [draftConflict, setDraftConflict] = useState(false)
  const [release, setRelease] = useState<{ plan: FlowReleasePlan; requestId: string }>()
  const draftSaving = useRef(false)
  const [formJson, setFormJson] = useState<ProcessFormJson>(() => normalizeFormJson(null))
  const computedFields = useMemo(() => {
    const result = new Set((detail?.fields ?? [])
      .filter((field) => field.formula_json?.expression || field.formula_json?.redacted)
      .map((field) => field.field))
    for (const field of getFormFieldDescriptors(formJson)) {
      if (field.type === 'calculate' || field.type === 'stat') result.add(field.field)
    }
    if (Array.isArray(formJson.designer?.formulas)) {
      for (const config of formJson.designer.formulas) {
        if (isRecord(config) && typeof config.target === 'string' && config.target &&
            (config.expression || config.redacted)) result.add(config.target)
      }
    }
    return result
  }, [detail?.fields, formJson])
  const [fillJson, setFillJson] = useState<FillConfig>(() => defaultFillConfig())
  const [nodes, setNodes] = useState<FlowGraphNode[]>([])
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [icon, setIcon] = useState('account_tree')
  const [description, setDescription] = useState('')
  const [groupId, setGroupId] = useState(0)
  const [flowType, setFlowType] = useState<1 | 2>(2)
  const [bgColor, setBgColor] = useState('#1677ff')
  const [activeStep, setActiveStep] = useState(0)
  const [dirty, setDirty] = useState(false)
  const [users, setUsers] = useState<UserOption[]>([])
  const [usersLoadError, setUsersLoadError] = useState('')
  const [depts, setDepts] = useState<DeptOption[]>([])
  const [roles, setRoles] = useState<RoleDTO[]>([])
  const [entities, setEntities] = useState<EntityListItem[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [committing, setCommitting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [offlining, setOfflining] = useState(false)
  const [basicModalOpen, setBasicModalOpen] = useState(false)
  const [versionHistoryOpen, setVersionHistoryOpen] = useState(false)
  const [matrixTarget, setMatrixTarget] = useState<{ nodeId: string; field: string }>()
  const [referenceFocus, setReferenceFocus] = useState<FlowReferenceFocus>()
  const appliedLocation = useRef('')
  const [permissionMatrixOpen, setPermissionMatrixOpen] = useState(false)
  const [simulationOpen, setSimulationOpen] = useState(false)
  const [simulationResult, setSimulationResult] = useState<FlowSimulationResult | null>(null)
  const [checkOpen, setCheckOpen] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [checking, setChecking] = useState(false)
  const [issues, setIssues] = useState<DesignIssue[]>([])
  const [issueFilters, setIssueFilters] = useState(initialDesignIssueFilters)
  const [issueFocusPath, setIssueFocusPath] = useState<string>()
  const [editRevision, setEditRevision] = useState(0)
  const [checkedRevision, setCheckedRevision] = useState<number>()
  const [errorNodeIds, setErrorNodeIds] = useState<string[]>([])
  const [historyResetKey, setHistoryResetKey] = useState(0)
  const copiedNodeRef = useRef<FlowGraphNode | null>(null)
  useEffect(() => { copiedNodeRef.current = null }, [flowId])
  const writtenBackup = useRef<{ key: string; raw: string } | null>(null)
  const backupCheckedRef = useRef('')
  const checkSequenceRef = useRef(0)
  const savedDesignBaselineRef = useRef<DesignUndoSnapshot | null>(null)

  const invalidId = !Number.isInteger(flowId) || flowId <= 0

  const designSnapshot = useMemo<DesignUndoSnapshot>(
    () => ({
      formJson,
      fillJson,
      nodes,
      name,
      icon,
      description,
      groupId,
      flowType,
      bgColor,
    }),
    [bgColor, description, fillJson, flowType, formJson, groupId, icon, name, nodes],
  )
  const designSnapshotRef = useRef(designSnapshot)
  designSnapshotRef.current = designSnapshot
  const simulatedNodeStates = useMemo(
    () => simulationNodeStates(simulationResult),
    [simulationResult],
  )
  const simulatedEdgeStates = useMemo(
    () => simulationEdgeStates(simulationResult),
    [simulationResult],
  )
  useEffect(() => {
    setEditRevision((revision) => revision + 1)
    setIssues((current) => markDesignIssuesStale(current))
  }, [designSnapshot])
  useEffect(() => {
    if (!detail) return
    const timer = window.setTimeout(() => {
      const localIssues = collectLocalFlowIssues(
        formJson,
        fillJson,
        flowType,
        nodes,
        detail.definition.entity_id,
        detail.definition.id,
      )
      setIssues((current) =>
        mergeDesignIssueResults(current, localIssues, {
          ownsRule: (rule) => rule.startsWith('local.'),
        }),
      )
    }, 300)
    return () => window.clearTimeout(timer)
  }, [detail, designSnapshot, fillJson, flowType, formJson, nodes])
  useEffect(() => {
    setSimulationResult(null)
  }, [designSnapshot])
  const restoreDesignSnapshot = useCallback((snapshot: DesignUndoSnapshot) => {
    setFormJson(snapshot.formJson)
    setFillJson(snapshot.fillJson)
    setNodes(snapshot.nodes)
    setName(snapshot.name)
    setIcon(snapshot.icon)
    setDescription(snapshot.description)
    setGroupId(snapshot.groupId)
    setFlowType(snapshot.flowType)
    setBgColor(snapshot.bgColor)
    setSelectedNodeId((current) =>
      current && snapshot.nodes.some((node) => node.nodeId === current)
        ? current
        : snapshot.nodes[0]?.nodeId || null,
    )
    setErrorNodeIds([])
    setDirty(JSON.stringify(snapshot) !== JSON.stringify(savedDesignBaselineRef.current))
  }, [])
  const designHistory = useUndoRedo(designSnapshot, restoreDesignSnapshot, {
    resetKey: `${flowId}:${historyResetKey}`,
  })

  const applyDetail = useCallback(
    (result: FlowDefinitionDetailDTO, options: ApplyDetailOptions = {}) => {
      const { initial = false, preserveNodeId, fallback } = options
      const definition = result.definition
      const rawForm = result.form_json ?? definition.form_json
      let nextForm: ProcessFormJson
      if (rawForm !== undefined) {
        nextForm = normalizeFormJson(rawForm)
      } else if (initial) {
        nextForm = formJsonFromEntityFields(result.fields || [])
      } else {
        nextForm = fallback?.formJson ?? normalizeFormJson(null)
      }
      if (initial && nextForm.rule.length === 0 && (result.fields || []).length > 0) {
        nextForm = formJsonFromEntityFields(result.fields)
      }

      const rawFill = result.fill_json ?? definition.fill_json
      const nextFill =
        rawFill !== undefined
          ? normalizeFillConfig(rawFill)
          : fallback?.fillJson ?? defaultFillConfig()

      const rawFlow = result.flow_json ?? definition.flow_json
      const baseNodes =
        rawFlow !== undefined
          ? normalizeFlowJson(rawFlow, result.nodes)
          : initial
            ? normalizeFlowJson(undefined, result.nodes)
            : fallback?.nodes ?? normalizeFlowJson(undefined, undefined)
      const nextNodes = baseNodes

      setDetail(result)
      setFormJson(nextForm)
      setFillJson(nextFill)
      setNodes(nextNodes)
      setName(definition.name || fallback?.name || '')
      setIcon(definition.icon || fallback?.icon || 'account_tree')
      setDescription(definition.description ?? definition.desc ?? fallback?.description ?? '')
      setGroupId(Number(definition.group_id ?? fallback?.groupId ?? 0) || 0)
      setFlowType(
        definition.type === 1 ? 1 : definition.type === 2 ? 2 : fallback?.flowType ?? 2,
      )
      setBgColor(definition.bg_color || fallback?.bgColor || '#1677ff')
      setErrorNodeIds([])
      setSelectedNodeId((current) => {
        const preferred = preserveNodeId ?? current
        if (preferred && nextNodes.some((node) => node.nodeId === preferred)) {
          return preferred
        }
        return (
          nextNodes.find(
            (node) => node.type === 'approval' || node.type === 'handle',
          )?.nodeId ??
          nextNodes[0]?.nodeId ??
          null
        )
      })
      savedDesignBaselineRef.current = {
        formJson: nextForm,
        fillJson: nextFill,
        nodes: nextNodes,
        name: definition.name || fallback?.name || '',
        icon: definition.icon || fallback?.icon || 'account_tree',
        description: definition.description ?? definition.desc ?? fallback?.description ?? '',
        groupId: Number(definition.group_id ?? fallback?.groupId ?? 0) || 0,
        flowType:
          definition.type === 1 ? 1 : definition.type === 2 ? 2 : fallback?.flowType ?? 2,
        bgColor: definition.bg_color || fallback?.bgColor || '#1677ff',
      }
      setDirty(false)
      setHistoryResetKey((key) => key + 1)
    },
    [],
  )

  const applyDraft = useCallback((live: FlowDefinitionDetailDTO, next: FlowDraft) => {
    const { form_json, fill_json, flow_json, ...basic } = next.design
    setDraft(next)
    setDraftConflict(false)
    setRelease(undefined)
    applyDetail({
      ...live, form_json, fill_json, flow_json,
      definition: { ...live.definition, ...basic, form_json, fill_json, flow_json },
    })
  }, [applyDetail])

  const loadDetail = useCallback(
    async (showSpinner = true, preserveNodeId?: string | null, initial = false) => {
      if (invalidId) {
        setLoadError('流程不存在')
        setLoading(false)
        return
      }
      if (showSpinner) {
        setLoading(true)
        setLoadError('')
      }
      try {
        const result = await fetchFlowDefinitionDetail(flowId)
        const pending = result.definition.status === 2 && result.definition.published_version_id
          ? await getFlowDraft(flowId) : null
        if (pending) {
          applyDraft(result, pending)
          return
        }
        setDraft(null)
        setDraftConflict(false)
        setRelease(undefined)
        applyDetail(result, { initial, preserveNodeId })
      } catch (error) {
        if (showSpinner) {
          setLoadError(errorMessage(error, '加载流程失败'))
        } else {
          message.error(errorMessage(error, '刷新流程失败'))
        }
      } finally {
        if (showSpinner) {
          setLoading(false)
        }
      }
    },
    [applyDetail, applyDraft, flowId, invalidId, message],
  )

  useEffect(() => {
    clearDesignBackups()
    void loadDetail(true, undefined, true)
  }, [flowId, loadDetail])

  const loadUsers = useCallback(async () => {
    setUsersLoadError('')
    try {
      const result = await fetchUsers()
      setUsers(result.list)
    } catch (error) {
      setUsers([])
      setUsersLoadError(errorMessage(error, '加载预览身份失败'))
    }
  }, [])

  useEffect(() => {
    void loadUsers()
    fetchDepts()
      .then(setDepts)
      .catch(() => setDepts([]))
    fetchRoles()
      .then((result) => setRoles(result.list))
      .catch(() => setRoles([]))
    fetchEntities({ page: 1, limit: 500, status: 1 })
      .then((result) => setEntities(result.list))
      .catch(() => setEntities([]))
  }, [loadUsers])

  const readOnly = committing || (detail?.definition.status === 1 && !draft)
  const iconName: IconName = isIconName(icon) ? icon : 'account_tree'
  const statusMeta = detail
    ? FLOW_DEFINITION_STATUS_META[detail.definition.status] || FLOW_DEFINITION_STATUS_META[0]
    : FLOW_DEFINITION_STATUS_META[0]
  const localBackupKey =
    detail && !invalidId
      ? `modelorg:flow-design:${currentUserId}:${flowId}${draft ? ':shared' : ''}`
      : ''

  useEffect(() => {
    if (!detail || detail.definition.id !== flowId) return
    const location = flowId + '?' + searchParams.toString()
    if (appliedLocation.current === location) return
    appliedLocation.current = location
    if (!searchParams.has('node') && !searchParams.has('step')) return
    const nodeId = searchParams.get('node')
    const step = Number(searchParams.get('step'))
    if (step === 0 || step === 1 || step === 2) {
      setActiveStep(step)
      setIssueFocusPath(
        step === 1 ? searchParams.get('property') || 'fill_json' : undefined,
      )
    }
    if (nodeId && nodes.some((node) => node.nodeId === nodeId)) {
      setSelectedNodeId(nodeId)
      setActiveStep(2)
      const property = searchParams.get('property') || ''
      if (property.includes('fieldPrems')) {
        setMatrixTarget({ nodeId, field: searchParams.get('field') || '' })
        setPermissionMatrixOpen(true)
      } else {
        setReferenceFocus({
          nodeId,
          path: property,
          property: getFlowReferenceProperty(property),
          nonce: Date.now(),
        })
      }
    }
  }, [detail, flowId, nodes, searchParams])

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  useEffect(() => {
    if (!detail || readOnly || !localBackupKey) return
    if (!dirty) {
      const previous = writtenBackup.current
      if (previous?.key === localBackupKey) {
        try {
          if (window.localStorage.getItem(previous.key) === previous.raw) removeLocalDesignBackup(previous.key)
        } catch {
          message.warning('无法清除已撤销的设计副本，请检查浏览器存储设置')
        }
        writtenBackup.current = null
      }
      return
    }
    const timer = window.setTimeout(() => {
      const backup: LocalDesignBackup = {
        savedAt: new Date().toISOString(),
        draftRevision: draft?.revision,
        baselineVersion: detail.definition.version,
        design: designSnapshot,
      }
      try {
        const raw = serializeDesignBackup(backup)
        window.localStorage.setItem(localBackupKey, raw)
        writtenBackup.current = { key: localBackupKey, raw }
      } catch {
        message.warning('浏览器本地存储不可用，刷新后无法恢复未保存修改')
      }
    }, 2000)
    return () => window.clearTimeout(timer)
  }, [designSnapshot, detail, dirty, draft, localBackupKey, message, readOnly])

  useEffect(() => {
    if (!detail || readOnly || !localBackupKey) return
    const checkKey = `${localBackupKey}:${detail.definition.update_time}:${draft?.revision ?? 'live'}`
    if (dirty || backupCheckedRef.current === checkKey) return
    backupCheckedRef.current = checkKey
    let parsed: LocalDesignBackup
    try {
      const raw = window.localStorage.getItem(localBackupKey)
      if (!raw) return
      parsed = JSON.parse(raw) as LocalDesignBackup
    } catch {
      message.warning('无法读取设计恢复副本，请检查浏览器存储设置')
      return
    }
    if (!parsed?.design) return
    const stale = parsed.baselineVersion !== detail.definition.version || parsed.draftRevision !== draft?.revision
    modal.confirm({
      title: '发现未提交的设计恢复副本',
      content: <>
        副本保存于 {new Date(parsed.savedAt).toLocaleString()}，基线版本 v{parsed.baselineVersion}。
        {stale && '基线已经变化，仅可比较或下载另存。'}
        <details><summary>查看差异</summary>
          {Object.entries(parsed.design).map(([key, value]) => {
            const latest: unknown = Reflect.get(designSnapshotRef.current, key)
            return JSON.stringify(value) === JSON.stringify(latest) ? null : (
              <pre key={key} style={{ maxHeight: 260, overflow: 'auto' }}>{JSON.stringify({ key, 本地: value, 当前: latest }, null, 2)}</pre>
            )
          })}
        </details>
      </>,
      okText: stale ? '下载副本' : '恢复副本',
      cancelText: '丢弃副本',
      onOk: () => {
        if (stale) {
          downloadDesignBackup(
            `flow-${flowId}-v${parsed.baselineVersion}-${parsed.savedAt.replace(/[:.]/g, '-')}.json`,
            parsed,
          )
          return
        }
        restoreDesignSnapshot(parsed.design)
        setActiveStep(0)
      },
      onCancel: () => removeLocalDesignBackup(localBackupKey),
    })
  }, [detail, dirty, draft, localBackupKey, message, modal, readOnly, restoreDesignSnapshot])

  const handleFormChange = (nextForm: ProcessFormJson) => {
    setFormJson(nextForm)
    setDirty(true)
  }

  const handleFieldRename = (oldField: string, newField: string) => {
    setNodes((prev) => renameFieldInFlowNodes(prev, oldField, newField))
    setDirty(true)
  }

  const handleFieldRemove = (field: string) => {
    setNodes((prev) => removeFieldFromFlowNodes(prev, field))
    setDirty(true)
  }

  const handleFieldTypeChange = (field: string, nextType: FormFieldType) => {
    setNodes((prev) => cleanupFlowRefsForFieldType(prev, field, nextType))
    setDirty(true)
  }

  const handleFillChange = (nextFill: FillConfig) => {
    setFillJson(nextFill)
    setDirty(true)
  }

  const handleNodesChange = (nextNodes: FlowGraphNode[], coalesceKey?: string) => {
    designHistory.coalesceNext(coalesceKey ?? null)
    setNodes(nextNodes)
    setDirty(true)
    setErrorNodeIds([])
    if (selectedNodeId && !nextNodes.some((node) => node.nodeId === selectedNodeId)) {
      setSelectedNodeId(nextNodes[0]?.nodeId ?? null)
    }
  }

  const handleStepChange = (step: number) => {
    setActiveStep(step)
  }

  const buildDesignPayload = (snapshot: DesignUndoSnapshot = designSnapshotRef.current): SaveFlowDesignPayload => {
    const { formJson, fillJson, nodes, name, icon, description, groupId, flowType, bgColor } = snapshot
    const normalizedForm = formForDesignSave(formJson)
    const normalizedFill = normalizeFillConfig(fillJson)
    return {
      name: name.trim() || detail?.definition.name || '未命名流程',
      icon: icon || 'account_tree',
      description,
      group_id: groupId,
      type: flowType,
      bg_color: bgColor || '#1677ff',
      form_json: normalizedForm,
      fill_json: normalizedFill,
      flow_json: flowType === 2 ? toProcessFlowJson(nodes, normalizedForm) : [],
    }
  }

  const editDraft = async () => {
    if (!detail) return
    setSaving(true)
    try {
      applyDraft(detail, await openFlowDraft(flowId))
    } catch (error) {
      message.error(errorMessage(error, '打开共享草稿失败'))
    } finally {
      setSaving(false)
    }
  }

  const persistDraft = async (milestone: boolean) => {
    if (!draft || draftSaving.current || draftConflict) return null
    draftSaving.current = true
    setSaving(true)
    const snapshot = designSnapshotRef.current
    try {
      const next = await saveFlowDraft(draft, buildDesignPayload(), milestone)
      setDraft(next)
      savedDesignBaselineRef.current = snapshot
      if (snapshot !== designSnapshotRef.current) {
        setDirty(true)
        if (milestone) message.warning('保存期间有新修改，请再次保存')
        return null
      }
      setDirty(false)
      removeLocalDesignBackup(localBackupKey)
      if (milestone) message.success('草稿已保存并记录版本')
      return next
    } catch (error) {
      if (error instanceof ApiError && error.code === 409) setDraftConflict(true)
      message.error(errorMessage(error, '共享草稿保存失败'))
      return null
    } finally {
      draftSaving.current = false
      setSaving(false)
    }
  }

  useEffect(() => {
    if (!draft || !dirty || saving || publishing || draftConflict || release) return
    const timer = window.setTimeout(() => void persistDraft(false), 3000)
    return () => window.clearTimeout(timer)
  }, [draft, dirty, saving, publishing, designSnapshot, draftConflict, release])

  const inspectConflict = async () => {
    if (!detail || !draft) return
    try {
      const latest = await getFlowDraft(flowId)
      const live = await fetchFlowDefinitionDetail(flowId)
      const remote = latest?.design ?? live
      const local = buildDesignPayload()
      modal.confirm({
        title: latest ? `草稿 r${latest.revision} · 用户 ${latest.update_uid} · ${new Date(latest.update_time).toLocaleString()}` : '共享草稿已发布',
        width: 820,
        content: (
          <div style={{ maxHeight: '55vh', overflow: 'auto' }}>
            <p>请复制需要保留的本地改动，重新加载后手工合并。</p>
            {Object.entries(local).map(([key, value]) => {
              const other: unknown = Reflect.get(remote, key)
              if (JSON.stringify(value) === JSON.stringify(other)) return null
              return <details key={key}><summary>{key}</summary>
                <pre style={{ whiteSpace: 'pre-wrap' }}>{JSON.stringify({ 本地: value, 最新: other }, null, 2)}</pre>
              </details>
            })}
          </div>
        ),
        okText: '重新加载最新设计',
        cancelText: '保留本地副本',
        onOk: () => {
          removeLocalDesignBackup(localBackupKey)
          if (latest) applyDraft(live, latest)
          else {
            setDraft(null)
            setDraftConflict(false)
            applyDetail(live)
          }
        },
      })
    } catch (error) {
      message.error(errorMessage(error, '获取最新修订失败'))
    }
  }

  const prepareRelease = async () => {
    if (!draft || draftConflict || draftSaving.current) return
    setPublishing(true)
    try {
      const current = dirty ? await persistDraft(false) : draft
      if (!current) return
      const snapshot = designSnapshotRef.current
      const plan = await previewFlowDraft(current)
      if (snapshot !== designSnapshotRef.current) {
        message.warning('设计已修改，请重新预演')
        return
      }
      setRelease({ plan, requestId: crypto.randomUUID() })
    } catch (error) {
      if (error instanceof ApiError && error.code === 409) setDraftConflict(true)
      message.error(errorMessage(error, '发布预演失败'))
    } finally {
      setPublishing(false)
    }
  }

  const confirmRelease = async () => {
    if (!release || !draft || dirty || draft.revision !== release.plan.revision) return
    setPublishing(true)
    try {
      const result = await publishFlowDraft(flowId, release.plan, release.requestId)
      message.success(`已发布 v${result.version}`)
      setRelease(undefined)
      setDraft(null)
      await loadDetail(true, selectedNodeId)
    } catch (error) {
      if (error instanceof ApiError && error.code === 409) setRelease(undefined)
      message.error(errorMessage(error, '发布失败，线上版本未切换'))
    } finally {
      setPublishing(false)
    }
  }

  const runServerCheck = async (): Promise<DesignCheckResult | null> => {
    if (!detail) return null
    const sequence = ++checkSequenceRef.current
    const revision = editRevision
    setChecking(true)
    try {
      const result = await validateFlowDesign(flowId, {
        ...buildDesignPayload(),
        client_revision: revision,
      })
      if (sequence !== checkSequenceRef.current) return null
      setIssues((current) =>
        mergeDesignIssueResults(current, result.issues, { complete: true }),
      )
      setCheckedRevision(revision)
      setCheckOpen(true)
      return result
    } catch (error) {
      if (sequence === checkSequenceRef.current) {
        message.error(errorMessage(error, '流程设计检查失败'))
      }
      return null
    } finally {
      if (sequence === checkSequenceRef.current) setChecking(false)
    }
  }

  const openPreview = async () => {
    const result = await runServerCheck()
    if (!result) return
    if (result.issues.some((issue) => issue.severity === 'error')) {
      message.warning('请先定位并修复检查中的错误，再进行试填')
      return
    }
    setPreviewOpen(true)
  }

  const locateIssue = (issue: DesignIssue) => {
    const next = new URLSearchParams()
    const targetStep =
      issue.step === 'fill' ? 1 : issue.step === 'flow' || issue.node_id ? 2 : 0
    next.set('step', String(targetStep))
    if (issue.field) next.set('field', issue.field)
    if (issue.node_id) next.set('node', issue.node_id)
    if (issue.path) next.set('property', issue.path)
    if (targetStep === 1) {
      setActiveStep(1)
      setIssueFocusPath(issue.path || 'fill_json')
    } else if (targetStep === 2) {
      setActiveStep(2)
      if (issue.node_id) {
        setSelectedNodeId(issue.node_id)
        setErrorNodeIds([issue.node_id])
        if ((issue.path || '').includes('fieldPrems')) {
          setMatrixTarget({ nodeId: issue.node_id, field: issue.field || '' })
          setPermissionMatrixOpen(true)
        } else {
          setReferenceFocus({
            nodeId: issue.node_id,
            path: issue.path || '',
            property: issue.path ? getFlowReferenceProperty(issue.path) : undefined,
            nonce: Date.now(),
          })
        }
      }
    } else {
      setActiveStep(0)
      setIssueFocusPath(undefined)
    }
    setSearchParams(next, { replace: true })
    setCheckOpen(false)
    if (issue.rule.startsWith('preview.')) setPreviewOpen(true)
  }

  const openSimulation = async () => {
    const checkResult = await runServerCheck()
    if (!checkResult) return
    const blockingIssue = checkResult.issues.find(
      (issue) => issue.severity === 'error',
    )
    if (blockingIssue) {
      locateIssue(blockingIssue)
      message.warning(`已定位阻断模拟的设计错误：${blockingIssue.message}`)
      return
    }
    setSimulationOpen(true)
  }

  const validateDesignForSave = (): {
    formJson: ProcessFormJson
    fillJson: FillConfig
  } | null => {
    const normalizedForm = formForDesignSave(formJson)
    const normalizedFill = normalizeFillConfig(fillJson)
    const formErrors = validateFormJson(normalizedForm)
    if (formErrors.length > 0) {
      setActiveStep(0)
      message.warning(formErrors[0])
      return null
    }
    const fillErrors = validateFillConfig(normalizedFill)
    if (fillErrors.length > 0) {
      setActiveStep(1)
      message.warning(fillErrors[0])
      return null
    }
    if (flowType === 2) {
      const flowErrors = validateFlowNodes(nodes, normalizedForm, 'save', {
        sourceEntityId: detail?.definition.entity_id,
        currentFlowId: detail?.definition.id,
      })
      if (flowErrors.length > 0) {
        setActiveStep(2)
        message.warning(flowErrors[0])
        return null
      }
    }
    return { formJson: normalizedForm, fillJson: normalizedFill }
  }

  const saveDesignInternal = async (silent = false): Promise<boolean> => {
    if (!detail || saving || committing) return false
    if (draft) return Boolean(await persistDraft(true))
    if (detail.definition.status === 1) {
      message.warning('流程已发布，请先下架后再编辑')
      return false
    }
    const validated = validateDesignForSave()
    if (!validated) return false

    const requestSnapshot = JSON.stringify(designSnapshotRef.current)
    const backupKey = localBackupKey
    setSaving(true)
    try {
      const payload: SaveFlowDesignPayload = {
        name: name.trim() || detail.definition.name || '未命名流程',
        icon: icon || 'account_tree',
        description,
        group_id: groupId,
        type: flowType,
        bg_color: bgColor || '#1677ff',
        form_json: validated.formJson,
        fill_json: validated.fillJson,
        flow_json:
          flowType === 2 ? toProcessFlowJson(nodes, validated.formJson) : [],
      }
      const result = await saveFlowDesign(flowId, payload)
      const currentDesign = designSnapshotRef.current
      if (JSON.stringify(currentDesign) !== requestSnapshot) {
        const savedDesign: DesignUndoSnapshot = {
          formJson: validated.formJson,
          fillJson: validated.fillJson,
          nodes,
          name: payload.name || '',
          icon: payload.icon || 'account_tree',
          description: payload.description || '',
          groupId: payload.group_id ?? 0,
          flowType: payload.type === 1 ? 1 : 2,
          bgColor: payload.bg_color || '#1677ff',
        }
        savedDesignBaselineRef.current = savedDesign
        designHistory.seed([savedDesign, currentDesign], 1)
        setDetail(result)
        setDirty(true)
        message.warning('保存期间有新修改，请再次保存')
        return false
      } else {
        applyDetail(result, {
          preserveNodeId: selectedNodeId,
          fallback: {
            name: payload.name || '',
            icon: payload.icon || 'account_tree',
            description: payload.description || '',
            groupId: payload.group_id ?? 0,
            flowType: payload.type === 1 ? 1 : 2,
            bgColor: payload.bg_color || '#1677ff',
            formJson: validated.formJson,
            fillJson: validated.fillJson,
            nodes,
          },
        })
      }
      if (
        backupKey &&
        JSON.stringify(designSnapshotRef.current) === requestSnapshot
      ) {
        removeLocalDesignBackup(backupKey)
      }
      if (!silent) {
        message.success('流程设计已保存')
      }
      return true
    } catch (error) {
      const nodeIds = extractErrorNodeIds(error)
      if (nodeIds.length > 0) {
        setActiveStep(2)
        setErrorNodeIds(nodeIds)
      }
      message.error(errorMessage(error, '保存流程设计失败'))
      return false
    } finally {
      setSaving(false)
    }
  }

  const handleSave = async () => {
    await saveDesignInternal()
  }

  const handleSaveAndExit = async () => {
    const saved = await saveDesignInternal()
    if (saved) {
      navigate('/admin/flows')
    }
  }

  const handlePublish = async () => {
    if (!detail) return
    if (detail.definition.status === 1) {
      message.warning('流程已发布，请勿重复发布')
      return
    }
    const validated = validateDesignForSave()
    if (!validated) return
    const flowErrors = validateFlowNodes(nodes, validated.formJson, 'publish', {
      sourceEntityId: detail.definition.entity_id,
      currentFlowId: detail.definition.id,
    })
    if (flowErrors.length > 0) {
      setActiveStep(2)
      message.warning(flowErrors[0])
      return
    }
    setPublishing(true)
    try {
      const saved = await saveDesignInternal(true)
      if (!saved) return
      if (detail.definition.form_mode === 'self' && detail.entity.status === 0) {
        const entityDraft = await getEntityDraft(detail.entity.id)
        if (!entityDraft) throw new Error('私有表单设计草稿不存在')
        const plan = await previewEntityDraft(entityDraft)
        modal.confirm({
          title: '联合发布流程与私有表单',
          width: 680,
          content: <div>
            {plan.changes.map((change, index) => <div key={index}><Tag color={change.blocked ? 'red' : 'green'}>{change.blocked ? '阻断' : '通过'}</Tag>{change.message}</div>)}
            {plan.ddl.length > 0 && <><p>请将结构准备 SQL 加入数据库迁移并执行后重新预演。</p><pre style={{ whiteSpace: 'pre-wrap', maxHeight: 260, overflow: 'auto' }}>{plan.ddl.join('\n\n')}</pre></>}
            {plan.validation.issues.map((issue, index) => <div key={'issue' + index}>{issue.message}</div>)}
          </div>,
          okText: '确认联合发布', okButtonProps: { disabled: !plan.allowed },
          onOk: async () => {
            await publishEntityDraft(entityDraft, plan)
            message.success('流程与私有表单已联合发布')
            await loadDetail(false, selectedNodeId, false)
          },
        })
        return
      }
      const savedSnapshot = savedDesignBaselineRef.current
      if (!savedSnapshot) return
      const snapshot = JSON.stringify(savedSnapshot)
      const check = await validateFlowDesign(flowId, buildDesignPayload(savedSnapshot))
      if (snapshot !== JSON.stringify(designSnapshotRef.current)) {
        message.warning('设计已修改，请重新检查')
        return
      }
      modal.confirm({
        title: '流程发布检查',
        width: 620,
        content: <div>
          <p>{check.valid ? '检查通过。确认后将生成新的线上版本，新发起的申请将使用该版本。' : '检查未通过，请先处理以下问题。'}</p>
          {check.issues.map((issue, index) => <div key={index}><Tag color={issue.severity === 'error' ? 'red' : 'orange'}>{issue.severity === 'error' ? '错误' : '提示'}</Tag>{issue.message}</div>)}
        </div>,
        okText: '确认发布',
        cancelText: '返回设计',
        okButtonProps: { disabled: !check.valid },
        onOk: async () => {
          if (snapshot !== JSON.stringify(designSnapshotRef.current)) {
            message.warning('设计已修改，请重新检查')
            return
          }
          setCommitting(true)
          try {
            const result = await publishFlowDefinition(flowId)
            message.success(`发布成功 v${result.version}`)
            await loadDetail(false, selectedNodeId, false)
          } catch (error) {
            message.error(errorMessage(error, '发布流程失败'))
            throw error
          } finally {
            setCommitting(false)
          }
        },
      })
    } catch (error) {
      const nodeIds = extractErrorNodeIds(error)
      if (nodeIds.length > 0) {
        setActiveStep(2)
        setErrorNodeIds(nodeIds)
      }
      message.error(errorMessage(error, '发布流程失败'))
    } finally {
      setCommitting(false)
      setPublishing(false)
    }
  }

  const handleOffline = async () => {
    if (!detail) return
    setOfflining(true)
    try {
      await offlineFlowDefinition(flowId)
      message.success('流程已下架，可继续编辑')
      await loadDetail(false, selectedNodeId, false)
    } catch (error) {
      message.error(errorMessage(error, '下架流程失败'))
    } finally {
      setOfflining(false)
    }
  }

  const handleRollbackVersion = async (version: FlowDesignVersionDTO) => {
    if (!detail) return false
    if (draft && dirty) {
      message.warning('请先保存当前修改，再恢复历史版本')
      return false
    }
    setSaving(true)
    try {
      if (draft) {
        applyDraft(detail, await restoreFlowDraft(draft, version.id))
        setVersionHistoryOpen(false)
        message.success('已恢复为共享草稿，原草稿已保留在版本历史')
        return true
      }
      const result = await rollbackFlowDefinitionVersion(flowId, version.id)
      applyDetail(result, { preserveNodeId: selectedNodeId })
      message.success(`已恢复到版本 v${version.version_no}，并生成新的恢复记录`)
      return true
    } catch (error) {
      message.error(errorMessage(error, '恢复历史版本失败'))
      return false
    } finally {
      setSaving(false)
    }
  }

  const handleBack = () => {
    if (!dirty) {
      removeLocalDesignBackup(localBackupKey)
      navigate('/admin/flows')
      return
    }
    modal.confirm({
      title: '离开流程设计',
      content: '当前有未保存的修改，离开后修改将丢失。',
      okText: '离开',
      cancelText: '继续编辑',
      onOk: () => {
        removeLocalDesignBackup(localBackupKey)
        navigate('/admin/flows')
      },
    })
  }

  useEffect(() => {
    if (readOnly) return
    const insertNode = (source: FlowGraphNode) => {
      if (source.type === 'start' || source.type === 'end') {
        message.warning('发起和结束节点不能重复添加')
        return
      }
      const cloned = duplicateFlowNode(source, nodes)
      handleNodesChange([...nodes, cloned])
      setSelectedNodeId(cloned.nodeId)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        basicModalOpen ||
        versionHistoryOpen ||
        permissionMatrixOpen ||
        hasVisibleDesignOverlay()
      ) {
        return
      }
      const target = event.target as HTMLElement | null
      if (
        event.isComposing ||
        (target instanceof HTMLElement &&
          target.closest('input, textarea, select, [contenteditable="true"]'))
      ) {
        return
      }
      const modifier = event.metaKey || event.ctrlKey
      const key = event.key.toLowerCase()
      if (modifier && key === 'z') {
        event.preventDefault()
        if (event.shiftKey) designHistory.redo()
        else designHistory.undo()
        return
      }
      if (modifier && key === 's') {
        event.preventDefault()
        if (!saving && !publishing) void handleSave()
        return
      }
      if (activeStep !== 2 || flowType === 1) return
      const selectedNode = nodes.find((node) => node.nodeId === selectedNodeId) || null
      if (modifier && key === 'd' && selectedNode) {
        event.preventDefault()
        insertNode(selectedNode)
        return
      }
      if (modifier && key === 'c' && selectedNode) {
        event.preventDefault()
        copiedNodeRef.current = JSON.parse(JSON.stringify(selectedNode)) as FlowGraphNode
        return
      }
      if (modifier && key === 'v' && copiedNodeRef.current) {
        event.preventDefault()
        insertNode(copiedNodeRef.current)
        return
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    activeStep,
    basicModalOpen,
    designHistory,
    handleNodesChange,
    handleSave,
    nodes,
    permissionMatrixOpen,
    readOnly,
    selectedNodeId,
    versionHistoryOpen,
  ])

  if (loadError || invalidId) {
    const notFound = /不存在/.test(loadError) || invalidId
    return (
      <div className="flow-design-page">
        <Button
          type="text"
          icon={<Icon name="arrow_back" size={14} />}
          onClick={() => navigate('/admin/flows')}
        >
          返回流程列表
        </Button>
        <div className="state-demo is-error">
          <Icon name="error" size={36} />
          <p>{notFound ? '流程不存在或已被删除' : '流程加载失败'}</p>
          <span className="v-meta">{invalidId ? '访问地址无效' : loadError}</span>
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <Button type="primary" onClick={() => navigate('/admin/flows')}>
              返回流程列表
            </Button>
            {!notFound && <Button onClick={() => void loadDetail(true, undefined, true)}>重试</Button>}
          </div>
        </div>
      </div>
    )
  }

  if (!detail || loading) {
    return (
      <div className="flow-design-page">
        <Button
          type="text"
          icon={<Icon name="arrow_back" size={14} />}
          onClick={() => navigate('/admin/flows')}
        >
          返回流程列表
        </Button>
        <div className="state-demo">
          <span
            style={{
              color: 'var(--c-primary)',
              animation: 'v3-spin 0.9s linear infinite',
              display: 'inline-flex',
            }}
          >
            <Icon name="progress_activity" size={22} />
          </span>
          <p>正在加载流程设计…</p>
        </div>
      </div>
    )
  }

  const headerIconStyle = /^#[0-9a-fA-F]{6}$/.test(bgColor)
    ? { color: bgColor, background: `${bgColor}1f` }
    : undefined

  return (
    <div className="flow-design-page">
      <header className="flow-designer-header">
        <div className="flow-header-left">
          <Button
            type="text"
            size="small"
            icon={<Icon name="arrow_back" size={15} />}
            onClick={handleBack}
          >
            返回
          </Button>
          <span className="flow-header-icon" style={headerIconStyle}>
            <Icon name={iconName} size={18} />
          </span>
          <div className="flow-header-title">
            <Input
              className="flow-title-input"
              variant="borderless"
              aria-label="流程名称"
              value={name}
              disabled={readOnly}
              maxLength={64}
              onChange={(event) => {
                setName(event.target.value)
                setDirty(true)
              }}
              onBlur={() => {
                if (!name.trim()) {
                  setName(detail.definition.name || '未命名流程')
                }
              }}
            />
            <div className="flow-header-meta">
              <Tag className={`v-tag ${statusMeta.tagClass}`}>{statusMeta.text}</Tag>
              <span>v{detail.definition.version}</span>
              <span>
                {detail.definition.form_mode === 'self'
                  ? '自建表单'
                  : `引用实体：${detail.entity?.name || '—'}`}
              </span>
            </div>
          </div>
          <Tooltip title="基础设置">
            <Button
              type="text"
              size="small"
              className="flow-settings-btn"
              icon={<Icon name="settings" size={16} />}
              disabled={readOnly}
              onClick={() => setBasicModalOpen(true)}
            >
              <span className="flow-settings-label">基础设置</span>
            </Button>
          </Tooltip>
        </div>

        <nav className="flow-header-steps" aria-label="流程设计步骤">
          {DESIGN_STEPS.map((step, index) => (
            <button
              key={step.key}
              type="button"
              className={`flow-step-btn${activeStep === index ? ' is-active' : ''}`}
              onClick={() => handleStepChange(index)}
            >
              <span className="flow-step-index">{index + 1}</span>
              <span>{step.label}</span>
            </button>
          ))}
        </nav>

        <div className="flow-header-actions">
          {dirty && <span className="flow-dirty">有未保存修改</span>}
          <Tooltip title="撤销（Ctrl/Cmd + Z）">
            <Button
              icon={<Icon name="undo" size={14} />}
              disabled={readOnly || !designHistory.canUndo}
              onClick={() => designHistory.undo()}
            >
              撤销
            </Button>
          </Tooltip>
          <Tooltip title="重做（Ctrl/Cmd + Shift + Z）">
            <Button
              icon={<Icon name="refresh" size={14} />}
              disabled={readOnly || !designHistory.canRedo}
              onClick={() => designHistory.redo()}
            >
              重做
            </Button>
          </Tooltip>
          <TemplateLibrary form={formJson} nodes={nodes} uid={currentUserId}
            roles={roles} users={users} depts={depts} disabled={readOnly || saving || publishing}
            onForm={handleFormChange} onNodes={handleNodesChange} />
          <Button
            disabled={flowType === 1}
            onClick={() => setPermissionMatrixOpen(true)}
          >
            权限矩阵
          </Button>
          <Button
            loading={checking}
            onClick={() => void runServerCheck()}
          >
            检查
            {issues.filter((issue) => issue.severity === 'error').length > 0
              ? `(${issues.filter((issue) => issue.severity === 'error').length})`
              : ''}
          </Button>
          <Button
            disabled={checking}
            onClick={() => void openPreview()}
          >
            预览
          </Button>
          <Button loading={checking} onClick={() => void openSimulation()}>
            模拟
          </Button>
          <Button
            icon={<Icon name="history" size={14} />}
            disabled={saving || publishing}
            onClick={() => setVersionHistoryOpen(true)}
          >
            版本历史
          </Button>
          <Button disabled={saving || publishing} onClick={handleBack}>
            取消
          </Button>
          <Button disabled={readOnly || publishing} loading={saving} onClick={() => void handleSave()}>
            保存
          </Button>
          <Button disabled={readOnly || publishing} loading={saving} onClick={() => void handleSaveAndExit()}>
            保存并退出
          </Button>
          {draft && (
            <Button type="primary" loading={publishing} disabled={saving || draftConflict} onClick={() => void prepareRelease()}>
              发布预演
            </Button>
          )}
          {!draft && detail.definition.status !== 1 && (
            <Button type="primary" loading={publishing} disabled={saving} onClick={() => void handlePublish()}>
              {detail.definition.status === 2 ? '重新发布' : '发布流程'}
            </Button>
          )}
          {readOnly && !committing && (
            <Popconfirm
              title="确定下架该流程？"
              description="下架后可继续编辑流程设计。"
              okText="下架"
              cancelText="取消"
              onConfirm={() => void handleOffline()}
            >
              <Button loading={offlining}>下架</Button>
            </Popconfirm>
          )}
        </div>
      </header>

      {readOnly && !committing && (
        <div className="flow-readonly-banner">
          <span>
            <Icon name="lock" size={14} />
            流程已发布，设计内容只读。
            <Button type="primary" size="small" loading={saving} onClick={() => void editDraft()}>编辑新草稿</Button>
            {detail.definition.form_mode === 'self' && detail.entity?.id && <Button type="link"
              onClick={() => navigate('/admin/entities/' + detail.entity?.id)}>私有实体联合发布</Button>}
          </span>
        </div>
      )}

      {draft && (
        <div className="flow-readonly-banner">
          {draftConflict ? (
            <span>共享草稿冲突，已停止自动保存。<Button onClick={() => void inspectConflict()}>对照最新修订</Button></span>
          ) : (
            <span>共享草稿 r{draft.revision} · {saving ? '保存中' : dirty ? '待自动保存' : '已保存'} · 线上 v{detail.definition.version} 不受影响</span>
          )}
        </div>
      )}
      <Modal
        open={Boolean(release)} title="发布预演 · 草稿与线上差异" width={900}
        onCancel={() => setRelease(undefined)} onOk={() => void confirmRelease()}
        confirmLoading={publishing} okText="确认发布新版本" cancelText="返回编辑"
        okButtonProps={{ disabled: dirty || !release?.plan.validation.valid || Boolean(release?.plan.blockers.length) }}
      >
        {release && <FlowReleaseSummary plan={release.plan} />}
      </Modal>

      {checkOpen && (
        <DesignIssuePanel
          title={
            checkedRevision === editRevision
              ? '流程设计检查'
              : '流程设计检查 · 设计已修改，请重新运行'
          }
          issues={issues}
          filters={issueFilters}
          onFiltersChange={setIssueFilters}
          onLocate={locateIssue}
          onClose={() => setCheckOpen(false)}
        />
      )}

      <div className="flow-design-body">
        {activeStep === 0 && (
          <FormDesigner
            initialField={searchParams.get('step') === '0' ? searchParams.get('field') : null}
            value={formJson}
            onChange={handleFormChange}
            flowName={name}
            disabled={readOnly}
            entities={entities}
            flowNodes={nodes}
            onLocateReference={(
              nodeId,
              path,
              field,
              property?: FlowFieldReferenceProperty,
            ) => {
              setActiveStep(2)
              setSelectedNodeId(nodeId)
              if (path.includes('fieldPrems')) {
                setMatrixTarget({ nodeId, field })
                setPermissionMatrixOpen(true)
                return
              }
              setReferenceFocus({
                nodeId,
                path,
                property,
                nonce: Date.now(),
              })
            }}
            onFieldRename={handleFieldRename}
            onFieldRemove={handleFieldRemove}
            onFieldTypeChange={handleFieldTypeChange}
          />
        )}
        {activeStep === 1 && (
          <FillDesigner
            value={fillJson}
            onChange={handleFillChange}
            users={users}
            depts={depts}
            focusPath={issueFocusPath}
            disabled={readOnly}
          />
        )}
        {activeStep === 2 &&
          (flowType === 1 ? (
            <div className="flow-normal-placeholder">
              <span className="flow-normal-placeholder-icon">
                <Icon name="assignment" size={40} />
              </span>
              <h3>普通单不支持流程设定</h3>
              <p>
                当前流程类型为「普通单」。如需配置审批节点、条件分支和字段权限，请先在基础设置中切换为「审批单」。
              </p>
              <Button type="primary" disabled={readOnly} onClick={() => setBasicModalOpen(true)}>
                打开基础设置
              </Button>
            </div>
          ) : (
            <FlowDesigner
              computedFields={computedFields}
              currentFlowId={detail.definition.id}
              nodes={nodes}
              formJson={formJson}
              users={users}
              depts={depts}
              roles={roles}
              entities={entities}
              disabled={readOnly}
              selectedNodeId={selectedNodeId}
              errorNodeIds={errorNodeIds}
              simulationNodeStates={simulatedNodeStates}
              simulationEdgeStates={simulatedEdgeStates}
              referenceFocus={referenceFocus}
              onSelectNode={setSelectedNodeId}
              onChange={handleNodesChange}
            />
          ))}
      </div>

      <BasicSettingsModal
        open={basicModalOpen}
        initialValues={{ name, icon, description, groupId, flowType, bgColor }}
        onCancel={() => setBasicModalOpen(false)}
        onApply={(values) => {
          setName(values.name.trim())
          setIcon(values.icon || 'account_tree')
          setDescription(values.description || '')
          setGroupId(Number(values.groupId ?? 0) || 0)
          setFlowType(values.flowType === 1 ? 1 : 2)
          setBgColor(values.bgColor || '#1677ff')
          setDirty(true)
          setBasicModalOpen(false)
        }}
      />
      <VersionHistoryDrawer
        hasLive={Boolean(detail?.definition.published_version_id)}
        draft={draft}
        open={versionHistoryOpen}
        flowId={flowId}
        readOnly={readOnly}
        onClose={() => setVersionHistoryOpen(false)}
        onRollback={handleRollbackVersion}
      />
      {detail && (
        <FormPreviewDrawer
          open={previewOpen}
          onClose={() => setPreviewOpen(false)}
          flowId={flowId}
          detail={detail}
          payload={buildDesignPayload()}
          clientRevision={editRevision}
          users={users}
          userLoadError={usersLoadError}
          onRetryUsers={() => void loadUsers()}
          onLocate={locateIssue}
        />
      )}
      {detail && (
        <FlowSimulationDrawer
          entityId={detail.definition.entity_id}
          key={editRevision}
          open={simulationOpen}
          flowId={flowId}
          payload={buildDesignPayload()}
          clientRevision={editRevision}
          users={users}
          depts={depts}
          currentUserId={currentUserId}
          onClose={() => setSimulationOpen(false)}
          onResultChange={setSimulationResult}
          onLocate={(issue) => {
            locateIssue(issue)
            setSimulationOpen(false)
          }}
          onLocateNode={(nodeId) => {
            setActiveStep(2)
            setSelectedNodeId(nodeId)
            setSimulationOpen(false)
          }}
        />
      )}
      <PermissionMatrixDrawer
        computedFields={computedFields}
        initialTarget={matrixTarget}
        open={permissionMatrixOpen}
        nodes={nodes}
        formJson={formJson}
        disabled={readOnly}
        onClose={() => {
          setMatrixTarget(undefined)
          setPermissionMatrixOpen(false)
        }}
        onNodesChange={handleNodesChange}
      />
    </div>
  )
}

interface BasicSettingsValues {
  name: string
  icon: string
  description: string
  groupId: number
  flowType: 1 | 2
  bgColor: string
}

function BasicSettingsModal({
  open,
  initialValues,
  onCancel,
  onApply,
}: {
  open: boolean
  initialValues: BasicSettingsValues
  onCancel: () => void
  onApply: (values: BasicSettingsValues) => void
}) {
  const [form] = Form.useForm<BasicSettingsValues>()
  const selectedIcon = Form.useWatch('icon', form) as string | undefined
  const selectedColor = Form.useWatch('bgColor', form) as string | undefined

  useEffect(() => {
    if (!open) return
    form.setFieldsValue(initialValues)
  }, [
    form,
    initialValues.bgColor,
    initialValues.description,
    initialValues.flowType,
    initialValues.groupId,
    initialValues.icon,
    initialValues.name,
    open,
  ])

  const submit = async () => {
    try {
      const values = await form.validateFields()
      onApply(values)
    } catch {
      return
    }
  }

  return (
    <Modal
      open={open}
      title="流程基础设置"
      okText="应用"
      cancelText="取消"
      width={620}
      forceRender
      onCancel={onCancel}
      onOk={() => void submit()}
    >
      <Form form={form} layout="vertical" className="flow-basic-modal">
        <div className="flow-basic-grid">
          <Form.Item
            name="name"
            label="流程名称"
            rules={[
              { required: true, whitespace: true, message: '流程名称不能为空' },
              { max: 64, message: '流程名称不能超过 64 个字符' },
            ]}
          >
            <Input placeholder="如：费用报销审批" maxLength={64} />
          </Form.Item>
          <Form.Item name="flowType" label="流程类型" rules={[{ required: true }]}>
            <Select
              options={[
                { value: 2, label: '审批单（支持配置审批流程）' },
                { value: 1, label: '普通单（仅表单与填单设置）' },
              ]}
            />
          </Form.Item>
          <Form.Item name="groupId" label="流程分组">
            <InputNumber min={0} precision={0} style={{ width: '100%' }} placeholder="0 表示未分组" />
          </Form.Item>
          <Form.Item label="主题色">
            <div className="flow-color-field">
              <Form.Item name="bgColor" noStyle>
                <Input placeholder="#1677ff" />
              </Form.Item>
              <input
                type="color"
                aria-label="选择主题色"
                value={
                  /^#[0-9a-fA-F]{6}$/.test(selectedColor || '#1677ff') ? selectedColor : '#1677ff'
                }
                onChange={(event) => form.setFieldValue('bgColor', event.target.value)}
              />
            </div>
          </Form.Item>
        </div>
        <div className="flow-color-presets">
          {BG_COLOR_PRESETS.map((color) => (
            <button
              key={color}
              type="button"
              className={`flow-color-dot${selectedColor === color ? ' is-active' : ''}`}
              style={{ background: color }}
              title={color}
              aria-label={`主题色${color}`}
              onClick={() => form.setFieldValue('bgColor', color)}
            />
          ))}
        </div>
        <Form.Item name="icon" label="流程图标">
          <Input placeholder="account_tree" />
        </Form.Item>
        <div className="flow-icon-presets">
          {ICON_PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              title={preset.label}
              className={`icon-pick${selectedIcon === preset.name ? ' is-active' : ''}`}
              onClick={() => form.setFieldValue('icon', preset.name)}
            >
              <Icon name={preset.name} size={17} />
            </button>
          ))}
        </div>
        <Form.Item name="description" label="流程说明">
          <Input.TextArea rows={4} placeholder="描述流程用途、适用范围或填写说明" />
        </Form.Item>
      </Form>
    </Modal>
  )
}
