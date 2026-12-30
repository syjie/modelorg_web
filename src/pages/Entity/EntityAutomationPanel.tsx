import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, App, Button, Drawer, Form, Input, Modal, Radio, Select, Space, Switch, Table, Tag, Typography } from 'antd'
import type { EntityFieldDTO } from '../../api/entity'
import {
  fetchEntityAutomationActions,
  fetchEntityAutomationRuns,
  fetchEntityAutomations,
  retryEntityAutomationRun,
  saveEntityAutomation,
  simulateEntityAutomation,
  type EntityAutomationActionInput,
  type EntityAutomationRunActionDTO,
  type EntityAutomationDTO,
  type EntityAutomationInput,
  type EntityAutomationRunDTO,
  type EntityAutomationSimulationResult,
} from '../../api/entityAutomation'
import { fetchUsers, type UserOption } from '../../api/system'
import { errorMessage } from '../../utils/error'
import AutomationActionEditor, { actionTypeLabels } from './AutomationActionEditor'

const triggerLabels: Record<string, string> = {
  after_create: '新增后', field_change: '指定字段变化后', status_change: '状态变化后', date_reached: '指定日期到达',
}
const failureLabels: Record<string, string> = { pause: '暂停并提示', retry: '重试', continue: '继续后续动作' }
const runStatusColors: Record<string, string> = {
  completed: 'green', failed: 'red', paused: 'orange', canceled: 'default', skipped: 'blue', pending: 'blue', running: 'processing', retrying: 'gold',
}

interface FormValues {
  name: string
  trigger_type: EntityAutomationDTO['trigger_type']
  fields?: string[]
  field?: string
  condition: string
  run_as_uid: number
  failure_policy: EntityAutomationDTO['failure_policy']
  enabled: boolean
}

function triggerConfig(type: FormValues['trigger_type'], fields: string[] | undefined, field: string | undefined) {
  if (type === 'field_change') return { fields: fields || [] }
  if (type === 'status_change' || type === 'date_reached') return { field: field || '' }
  return {}
}

function triggerChangedFields(item: EntityAutomationDTO): string[] {
  if (item.trigger_type === 'field_change') {
    return Array.isArray(item.trigger_json.fields) ? item.trigger_json.fields.map(String) : []
  }
  if (item.trigger_type === 'status_change' || item.trigger_type === 'date_reached') {
    return typeof item.trigger_json.field === 'string' ? [item.trigger_json.field] : []
  }
  return []
}

function runNeedsReconciliation(run: EntityAutomationRunDTO) {
  return (run.actions || []).some((action) =>
    action.status === 'uncertain' ||
    (action.action_type === 'call_connection' && action.status === 'running'))
}

function actionTargetLabel(action: EntityAutomationRunActionDTO, run: EntityAutomationRunDTO) {
  const targetEntityID = action.target_entity_id || action.config_json?.target_entity_id || 0
  let targetRecordID = action.target_record_id
  const recordRef = action.config_json?.record_ref?.trim()
  if (!targetRecordID &&
    action.action_type === 'update_record' &&
    targetEntityID === run.entity_id &&
    (!recordRef || recordRef === 'current')) {
    targetRecordID = run.record_id
  }
  const targets: string[] = []
  if (targetEntityID > 0) targets.push(`目标实体 #${targetEntityID}`)
  if (targetRecordID > 0) targets.push(`目标记录 #${targetRecordID}`)
  return targets.length > 0 ? ` · ${targets.join(' ')}` : ''
}

function toActionInputs(rows: Awaited<ReturnType<typeof fetchEntityAutomationActions>>): EntityAutomationActionInput[] {
  return rows.map((row) => ({
    action_type: row.action_type,
    enabled: row.enabled,
    config: {
      ...row.config_json,
      mapping: Array.isArray(row.config_json?.mapping) ? row.config_json.mapping : [],
    },
  }))
}

