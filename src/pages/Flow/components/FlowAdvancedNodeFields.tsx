import { useEffect, useMemo, useState } from 'react'
import { Alert, Button, Input, InputNumber, Radio, Select } from 'antd'

import type { EntityFieldDTO } from '../../../api/entity'
import {
  fetchExternalConnections,
  type ExternalConnectionDTO,
} from '../../../api/entityAutomation'
import type { FlowDesignVersionDTO } from '../../../api/workflow'
import {
  fetchFlowDefinitionDetail,
  fetchFlowDefinitions,
  fetchFlowDefinitionVersions,
} from '../../../api/workflow'
import type {
  FlowDelayConfig,
  FlowExternalRequestConfig,
  FlowExternalResponseMapping,
  FlowNodeProperty,
  FlowSubflowConfig,
  FlowSubflowOutputMapping,
  FlowUpdateMapping,
  ProcessFormJson,
} from '../../../types/process'
import { getFormFieldDescriptors } from '../../../utils/process/formJson'
import type { FlowGraphNode } from '../../../utils/process/flowDesign'
import Icon from '../../../components/icons'

const SOURCE_KIND_OPTIONS: Array<{
  value: FlowUpdateMapping['source']['kind']
  label: string
}> = [
  { value: 'field', label: '父流程字段' },
  { value: 'system', label: '系统值' },
  { value: 'literal', label: '固定值' },
]

const SYSTEM_SOURCE_OPTIONS = [
  { value: 'record.id', label: '父流程记录 ID' },
  { value: 'record.title', label: '父流程记录标题' },
  { value: 'run_as.uid', label: '执行身份用户 ID' },
  { value: 'run_as.dept_id', label: '执行身份部门 ID' },
]

const MISSING_OPTIONS = [
  { value: 'error', label: '缺值时暂停并报错' },
  { value: 'default', label: '缺值时使用默认值' },
  { value: 'skip', label: '缺值时跳过' },
] as const

interface NodeFieldsProps {
  node: FlowGraphNode
  nodes: FlowGraphNode[]
  formJson: ProcessFormJson
  currentFlowId?: number
  disabled?: boolean
  patchProperty: (patch: Partial<FlowNodeProperty>) => void
}

const asText = (value: unknown): string =>
  value === undefined || value === null ? '' : String(value)

/** 延时节点：支持相对时长和绝对时刻，暂停策略由服务端持久化执行。 */
export function DelayNodeFields({
  node,
  disabled = false,
  patchProperty,
}: NodeFieldsProps) {
  const config: FlowDelayConfig = node.nodeProperty.delayConfig || {
    timingMode: 'duration',
    durationSeconds: 0,
    dueAt: '',
  }
  const patchConfig = (patch: Partial<FlowDelayConfig>) => {
    patchProperty({ delayConfig: { ...config, ...patch } })
  }

  return (
    <section className="fi-section">
      <div className="fi-section-title">延时设置</div>
      <div className="fi-form-item">
        <label className="fi-label">计时方式</label>
        <Radio.Group
          aria-label="延时计时方式"
          disabled={disabled}
          value={config.timingMode}
          onChange={(event) =>
            patchConfig({ timingMode: event.target.value as FlowDelayConfig['timingMode'] })
          }
        >
          <Radio value="duration">等待时长</Radio>
          <Radio value="absolute">指定时刻</Radio>
        </Radio.Group>
      </div>
      {config.timingMode === 'duration' ? (
        <div className="fi-form-item">
          <label className="fi-label">等待时长（秒）</label>
          <InputNumber
            aria-label="延时等待秒数"
            min={1}
            precision={0}
            style={{ width: '100%' }}
            disabled={disabled}
            value={config.durationSeconds || undefined}
            onChange={(value) =>
              patchConfig({ durationSeconds: value === null ? 0 : Number(value) })
            }
          />
          <div className="fi-hint">流程暂停时冻结剩余秒数，恢复后从剩余时长继续计时。</div>
        </div>
      ) : (
        <div className="fi-form-item">
          <label className="fi-label">指定到期时刻</label>
          <Input
            aria-label="指定到期时刻"
            disabled={disabled}
            value={config.dueAt}
            placeholder="例如 2027-01-01T09:00:00+08:00"
            onChange={(event) => patchConfig({ dueAt: event.target.value })}
          />
          <div className="fi-hint">
            使用带时区的 RFC3339 时间；暂停不改变绝对时刻，恢复时若已过期将立即继续。
          </div>
        </div>
      )}
    </section>
  )
}

