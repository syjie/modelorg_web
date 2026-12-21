import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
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
import { fetchEntities } from '../../api/entity'
import { ApiError } from '../../api/http'
import type { DeptOption, RoleDTO, UserOption } from '../../api/system'
import { fetchDepts, fetchRoles, fetchUsers } from '../../api/system'
import type {
  FlowDefinitionDetailDTO,
  FlowDesignVersionDTO,
  SaveFlowDesignPayload,
} from '../../api/workflow'
import {
  fetchFlowDefinitionDetail,
  offlineFlowDefinition,
  publishFlowDefinition,
  rollbackFlowDefinitionVersion,
  saveFlowDesign,
} from '../../api/workflow'
import Icon, { isIconName, type IconName } from '../../components/icons'
import type { FillConfig, ProcessFormJson, ProcessFormRule } from '../../types/process'
import { defaultFillConfig, normalizeFillConfig } from '../../types/process'
import { errorMessage } from '../../utils/error'
import { normalizeDefaultSource, normalizeTextFormat } from '../../utils/fieldConfig'
import { FLOW_DEFINITION_STATUS_META } from '../../utils/flowStatus'
import {
  createFormRule,
  normalizeFormJson,
  resolveRuleFieldType,
  setRuleDefaultValueSource,
  setRuleFixedDefaultValue,
  setRuleTextFormat,
  validateFormJson,
  type FormFieldType,
} from '../../utils/process/formJson'
import type { FlowGraphNode } from '../../utils/process/flowDesign'
import {
  getOperatorsForFieldType,
  normalizeFlowJson,
  reconcileNodeFieldPermissions,
  removeFieldFromFlowNodes,
  renameFieldInFlowNodes,
  toProcessFlowJson,
  validateFillConfig,
  validateFlowNodes,
} from '../../utils/process/flowDesign'
import FillDesigner from './components/fill/FillDesigner'
import FlowDesigner from './components/FlowDesigner'
import FormDesigner from './components/FormDesigner'
import VersionHistoryDrawer from './components/VersionHistoryDrawer'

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
    if (node.type === 'approval') {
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
  const { message, modal } = App.useApp()

  const [detail, setDetail] = useState<FlowDefinitionDetailDTO | null>(null)
  const [formJson, setFormJson] = useState<ProcessFormJson>(() => normalizeFormJson(null))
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
  const [depts, setDepts] = useState<DeptOption[]>([])
  const [roles, setRoles] = useState<RoleDTO[]>([])
  const [entities, setEntities] = useState<EntityListItem[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [offlining, setOfflining] = useState(false)
  const [basicModalOpen, setBasicModalOpen] = useState(false)
  const [versionHistoryOpen, setVersionHistoryOpen] = useState(false)
  const [errorNodeIds, setErrorNodeIds] = useState<string[]>([])

  const invalidId = !Number.isInteger(flowId) || flowId <= 0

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
      const nextNodes = reconcileNodeFieldPermissions(baseNodes, nextForm)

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
          nextNodes.find((node) => node.type === 'approval')?.nodeId ??
          nextNodes[0]?.nodeId ??
          null
        )
      })
      setDirty(false)
    },
    [],
  )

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
    [applyDetail, flowId, invalidId, message],
  )

  useEffect(() => {
    void loadDetail(true, undefined, true)
  }, [flowId, loadDetail])

  useEffect(() => {
    fetchUsers()
      .then((result) => setUsers(result.list))
      .catch(() => setUsers([]))
    fetchDepts()
      .then(setDepts)
      .catch(() => setDepts([]))
    fetchRoles()
      .then((result) => setRoles(result.list))
      .catch(() => setRoles([]))
    fetchEntities({ page: 1, limit: 500, status: 1 })
      .then((result) => setEntities(result.list))
      .catch(() => setEntities([]))
  }, [])

  const readOnly = detail?.definition.status === 1
  const iconName: IconName = isIconName(icon) ? icon : 'account_tree'
  const statusMeta = detail
    ? FLOW_DEFINITION_STATUS_META[detail.definition.status] || FLOW_DEFINITION_STATUS_META[0]
    : FLOW_DEFINITION_STATUS_META[0]

  const handleFormChange = (nextForm: ProcessFormJson) => {
    setFormJson(nextForm)
    setNodes((prev) => reconcileNodeFieldPermissions(prev, nextForm))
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

  const handleNodesChange = (nextNodes: FlowGraphNode[]) => {
    setNodes(nextNodes)
    setDirty(true)
    setErrorNodeIds([])
    if (selectedNodeId && !nextNodes.some((node) => node.nodeId === selectedNodeId)) {
      setSelectedNodeId(nextNodes[0]?.nodeId ?? null)
    }
  }

  const handleStepChange = (step: number) => {
    if (step === 2) {
      setNodes((prev) => reconcileNodeFieldPermissions(prev, formJson))
    }
    setActiveStep(step)
  }

  const validateDesignForSave = (): {
    formJson: ProcessFormJson
    fillJson: FillConfig
  } | null => {
    const normalizedForm = normalizeFormJson(formJson)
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
      const flowErrors = validateFlowNodes(nodes, normalizedForm, 'save')
      if (flowErrors.length > 0) {
        setActiveStep(2)
        message.warning(flowErrors[0])
        return null
      }
    }
    return { formJson: normalizedForm, fillJson: normalizedFill }
  }

  const saveDesignInternal = async (silent = false): Promise<boolean> => {
    if (!detail) return false
    if (detail.definition.status === 1) {
      message.warning('流程已发布，请先下架后再编辑')
      return false
    }
    const validated = validateDesignForSave()
    if (!validated) return false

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
        flow_json: toProcessFlowJson(nodes, validated.formJson),
      }
      const result = await saveFlowDesign(flowId, payload)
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
    const flowErrors = validateFlowNodes(nodes, validated.formJson, 'publish')
    if (flowErrors.length > 0) {
      setActiveStep(2)
      message.warning(flowErrors[0])
      return
    }
    setPublishing(true)
    try {
      const saved = await saveDesignInternal(true)
      if (!saved) return
      const result = await publishFlowDefinition(flowId)
      message.success(`发布成功 v${result.version}`)
      await loadDetail(false, selectedNodeId, false)
    } catch (error) {
      const nodeIds = extractErrorNodeIds(error)
      if (nodeIds.length > 0) {
        setActiveStep(2)
        setErrorNodeIds(nodeIds)
      }
      message.error(errorMessage(error, '发布流程失败'))
    } finally {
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
    setSaving(true)
    try {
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
      navigate('/admin/flows')
      return
    }
    modal.confirm({
      title: '离开流程设计',
      content: '当前有未保存的修改，离开后修改将丢失。',
      okText: '离开',
      cancelText: '继续编辑',
      onOk: () => navigate('/admin/flows'),
    })
  }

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
          <Button disabled={readOnly} loading={saving} onClick={() => void handleSave()}>
            保存
          </Button>
          <Button disabled={readOnly} loading={saving} onClick={() => void handleSaveAndExit()}>
            保存并退出
          </Button>
          {detail.definition.status !== 1 && (
            <Button type="primary" loading={publishing} onClick={() => void handlePublish()}>
              {detail.definition.status === 2 ? '重新发布' : '发布流程'}
            </Button>
          )}
          {detail.definition.status === 1 && (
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

      {readOnly && (
        <div className="flow-readonly-banner">
          <span>
            <Icon name="lock" size={14} />
            流程已发布，设计内容只读。下架后可继续编辑。
          </span>
        </div>
      )}

      <div className="flow-design-body">
        {activeStep === 0 && (
          <FormDesigner
            value={formJson}
            onChange={handleFormChange}
            flowName={name}
            disabled={readOnly}
            entities={entities}
            flowNodes={nodes}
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
              nodes={nodes}
              formJson={formJson}
              users={users}
              depts={depts}
              roles={roles}
              disabled={readOnly}
              selectedNodeId={selectedNodeId}
              errorNodeIds={errorNodeIds}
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
        open={versionHistoryOpen}
        flowId={flowId}
        readOnly={readOnly}
        onClose={() => setVersionHistoryOpen(false)}
        onRollback={handleRollbackVersion}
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
