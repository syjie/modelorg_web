import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Empty,
  Input,
  Select,
  Space,
  Table,
  Tag,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'

import type {
  EntityDetailDTO,
  EntitySimulationField,
  EntitySimulationInput,
  EntitySimulationOperation,
  EntitySimulationRelationImpact,
  EntitySimulationResult,
} from '../../api/entity'
import { simulateEntity } from '../../api/entity'
import type { UserOption } from '../../api/system'
import { fetchUsers } from '../../api/system'
import DesignIssuePanel from '../../components/design/DesignIssuePanel'
import Icon from '../../components/icons'
import { useAuthStore } from '../../store/auth'
import EntityFlowValidationDrawer from './EntityFlowValidationDrawer'

interface EntitySimulationPanelProps {
  detail: EntityDetailDTO
}

const OPERATIONS: Array<{
  value: EntitySimulationOperation
  label: string
}> = [
  { value: 'view', label: '查看' },
  { value: 'create', label: '新增' },
  { value: 'edit', label: '编辑' },
  { value: 'delete', label: '删除' },
  { value: 'import', label: '导入单行' },
]

const SCOPES = [
  { value: 'own', label: '本人记录' },
  { value: 'dept', label: '本部门记录' },
  { value: 'all', label: '全部范围' },
] as const

function displayValue(value: unknown): string {
  if (value === undefined) return '—'
  if (value === null) return '空值'
  if (typeof value === 'string') return value
  if (typeof value === 'boolean' || typeof value === 'number') return String(value)
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

function hasValue(value: unknown): boolean {
  return value !== undefined
}

function parseSample(raw: string): Record<string, unknown> {
  const trimmed = raw.trim()
  if (trimmed === '') return {}
  const parsed: unknown = JSON.parse(trimmed)
  if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') {
    throw new Error('样例字段必须是 JSON 对象')
  }
  return parsed as Record<string, unknown>
}