/** 子流程节点：固定发布版本，并配置输入、输出和异常父流程走向。 */
export function SubflowNodeFields({
  node,
  nodes,
  formJson,
  currentFlowId,
  disabled = false,
  patchProperty,
}: NodeFieldsProps) {
  const config: FlowSubflowConfig = node.nodeProperty.subflowConfig || {
    inputMapping: [],
    outputMapping: [],
    rejectNextNodeId: '',
    closeNextNodeId: '',
    timeoutNextNodeId: '',
    timeoutSeconds: 0,
  }
  const [flows, setFlows] = useState<Array<{ id: number; name: string }>>([])
  const [versions, setVersions] = useState<FlowDesignVersionDTO[]>([])
  const [targetFields, setTargetFields] = useState<EntityFieldDTO[]>([])
  const [loadingTarget, setLoadingTarget] = useState(false)
  const [loadError, setLoadError] = useState('')
  const parentFieldOptions = useMemo(
    () =>
      getFormFieldDescriptors(formJson).map((field) => ({
        value: field.field,
        label: `${field.label}（${field.field}）`,
      })),
    [formJson],
  )
  const childFieldOptions = useMemo(
    () =>
      targetFields.map((field) => ({
        value: field.field,
        label: `${field.label}（${field.field}）`,
      })),
    [targetFields],
  )
  const routeOptions = useMemo(
    () =>
      nodes
        .filter((item) => item.nodeId !== node.nodeId && item.type !== 'start')
        .map((item) => ({ value: item.nodeId, label: item.nodeName })),
    [node.nodeId, nodes],
  )

  useEffect(() => {
    let active = true
    void fetchFlowDefinitions({ page: 1, limit: 100 })
      .then((result) => {
        if (!active) return
        setFlows(
          result.list
            .filter((item) => item.id !== currentFlowId && item.type !== 1)
            .map((item) => ({ id: item.id, name: item.name })),
        )
      })
      .catch(() => {
        if (active) setFlows([])
      })
    return () => {
      active = false
    }
  }, [currentFlowId])

  useEffect(() => {
    let active = true
    if (!config.flowId) {
      setVersions([])
      setTargetFields([])
      setLoadError('')
      return () => {
        active = false
      }
    }
    setLoadingTarget(true)
    setLoadError('')
    void Promise.all([
      fetchFlowDefinitionVersions(config.flowId, { page: 1, limit: 100 }),
      fetchFlowDefinitionDetail(config.flowId),
    ])
      .then(([versionResult, detail]) => {
        if (!active) return
        setVersions(
          versionResult.list.filter(
            (item) => item.source === 'publish' && item.type !== 1,
          ),
        )
        setTargetFields(detail.fields || [])
      })
      .catch(() => {
        if (!active) return
        setVersions([])
        setTargetFields([])
        setLoadError('子流程版本或字段加载失败，请确认流程仍存在且已发布。')
      })
      .finally(() => {
        if (active) setLoadingTarget(false)
      })
    return () => {
      active = false
    }
  }, [config.flowId])

  const patchConfig = (patch: Partial<FlowSubflowConfig>) => {
    patchProperty({ subflowConfig: { ...config, ...patch } })
  }
  const patchInput = (
    index: number,
    updater: (current: FlowUpdateMapping) => FlowUpdateMapping,
  ) => {
    patchConfig({
      inputMapping: config.inputMapping.map((mapping, current) =>
        current === index ? updater(mapping) : mapping,
      ),
    })
  }
  const patchOutput = (
    index: number,
    patch: Partial<FlowSubflowOutputMapping>,
  ) => {
    patchConfig({
      outputMapping: config.outputMapping.map((mapping, current) =>
        current === index ? { ...mapping, ...patch } : mapping,
      ),
    })
  }

  return (
    <section className="fi-section">
      <div className="fi-section-title">子流程设置</div>
      <div className="fi-form-item">
        <label className="fi-label">目标流程</label>
        <Select
          aria-label="子流程目标流程"
          style={{ width: '100%' }}
          showSearch
          optionFilterProp="label"
          disabled={disabled}
          value={config.flowId || undefined}
          placeholder="选择已发布的目标流程"
          options={flows.map((flow) => ({
            value: flow.id,
            label: `${flow.name}（#${flow.id}）`,
          }))}
          onChange={(flowId: number) =>
            patchConfig({
              flowId,
              flowVersionId: undefined,
              inputMapping: [],
              outputMapping: [],
            })
          }
        />
        <div className="fi-hint">禁止直接调用当前流程；运行时还会拒绝间接递归与超过 5 层的嵌套。</div>
      </div>
      <div className="fi-form-item">
        <label className="fi-label">固定发布版本</label>
        <Select
          aria-label="子流程固定发布版本"
          style={{ width: '100%' }}
          disabled={disabled || !config.flowId || loadingTarget}
          value={config.flowVersionId || undefined}
          placeholder={loadingTarget ? '正在加载发布版本…' : '选择后写入父流程发布快照'}
          options={versions.map((version) => ({
            value: version.id,
            label: `v${version.version_no} · ${version.name}`,
          }))}
          onChange={(flowVersionId: number) => patchConfig({ flowVersionId })}
        />
        {config.flowId && !loadingTarget && versions.length === 0 && (
          <div className="fi-hint">该流程尚无发布版本，请先发布目标流程。</div>
        )}
      </div>
      {loadError && (
        <Alert type="error" showIcon message={loadError} style={{ marginBottom: 12 }} />
      )}

      <div className="fi-form-item">
        <label className="fi-label">输入字段映射</label>
        {config.inputMapping.length === 0 && (
          <div className="fi-hint">未配置映射时，子流程仅使用默认值和规则计算后的字段。</div>
        )}
        {config.inputMapping.map((mapping, index) => (
          <div key={`subflow-input-${index}`} className="flow-mapping-card">
            <div className="flow-mapping-head">
              <span className="v-meta">输入 {index + 1}</span>
              <Button
                size="small"
                type="text"
                danger
                disabled={disabled}
                aria-label={`删除子流程输入映射 ${index + 1}`}
                icon={<Icon name="delete" size={13} />}
                onClick={() =>
                  patchConfig({
                    inputMapping: config.inputMapping.filter(
                      (_item, current) => current !== index,
                    ),
                  })
                }
              />
            </div>
            <Select
              aria-label={`子流程输入 ${index + 1} 目标字段`}
              disabled={disabled || loadingTarget}
              showSearch
              optionFilterProp="label"
              value={mapping.target || undefined}
              placeholder="选择子流程字段"
              options={childFieldOptions}
              onChange={(target: string) =>
                patchInput(index, (current) => ({ ...current, target }))
              }
            />
            <Select
              aria-label={`子流程输入 ${index + 1} 来源类型`}
              disabled={disabled}
              value={mapping.source.kind}
              options={SOURCE_KIND_OPTIONS}
              onChange={(kind: FlowUpdateMapping['source']['kind']) =>
                patchInput(index, (current) => ({
                  ...current,
                  source:
                    kind === 'literal'
                      ? { kind, value: '' }
                      : kind === 'system'
                        ? { kind, name: 'record.id' }
                        : { kind, field: '' },
                }))
              }
            />
            {mapping.source.kind === 'field' && (
              <Select
                aria-label={`子流程输入 ${index + 1} 父流程字段`}
                disabled={disabled}
                showSearch
                optionFilterProp="label"
                value={mapping.source.field || undefined}
                placeholder="选择父流程字段"
                options={parentFieldOptions}
                onChange={(field: string) =>
                  patchInput(index, (current) => ({
                    ...current,
                    source: { kind: 'field', field },
                  }))
                }
              />
            )}
            {mapping.source.kind === 'system' && (
              <Select
                aria-label={`子流程输入 ${index + 1} 系统值`}
                disabled={disabled}
                value={mapping.source.name || undefined}
                options={SYSTEM_SOURCE_OPTIONS}
                onChange={(name: string) =>
                  patchInput(index, (current) => ({
                    ...current,
                    source: { kind: 'system', name },
                  }))
                }
              />
            )}
            {mapping.source.kind === 'literal' && (
              <Input
                aria-label={`子流程输入 ${index + 1} 固定值`}
                disabled={disabled}
                value={asText(mapping.source.value)}
                onChange={(event) =>
                  patchInput(index, (current) => ({
                    ...current,
                    source: { kind: 'literal', value: event.target.value },
                  }))
                }
              />
            )}
            <Select
              aria-label={`子流程输入 ${index + 1} 缺值策略`}
              disabled={disabled}
              value={mapping.missing}
              options={[...MISSING_OPTIONS]}
              onChange={(missing: FlowUpdateMapping['missing']) =>
                patchInput(index, (current) => ({ ...current, missing }))
              }
            />
            {mapping.missing === 'default' && (
              <Input
                aria-label={`子流程输入 ${index + 1} 默认值`}
                disabled={disabled}
                value={asText(mapping.default)}
                onChange={(event) =>
                  patchInput(index, (current) => ({
                    ...current,
                    default: event.target.value,
                  }))
                }
              />
            )}
          </div>
        ))}
        <Button
          size="small"
          disabled={disabled || !config.flowVersionId || loadingTarget}
          onClick={() =>
            patchConfig({
              inputMapping: [
                ...config.inputMapping,
                { target: '', source: { kind: 'field', field: '' }, missing: 'error' },
              ],
            })
          }
        >
          添加输入映射
        </Button>
      </div>

      <div className="fi-form-item">
        <label className="fi-label">输出字段映射</label>
        <div className="fi-hint">仅子流程审批通过后写入父流程；来源缺值按每条策略处理。</div>
        {config.outputMapping.map((mapping, index) => (
          <div key={`subflow-output-${index}`} className="flow-mapping-card">
            <div className="flow-mapping-head">
              <span className="v-meta">输出 {index + 1}</span>
              <Button
                size="small"
                type="text"
                danger
                disabled={disabled}
                aria-label={`删除子流程输出映射 ${index + 1}`}
                icon={<Icon name="delete" size={13} />}
                onClick={() =>
                  patchConfig({
                    outputMapping: config.outputMapping.filter(
                      (_item, current) => current !== index,
                    ),
                  })
                }
              />
            </div>
            <Select
              aria-label={`子流程输出 ${index + 1} 来源字段`}
              disabled={disabled || loadingTarget}
              showSearch
              optionFilterProp="label"
              value={mapping.source || undefined}
              placeholder="选择子流程字段"
              options={childFieldOptions}
              onChange={(source: string) => patchOutput(index, { source })}
            />
            <Select
              aria-label={`子流程输出 ${index + 1} 父流程字段`}
              disabled={disabled}
              showSearch
              optionFilterProp="label"
              value={mapping.target || undefined}
              placeholder="选择父流程字段"
              options={parentFieldOptions}
              onChange={(target: string) => patchOutput(index, { target })}
            />
            <Select
              aria-label={`子流程输出 ${index + 1} 缺值策略`}
              disabled={disabled}
              value={mapping.missing}
              options={[...MISSING_OPTIONS]}
              onChange={(missing: FlowSubflowOutputMapping['missing']) =>
                patchOutput(index, { missing })
              }
            />
            {mapping.missing === 'default' && (
              <Input
                aria-label={`子流程输出 ${index + 1} 默认值`}
                disabled={disabled}
                value={asText(mapping.default)}
                onChange={(event) =>
                  patchOutput(index, { default: event.target.value })
                }
              />
            )}
          </div>
        ))}
        <Button
          size="small"
          disabled={disabled || !config.flowVersionId || loadingTarget}
          onClick={() =>
            patchConfig({
              outputMapping: [
                ...config.outputMapping,
                { source: '', target: '', missing: 'error' },
              ],
            })
          }
        >
          添加输出映射
        </Button>
      </div>

      <div className="fi-form-item">
        <label className="fi-label">超时时间（秒，0 表示不超时）</label>
        <InputNumber
          aria-label="子流程超时秒数"
          min={0}
          precision={0}
          style={{ width: '100%' }}
          disabled={disabled}
          value={config.timeoutSeconds}
          onChange={(value) =>
            patchConfig({ timeoutSeconds: value === null ? 0 : Number(value) })
          }
        />
      </div>
      {[
        {
          key: 'rejectNextNodeId' as const,
          label: '子流程驳回后流转到',
          ariaLabel: '子流程驳回走向',
        },
        {
          key: 'closeNextNodeId' as const,
          label: '子流程关闭后流转到',
          ariaLabel: '子流程关闭走向',
        },
        {
          key: 'timeoutNextNodeId' as const,
          label: '子流程超时后流转到',
          ariaLabel: '子流程超时走向',
        },
      ].map((item) => (
        <div key={item.key} className="fi-form-item">
          <label className="fi-label">{item.label}</label>
          <Select
            aria-label={item.ariaLabel}
            allowClear
            style={{ width: '100%' }}
            disabled={disabled}
            value={config[item.key] || undefined}
            placeholder="留空时暂停父流程并说明原因"
            options={routeOptions}
            onChange={(value) => patchConfig({ [item.key]: value || '' })}
          />
        </div>
      ))}
      <Alert
        type="info"
        showIcon
        message="子流程同步等待"
        description="子流程运行于固定发布版本；驳回、关闭、超时分别按上述走向继续，未配置时父流程暂停等待人工处理。"
      />
    </section>
  )
}