export default function EntityAutomationPanel({ entityId, fields, focusId }: { entityId: number; fields: EntityFieldDTO[]; focusId?: number }) {
  const { message } = App.useApp()
  const [items, setItems] = useState<EntityAutomationDTO[]>([])
  const [users, setUsers] = useState<UserOption[]>([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState<EntityAutomationDTO>()
  const [open, setOpen] = useState(false)
  const [actions, setActions] = useState<EntityAutomationActionInput[]>([])
  const [actionsLoading, setActionsLoading] = useState(false)
  const [actionsLoaded, setActionsLoaded] = useState(true)
  const actionsRequest = useRef(0)
  const [form] = Form.useForm<FormValues>()
  const triggerType = Form.useWatch('trigger_type', form)
  const enabledFields = useMemo(() => fields.filter((field) => field.status === 1), [fields])
  const userNames = useMemo(() => new Map(users.map((user) => [user.id, user.nickname || user.username])), [users])

  const [simulateOpen, setSimulateOpen] = useState(false)
  const [simulateTarget, setSimulateTarget] = useState<EntityAutomationDTO>()
  const [simulateRecordId, setSimulateRecordId] = useState('')
  const [simulateSample, setSimulateSample] = useState('{}')
  const [simulateChangedFields, setSimulateChangedFields] = useState<string[]>([])
  const [simulateLoading, setSimulateLoading] = useState(false)
  const [simulateResult, setSimulateResult] = useState<EntityAutomationSimulationResult>()

  const [runsOpen, setRunsOpen] = useState(false)
  const [runsTarget, setRunsTarget] = useState<EntityAutomationDTO>()
  const [runs, setRuns] = useState<EntityAutomationRunDTO[]>([])
  const [runsLoading, setRunsLoading] = useState(false)
  const [reconcileRun, setReconcileRun] = useState<EntityAutomationRunDTO>()
  const [reconcileNote, setReconcileNote] = useState('')
  const [reconcileResolution, setReconcileResolution] = useState<'retry' | 'completed'>('retry')
  const [retrying, setRetrying] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [automations, userResult] = await Promise.all([fetchEntityAutomations(entityId), fetchUsers()])
      setItems(automations)
      setUsers(userResult.list)
    } catch (error) { message.error(errorMessage(error, '加载自动化失败')) }
    finally { setLoading(false) }
  }, [entityId, message])
  useEffect(() => { void load() }, [load])

  const edit = async (item?: EntityAutomationDTO) => {
    const request = ++actionsRequest.current
    setEditing(item)
    setActions([])
    setActionsLoading(Boolean(item))
    setActionsLoaded(!item)
    form.setFieldsValue(item ? {
      name: item.name, trigger_type: item.trigger_type,
      fields: Array.isArray(item.trigger_json.fields) ? item.trigger_json.fields.map(String) : undefined,
      field: typeof item.trigger_json.field === 'string' ? item.trigger_json.field : undefined,
      condition: JSON.stringify(item.condition_json || {}), run_as_uid: item.run_as_uid,
      failure_policy: item.failure_policy, enabled: item.enabled,
    } : { trigger_type: 'after_create', condition: '{}', failure_policy: 'pause', enabled: false })
    setOpen(true)
    if (item) {
      try {
        const loaded = await fetchEntityAutomationActions(entityId, item.id)
        if (request !== actionsRequest.current) return
        setActions(toActionInputs(loaded))
        setActionsLoaded(true)
      } catch (error) {
        if (request === actionsRequest.current) {
          message.error(errorMessage(error, '加载自动化动作失败，请关闭后重试'))
        }
      } finally {
        if (request === actionsRequest.current) setActionsLoading(false)
      }
    }
  }

  const opened = useRef<number>()
  useEffect(() => {
    if (!focusId || opened.current === focusId) return
    const target = items.find((item) => item.id === focusId && item.entity_id === entityId)
    if (!target) return
    opened.current = focusId
    void edit(target)
  }, [entityId, items, focusId])

  const submit = async () => {
    if (editing && (!actionsLoaded || actionsLoading)) return
    const values = await form.validateFields()
    let conditionJSON: Record<string, unknown>
    try {
      const parsed = JSON.parse(values.condition || '{}') as unknown
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('必须为对象')
      conditionJSON = parsed as Record<string, unknown>
    } catch (error) {
      message.error('条件不是有效的 JSON 对象：' + errorMessage(error, ''))
      return
    }
    const input: EntityAutomationInput = {
      name: values.name, trigger_type: values.trigger_type,
      trigger_json: triggerConfig(values.trigger_type, values.fields, values.field), condition_json: conditionJSON,
      enabled: values.enabled, run_as_uid: values.run_as_uid, failure_policy: values.failure_policy,
      expected_version: editing?.version || 0,
      actions,
    }
    setSaving(true)
    try {
      await saveEntityAutomation(entityId, editing?.id, input)
      message.success('自动化已保存')
      setOpen(false)
      await load()
    } catch (error) { message.error(errorMessage(error, '保存自动化失败')) }
    finally { setSaving(false) }
  }

  const toggle = async (item: EntityAutomationDTO) => {
    try {
      await saveEntityAutomation(entityId, item.id, {
        name: item.name, trigger_type: item.trigger_type, trigger_json: item.trigger_json,
        condition_json: item.condition_json, enabled: !item.enabled, run_as_uid: item.run_as_uid,
        failure_policy: item.failure_policy, expected_version: item.version,
      })
      await load()
    } catch (error) { message.error(errorMessage(error, '切换启停失败，请刷新后重试')) }
  }

  const openSimulate = (item: EntityAutomationDTO) => {
    setSimulateTarget(item)
    setSimulateRecordId('')
    setSimulateSample('{}')
    setSimulateChangedFields(triggerChangedFields(item))
    setSimulateResult(undefined)
    setSimulateOpen(true)
  }

  const runSimulate = async () => {
    if (!simulateTarget) return
    let sample: Record<string, unknown> = {}
    try {
      const parsed = JSON.parse(simulateSample || '{}') as unknown
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('必须为对象')
      sample = parsed as Record<string, unknown>
    } catch (error) {
      message.error('样例不是有效的 JSON 对象：' + errorMessage(error, ''))
      return
    }
    setSimulateLoading(true)
    try {
      const result = await simulateEntityAutomation(entityId, simulateTarget.id, {
        record_id: simulateRecordId.trim() ? Number(simulateRecordId) : undefined,
        sample,
        changed_fields: simulateChangedFields,
      })
      setSimulateResult(result)
    } catch (error) { message.error(errorMessage(error, '试运行失败')) }
    finally { setSimulateLoading(false) }
  }

  const loadRuns = useCallback(async (item: EntityAutomationDTO) => {
    setRunsLoading(true)
    try { setRuns(await fetchEntityAutomationRuns(entityId, item.id)) }
    catch (error) { message.error(errorMessage(error, '加载运行记录失败')) }
    finally { setRunsLoading(false) }
  }, [entityId, message])

  const openRuns = (item: EntityAutomationDTO) => {
    setRunsTarget(item)
    setRuns([])
    setRunsOpen(true)
    void loadRuns(item)
  }

  const retryRun = async (run: EntityAutomationRunDTO) => {
    if (!runsTarget) return
    if (runNeedsReconciliation(run)) {
      setReconcileRun(run)
      setReconcileNote('')
      setReconcileResolution('retry')
      return
    }
    try {
      await retryEntityAutomationRun(entityId, runsTarget.id, run.id)
      message.success('已重新排队')
      await loadRuns(runsTarget)
    } catch (error) { message.error(errorMessage(error, '重试失败')) }
  }

  const confirmReconciliation = async () => {
    if (!runsTarget || !reconcileRun) return
    const note = reconcileNote.trim()
    const canceledPlan = reconcileRun.status === 'canceled'
    if (!note) {
      message.error('请填写对账说明')
      return
    }
    setRetrying(true)
    try {
      await retryEntityAutomationRun(entityId, runsTarget.id, reconcileRun.id, {
        confirm_uncertain: true,
        reconciliation_note: note,
        resolution: reconcileResolution,
      })
      message.success(canceledPlan
        ? '已记录对账结果，失效计划保持取消'
        : reconcileResolution === 'completed' ? '已确认完成并继续后续动作' : '已确认对账并重新排队')
      setReconcileRun(undefined)
      await loadRuns(runsTarget)
    } catch (error) { message.error(errorMessage(error, '对账确认失败')) }
    finally { setRetrying(false) }
  }

  return <Space direction="vertical" style={{ width: '100%' }}>
    <Alert type="info" showIcon message="自动化由已提交的业务变更触发"
      description="页面事件只影响当前交互。自动化按版本保存，使用受限执行身份，运行前会重新检查权限。" />
    <Space><Button type="primary" onClick={() => void edit()}>新增自动化</Button><Button onClick={() => void load()}>刷新</Button></Space>
    <Table rowKey="id" loading={loading} dataSource={items} pagination={false} columns={[
      { title: '名称', dataIndex: 'name' },
      { title: '触发', dataIndex: 'trigger_type', render: (value: string) => triggerLabels[value] || value },
      { title: '条件', render: (_, item) => <Typography.Text code>{JSON.stringify(item.condition_json)}</Typography.Text> },
      { title: '执行身份', dataIndex: 'run_as_uid', render: (value) => userNames.get(value) || '#' + value },
      { title: '失败策略', dataIndex: 'failure_policy', render: (value) => failureLabels[value] || value },
      { title: '版本', dataIndex: 'version', render: (value) => 'v' + value },
      { title: '启停', dataIndex: 'enabled', render: (value, item) => <Switch checked={value} checkedChildren="启用" unCheckedChildren="停用" onChange={() => void toggle(item)} /> },
      { title: '最近运行', render: (_, item) => item.recent_run ? <Space direction="vertical" size={0}>
        <Tag color={runStatusColors[item.recent_run.status] || 'blue'}>{item.recent_run.status}</Tag>
        <span>{item.recent_run.create_time}</span>{item.recent_run.error_summary && <span>{item.recent_run.error_summary}</span>}
      </Space> : '尚未运行' },
      { title: '操作', render: (_, item) => <Space>
        <Button type="link" onClick={() => void edit(item)}>配置</Button>
        <Button type="link" onClick={() => openSimulate(item)}>试运行</Button>
        <Button type="link" onClick={() => openRuns(item)}>运行记录</Button>
      </Space> },
    ]} />
    <Modal open={open} title={editing ? '编辑自动化' : '新增自动化'} onCancel={() => setOpen(false)} onOk={() => void submit()}
      confirmLoading={saving} okButtonProps={{ disabled: Boolean(editing) && (!actionsLoaded || actionsLoading) }} width={760}>
      <Form form={form} layout="vertical">
        <Form.Item name="name" label="名称" rules={[{ required: true, message: '请输入名称' }]}><Input maxLength={128} /></Form.Item>
        <Form.Item name="trigger_type" label="触发时机" rules={[{ required: true }]}>
          <Select options={Object.entries(triggerLabels).map(([value, label]) => ({ value, label }))} />
        </Form.Item>
        {triggerType === 'field_change' && <Form.Item name="fields" label="变化字段" rules={[{ required: true, message: '至少选择一个字段' }]}>
          <Select mode="multiple" options={enabledFields.map((field) => ({ value: field.field, label: field.label + ' · ' + field.field }))} />
        </Form.Item>}
        {(triggerType === 'status_change' || triggerType === 'date_reached') && <Form.Item name="field" label={triggerType === 'date_reached' ? '日期字段' : '状态字段'} rules={[{ required: true, message: '请选择字段' }]}>
          <Select options={enabledFields.filter((field) => triggerType !== 'date_reached' || ['date', 'datetime'].includes(field.type)).map((field) => ({ value: field.field, label: field.label + ' · ' + field.field }))} />
        </Form.Item>}
        <Form.Item name="condition" label="触发条件（JSON）" tooltip="支持 all/any 条件树及 field、op、value；空对象表示匹配所有记录">
          <Input.TextArea rows={4} />
        </Form.Item>
        <Form.Item name="run_as_uid" label="执行身份" rules={[{ required: true, message: '请选择启用账号' }]}>
          <Select options={users.map((user) => ({ value: user.id, label: (user.nickname || user.username) + ' · #' + user.id }))} />
        </Form.Item>
        <Form.Item name="failure_policy" label="失败策略" rules={[{ required: true }]}>
          <Select options={Object.entries(failureLabels).map(([value, label]) => ({ value, label }))} />
        </Form.Item>
        <Form.Item name="enabled" label="保存后启用" valuePropName="checked"><Switch /></Form.Item>
        <Typography.Title level={5}>动作</Typography.Title>
        {actionsLoading ? <Typography.Text type="secondary">正在加载动作…</Typography.Text>
          : <AutomationActionEditor entityId={entityId} fields={fields} actions={actions} onChange={setActions} />}
      </Form>
    </Modal>
    <Modal open={simulateOpen} title={'只读试运行 · ' + (simulateTarget?.name || '')} width={720}
      onCancel={() => setSimulateOpen(false)} onOk={() => void runSimulate()} confirmLoading={simulateLoading} okText="开始试运行">
      <Space direction="vertical" style={{ width: '100%' }}>
        <Alert type="info" showIcon message="试运行只读" description="不会写入业务记录、发送消息或发起真实外部调用。" />
        <Input placeholder="记录 ID（可选，留空则使用下方字段样例）" value={simulateRecordId}
          onChange={(event) => setSimulateRecordId(event.target.value.replace(/[^\d]/g, ''))} />
        <Input.TextArea rows={4} placeholder='字段样例 JSON，例如 {"amount": 200, "state": "open"}'
          value={simulateSample} onChange={(event) => setSimulateSample(event.target.value)} />
        <Select mode="multiple" allowClear placeholder="模拟发生变化的字段（留空使用触发配置）"
          value={simulateChangedFields} onChange={setSimulateChangedFields}
          options={enabledFields.map((field) => ({ value: field.field, label: field.label + ' · ' + field.field }))} />
        {simulateResult && <Space direction="vertical">
          <Space>
            <Tag color={simulateResult.matched ? 'green' : 'default'}>{simulateResult.matched ? '条件命中' : '条件未命中'}</Tag>
            <span>规则版本 v{simulateResult.automation_version}</span>
          </Space>
          <Typography.Text type="secondary">条件：<Typography.Text code>{JSON.stringify(simulateResult.condition_json)}</Typography.Text></Typography.Text>
          {simulateResult.changed_fields.length > 0 && <Space wrap>
            <span>涉及字段：</span>
            {simulateResult.changed_fields.map((field) => <Tag key={field}>{field}</Tag>)}
          </Space>}
          {simulateResult.actions.length === 0 ? <Typography.Text type="secondary">该自动化尚未配置动作</Typography.Text>
            : simulateResult.actions.map((action) => <div key={action.seq}>
              <Tag color="blue">{action.seq}</Tag>
              <strong>{actionTypeLabels[action.action_type] || action.action_type}</strong> {action.summary}
              {!action.enabled && <Tag>已停用</Tag>}
              {action.error && <Typography.Text type="danger"> {action.error}</Typography.Text>}
              {action.mappings.length > 0 && <ul>
                {action.mappings.map((mapping, index) => <li key={index}>
                  {mapping.target} ← {mapping.source}：{mapping.redacted ? '无权限查看'
                    : mapping.present ? JSON.stringify(mapping.value) : '缺值（' + mapping.missing + '）'}
                </li>)}
              </ul>}
            </div>)}
        </Space>}
      </Space>
    </Modal>
    <Drawer open={runsOpen} width={720} title={'运行记录 · ' + (runsTarget?.name || '')} onClose={() => setRunsOpen(false)}>
      <Table rowKey="id" loading={runsLoading} dataSource={runs} pagination={false} columns={[
        { title: '时间', dataIndex: 'create_time' },
        { title: '版本', dataIndex: 'automation_version', render: (value: number) => 'v' + value },
        { title: '状态', dataIndex: 'status', render: (value: string) => <Tag color={runStatusColors[value] || 'blue'}>{value}</Tag> },
        { title: '来源记录', dataIndex: 'record_id' },
        { title: '变更字段', dataIndex: 'changed_fields', render: (value?: string[]) => (value || []).join('、') || '-' },
        { title: '错误/结果', render: (_, run) => <Space direction="vertical" size={0}>
          <Space size={4}>
            <Tag color={run.condition_matched ? 'green' : 'default'}>{run.condition_matched ? '条件命中' : '条件未命中'}</Tag>
            <span>运行尝试 {run.attempts} 次</span>
          </Space>
          {run.error_summary && <Typography.Text type="danger">{run.error_summary}</Typography.Text>}
          {(run.actions || []).map((action) => <div key={action.id}>
            动作 {action.seq} · {actionTypeLabels[action.action_type] || action.action_type} · {action.status}
            {action.status === 'uncertain' && <Tag color="orange">待对账</Tag>}
            {action.action_type === 'call_connection' && action.status === 'running' && <Tag color="orange">在途待对账</Tag>}
            {` · 尝试 ${action.attempts} 次`}
            {actionTargetLabel(action, run)}
            {action.result_summary ? '：' + action.result_summary : ''}{action.error_summary ? '：' + action.error_summary : ''}
            {action.reconciliation_note && <div><Typography.Text type="secondary">对账说明：{action.reconciliation_note}</Typography.Text></div>}
          </div>)}
        </Space> },
        { title: '操作', render: (_, run) => {
          const reconciliation = runNeedsReconciliation(run)
          if (run.status !== 'paused' && run.status !== 'failed' &&
            !(run.status === 'canceled' && reconciliation)) return null
          return <Button type="link" onClick={() => void retryRun(run)}>
            {reconciliation ? (run.status === 'canceled' ? '对账处理' : '对账后重试') : '重试'}
          </Button>
        } },
      ]} />
    </Drawer>
    <Modal open={Boolean(reconcileRun)} title="对账确认" width={620}
      confirmLoading={retrying}
      okText={reconcileRun?.status === 'canceled'
        ? '保存对账结果'
        : reconcileResolution === 'completed' ? '确认已完成' : '确认并重试'}
      onOk={() => void confirmReconciliation()} onCancel={() => setReconcileRun(undefined)}>
      <Space direction="vertical" style={{ width: '100%' }}>
        <Alert type="warning" showIcon message="请先核对外部系统，再选择处理结果"
          description={reconcileRun?.status === 'canceled'
            ? '该失效计划不会再次执行。请核对外部系统并记录动作实际结果，避免遗漏或重复业务操作。'
            : '该运行包含结果不确定的动作。外部已成功时标记完成并继续后续动作；未成功时才重新排队，避免重复业务操作。'} />
        <Typography.Text strong>运行 #{reconcileRun?.id} · 来源记录 #{reconcileRun?.record_id}</Typography.Text>
        <Radio.Group value={reconcileResolution} onChange={(event) => setReconcileResolution(event.target.value)}>
          <Space direction="vertical">
            <Radio value="completed">{reconcileRun?.status === 'canceled'
              ? '外部动作已完成：记录为已完成'
              : '外部动作已完成：标记完成并继续后续动作'}</Radio>
            <Radio value="retry">{reconcileRun?.status === 'canceled'
              ? '外部动作未生效：记录为未执行'
              : '外部动作未生效：确认后重新排队执行一次'}</Radio>
          </Space>
        </Radio.Group>
        <Input.TextArea rows={4} maxLength={500} showCount value={reconcileNote}
          placeholder="填写已核对的系统、结果及处理结论"
          onChange={(event) => setReconcileNote(event.target.value)} />
      </Space>
    </Modal>
  </Space>
}
