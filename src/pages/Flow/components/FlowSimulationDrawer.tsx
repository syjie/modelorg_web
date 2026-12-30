import { useEffect, useMemo, useRef, useState } from 'react'
import dayjs from 'dayjs'
import DetailSampleEditor, { useDetailSamples } from './DetailSampleEditor'
import {
  Alert,
  Button,
  Collapse,
  Descriptions,
  Drawer,
  Empty,
  Input,
  InputNumber,
  Radio,
  Select,
  Space,
  Switch,
  Tag,
  Timeline,
  Tooltip,
  Typography,
} from 'antd'

import type { DesignIssue } from '../../../api/design'
import type { DeptOption, UserOption } from '../../../api/system'
import type {
  FlowSimulationAction,
  FlowSimulationRequiredInput,
  FlowSimulationResult,
  FlowSimulationStep,
  FlowSimulationStopReason,
  SaveFlowDesignPayload,
} from '../../../api/workflow'
import { simulateFlowDefinition } from '../../../api/workflow'
import { errorMessage } from '../../../utils/error'
import { formatDateTime } from '../../../utils/format'
import {
  currentSimulationStep,
  firstSimulationDifference,
  pendingSimulationTask,
  rejectedSimulationTask,
} from '../../../utils/process/flowSimulation'
import {
  getFormFieldDescriptors,
  normalizeFormJson,
  type FormFieldDescriptor,
} from '../../../utils/process/formJson'

export interface FlowSimulationDrawerProps {
  entityId?: number
  open: boolean
  flowId: number
  payload: SaveFlowDesignPayload
  clientRevision: number
  users: UserOption[]
  depts: DeptOption[]
  currentUserId: number
  initialFormData?: Record<string, unknown>
  initialIdentityUID?: number
  initialFixedTime?: string
  onClose: () => void
  onResultChange: (result: FlowSimulationResult | null) => void
  onLocate?: (issue: DesignIssue) => void
  onLocateNode?: (nodeId: string) => void
}

const STOP_REASON_META: Record<FlowSimulationStopReason, { text: string; color: string }> = {
  completed: { text: '流程已办结', color: 'success' },
  awaiting_action: { text: '等待人工处理', color: 'processing' },
  awaiting_input: { text: '缺少条件输入', color: 'warning' },
  approver_unresolved: { text: '审批人无法解析', color: 'warning' },
  rejected: { text: '已驳回，等待重提', color: 'error' },
  action_invalid: { text: '动作与服务端状态不一致', color: 'error' },
  permission_denied: { text: '权限不允许', color: 'error' },
  validation_failed: { text: '校验未通过', color: 'error' },
  awaiting_timer: { text: '等待延时到期', color: 'processing' },
  awaiting_subflow: { text: '等待子流程完成', color: 'processing' },
  stop_at: { text: '已在指定节点停止', color: 'default' },
}

const STEP_STATUS_META: Record<string, { text: string; color: string }> = {
  passed: { text: '已走', color: 'success' },
  current: { text: '当前', color: 'processing' },
  not_taken: { text: '未走', color: 'default' },
  uncertain: { text: '无法确定', color: 'warning' },
}

const stopReasonText = (reason: FlowSimulationStopReason) =>
  STOP_REASON_META[reason]?.text || reason

const displayUser = (users: UserOption[], uid: number) => {
  const user = users.find((item) => item.id === uid)
  return user ? user.nickname || user.username : `用户 ${uid}`
}

function SimulationValueInput({
  descriptor,
  value,
  disabled,
  onChange,
}: {
  descriptor: FormFieldDescriptor
  value: unknown
  disabled?: boolean
  onChange: (value: unknown) => void
}) {
  const type = descriptor.type.toLowerCase()
  const options = descriptor.options.map((item) => ({
    label: item.label,
    value: item.value,
  }))
  if (type === 'radio' && options.length > 0) {
    return (
      <Radio.Group
        value={value as string | undefined}
        disabled={disabled}
        options={options}
        onChange={(event) => onChange(event.target.value)}
      />
    )
  }
  if (options.length > 0) {
    return (
      <Select
        value={value as string | string[] | undefined}
        mode={type === 'checkbox' || descriptor.rule.props?.multiple ? 'multiple' : undefined}
        allowClear
        showSearch
        disabled={disabled}
        options={options}
        placeholder={`选择${descriptor.label}`}
        onChange={onChange}
      />
    )
  }
  if (type === 'switch') {
    return (
      <Switch
        checked={Boolean(value)}
        disabled={disabled}
        onChange={(checked) => onChange(checked)}
      />
    )
  }
  if (type === 'number' || type === 'rate') {
    const numeric =
      typeof value === 'number'
        ? value
        : typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))
          ? Number(value)
          : null
    return (
      <InputNumber
        value={numeric}
        disabled={disabled}
        style={{ width: '100%' }}
        onChange={(next) => onChange(next === null ? undefined : next)}
      />
    )
  }
  if (type === 'textarea') {
    return (
      <Input.TextArea
        value={value == null ? '' : String(value)}
        disabled={disabled}
        autoSize={{ minRows: 2, maxRows: 5 }}
        onChange={(event) => onChange(event.target.value)}
      />
    )
  }
  return (
    <Input
      value={value == null ? '' : String(value)}
      disabled={disabled}
      placeholder={
        type === 'date'
          ? 'YYYY-MM-DD'
          : type === 'datetime'
            ? 'YYYY-MM-DD HH:mm:ss'
            : `填写${descriptor.label}`
      }
      onChange={(event) => onChange(event.target.value)}
    />
  )
}

