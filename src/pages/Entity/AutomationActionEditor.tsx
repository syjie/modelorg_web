import { useEffect, useMemo, useState } from 'react'
import { AutoComplete, Button, Card, Input, Select, Space, Switch, Tag, Typography } from 'antd'

import type { EntityFieldDTO, EntityListItem, EntityRelationDTO } from '../../api/entity'
import { fetchAdminEntityDetail, fetchEntities } from '../../api/entity'
import {
  fetchExternalConnections,
  type AutomationActionConfig,
  type AutomationActionMapping,
  type AutomationActionType,
  type EntityAutomationActionInput,
  type ExternalConnectionDTO,
} from '../../api/entityAutomation'
import { fetchFlowDefinitions, type FlowDefinitionListItem } from '../../api/workflow'

const actionTypeOptions: Array<{ value: AutomationActionType; label: string }> = [
  { value: 'create_record', label: '创建记录' },
  { value: 'update_record', label: '更新记录（单条）' },
  { value: 'send_message', label: '发送站内消息' },
  { value: 'start_flow', label: '发起流程' },
  { value: 'call_connection', label: '调用已批准连接' },
]

export const actionTypeLabels: Record<string, string> = Object.fromEntries(
  actionTypeOptions.map((item) => [item.value, item.label]),
)

const systemSources = [
  { value: 'record.id', label: '记录 ID', type: 'number' },
  { value: 'record.title', label: '记录标题', type: 'input' },
  { value: 'run_as.uid', label: '执行身份用户 ID', type: 'number' },
  { value: 'run_as.dept_id', label: '执行身份部门 ID', type: 'number' },
]

const missingOptions = [
  { value: 'skip', label: '跳过该字段' },
  { value: 'default', label: '使用默认值' },
  { value: 'error', label: '报错并暂停' },
]

const locatorFieldTypes = ['lookup', 'number', 'serial']
const mappingTypeOptions = ['input', 'textarea', 'number', 'switch', 'date', 'datetime', 'time', 'select', 'radio']
  .map((value) => ({ value, label: value }))

function parseLiteral(text: string): unknown {
  const trimmed = text.trim()
  if (trimmed === '') return ''
  try {
    return JSON.parse(trimmed) as unknown
  } catch {
    return text
  }
}

function formatLiteral(value: unknown): string {
  if (value === undefined) return ''
  return typeof value === 'string' ? value : JSON.stringify(value)
}

export function emptyAction(type: AutomationActionType): EntityAutomationActionInput {
  const config: AutomationActionConfig = { mapping: [] }
  if (type === 'update_record') config.record_ref = 'current'
  return { action_type: type, enabled: true, config }
}

interface Props {
  entityId: number
  fields: EntityFieldDTO[]
  actions: EntityAutomationActionInput[]
  onChange: (actions: EntityAutomationActionInput[]) => void
}