/** 实体只读模拟页：选择身份和样例，查看权限解释、字段写入与删除影响。 */
export default function EntitySimulationPanel({ detail }: EntitySimulationPanelProps) {
  const currentUserId = useAuthStore((state) => state.user?.uid || 0)
  const requestSequence = useRef(0)
  const [users, setUsers] = useState<UserOption[]>([])
  const [identityUid, setIdentityUid] = useState<number>()
  const [operation, setOperation] = useState<EntitySimulationOperation>('view')
  const [recordScope, setRecordScope] = useState<'own' | 'dept' | 'all'>(
    detail.entity.acl_mode === 'private'
      ? 'own'
      : detail.entity.acl_mode === 'dept'
        ? 'dept'
        : 'all',
  )
  const [recordId, setRecordId] = useState('')
  const [sampleJson, setSampleJson] = useState('{}')
  const [fixedTime, setFixedTime] = useState('')
  const [simulating, setSimulating] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<EntitySimulationResult | null>(null)
  const [lastInput, setLastInput] = useState<EntitySimulationInput | null>(null)
  const [validationField, setValidationField] =
    useState<EntitySimulationField | null>(null)

  useEffect(() => {
    let active = true
    void fetchUsers()
      .then((response) => {
        if (!active) return
        setUsers(response.list)
      })
      .catch((loadError: unknown) => {
        if (!active) return
        setError(loadError instanceof Error ? loadError.message : '加载测试身份失败')
      })
    return () => {
      active = false
      requestSequence.current += 1
    }
  }, [])

  const invalidateSimulation = () => {
    requestSequence.current += 1
    setSimulating(false)
    setResult(null)
    setLastInput(null)
    setValidationField(null)
    setError('')
  }

  const needsRecord = operation === 'view' || operation === 'edit' || operation === 'delete'
  const needsSample = operation === 'create' || operation === 'edit' || operation === 'import'
  const enabledFields = useMemo(
    () => detail.fields.filter((field) => field.status === 1 && field.type !== 'masterDetail'),
    [detail.fields],
  )

  const runSimulation = async () => {
    setError('')
    if (!identityUid) {
      setError('请选择测试身份')
      return
    }
    let numericRecordId: number | undefined
    if (needsRecord) {
      numericRecordId = Number(recordId)
      if (!Number.isInteger(numericRecordId) || numericRecordId <= 0) {
        setError('该操作必须填写正整数记录 ID')
        return
      }
    }
    let sample: Record<string, unknown> | undefined
    if (needsSample) {
      try {
        sample = parseSample(sampleJson)
      } catch (parseError) {
        setError(parseError instanceof Error ? parseError.message : '样例 JSON 无法解析')
        return
      }
    }
    let normalizedFixedTime: string | undefined
    if (fixedTime) {
      const date = new Date(fixedTime)
      if (Number.isNaN(date.getTime())) {
        setError('固定时间格式不正确')
        return
      }
      normalizedFixedTime = date.toISOString()
    }
    const input: EntitySimulationInput = {
      identity_uid: identityUid,
      operation,
      record_scope: recordScope,
      record_id: numericRecordId,
      sample,
      fixed_time: normalizedFixedTime,
    }
    const requestID = requestSequence.current + 1
    requestSequence.current = requestID
    setSimulating(true)
    try {
      const response = await simulateEntity(detail.entity.id, input)
      if (requestID !== requestSequence.current) return
      setResult(response)
      setLastInput(input)
    } catch (simulationError) {
      if (requestID !== requestSequence.current) return
      setResult(null)
      setLastInput(null)
      setError(
        simulationError instanceof Error ? simulationError.message : '实体模拟请求失败',
      )
    } finally {
      if (requestID === requestSequence.current) setSimulating(false)
    }
  }

  const fieldColumns: ColumnsType<EntitySimulationField> = [
    {
      title: '字段',
      key: 'field',
      width: 210,
      render: (_, field) => (
        <div>
          <strong>{field.title || field.field}</strong>
          <div className="v-meta">
            <code>{field.field}</code> · {field.type}
          </div>
        </div>
      ),
    },
    {
      title: '可见性',
      key: 'permission',
      width: 130,
      render: (_, field) => (
        <Space size={4} wrap>
          <Tag color={field.visible ? 'success' : 'default'}>
            {field.visible ? '可见' : '隐藏'}
          </Tag>
          <Tag color={field.editable ? 'processing' : 'default'}>
            {field.editable ? '可编辑' : '只读'}
          </Tag>
        </Space>
      ),
    },
    {
      title: '输入',
      key: 'input',
      width: 150,
      render: (_, field) => (field.has_input ? displayValue(field.input) : '—'),
    },
    {
      title: '最终拟写入',
      key: 'final',
      width: 170,
      render: (_, field) =>
        field.visible ? displayValue(field.final) : <span className="v-meta">已脱敏</span>,
    },
    {
      title: '校验',
      key: 'validation',
      width: 100,
      render: (_, field) =>
        field.validation.length > 0 ? (
          <Tag color="error">{field.validation.length} 项</Tag>
        ) : (
          <Tag color={field.visible ? 'success' : 'default'}>无</Tag>
        ),
    },
    {
      title: '关联流程',
      key: 'flow',
      width: 150,
      render: (_, field) => (
        <Button
          size="small"
          disabled={!lastInput}
          onClick={() => setValidationField(field)}
        >
          验证关联流程
        </Button>
      ),
    },
  ]

  const relationColumns: ColumnsType<EntitySimulationResult['relations'][number]> = [
    {
      title: '字段',
      dataIndex: 'field',
      render: (field: string) => field || <span className="v-meta">隐藏字段</span>,
    },
    {
      title: '结果',
      key: 'allowed',
      width: 100,
      render: (_, relation) => (
        <Tag color={relation.allowed ? 'success' : 'error'}>
          {relation.allowed ? '可提交' : '阻断'}
        </Tag>
      ),
    },
    { title: '说明', dataIndex: 'message' },
  ]

  const impactColumns: ColumnsType<EntitySimulationRelationImpact> = [
    { title: '关系', dataIndex: 'name' },
    {
      title: '方向',
      dataIndex: 'direction',
      width: 100,
      render: (direction: string) => (direction === 'outgoing' ? '主从明细' : '入向引用'),
    },
    { title: '记录数', dataIndex: 'count', width: 90 },
    {
      title: '级联',
      dataIndex: 'cascade',
      width: 90,
      render: (cascade: boolean) => (
        <Tag color={cascade ? 'processing' : 'warning'}>{cascade ? '启用' : '未启用'}</Tag>
      ),
    },
    { title: '影响说明', dataIndex: 'message' },
  ]

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <Alert
        type="info"
        showIcon
        message="只读模拟"
        description="模拟会重新判定权限、规则、公式、唯一性和关联约束，但不会写入业务数据、审计、流水号或唯一键。"
      />
      <Card size="small" title="测试条件">
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: 12,
          }}
        >
          <label>
            <span className="v-meta">测试身份</span>
            <Select
              aria-label="测试身份"
              style={{ width: '100%', marginTop: 4 }}
              showSearch
              optionFilterProp="label"
              value={identityUid}
              placeholder="选择本次模拟使用的身份"
              options={users.map((user) => ({
                value: user.id,
                label: `${user.nickname || user.username}（${user.username}）`,
              }))}
              onChange={(value) => {
                setIdentityUid(value)
                invalidateSimulation()
              }}
            />
          </label>
          <label>
            <span className="v-meta">操作</span>
            <Select
              aria-label="模拟操作"
              style={{ width: '100%', marginTop: 4 }}
              value={operation}
              options={OPERATIONS}
              onChange={(value) => {
                setOperation(value)
                invalidateSimulation()
              }}
            />
          </label>
          <label>
            <span className="v-meta">记录归属范围</span>
            <Select
              aria-label="记录归属范围"
              style={{ width: '100%', marginTop: 4 }}
              value={recordScope}
              options={SCOPES.map((item) => ({ value: item.value, label: item.label }))}
              onChange={(value) => {
                setRecordScope(value)
                invalidateSimulation()
              }}
            />
          </label>
          {needsRecord && (
            <label>
              <span className="v-meta">记录 ID</span>
              <Input
                aria-label="记录 ID"
                style={{ marginTop: 4 }}
                inputMode="numeric"
                value={recordId}
                placeholder="真实记录 ID"
                onChange={(event) => {
                  setRecordId(event.target.value)
                  invalidateSimulation()
                }}
              />
            </label>
          )}
          <label>
            <span className="v-meta">固定测试时间（可选）</span>
            <Input
              aria-label="固定测试时间"
              type="datetime-local"
              style={{ marginTop: 4 }}
              value={fixedTime}
              onChange={(event) => {
                setFixedTime(event.target.value)
                invalidateSimulation()
              }}
            />
          </label>
        </div>
        {needsSample && (
          <div style={{ marginTop: 14 }}>
            <div className="v-meta" style={{ marginBottom: 4 }}>
              样例字段（JSON 对象）
            </div>
            <Input.TextArea
              aria-label="样例字段"
              data-testid="entity-simulation-sample"
              rows={5}
              value={sampleJson}
              spellCheck={false}
              onChange={(event) => {
                setSampleJson(event.target.value)
                invalidateSimulation()
              }}
            />
            <div className="v-meta" style={{ marginTop: 6 }}>
              可用字段：
              {enabledFields.map((field) => `${field.label}（${field.field}）`).join('、') ||
                '当前没有可填字段'}
            </div>
          </div>
        )}
        <Space style={{ marginTop: 14 }}>
          <Button
            type="primary"
            icon={<Icon name="play_arrow" size={15} />}
            loading={simulating}
            onClick={() => void runSimulation()}
          >
            开始模拟
          </Button>
          <Button
            onClick={() => {
              invalidateSimulation()
            }}
          >
            清空结果
          </Button>
        </Space>
        {error && (
          <Alert
            style={{ marginTop: 12 }}
            type="error"
            showIcon
            message="模拟无法执行"
            description={error}
          />
        )}
      </Card>

      {!result && !error && (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="选择测试条件后开始只读模拟" />
      )}

      {result && (
        <>
          <Alert
            type={result.allowed ? 'success' : 'warning'}
            showIcon
            message={
              result.allowed
                ? '权限和关联范围允许本次操作'
                : '本次操作被权限、关联或校验规则阻断'
            }
            description={
              <Space wrap>
                <span>测试身份：{result.identity.name}</span>
                <span>固定时间：{result.fixed_time}</span>
                <Tag color="blue">仅预览</Tag>
                {result.title_redacted && <Tag>标题已脱敏</Tag>}
              </Space>
            }
          />

          <Card size="small" title="权限解释">
            <Descriptions size="small" column={1} bordered>
              <Descriptions.Item label="实体归属模式">
                {result.record_scope.configured}
              </Descriptions.Item>
              <Descriptions.Item label="本次归属范围">
                {result.record_scope.requested}
              </Descriptions.Item>
              <Descriptions.Item label="范围判定">
                <Tag color={result.record_scope.allowed ? 'success' : 'error'}>
                  {result.record_scope.allowed ? '通过' : '拒绝'}
                </Tag>
                {result.record_scope.message}
              </Descriptions.Item>
              {result.allowed && result.generated_title !== undefined && (
                <Descriptions.Item label="拟生成标题">
                  {displayValue(result.generated_title)}
                </Descriptions.Item>
              )}
            </Descriptions>
            <Table
              style={{ marginTop: 12 }}
              size="small"
              pagination={false}
              rowKey={(item) => `${item.kind}:${item.code}`}
              dataSource={result.checks}
              columns={[
                { title: '检查', dataIndex: 'kind', width: 130 },
                { title: '代码', dataIndex: 'code', width: 180 },
                {
                  title: '结果',
                  dataIndex: 'allowed',
                  width: 90,
                  render: (allowed: boolean) => (
                    <Tag color={allowed ? 'success' : 'error'}>
                      {allowed ? '允许' : '拒绝'}
                    </Tag>
                  ),
                },
                { title: '说明', dataIndex: 'message' },
              ]}
            />
          </Card>

          {result.delete_impact && (
            <Card
              size="small"
              title={`删除影响：${result.delete_impact.relation_count} 项关系、${result.delete_impact.record_count} 条记录`}
            >
              <Table
                size="small"
                rowKey={(item) => `${item.relation_id}:${item.parent_record_id}:${item.direction}`}
                pagination={false}
                dataSource={result.delete_impact.relations}
                columns={impactColumns}
                locale={{ emptyText: '未发现受影响的关联记录' }}
              />
            </Card>
          )}

          {result.relations.length > 0 && (
            <Card size="small" title="关联范围">
              <Table
                size="small"
                pagination={false}
                rowKey={(item) => `${item.relation_id}:${item.field}`}
                dataSource={result.relations}
                columns={relationColumns}
              />
            </Card>
          )}

          <Card
            size="small"
            title="写入预览（展开字段查看输入、默认值、规则、公式、差异及原因）"
          >
            <Table
              size="small"
              pagination={false}
              rowKey="field"
              dataSource={result.fields}
              columns={fieldColumns}
              expandable={{
                expandedRowRender: (field) => (
                  <div style={{ display: 'grid', gap: 10 }}>
                    <Descriptions size="small" column={1} bordered>
                      {field.has_input && (
                        <Descriptions.Item label="允许查看的输入">
                          {displayValue(field.input)}
                        </Descriptions.Item>
                      )}
                      {hasValue(field.default) && (
                        <Descriptions.Item label="默认值">
                          {displayValue(field.default)}
                        </Descriptions.Item>
                      )}
                      {hasValue(field.rule_value) && (
                        <Descriptions.Item label="规则赋值">
                          {displayValue(field.rule_value)}
                        </Descriptions.Item>
                      )}
                      {hasValue(field.formula_value) && (
                        <Descriptions.Item label="公式计算">
                          {displayValue(field.formula_value)}
                        </Descriptions.Item>
                      )}
                      <Descriptions.Item label="最终值">
                        {field.visible ? displayValue(field.final) : '隐藏字段不返回'}
                      </Descriptions.Item>
                      {field.diff && (
                        <Descriptions.Item label="最终差异">
                          {displayValue(field.diff.before)} → {displayValue(field.diff.after)}
                        </Descriptions.Item>
                      )}
                      {field.generated && (
                        <Descriptions.Item label="生成说明">
                          {field.generated}
                        </Descriptions.Item>
                      )}
                    </Descriptions>
                    <Space wrap>
                      {field.reasons.map((reason) => (
                        <Tag key={reason}>{reason}</Tag>
                      ))}
                    </Space>
                    {field.validation.length > 0 && (
                      <Alert
                        type="error"
                        showIcon
                        message="字段校验"
                        description={
                          <ul style={{ margin: 0, paddingLeft: 18 }}>
                            {field.validation.map((item) => (
                              <li key={item}>{item}</li>
                            ))}
                          </ul>
                        }
                      />
                    )}
                  </div>
                ),
              }}
            />
          </Card>

          <DesignIssuePanel title="模拟校验" issues={result.validation.issues} />
        </>
      )}

      {validationField && lastInput && (
        <EntityFlowValidationDrawer
          open
          entityId={detail.entity.id}
          entityName={detail.entity.name}
          field={validationField.field}
          fieldTitle={validationField.title}
          simulationInput={lastInput}
          users={users}
          currentUserId={currentUserId}
          onClose={() => setValidationField(null)}
        />
      )}
    </div>
  )
}