/** 外部请求节点：只保存已批准连接、操作和映射元数据。 */
export function ExternalRequestNodeFields({
  node,
  nodes,
  formJson,
  disabled = false,
  patchProperty,
}: NodeFieldsProps) {
  const [connections, setConnections] = useState<ExternalConnectionDTO[]>([])
  const [loadingConnections, setLoadingConnections] = useState(false)
  const [connectionError, setConnectionError] = useState('')
  const config: FlowExternalRequestConfig = node.nodeProperty.externalRequestConfig || {
    timeoutSeconds: 5,
    requestMapping: [],
    responseMapping: [],
    failureMode: 'pause',
    failureNextNodeId: '',
  }

  useEffect(() => {
    let active = true
    setLoadingConnections(true)
    setConnectionError('')
    void fetchExternalConnections()
      .then((items) => {
        if (active) setConnections(items)
      })
      .catch(() => {
        if (active) setConnectionError('外部连接目录加载失败，请检查管理员配置')
      })
      .finally(() => {
        if (active) setLoadingConnections(false)
      })
    return () => { active = false }
  }, [])

  const parentFieldOptions = getFormFieldDescriptors(formJson).map((descriptor) => ({
    value: descriptor.field,
    label: `${descriptor.label} · ${descriptor.field}`,
  }))
  const routeOptions = nodes
    .filter((item) => item.type !== 'start' && item.nodeId !== node.nodeId)
    .map((item) => ({
      value: item.nodeId,
      label: `${item.nodeName} · ${item.nodeId}`,
    }))
  const connection = connections.find((item) => item.id === config.connectionId)
  const operation = connection?.operations.find(
    (item) => item.id === config.operationId,
  )
  const patchConfig = (patch: Partial<FlowExternalRequestConfig>) => {
    patchProperty({
      externalRequestConfig: { ...config, ...patch },
    })
  }
  const patchRequest = (
    index: number,
    updater: (mapping: FlowUpdateMapping) => FlowUpdateMapping,
  ) => {
    patchConfig({
      requestMapping: config.requestMapping.map((mapping, current) =>
        current === index ? updater(mapping) : mapping,
      ),
    })
  }
  const patchResponse = (
    index: number,
    patch: Partial<FlowExternalResponseMapping>,
  ) => {
    patchConfig({
      responseMapping: config.responseMapping.map((mapping, current) =>
        current === index ? { ...mapping, ...patch } : mapping,
      ),
    })
  }

  return (
    <section className="fi-section">
      <div className="fi-section-title">外部请求设置</div>
      {connectionError && (
        <Alert type="error" showIcon message={connectionError} />
      )}
      <div className="fi-form-item">
        <label className="fi-label">已批准连接</label>
        <Select
          aria-label="外部请求连接"
          loading={loadingConnections}
          disabled={disabled}
          style={{ width: '100%' }}
          value={config.connectionId}
          placeholder="选择管理员启用的连接"
          options={connections
            .filter((item) => item.enabled)
            .map((item) => ({
              value: item.id,
              label: `${item.name} · #${item.id}`,
            }))}
          onChange={(connectionId: number) =>
            patchConfig({ connectionId, operationId: undefined })
          }
        />
      </div>
      <div className="fi-form-item">
        <label className="fi-label">已批准操作</label>
        <Select
          aria-label="外部请求操作"
          disabled={disabled || !connection}
          style={{ width: '100%' }}
          value={config.operationId}
          placeholder="选择连接下启用的操作"
          options={(connection?.operations || [])
            .filter((item) => item.enabled)
            .map((item) => ({
              value: item.id,
              label: `${item.method} ${item.path} · ${item.name}`,
            }))}
          onChange={(operationId: number) => patchConfig({ operationId })}
        />
        {operation && (
          <div className="fi-hint">
            {operation.method} {operation.path} · 操作默认超时{' '}
            {operation.timeout_ms} 毫秒 ·{' '}
            {operation.idempotent ? '支持幂等重试' : '结果不明时必须先对账'}
          </div>
        )}
        <div className="fi-hint">
          凭证仅由服务端凭证引用注入，流程配置和浏览器不保存凭证明文。
        </div>
      </div>

      <div className="fi-form-item">
        <label className="fi-label">请求超时（秒）</label>
        <InputNumber
          aria-label="外部请求超时秒数"
          min={1}
          max={60}
          precision={0}
          style={{ width: '100%' }}
          disabled={disabled}
          value={config.timeoutSeconds}
          onChange={(value) =>
            patchConfig({
              timeoutSeconds: value === null ? 0 : Number(value),
            })
          }
        />
        <div className="fi-hint">超时取节点配置与管理员操作配置中更严格的值。</div>
      </div>

      <div className="fi-form-item">
        <label className="fi-label">请求字段映射</label>
        <div className="fi-hint">
          从当前流程记录、系统值或固定值生成请求数据；不会保存请求业务报文。
        </div>
        {config.requestMapping.map((mapping, index) => (
          <div key={`external-request-${index}`} className="flow-mapping-card">
            <div className="flow-mapping-head">
              <span className="v-meta">请求 {index + 1}</span>
              <Button
                size="small"
                type="text"
                danger
                disabled={disabled}
                aria-label={`删除外部请求映射 ${index + 1}`}
                icon={<Icon name="delete" size={13} />}
                onClick={() =>
                  patchConfig({
                    requestMapping: config.requestMapping.filter(
                      (_item, current) => current !== index,
                    ),
                  })
                }
              />
            </div>
            <Select
              aria-label={`外部请求 ${index + 1} 来源类型`}
              disabled={disabled}
              value={mapping.source.kind}
              options={SOURCE_KIND_OPTIONS}
              onChange={(kind: FlowUpdateMapping['source']['kind']) =>
                patchRequest(index, (current) => ({
                  ...current,
                  source: kind === 'field'
                    ? { kind, field: '' }
                    : kind === 'system'
                      ? { kind, name: 'record.id' }
                      : { kind, value: '' },
                }))
              }
            />
            {mapping.source.kind === 'field' && (
              <Select
                aria-label={`外部请求 ${index + 1} 来源字段`}
                disabled={disabled}
                showSearch
                optionFilterProp="label"
                value={mapping.source.field || undefined}
                placeholder="选择父流程字段"
                options={parentFieldOptions}
                onChange={(field: string) =>
                  patchRequest(index, (current) => ({
                    ...current,
                    source: { kind: 'field', field },
                  }))
                }
              />
            )}
            {mapping.source.kind === 'system' && (
              <Select
                aria-label={`外部请求 ${index + 1} 系统值`}
                disabled={disabled}
                value={mapping.source.name || undefined}
                options={SYSTEM_SOURCE_OPTIONS}
                onChange={(name: string) =>
                  patchRequest(index, (current) => ({
                    ...current,
                    source: { kind: 'system', name },
                  }))
                }
              />
            )}
            {mapping.source.kind === 'literal' && (
              <Input
                aria-label={`外部请求 ${index + 1} 固定值`}
                disabled={disabled}
                value={asText(mapping.source.value)}
                onChange={(event) =>
                  patchRequest(index, (current) => ({
                    ...current,
                    source: { kind: 'literal', value: event.target.value },
                  }))
                }
              />
            )}
            <Input
              aria-label={`外部请求 ${index + 1} 目标字段`}
              disabled={disabled}
              value={mapping.target}
              placeholder="请求 JSON 目标键"
              onChange={(event) =>
                patchRequest(index, (current) => ({
                  ...current,
                  target: event.target.value,
                }))
              }
            />
            <Select
              aria-label={`外部请求 ${index + 1} 缺值策略`}
              disabled={disabled}
              value={mapping.missing}
              options={[...MISSING_OPTIONS]}
              onChange={(missing: FlowUpdateMapping['missing']) =>
                patchRequest(index, (current) => ({ ...current, missing }))
              }
            />
            {mapping.missing === 'default' && (
              <Input
                aria-label={`外部请求 ${index + 1} 默认值`}
                disabled={disabled}
                value={asText(mapping.default)}
                onChange={(event) =>
                  patchRequest(index, (current) => ({
                    ...current,
                    default: event.target.value,
                  }))
                }
              />
            )}
          </div>
        ))}
        <Button
          size="small"
          disabled={disabled}
          onClick={() =>
            patchConfig({
              requestMapping: [
                ...config.requestMapping,
                {
                  target: '',
                  source: { kind: 'field', field: '' },
                  missing: 'error',
                },
              ],
            })
          }
        >
          添加请求映射
        </Button>
      </div>

      <div className="fi-form-item">
        <label className="fi-label">响应字段映射</label>
        <div className="fi-hint">
          成功响应按来源字段或点号路径映射到当前流程实体字段；缺值策略逐条生效。
        </div>
        {config.responseMapping.map((mapping, index) => (
          <div key={`external-response-${index}`} className="flow-mapping-card">
            <div className="flow-mapping-head">
              <span className="v-meta">响应 {index + 1}</span>
              <Button
                size="small"
                type="text"
                danger
                disabled={disabled}
                aria-label={`删除外部响应映射 ${index + 1}`}
                icon={<Icon name="delete" size={13} />}
                onClick={() =>
                  patchConfig({
                    responseMapping: config.responseMapping.filter(
                      (_item, current) => current !== index,
                    ),
                  })
                }
              />
            </div>
            <Input
              aria-label={`外部响应 ${index + 1} 来源字段`}
              disabled={disabled}
              value={mapping.source}
              placeholder="例如 result.invoice_no"
              onChange={(event) =>
                patchResponse(index, { source: event.target.value })
              }
            />
            <Select
              aria-label={`外部响应 ${index + 1} 父流程字段`}
              disabled={disabled}
              showSearch
              optionFilterProp="label"
              value={mapping.target || undefined}
              placeholder="选择父流程字段"
              options={parentFieldOptions}
              onChange={(target: string) => patchResponse(index, { target })}
            />
            <Select
              aria-label={`外部响应 ${index + 1} 缺值策略`}
              disabled={disabled}
              value={mapping.missing}
              options={[...MISSING_OPTIONS]}
              onChange={(missing: FlowUpdateMapping['missing']) =>
                patchResponse(index, { missing })
              }
            />
            {mapping.missing === 'default' && (
              <Input
                aria-label={`外部响应 ${index + 1} 默认值`}
                disabled={disabled}
                value={asText(mapping.default)}
                onChange={(event) =>
                  patchResponse(index, { default: event.target.value })
                }
              />
            )}
          </div>
        ))}
        <Button
          size="small"
          disabled={disabled}
          onClick={() =>
            patchConfig({
              responseMapping: [
                ...config.responseMapping,
                { source: '', target: '', missing: 'error' },
              ],
            })
          }
        >
          添加响应映射
        </Button>
      </div>

      <div className="fi-form-item">
        <label className="fi-label">失败处理</label>
        <Radio.Group
          aria-label="外部请求失败处理"
          disabled={disabled}
          value={config.failureMode}
          onChange={(event) =>
            patchConfig({ failureMode: String(event.target.value) })
          }
        >
          <Radio value="pause">暂停并等待人工处理</Radio>
          <Radio value="route">按失败走向继续</Radio>
        </Radio.Group>
        {config.failureMode === 'route' && (
          <Select
            aria-label="外部请求失败走向"
            allowClear
            style={{ width: '100%', marginTop: 8 }}
            disabled={disabled}
            value={config.failureNextNodeId || undefined}
            placeholder="选择失败后流转节点"
            options={routeOptions}
            onChange={(value) =>
              patchConfig({ failureNextNodeId: value || '' })
            }
          />
        )}
      </div>

      <Alert
        type="info"
        showIcon
        message="外部结果先对账再重试"
        description="模拟只使用管理员维护的样例响应，不会真实外呼；结果不确定时节点暂停，必须填写对账说明后才能重试或确认完成。"
      />
    </section>
  )
}