export default function AutomationActionEditor({ entityId, fields, actions, onChange }: Props) {
  const [entities, setEntities] = useState<EntityListItem[]>([])
  const [flows, setFlows] = useState<FlowDefinitionListItem[]>([])
  const [connections, setConnections] = useState<ExternalConnectionDTO[]>([])
  const [targetFields, setTargetFields] = useState<Record<number, EntityFieldDTO[]>>({})
  const [sourceRelations, setSourceRelations] = useState<EntityRelationDTO[]>([])
  const enabledFields = useMemo(() => fields.filter((field) => field.status === 1), [fields])

  useEffect(() => {
    let active = true
    void Promise.allSettled([
      fetchEntities({ page: 1, limit: 200 }),
      fetchFlowDefinitions({ page: 1, limit: 200 }),
      fetchExternalConnections(),
    ]).then(([entityResult, flowResult, connectionResult]) => {
      if (!active) return
      if (entityResult.status === 'fulfilled') setEntities(entityResult.value.list)
      if (flowResult.status === 'fulfilled') {
        setFlows(flowResult.value.list.filter((flow) => flow.status === 1))
      }
      if (connectionResult.status === 'fulfilled') setConnections(connectionResult.value)
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    void fetchAdminEntityDetail(entityId).then((detail) => {
      if (active) setSourceRelations(detail.relations || [])
    }).catch(() => undefined)
    return () => { active = false }
  }, [entityId])

  const loadTargetFields = (targetId?: number) => {
    if (!targetId || targetFields[targetId]) return
    void fetchAdminEntityDetail(targetId).then((detail) => {
      setTargetFields((current) => ({ ...current, [targetId]: detail.fields }))
    }).catch(() => undefined)
  }

  const actionEntityId = (action: EntityAutomationActionInput): number | undefined => {
    if (action.action_type === 'create_record' || action.action_type === 'update_record') {
      return action.config.target_entity_id
    }
    if (action.action_type === 'start_flow') {
      return flows.find((flow) => flow.id === action.config.flow_id)?.entity_id
    }
    return undefined
  }

  useEffect(() => {
    for (const action of actions) loadTargetFields(actionEntityId(action))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actions, flows])

  const updateAction = (index: number, patch: Partial<EntityAutomationActionInput>) => {
    onChange(actions.map((action, i) => (i === index ? { ...action, ...patch } : action)))
  }

  const updateConfig = (index: number, patch: Partial<AutomationActionConfig>) => {
    updateAction(index, { config: { ...actions[index].config, ...patch } })
  }

  const changeType = (index: number, type: AutomationActionType) => {
    const config: AutomationActionConfig = { mapping: [] }
    if (type === 'update_record') config.record_ref = 'current'
    updateAction(index, { action_type: type, config })
  }

  const updateMapping = (actionIndex: number, mappingIndex: number, patch: Partial<AutomationActionMapping>) => {
    const mapping = actions[actionIndex].config.mapping.map((item, i) => (i === mappingIndex ? { ...item, ...patch } : item))
    updateConfig(actionIndex, { mapping })
  }

  const addMapping = (actionIndex: number) => {
    const type = actions[actionIndex].action_type
    const mapping: AutomationActionMapping = {
      source: { kind: 'field', field: '' },
      target: type === 'send_message' ? 'receiver' : '',
      type: type === 'send_message' ? 'number' : undefined,
      missing: 'skip',
    }
    updateConfig(actionIndex, { mapping: [...actions[actionIndex].config.mapping, mapping] })
  }

  const removeMapping = (actionIndex: number, mappingIndex: number) => {
    updateConfig(actionIndex, { mapping: actions[actionIndex].config.mapping.filter((_, i) => i !== mappingIndex) })
  }

  const fieldsOfEntity = (targetId?: number): EntityFieldDTO[] => {
    if (targetId && targetFields[targetId]) return targetFields[targetId]
    if (targetId === entityId) return enabledFields
    return enabledFields
  }

  const targetOptions = (action: EntityAutomationActionInput) => {
    if (action.action_type === 'send_message') {
      return [
        { value: 'receiver', label: '接收人（用户 ID · number）' },
        { value: 'title', label: '消息标题（input）' },
        { value: 'content', label: '消息内容（input）' },
      ]
    }
    if (action.action_type === 'call_connection') return []
    return fieldsOfEntity(actionEntityId(action))
      .filter((field) => field.status === 1)
      .map((field) => ({ value: field.field, label: `${field.label} · ${field.field} (${field.type})` }))
  }

  const resolveTargetType = (action: EntityAutomationActionInput, target: string): string | undefined => {
    if (action.action_type === 'send_message') {
      return target === 'receiver' ? 'number' : 'input'
    }
    if (action.action_type === 'call_connection') return undefined
    return fieldsOfEntity(actionEntityId(action)).find((field) => field.field === target)?.type
  }

  const locatorOptions = (action: EntityAutomationActionInput) => {
    const options: Array<{ value: string; label: string }> = []
    if (action.config.target_entity_id === entityId) {
      options.push({ value: 'current', label: '当前记录（默认单条）' })
    }
    for (const field of enabledFields.filter((item) => locatorFieldTypes.includes(item.type))) {
      if (field.type === 'lookup') {
        const relation = sourceRelations.find((item) => item.field_id === field.id)
        if (!relation || relation.target_entity_id !== action.config.target_entity_id) continue
      }
      options.push({ value: 'field:' + field.field, label: `按字段定位：${field.label} · ${field.field} (${field.type})` })
    }
    return options
  }

  return <Space direction="vertical" style={{ width: '100%' }}>
    {actions.length === 0 && <Typography.Text type="secondary">
      尚未配置动作。自动化命中后按动作顺序执行；每个字段映射都需明确来源、目标、类型和缺值处理方式。
    </Typography.Text>}
    {actions.map((action, actionIndex) => {
      const connection = connections.find((item) => item.id === action.config.connection_id)
      return <Card key={actionIndex} size="small" title={<Space>
        <Tag>动作 {actionIndex + 1}</Tag>
        <Select style={{ width: 190 }} value={action.action_type}
          options={actionTypeOptions}
          onChange={(value) => changeType(actionIndex, value)} />
      </Space>} extra={<Space>
        <Switch size="small" checked={action.enabled} onChange={(checked) => updateAction(actionIndex, { enabled: checked })} />
        <Button size="small" danger onClick={() => onChange(actions.filter((_, i) => i !== actionIndex))}>删除</Button>
      </Space>}>
        <Space direction="vertical" style={{ width: '100%' }}>
          {(action.action_type === 'create_record' || action.action_type === 'update_record') && <Space wrap>
            <span>目标实体</span>
            <Select style={{ width: 220 }} placeholder="选择目标实体" value={action.config.target_entity_id}
              options={entities.filter((item) => item.status !== 0).map((item) => ({ value: item.id, label: `${item.name} (#${item.id})` }))}
              onChange={(value: number) => {
                loadTargetFields(value)
                const patch: Partial<AutomationActionConfig> = { target_entity_id: value }
                if (action.action_type === 'update_record') {
                  const nextAction = { ...action, config: { ...action.config, target_entity_id: value } }
                  const allowed = locatorOptions(nextAction)
                  if (!allowed.some((item) => item.value === action.config.record_ref)) {
                    patch.record_ref = value === entityId ? 'current' : ''
                  }
                }
                updateConfig(actionIndex, patch)
              }} />
            {action.action_type === 'update_record' && <>
              <span>记录定位</span>
              <Select style={{ width: 240 }} placeholder="选择目标记录" value={action.config.record_ref || undefined}
                options={locatorOptions(action)}
                onChange={(value: string) => updateConfig(actionIndex, { record_ref: value })} />
            </>}
          </Space>}
          {action.action_type === 'start_flow' && <Space wrap>
            <span>流程</span>
            <Select style={{ width: 260 }} placeholder="选择已发布流程" value={action.config.flow_id}
              options={flows.map((flow) => ({ value: flow.id, label: `${flow.name} (#${flow.id})` }))}
              onChange={(value: number) => {
                const flow = flows.find((item) => item.id === value)
                loadTargetFields(flow?.entity_id)
                updateConfig(actionIndex, { flow_id: value })
              }} />
          </Space>}
          {action.action_type === 'call_connection' && <Space wrap>
            <span>连接</span>
            <Select style={{ width: 220 }} placeholder="选择已批准连接" value={action.config.connection_id}
              options={connections.filter((item) => item.enabled).map((item) => ({ value: item.id, label: item.name }))}
              onChange={(value: number) => updateConfig(actionIndex, { connection_id: value, operation_id: undefined })} />
            <span>操作</span>
            <Select style={{ width: 220 }} placeholder="选择操作" value={action.config.operation_id}
              options={(connection?.operations || []).filter((item) => item.enabled).map((item) => ({
                value: item.id, label: `${item.method} ${item.path} · ${item.name}`,
              }))}
              onChange={(value: number) => updateConfig(actionIndex, { operation_id: value })} />
          </Space>}
          <Space direction="vertical" style={{ width: '100%' }}>
            {action.config.mapping.map((mapping, mappingIndex) => <Space key={mappingIndex} wrap align="start">
              <Select style={{ width: 110 }} value={mapping.source.kind}
                options={[
                  { value: 'field', label: '记录字段' },
                  { value: 'system', label: '系统值' },
                  { value: 'literal', label: '固定值' },
                ]}
                onChange={(kind: 'field' | 'system' | 'literal') => updateMapping(actionIndex, mappingIndex, {
                  source: kind === 'field' ? { kind, field: '' }
                    : kind === 'system' ? { kind, name: 'record.id' }
                      : { kind, value: '' },
                })} />
              {mapping.source.kind === 'field' && <Select style={{ width: 200 }} placeholder="来源字段"
                value={mapping.source.field || undefined}
                options={enabledFields.map((field) => ({ value: field.field, label: `${field.label} · ${field.field} (${field.type})` }))}
                onChange={(field: string) => updateMapping(actionIndex, mappingIndex, { source: { kind: 'field', field } })} />}
              {mapping.source.kind === 'system' && <Select style={{ width: 180 }}
                value={mapping.source.name}
                options={systemSources.map((item) => ({ value: item.value, label: `${item.label} (${item.type})` }))}
                onChange={(name: string) => updateMapping(actionIndex, mappingIndex, { source: { kind: 'system', name } })} />}
              {mapping.source.kind === 'literal' && <Input style={{ width: 180 }} placeholder="固定值，可为数字/文本/JSON"
                defaultValue={formatLiteral(mapping.source.value)}
                onBlur={(event) => updateMapping(actionIndex, mappingIndex, {
                  source: { kind: 'literal', value: parseLiteral(event.target.value) },
                })} />}
              <span>→</span>
              {action.action_type === 'send_message'
                ? <Select style={{ width: 190 }} value={mapping.target || undefined} placeholder="目标"
                  options={targetOptions(action)}
                  onChange={(target: string) => updateMapping(actionIndex, mappingIndex, {
                    target, type: resolveTargetType(action, target),
                  })} />
                : <AutoComplete style={{ width: 210 }} placeholder="目标字段"
                  value={mapping.target}
                  options={targetOptions(action)}
                  onChange={(target: string) => updateMapping(actionIndex, mappingIndex, {
                    target, type: resolveTargetType(action, target),
                  })} />}
              {action.action_type === 'call_connection' && <Select style={{ width: 140 }} value={mapping.type}
                placeholder="请求类型"
                options={mappingTypeOptions}
                onChange={(type: string) => updateMapping(actionIndex, mappingIndex, { type })} />}
              {mapping.type && <Tag>{mapping.type}</Tag>}
              <Select style={{ width: 140 }} value={mapping.missing}
                options={missingOptions}
                onChange={(missing: 'skip' | 'default' | 'error') => updateMapping(actionIndex, mappingIndex, { missing })} />
              {mapping.missing === 'default' && <Input style={{ width: 140 }} placeholder="默认值"
                defaultValue={formatLiteral(mapping.default)}
                onBlur={(event) => updateMapping(actionIndex, mappingIndex, { default: parseLiteral(event.target.value) })} />}
              <Button size="small" onClick={() => removeMapping(actionIndex, mappingIndex)}>移除</Button>
            </Space>)}
            <Button size="small" onClick={() => addMapping(actionIndex)}>添加字段映射</Button>
          </Space>
        </Space>
      </Card>
    })}
    <Button onClick={() => onChange([...actions, emptyAction('update_record')])} disabled={actions.length >= 20}>
      添加动作
    </Button>
  </Space>
}