const compactData = (data: Record<string, unknown>): Record<string, unknown> => {
  const result: Record<string, unknown> = {}
  Object.entries(data).forEach(([field, value]) => {
    if (value !== undefined) result[field] = value
  })
  return result
}

export default function FlowSimulationDrawer({
  entityId,
  open,
  flowId,
  payload,
  clientRevision,
  users,
  depts,
  currentUserId,
  initialFormData,
  initialIdentityUID,
  initialFixedTime,
  onClose,
  onResultChange,
  onLocate,
  onLocateNode,
}: FlowSimulationDrawerProps) {
  const [identityUID, setIdentityUID] = useState<number>(
    initialIdentityUID || currentUserId || 0,
  )
  const [fixedTime, setFixedTime] = useState(
    () => initialFixedTime || dayjs().format(),
  )
  const [formData, setFormData] = useState<Record<string, unknown>>(
    () => ({ ...(initialFormData || {}) }),
  )
  const [stepData, setStepData] = useState<Record<string, unknown>>({})
  const [resubmitData, setResubmitData] = useState<Record<string, unknown>>({})
  const [requiredValues, setRequiredValues] = useState<Record<string, unknown>>({})
  const [assumptionUserID, setAssumptionUserID] = useState<number | undefined>()
  const [taskAssignee, setTaskAssignee] = useState<number | undefined>()
  const [rejectReason, setRejectReason] = useState('')
  const [stopAt, setStopAt] = useState<string | undefined>()
  const [actions, setActions] = useState<FlowSimulationAction[]>([])
  const [result, setResult] = useState<FlowSimulationResult | null>(null)
  const [baseline, setBaseline] = useState<FlowSimulationResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const sequenceRef = useRef(0)
  const fingerprintRef = useRef('')

  const descriptors = useMemo(
    () => getFormFieldDescriptors(normalizeFormJson(payload.form_json || null)),
    [payload.form_json],
  )
  const { samples, revision, reset: resetDetails, update } = useDetailSamples()
  const detailFields = descriptors.filter((item) => item.parentFormField && item.type === 'subform').map((item) => item.field)
  const descriptorByField = useMemo(
    () => new Map(descriptors.map((descriptor) => [descriptor.field, descriptor])),
    [descriptors],
  )
  const nodeNames = useMemo(
    () =>
      new Map(
        (payload.flow_json || []).map((node) => [node.nodeId, node.nodeName || node.nodeId]),
      ),
    [payload.flow_json],
  )
  const selectedIdentity = users.find((user) => user.id === identityUID)
  const applicantDeptID = selectedIdentity?.dept_id || 0
  const currentStep = currentSimulationStep(result)
  const currentStepIsHandle = currentStep?.node_type === 'handle'
  const currentTask = pendingSimulationTask(currentStep, taskAssignee)
  const rejected = rejectedSimulationTask(result)
  const difference = useMemo(
    () => firstSimulationDifference(baseline, result),
    [baseline, result],
  )

  useEffect(() => {
    if (!open) return
    if (identityUID <= 0) {
      setIdentityUID(currentUserId || users[0]?.id || 0)
    }
    if (!fixedTime) setFixedTime(dayjs().format())
  }, [currentUserId, fixedTime, identityUID, open, users])

  useEffect(() => {
    if (!open) return
    setTaskAssignee(
      pendingSimulationTask(currentStep)?.assignee_uid ||
        currentStep?.tasks?.find((task) => task.status === 'pending')?.assignee_uid ||
        users[0]?.id,
    )
    setAssumptionUserID((current) => current || users[0]?.id)
  }, [currentStep, open, users])

  useEffect(() => {
    setStepData({})
  }, [currentStep?.seq, result?.stop_reason])

  useEffect(() => {
    setRequiredValues({})
    setResubmitData({})
  }, [result?.active_node_id, result?.stop_reason, result?.steps.length])

  useEffect(
    () => () => {
      sequenceRef.current += 1
    },
    [],
  )

  const applyResult = (nextResult: FlowSimulationResult) => {
    setResult(nextResult)
    onResultChange(nextResult)
    const previous = fingerprintRef.current
    fingerprintRef.current = nextResult.context_fingerprint
    if (previous && previous !== nextResult.context_fingerprint) {
      setLoadError('流程、关联元数据或组织结构上下文已变化，请重新运行当前动作序列。')
    }
  }

  const resetSimulationProgress = () => {
    sequenceRef.current += 1
    fingerprintRef.current = ''
    setActions([])
    setResult(null)
    setStepData({})
    setRequiredValues({})
    setResubmitData({})
    setLoadError('')
    setLoading(false)
    onResultChange(null)
  }

  const requestSimulation = async (
    nextActions: FlowSimulationAction[],
    nextFormData: Record<string, unknown>,
  ): Promise<FlowSimulationResult> =>
    simulateFlowDefinition(flowId, {
      ...payload,
      client_revision: clientRevision,
      identity_uid: identityUID,
      applicant_dept_id: applicantDeptID > 0 ? applicantDeptID : undefined,
      fixed_time: fixedTime.trim() || undefined,
      form_data: nextFormData,
      ...(Object.keys(samples).length ? { details: Object.values(samples) } : {}),
      actions: nextActions,
      stop_at: stopAt || undefined,
    })

  const runSingle = async (
    nextActions: FlowSimulationAction[],
    nextFormData = formData,
  ): Promise<FlowSimulationResult | null> => {
    const sequence = ++sequenceRef.current
    setLoading(true)
    setLoadError('')
    try {
      const nextResult = await requestSimulation(nextActions, nextFormData)
      if (sequence !== sequenceRef.current) return null
      setActions(nextActions)
      if (nextFormData !== formData) setFormData(nextFormData)
      applyResult(nextResult)
      return nextResult
    } catch (error) {
      if (sequence === sequenceRef.current) {
        setLoadError(errorMessage(error, '流程模拟失败'))
      }
      return null
    } finally {
      if (sequence === sequenceRef.current) setLoading(false)
    }
  }

  const autoApproveAction = (
    simulation: FlowSimulationResult,
  ): FlowSimulationAction | null => {
    if (simulation.stop_reason !== 'awaiting_action') return null
    const step = currentSimulationStep(simulation)
    const task = pendingSimulationTask(step)
    if (!step || !task) return null
    return {
      type: 'approve',
      node_id: step.node_id,
      task_id: task.task_id,
      assignee_uid: task.assignee_uid,
      data: {},
    }
  }

  const runAutomatically = async (untilNodeChanges: boolean) => {
    const sequence = ++sequenceRef.current
    setLoading(true)
    setLoadError('')
    let nextActions = [...actions]
    try {
      let simulation = result
      if (!simulation) {
        simulation = await requestSimulation(nextActions, formData)
      }
      if (sequence !== sequenceRef.current) return
      const initialNode = simulation.active_node_id
      let iterations = 0
      while (iterations < 50) {
        if (sequence !== sequenceRef.current) return
        if (simulation.stop_reason === 'approver_unresolved') {
          setLoadError('存在无法解析的审批人，请选择显式假设处理人后继续。')
          break
        }
        if (simulation.stop_reason === 'awaiting_input') {
          setLoadError('存在缺少人工输入的条件，请补充字段或显式选择假设后继续。')
          break
        }
        const action = autoApproveAction(simulation)
        if (!action) break
        nextActions = [...nextActions, action]
        simulation = await requestSimulation(nextActions, formData)
        if (sequence !== sequenceRef.current) return
        iterations += 1
        if (untilNodeChanges && simulation.active_node_id !== initialNode) break
      }
      if (sequence !== sequenceRef.current) return
      setActions(nextActions)
      applyResult(simulation)
    } catch (error) {
      if (sequence === sequenceRef.current) {
        setLoadError(errorMessage(error, '自动推演失败'))
      }
    } finally {
      if (sequence === sequenceRef.current) setLoading(false)
    }
  }

  const runNextStep = async () => {
    if (!result) return
    const action = autoApproveAction(result)
    if (!action) return
    await runSingle([...actions, action])
  }

  const updateSampleValue = (field: string, value: unknown) => {
    resetSimulationProgress()
    setFormData((current) => {
      const next = { ...current }
      if (value === undefined) delete next[field]
      else next[field] = value
      return next
    })
  }

  const updateStepValue = (field: string, value: unknown) => {
    setStepData((current) => {
      const next = { ...current }
      if (value === undefined) delete next[field]
      else next[field] = value
      return next
    })
  }

  const approveCurrent = async () => {
    if (!result) return
    if (result.stop_reason === 'approver_unresolved') {
      if (!assumptionUserID || !result.active_node_id) {
        setLoadError('请选择显式假设处理人。')
        return
      }
      await runSingle([
        ...actions,
        {
          type: 'approve',
          node_id: result.active_node_id,
          task_id: '',
          assignee_uid: assumptionUserID,
          data: compactData(stepData),
          assume: true,
        },
      ])
      return
    }
    const step = currentSimulationStep(result)
    const task = pendingSimulationTask(step, taskAssignee)
    if (!step || !task) {
      setLoadError('当前没有服务端推演出的待处理任务。')
      return
    }
    await runSingle([
      ...actions,
      {
        type: 'approve',
        node_id: step.node_id,
        task_id: task.task_id,
        assignee_uid: taskAssignee || task.assignee_uid,
        data: compactData(stepData),
      },
    ])
  }

  const rejectCurrent = async () => {
    const step = currentSimulationStep(result)
    const task = pendingSimulationTask(step, taskAssignee)
    if (!step || !task) return
    await runSingle([
      ...actions,
      {
        type: 'reject',
        node_id: step.node_id,
        task_id: task.task_id,
        assignee_uid: taskAssignee || task.assignee_uid,
        reason: rejectReason.trim() || '模拟驳回',
      },
    ])
  }

  const resubmit = async () => {
    if (!rejected) return
    await runSingle([
      ...actions,
      {
        type: 'resubmit',
        node_id: rejected.step.node_id,
        task_id: rejected.task.task_id,
        data: compactData(resubmitData),
      },
    ])
  }

  const assumeMissingInputs = async () => {
    if (!result || result.stop_reason !== 'awaiting_input') return
    if (!result.active_node_id) {
      setLoadError('服务端未返回可假设的条件节点。')
      return
    }
    await runSingle([
      ...actions,
      {
        type: 'approve',
        node_id: result.active_node_id,
        task_id: '',
        assume: true,
        data: {},
      },
    ])
  }

  const continueWithRequiredInputs = async () => {
    if (!result) return
    const nextActions = actions.map((action) => ({
      ...action,
      data: action.data ? { ...action.data } : undefined,
    }))
    const nextFormData = { ...formData }
    const values = compactData(requiredValues)
    result.required_inputs.forEach((input) => {
      if (!input.field || !Object.prototype.hasOwnProperty.call(values, input.field)) {
        return
      }
      const value = values[input.field]
      const actionPath = input.fix_path.match(/^actions\[(\d+)]\.data\./)
      if (actionPath) {
        const actionIndex = Number(actionPath[1])
        if (nextActions[actionIndex]) {
          nextActions[actionIndex] = {
            ...nextActions[actionIndex],
            data: {
              ...(nextActions[actionIndex].data || {}),
              [input.field]: value,
            },
          }
          return
        }
      }
      if (input.fix_path.startsWith('form_data.')) {
        nextFormData[input.field] = value
        return
      }
      for (let index = nextActions.length - 1; index >= 0; index -= 1) {
        const action = nextActions[index]
        if (
          (action.type === 'approve' || action.type === 'resubmit') &&
          action.node_id === input.node_id
        ) {
          nextActions[index] = {
            ...action,
            data: { ...(action.data || {}), [input.field]: value },
          }
          return
        }
      }
      const lastAction = nextActions[nextActions.length - 1]
      if (
        lastAction?.type === 'resubmit' &&
        (payload.flow_json || []).some(
          (node) => node.nodeType === 1 && node.nodeId === input.node_id,
        )
      ) {
        nextActions[nextActions.length - 1] = {
          ...lastAction,
          data: { ...(lastAction.data || {}), [input.field]: value },
        }
        return
      }
      nextFormData[input.field] = value
    })
    await runSingle(nextActions, nextFormData)
  }

  const hasConditionAssumptions = result?.required_inputs.some(
    (input) => input.action === 'assume_or_fill',
  )

  const updateIdentity = (value: number) => {
    if (value === identityUID) return
    resetSimulationProgress()
    setIdentityUID(value)
    resetDetails()
  }

  const updateFixedTime = (value: string) => {
    resetSimulationProgress()
    setFixedTime(value)
  }

  const updateStopAt = (value: string | undefined) => {
    resetSimulationProgress()
    setStopAt(value)
  }

  const locateSimulationIssue = (issue: DesignIssue) => {
    if (!onLocate) return
    onLocate(issue)
  }

  const goBack = async () => {
    if (actions.length === 0) return
    await runSingle(actions.slice(0, -1))
  }

  const restart = async () => {
    setRequiredValues({})
    setResubmitData({})
    setStepData({})
    await runSingle([])
  }

  const renderStep = (step: FlowSimulationStep) => {
    const status = STEP_STATUS_META[step.status] || { text: step.status, color: 'default' }
    const source = step.actor_source
    const permissions = step.field_permissions
    return (
      <Timeline.Item key={step.seq} color={step.status === 'current' ? 'blue' : 'gray'}>
        <div className="flow-simulation-step">
          <div className="flow-simulation-step-head">
            <Space size={6} wrap>
              <Typography.Text strong>
                {step.seq}. {nodeNames.get(step.node_id) || step.node_id}
              </Typography.Text>
              <Tag color={status.color}>{status.text}</Tag>
              {step.branch_id && <Tag color="purple">分支 {step.branch_id}</Tag>}
              {step.round > 1 && <Tag>第 {step.round} 轮</Tag>}
              {step.assumption && <Tag color="gold">假设</Tag>}
            </Space>
            <span className="v-meta">
              {step.actor_ids.length > 0
                ? step.actor_ids.map((uid) => displayUser(users, uid)).join('、')
                : '无处理人'}
            </span>
          </div>
          <p>{step.reason}</p>
          {step.scheduled_at && (
            <div className="flow-simulation-trace">
              计划到期：{formatDateTime(step.scheduled_at)}
            </div>
          )}
          {step.child_flow_id && (
            <div className="flow-simulation-trace">
              子流程 #{step.child_flow_id}
              {step.child_version_id ? ` · 固定版本 #${step.child_version_id}` : ''}
            </div>
          )}
          {step.external_request && (
            <div className="flow-simulation-trace">
              <div>
                外部请求：{step.external_request.connection_name} #
                {step.external_request.connection_id} ·{' '}
                {step.external_request.operation_name} #
                {step.external_request.operation_id} ·{' '}
                {step.external_request.method} {step.external_request.path} · 超时{' '}
                {step.external_request.timeout_seconds}s ·{' '}
                {step.external_request.idempotent ? '幂等' : '非幂等'}
              </div>
              <div>只读样例模拟，不会真实外呼</div>
              <div>
                请求映射：
                <code>{JSON.stringify(step.external_request.request)}</code>
              </div>
              <div>
                样例响应：
                <code>{JSON.stringify(step.external_request.sample_response)}</code>
              </div>
              <div>
                拟写字段：
                <code>{JSON.stringify(step.external_request.mapped_fields)}</code>
              </div>
            </div>
          )}
          {source && (
            <div className="flow-simulation-trace">
              来源：{source.label}
              {source.resolved ? '（已解析）' : `（未解析：${source.message || '请补充配置'}）`}
              {source.fix_path && <code>{source.fix_path}</code>}
            </div>
          )}
          {step.condition_trace && step.condition_trace.length > 0 && (
            <div className="flow-simulation-trace">
              条件组：
              {step.condition_trace.map((group) => (
                <Tag key={group.group_key} color={group.matched ? 'green' : 'default'}>
                  {group.group_key} · 权重 {group.weight} ·{' '}
                  {group.executed ? (group.matched ? '命中' : '已执行未命中') : '未执行'}
                  {group.target ? ` → ${group.target}` : ''}
                </Tag>
              ))}
            </div>
          )}
          {permissions.length > 0 && (
            <div className="flow-simulation-trace">
              字段：
              {permissions.map((permission) => (
                <Tooltip
                  key={permission.field_id}
                  title={`${permission.reasons.join('；')}${
                    permission.reference ? `；${permission.reference}` : ''
                  }`}
                >
                  <Tag
                    color={
                      permission.editable
                        ? 'blue'
                        : permission.visible
                          ? 'default'
                          : 'red'
                    }
                  >
                    {permission.field_name || permission.field_id} ·{' '}
                    {permission.state === 'edit'
                      ? '可编辑'
                      : permission.state === 'read'
                        ? '只读'
                        : '隐藏'}
                  </Tag>
                </Tooltip>
              ))}
            </div>
          )}
          {step.tasks && step.tasks.length > 0 && (
            <div className="flow-simulation-trace">
              推演任务：
              {step.tasks.map((task) => (
                <Tag key={task.task_id}>
                  {displayUser(users, task.assignee_uid)} · {task.status} · {task.task_id}
                </Tag>
              ))}
            </div>
          )}
        </div>
      </Timeline.Item>
    )
  }

  const renderRequiredInput = (input: FlowSimulationRequiredInput, index: number) => {
    const descriptor = input.field ? descriptorByField.get(input.field) : undefined
    return (
      <div key={`${input.kind}-${input.node_id}-${input.field || index}`} className="flow-simulation-required-row">
        <span>
          {input.message}
          <code>{input.fix_path}</code>
        </span>
        {input.kind === 'field' && input.field && (
          <div className="flow-simulation-required-input">
            {descriptor ? (
              <SimulationValueInput
                descriptor={descriptor}
                value={requiredValues[input.field]}
                onChange={(value) =>
                  setRequiredValues((current) => ({ ...current, [input.field as string]: value }))
                }
              />
            ) : (
              <Input
                aria-label={input.message}
                placeholder={
                  input.field
                    ? `补充 ${input.field} 的值`
                    : input.message
                }
                value={
                  requiredValues[input.field] == null ? '' : String(requiredValues[input.field])
                }
                onChange={(event) =>
                  setRequiredValues((current) => ({
                    ...current,
                    [input.field as string]: event.target.value,
                  }))
                }
              />
            )}
          </div>
        )}
      </div>
    )
  }

  const editablePermissions =
    currentStep?.field_permissions.filter((permission) => permission.editable) || []
  const stopOptions = (payload.flow_json || []).map((node) => ({
    value: node.nodeId,
    label: node.nodeName || node.nodeId,
  }))

  return (
    <Drawer
      open={open}
      width={960}
      title="流程只读模拟"
      destroyOnClose={false}
      onClose={onClose}
      extra={
        <Space>
          <Button disabled={loading} onClick={() => void restart()}>
            重新开始
          </Button>
          <Button
            type="primary"
            loading={loading}
            disabled={identityUID <= 0}
            onClick={() => void runSingle([])}
          >
            运行模拟
          </Button>
        </Space>
      }
    >
      {loadError && (
        <Alert
          className="flow-simulation-alert"
          type="warning"
          showIcon
          closable
          message={loadError}
          onClose={() => setLoadError('')}
        />
      )}
      <div className="flow-simulation-grid">
        <div className="flow-simulation-config">
          <div className="flow-simulation-section-title">测试上下文</div>
          <div className="flow-simulation-form-grid">
            <label>
              <span>模拟身份</span>
              <Select
                value={identityUID || undefined}
                showSearch
                optionFilterProp="label"
                options={users.map((user) => ({
                  value: user.id,
                  label: user.nickname || user.username,
                }))}
                onChange={updateIdentity}
              />
            </label>
            <label>
              <span>申请人部门</span>
              <Select
                value={applicantDeptID || undefined}
                disabled
                options={depts.map((dept) => ({ value: dept.id, label: dept.name }))}
              />
              <small>归属部门必须与模拟身份一致，避免伪造记录或部门负责人范围。</small>
            </label>
            <label>
              <span>固定业务时间</span>
              <Input
                value={fixedTime}
                placeholder="RFC3339，例如 2026-12-24T09:00:00+08:00"
                onChange={(event) => updateFixedTime(event.target.value)}
              />
            </label>
            <label>
              <span>运行到节点后停止</span>
              <Select
                allowClear
                value={stopAt}
                options={stopOptions}
                placeholder="不限制，继续推演"
                onChange={updateStopAt}
              />
            </label>
          </div>

          <div className="flow-simulation-section-title">样例表单</div>
          {descriptors.length === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="当前流程未配置数据字段" />
          ) : (
            <div className="flow-simulation-form-grid is-sample">
              {descriptors.filter((item) => item.parentFormField && item.type !== 'subform').map((descriptor) => (
                <label key={descriptor.field}>
                  <span>
                    {descriptor.label}
                    {descriptor.required && <b>*</b>}
                  </span>
                  <SimulationValueInput
                    descriptor={descriptor}
                    value={formData[descriptor.field]}
                    onChange={(value) => updateSampleValue(descriptor.field, value)}
                  />
                </label>
              ))}
            </div>
          )}
          {entityId && detailFields.length > 0 && (
            <DetailSampleEditor
              key={revision}
              entityId={entityId}
              fields={detailFields}
              start={payload.flow_json?.find((node) => node.nodeType === 1)}
              onChange={(id, change) => {
                if (change || samples[id]) resetSimulationProgress()
                update(id, change)
              }}
            />
          )}
        </div>

        <div className="flow-simulation-result">
          <div className="flow-simulation-section-title">运行结果</div>
          {!result ? (
            <Empty description="选择测试上下文后点击“运行模拟”" />
          ) : (
            <>
              <Alert
                className="flow-simulation-alert"
                type={
                  result.stop_reason === 'permission_denied' ||
                  result.stop_reason === 'validation_failed' ||
                  result.stop_reason === 'action_invalid'
                    ? 'error'
                    : result.stop_reason === 'completed'
                      ? 'success'
                      : 'info'
                }
                showIcon
                message={stopReasonText(result.stop_reason)}
                description={
                  <Space size={6} wrap>
                    <span>当前节点：{result.active_node_id || '—'}</span>
                    {result.hypothetical && <Tag color="gold">结果包含显式假设</Tag>}
                    {result.preview_only && <Tag color="blue">仅预览，不写入</Tag>}
                    <span>上下文：{result.context_fingerprint.slice(0, 12)}</span>
                  </Space>
                }
              />

              <div className="flow-simulation-toolbar">
                <Button
                  disabled={loading}
                  onClick={() => {
                    setBaseline(result)
                    setLoadError('')
                  }}
                >
                  设为对比基线
                </Button>
                <Button disabled={loading || actions.length === 0} onClick={() => void goBack()}>
                  返回上一步
                </Button>
                <Button
                  disabled={loading || !result || result.stop_reason !== 'awaiting_action'}
                  onClick={() => void runNextStep()}
                >
                  下一步
                </Button>
                <Button
                  disabled={loading || !result || result.stop_reason !== 'awaiting_action'}
                  onClick={() => void runAutomatically(true)}
                >
                  运行到下一人工节点
                </Button>
                <Button
                  disabled={loading || !result || result.stop_reason !== 'awaiting_action'}
                  onClick={() => void runAutomatically(false)}
                >
                  按全部通过推演
                </Button>
              </div>

              {baseline && (
                <div className="flow-simulation-compare">
                  <strong>两次运行对比</strong>
                  {difference ? (
                    <>
                      <Alert type="warning" showIcon message={difference.message} />
                      {difference.conditionNodeId && onLocateNode && (
                        <Button
                          type="link"
                          size="small"
                          onClick={() =>
                            onLocateNode(difference.conditionNodeId as string)
                          }
                        >
                          定位差异条件
                        </Button>
                      )}
                    </>
                  ) : (
                    <Alert type="success" showIcon message="两次运行的节点顺序与停止原因一致" />
                  )}
                </div>
              )}

              {result.required_inputs.length > 0 && (
                <div className="flow-simulation-action-panel">
                  <strong>继续推演所需输入</strong>
                  {result.required_inputs.map(renderRequiredInput)}
                  <Space wrap>
                    {result.stop_reason === 'approver_unresolved' && (
                      <>
                        <Select
                          style={{ minWidth: 180 }}
                          value={assumptionUserID}
                          options={users.map((user) => ({
                            value: user.id,
                            label: user.nickname || user.username,
                          }))}
                          placeholder="显式假设处理人"
                          onChange={setAssumptionUserID}
                        />
                        <Button type="primary" loading={loading} onClick={() => void approveCurrent()}>
                          假设并继续
                        </Button>
                      </>
                    )}
                    {result.stop_reason === 'awaiting_input' && (
                      <>
                        <Button
                          type="primary"
                          loading={loading}
                          onClick={() => void continueWithRequiredInputs()}
                        >
                          按补充值继续
                        </Button>
                        {hasConditionAssumptions && (
                          <Button
                            loading={loading}
                            onClick={() => void assumeMissingInputs()}
                          >
                            显式假设并用空值判断
                          </Button>
                        )}
                      </>
                    )}
                  </Space>
                </div>
              )}

              {result.stop_reason === 'awaiting_action' && currentStep && currentTask && (
                <div className="flow-simulation-action-panel">
                  <strong>
                    当前处理：{nodeNames.get(currentStep.node_id) || currentStep.node_id}
                  </strong>
                  {editablePermissions.length > 0 && (
                    <div className="flow-simulation-form-grid">
                      {editablePermissions.map((permission) => {
                        const descriptor =
                          descriptorByField.get(permission.field_id) ||
                          ({
                            field: permission.field_id,
                            label: permission.field_name || permission.field_id,
                            type: 'input',
                            required: permission.required,
                            options: [],
                            rule: { field: permission.field_id, type: 'input' },
                          } as FormFieldDescriptor)
                        return (
                          <label key={permission.field_id}>
                            <span>
                              {descriptor.label}
                              {permission.required && <b>*</b>}
                            </span>
                            <SimulationValueInput
                              descriptor={descriptor}
                              value={stepData[permission.field_id]}
                              onChange={(value) =>
                                updateStepValue(permission.field_id, value)
                              }
                            />
                          </label>
                        )
                      })}
                    </div>
                  )}
                  <Space wrap>
                    <Select
                      style={{ minWidth: 190 }}
                      value={taskAssignee}
                      options={(currentStep.tasks || [])
                        .filter((task) => task.status === 'pending')
                        .map((task) => ({
                          value: task.assignee_uid,
                          label: displayUser(users, task.assignee_uid),
                        }))}
                      placeholder="选择处理人"
                      onChange={setTaskAssignee}
                    />
                    <Button type="primary" loading={loading} onClick={() => void approveCurrent()}>
                      {currentStepIsHandle ? '完成并继续' : '同意并继续'}
                    </Button>
                    {!currentStepIsHandle && (
                      <>
                        <Input
                          style={{ width: 180 }}
                          value={rejectReason}
                          placeholder="驳回原因（可选）"
                          onChange={(event) => setRejectReason(event.target.value)}
                        />
                        <Button danger loading={loading} onClick={() => void rejectCurrent()}>
                          驳回
                        </Button>
                      </>
                    )}
                  </Space>
                </div>
              )}

              {result.stop_reason === 'rejected' && rejected && (
                <div className="flow-simulation-action-panel">
                  <strong>驳回后重提</strong>
                  <div className="flow-simulation-form-grid">
                    {descriptors.map((descriptor) => (
                      <label key={descriptor.field}>
                        <span>{descriptor.label}</span>
                        <SimulationValueInput
                          descriptor={descriptor}
                          value={resubmitData[descriptor.field]}
                          onChange={(value) =>
                            setResubmitData((current) => ({
                              ...current,
                              [descriptor.field]: value,
                            }))
                          }
                        />
                      </label>
                    ))}
                  </div>
                  <Button type="primary" loading={loading} onClick={() => void resubmit()}>
                    修改并重提
                  </Button>
                </div>
              )}

              {result.validation.issues.length > 0 && (
                <Collapse
                  size="small"
                  items={[
                    {
                      key: 'validation',
                      label: `设计/运行校验（${result.validation.issues.length}）`,
                      children: (
                        <ul className="flow-simulation-issues">
                          {result.validation.issues.map((issue, index) => (
                            <li key={`${issue.rule}-${issue.path}-${index}`}>
                              <Tag color={issue.severity === 'error' ? 'error' : 'warning'}>
                                {issue.severity}
                              </Tag>
                              {issue.message}
                              {issue.path && <code>{issue.path}</code>}
                              {onLocate && (
                                <Button
                                  type="link"
                                  size="small"
                                  onClick={() => locateSimulationIssue(issue)}
                                >
                                  定位
                                </Button>
                              )}
                            </li>
                          ))}
                        </ul>
                      ),
                    },
                  ]}
                />
              )}

              {(result.parallel_regions || []).length > 0 && (
                <>
                  <div className="flow-simulation-section-title">并行分支</div>
                  {(result.parallel_regions || []).map((region) => (
                    <div key={region.fork_node_id} className="flow-simulation-trace">
                      <Space size={6} wrap>
                        <Tag color="purple">
                          {nodeNames.get(region.fork_node_id) || region.fork_node_id}
                          {' → '}
                          {nodeNames.get(region.join_node_id) || region.join_node_id}
                        </Tag>
                        <Tag>全部 {region.required_count} 个分支完成</Tag>
                        {region.branches.map((branch) => (
                          <Tag
                            key={branch.branch_id}
                            color={
                              branch.status === 'completed'
                                ? 'green'
                                : branch.status === 'waiting'
                                  ? 'blue'
                                  : 'default'
                            }
                          >
                            {branch.branch_id}：
                            {branch.node_ids
                              .map((nodeId) => nodeNames.get(nodeId) || nodeId)
                              .join(' → ')}
                            {' · '}
                            {
                              {
                                pending: '待推演',
                                in_progress: '推演中',
                                waiting: '等待处理',
                                completed: '已完成',
                              }[branch.status]
                            }
                          </Tag>
                        ))}
                      </Space>
                    </div>
                  ))}
                </>
              )}

              <div className="flow-simulation-section-title">时间线</div>
              <Timeline>{result.steps.map(renderStep)}</Timeline>

              <Descriptions size="small" column={2} className="flow-simulation-limits">
                <Descriptions.Item label="步数">
                  {result.limits.steps_used}/{result.limits.max_steps}
                </Descriptions.Item>
                <Descriptions.Item label="分支边数">
                  {result.limits.edges_used}/{result.limits.max_edges}
                </Descriptions.Item>
                <Descriptions.Item label="耗时">
                  {result.limits.duration_ms}/{result.limits.max_duration_ms} ms
                </Descriptions.Item>
                <Descriptions.Item label="响应大小">
                  {result.limits.response_bytes}/{result.limits.max_response_bytes} B
                </Descriptions.Item>
              </Descriptions>

              {result.assumptions.length > 0 && (
                <div className="flow-simulation-assumptions">
                  <strong>本次假设</strong>
                  {result.assumptions.map((assumption, index) => (
                    <Tag key={`${assumption.code}-${index}`} color="gold">
                      {assumption.message}
                    </Tag>
                  ))}
                </div>
              )}

              {actions.length > 0 && (
                <div className="flow-simulation-actions-history">
                  <strong>已选择动作</strong>
                  {actions.map((action, index) => (
                    <Tag key={`${action.type}-${action.node_id}-${index}`}>
                      {index + 1}. {action.type} · {action.node_id}
                      {action.assume ? ' · 假设' : ''}
                    </Tag>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </Drawer>
  )
}
