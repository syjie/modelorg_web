import { useEffect, useRef, useState } from 'react'
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Drawer,
  Empty,
  Select,
  Space,
  Spin,
  Table,
  Tag,
} from 'antd'

import type {
  EntityFlowAffectedPath,
  EntityFlowMissingMapping,
  EntityFlowMissingReason,
  EntityFlowSimulationCandidate,
  EntityFlowSimulationMappingResult,
  EntityFlowSimulationMappingInput,
  EntitySimulationInput,
} from '../../api/entity'
import {
  fetchEntityFlowSimulationCandidates,
  mapEntitySimulationToFlow,
} from '../../api/entity'
import type { DeptOption, UserOption } from '../../api/system'
import { fetchDepts } from '../../api/system'
import type {
  FlowDefinitionDetailDTO,
  SaveFlowDesignPayload,
} from '../../api/workflow'
import { fetchFlowDefinitionDetail } from '../../api/workflow'
import FlowSimulationDrawer from '../Flow/components/FlowSimulationDrawer'

interface EntityFlowValidationDrawerProps {
  open: boolean
  entityId: number
  entityName: string
  field: string
  fieldTitle: string
  simulationInput: EntitySimulationInput
  users: UserOption[]
  currentUserId: number
  onClose: () => void
}

const FLOW_STATUS_META: Record<
  EntityFlowSimulationCandidate['status'],
  { label: string; color: string }
> = {
  0: { label: '草稿', color: 'default' },
  1: { label: '已发布', color: 'success' },
  2: { label: '已下线', color: 'warning' },
}

const MISSING_REASON_TEXT: Record<EntityFlowMissingReason, string> = {
  entity_simulation_denied: '实体模拟未允许',
  hidden_by_field_policy: '字段策略隐藏',
  no_visible_value: '可见样例为空',
  missing_entity_field: '无同名字段',
}

const AFFECTED_KIND_TEXT: Record<EntityFlowAffectedPath['kind'], string> = {
  condition: '分支条件',
  field_permission: '节点字段权限',
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

function flowPayload(detail: FlowDefinitionDetailDTO): SaveFlowDesignPayload {
  const definition = detail.definition
  return {
    name: definition.name,
    icon: definition.icon,
    description: definition.description,
    group_id: definition.group_id,
    type: definition.type,
    bg_color: definition.bg_color,
    form_json: detail.form_json,
    fill_json: detail.fill_json,
    flow_json: detail.flow_json,
  }
}

/** 从实体字段选择关联流程，展示样例映射诊断并带入只读流程模拟。 */
export default function EntityFlowValidationDrawer({
  open,
  entityId,
  entityName,
  field,
  fieldTitle,
  simulationInput,
  users,
  currentUserId,
  onClose,
}: EntityFlowValidationDrawerProps) {
  const [candidates, setCandidates] = useState<EntityFlowSimulationCandidate[]>([])
  const [candidateLoading, setCandidateLoading] = useState(false)
  const [candidateError, setCandidateError] = useState('')
  const [depts, setDepts] = useState<DeptOption[]>([])
  const [deptError, setDeptError] = useState('')
  const [selectedFlowId, setSelectedFlowId] = useState<number>()
  const [flowDetail, setFlowDetail] = useState<FlowDefinitionDetailDTO | null>(null)
  const [mapping, setMapping] = useState<EntityFlowSimulationMappingResult | null>(null)
  const [mappingLoading, setMappingLoading] = useState(false)
  const [mappingError, setMappingError] = useState('')
  const [simulationOpen, setSimulationOpen] = useState(false)
  const [simulationSeed, setSimulationSeed] = useState(0)
  const candidateSequence = useRef(0)
  const mappingSequence = useRef(0)

  useEffect(() => {
    if (!open) {
      candidateSequence.current += 1
      mappingSequence.current += 1
      setSimulationOpen(false)
      return
    }
    const sequence = ++candidateSequence.current
    mappingSequence.current += 1
    setCandidates([])
    setCandidateError('')
    setDeptError('')
    setSelectedFlowId(undefined)
    setFlowDetail(null)
    setMapping(null)
    setMappingError('')
    setMappingLoading(false)
    setSimulationOpen(false)
    setCandidateLoading(true)
    void fetchEntityFlowSimulationCandidates(entityId)
      .then((response) => {
        if (sequence === candidateSequence.current) setCandidates(response.list)
      })
      .catch((loadError: unknown) => {
        if (sequence === candidateSequence.current) {
          setCandidateError(errorText(loadError, '加载关联流程失败'))
        }
      })
      .finally(() => {
        if (sequence === candidateSequence.current) setCandidateLoading(false)
      })
    void fetchDepts()
      .then((response) => {
        if (sequence === candidateSequence.current) setDepts(response)
      })
      .catch((loadError: unknown) => {
        if (sequence === candidateSequence.current) {
          setDeptError(errorText(loadError, '加载部门选项失败'))
        }
      })
    return () => {
      candidateSequence.current += 1
      mappingSequence.current += 1
    }
  }, [entityId, field, open])

  const loadFlow = async (flowId: number) => {
    const sequence = ++mappingSequence.current
    setSelectedFlowId(flowId)
    setFlowDetail(null)
    setMapping(null)
    setMappingError('')
    setMappingLoading(true)
    setSimulationOpen(false)
    const input: EntityFlowSimulationMappingInput = {
      ...simulationInput,
      field,
    }
    try {
      const [detail, mappingResult] = await Promise.all([
        fetchFlowDefinitionDetail(flowId),
        mapEntitySimulationToFlow(entityId, flowId, input),
      ])
      if (sequence !== mappingSequence.current) return
      setFlowDetail(detail)
      setMapping(mappingResult)
    } catch (loadError: unknown) {
      if (sequence === mappingSequence.current) {
        setMappingError(errorText(loadError, '生成字段映射失败'))
      }
    } finally {
      if (sequence === mappingSequence.current) setMappingLoading(false)
    }
  }

  const selectedCandidate = candidates.find((item) => item.flow_id === selectedFlowId)
  const canRunSimulation = Boolean(flowDetail && mapping)

  return (
    <>
      <Drawer
        open={open}
        width={820}
        title={`验证关联流程 · ${fieldTitle || field}`}
        onClose={() => {
          setSimulationOpen(false)
          onClose()
        }}
        extra={
          <Button
            type="primary"
            disabled={!canRunSimulation || mappingLoading}
            onClick={() => {
              setSimulationSeed((current) => current + 1)
              setSimulationOpen(true)
            }}
          >
            带入流程模拟
          </Button>
        }
      >
        <Alert
          type="info"
          showIcon
          message="沿用当前实体模拟上下文"
          description="只带入字段策略允许查看的最终样例；隐藏字段不会传给流程。缺失映射可在流程模拟中显式补充或假设。"
        />

        <div style={{ marginTop: 16 }}>
          <div className="v-meta" style={{ marginBottom: 6 }}>
            引用「{entityName}」的已授权流程
          </div>
          <Select
            aria-label="关联流程"
            style={{ width: '100%' }}
            showSearch
            optionFilterProp="label"
            loading={candidateLoading}
            value={selectedFlowId}
            placeholder={
              candidateLoading ? '正在加载关联流程' : '选择要验证的流程'
            }
            options={candidates.map((candidate) => ({
              value: candidate.flow_id,
              label: `${candidate.name}（${FLOW_STATUS_META[candidate.status].label}）`,
            }))}
            onChange={(value) => void loadFlow(value)}
          />
        </div>

        {candidateError && (
          <Alert
            style={{ marginTop: 12 }}
            type="error"
            showIcon
            message="关联流程加载失败"
            description={candidateError}
          />
        )}
        {deptError && (
          <Alert
            style={{ marginTop: 12 }}
            type="warning"
            showIcon
            message="部门选项加载失败"
            description={`${deptError}；仍可查看映射，但模拟中的部门名称可能无法显示。`}
          />
        )}

        {!candidateLoading && !candidateError && candidates.length === 0 && (
          <Empty
            style={{ marginTop: 28 }}
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="当前实体未绑定任何流程，可直接完成实体试验"
          />
        )}

        {mappingLoading && (
          <div style={{ padding: '40px 0', textAlign: 'center', display: 'grid', gap: 10 }}>
            <Spin />
            <span>正在校验字段映射与受影响路径</span>
          </div>
        )}

        {mappingError && (
          <Alert
            style={{ marginTop: 12 }}
            type="error"
            showIcon
            message="映射诊断失败"
            description={mappingError}
          />
        )}

        {mapping && (
          <div style={{ display: 'grid', gap: 14, marginTop: 16 }}>
            <Alert
              type={
                mapping.missing_mappings.length === 0 && mapping.entity_allowed
                  ? 'success'
                  : 'warning'
              }
              showIcon
              message={
                mapping.missing_mappings.length === 0
                  ? '字段映射完整'
                  : `发现 ${mapping.missing_mappings.length} 项缺失映射`
              }
              description={
                <Space wrap>
                  <Tag color={FLOW_STATUS_META[mapping.flow_status].color}>
                    {FLOW_STATUS_META[mapping.flow_status].label}
                  </Tag>
                  <span>流程版本：{mapping.flow_version}</span>
                  <span>测试身份：{mapping.identity.name}</span>
                  <span>固定时间：{mapping.fixed_time}</span>
                  {!mapping.entity_allowed && <Tag color="error">实体模拟未允许</Tag>}
                </Space>
              }
            />

            <Card size="small" title={`已带入字段（${mapping.mapped_fields.length}）`}>
              <Table
                size="small"
                pagination={false}
                rowKey={(item) => `${item.entity_field}:${item.flow_field}`}
                dataSource={mapping.mapped_fields}
                locale={{ emptyText: '没有可带入的可见样例字段' }}
                columns={[
                  {
                    title: '实体字段',
                    key: 'entity',
                    render: (_, item) => (
                      <div>
                        <strong>{item.entity_title}</strong>
                        <div className="v-meta">{item.entity_field}</div>
                      </div>
                    ),
                  },
                  {
                    title: '流程字段',
                    key: 'flow',
                    render: (_, item) => (
                      <div>
                        <strong>{item.flow_title}</strong>
                        <div className="v-meta">{item.flow_field}</div>
                      </div>
                    ),
                  },
                ]}
              />
            </Card>

            {mapping.missing_mappings.length > 0 && (
              <Card
                size="small"
                title={`缺失映射（${mapping.missing_mappings.length}）`}
              >
                <Table<EntityFlowMissingMapping>
                  size="small"
                  pagination={false}
                  rowKey={(item) => `${item.flow_field}:${item.reason}`}
                  dataSource={mapping.missing_mappings}
                  columns={[
                    {
                      title: '流程字段',
                      key: 'flow',
                      render: (_, item) => (
                        <div>
                          <strong>{item.flow_title}</strong>
                          <div className="v-meta">{item.flow_field}</div>
                        </div>
                      ),
                    },
                    {
                      title: '原因',
                      dataIndex: 'reason',
                      width: 150,
                      render: (reason: EntityFlowMissingReason) => (
                        <Tag color="warning">{MISSING_REASON_TEXT[reason]}</Tag>
                      ),
                    },
                    { title: '说明', dataIndex: 'message' },
                  ]}
                />
              </Card>
            )}

            {mapping.unmapped_entity_fields.length > 0 && (
              <Card
                size="small"
                title={`未用于此流程的实体字段（${mapping.unmapped_entity_fields.length}）`}
              >
                <Table
                  size="small"
                  pagination={false}
                  rowKey="entity_field"
                  dataSource={mapping.unmapped_entity_fields}
                  columns={[
                    {
                      title: '实体字段',
                      key: 'field',
                      render: (_, item) => (
                        <div>
                          <strong>{item.entity_title}</strong>
                          <div className="v-meta">{item.entity_field}</div>
                        </div>
                      ),
                    },
                    { title: '说明', dataIndex: 'message' },
                  ]}
                />
              </Card>
            )}

            <Card
              size="small"
              title={`受影响路径（${mapping.affected_paths.length}）`}
            >
              <Descriptions size="small" column={1} bordered style={{ marginBottom: 12 }}>
                <Descriptions.Item label="当前焦点字段">
                  {fieldTitle}（{field}）
                </Descriptions.Item>
                <Descriptions.Item label="带入表单字段">
                  {Object.keys(mapping.form_data).join('、') || '无可见值'}
                </Descriptions.Item>
              </Descriptions>
              <Table<EntityFlowAffectedPath>
                size="small"
                pagination={false}
                rowKey={(item) =>
                  `${item.field}:${item.kind}:${item.node_id}:${item.permissions?.join(',') || ''}`
                }
                dataSource={mapping.affected_paths}
                locale={{ emptyText: '当前字段未影响条件分支或节点字段权限' }}
                columns={[
                  {
                    title: '字段',
                    dataIndex: 'field',
                    width: 130,
                  },
                  {
                    title: '影响类型',
                    dataIndex: 'kind',
                    width: 130,
                    render: (kind: EntityFlowAffectedPath['kind']) => (
                      <Tag color={kind === 'condition' ? 'processing' : 'purple'}>
                        {AFFECTED_KIND_TEXT[kind]}
                      </Tag>
                    ),
                  },
                  {
                    title: '节点',
                    key: 'node',
                    width: 160,
                    render: (_, item) => (
                      <div>
                        <strong>{item.node_name || item.node_id}</strong>
                        <div className="v-meta">{item.node_type}</div>
                      </div>
                    ),
                  },
                  {
                    title: '路径与分支',
                    key: 'path',
                    render: (_, item) => (
                      <div style={{ display: 'grid', gap: 4 }}>
                        <span>{item.path_node_ids.join(' → ') || '无法从开始节点定位'}</span>
                        {item.branch_targets && item.branch_targets.length > 0 && (
                          <span className="v-meta">
                            分支目标：{item.branch_targets.join(' / ')}
                          </span>
                        )}
                        {item.permissions && item.permissions.length > 0 && (
                          <span className="v-meta">
                            节点权限：{item.permissions.join(' / ')}
                          </span>
                        )}
                      </div>
                    ),
                  },
                ]}
              />
            </Card>

            {selectedCandidate && (
              <div className="v-meta">
                流程标识：{selectedCandidate.api_name} · 表单模式：
                {selectedCandidate.form_mode === 'reference' ? '引用实体' : '流程私有实体'}
              </div>
            )}
          </div>
        )}
      </Drawer>

      {flowDetail && mapping && (
        <FlowSimulationDrawer
          key={`${mapping.flow_id}:${simulationSeed}`}
          open={simulationOpen}
          flowId={mapping.flow_id}
          payload={flowPayload(flowDetail)}
          clientRevision={flowDetail.definition.version || 0}
          users={users}
          depts={depts}
          currentUserId={currentUserId}
          initialFormData={mapping.form_data}
          initialIdentityUID={mapping.identity.uid}
          initialFixedTime={mapping.fixed_time}
          onClose={() => setSimulationOpen(false)}
          onResultChange={() => undefined}
        />
      )}
    </>
  )
}
