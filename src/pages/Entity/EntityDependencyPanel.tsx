import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Alert,
  App,
  Button,
  Card,
  Descriptions,
  Empty,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd'
import {
  fetchEntityDependencies,
  type DependencyEdgeDTO,
  type EntityDependencyGraphDTO,
  type EntityFieldDTO,
} from '../../api/entity'

export interface EntityDependencyPanelProps {
  entityId: number
  fields: EntityFieldDTO[]
  onLocate: (field: string) => void
}

const EDGE_KIND_LABEL: Record<string, string> = {
  formula_input: '实体公式引用',
  formula_output: '实体公式写入',
  rule_condition: '联动条件',
  rule_lookup: '联动关联取值',
  rule_action: '联动动作',
  relation_lookup: '查找关联',
  relation_source: '关联带出来源',
  relation_writeback: '关联带出目标',
  form_formula: '表单公式',
  form_rule: '表单联动',
  flow_branch: '流程分支',
  flow_reference: '流程引用',
  flow_update: '流程更新节点',
}

export default function EntityDependencyPanel({
  entityId,
  fields,
  onLocate,
}: EntityDependencyPanelProps) {
  const { message } = App.useApp()
  const [graph, setGraph] = useState<EntityDependencyGraphDTO | null>(null)
  const [loading, setLoading] = useState(false)
  const [focusField, setFocusField] = useState<string>('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setGraph(await fetchEntityDependencies(entityId))
    } catch (error) {
      message.error(error instanceof Error ? error.message : '加载字段依赖失败')
    } finally {
      setLoading(false)
    }
  }, [entityId, message])

  useEffect(() => {
    void load()
  }, [load])

  const nodeLabels = useMemo(() => {
    const labels = new Map<string, string>()
    graph?.nodes.forEach((node) => labels.set(node.id, node.label))
    return labels
  }, [graph])

  const visibleEdges = useMemo(() => {
    const edges = graph?.edges || []
    if (!focusField) return edges
    const nodeID = `field:${focusField}`
    return edges.filter((edge) => edge.from === nodeID || edge.to === nodeID)
  }, [focusField, graph])

  const edgeRows = useMemo(() => visibleEdges.map((edge, index) => ({
    ...edge,
    key: `${edge.from}-${edge.to}-${edge.kind}-${index}`,
  })), [visibleEdges])

  return (
    <Space direction="vertical" size={12} style={{ width: '100%' }}>
      <Alert
        type="info"
        showIcon
        message="字段依赖与赋值来源"
        description="依赖页汇总查找关联、实体公式、联动规则、表单公式、更新节点和流程分支。相同目标出现多个赋值者或完整环路时，发布检查会阻断。"
      />
      {graph && graph.cycles.length > 0 && (
        <Alert
          type="error"
          showIcon
          message="发现依赖环路"
          description={(
            <Space direction="vertical" size={4}>
              {graph.cycles.map((cycle, index) => (
                <Typography.Text key={index} code>
                  {cycle.join(' → ')}
                </Typography.Text>
              ))}
            </Space>
          )}
        />
      )}
      {graph && graph.conflicts.length > 0 && (
        <Alert
          type="error"
          showIcon
          message="同一字段存在多个赋值者"
          description={(
            <Space direction="vertical" size={4}>
              {graph.conflicts.map((conflict) => (
                <span key={conflict.field}>
                  {conflict.label}（{conflict.field}）：{conflict.writers.join('、')}
                </span>
              ))}
            </Space>
          )}
        />
      )}
      <Card size="small" loading={loading}>
        <Descriptions size="small" column={4}>
          <Descriptions.Item label="节点">{graph?.nodes.length ?? 0}</Descriptions.Item>
          <Descriptions.Item label="依赖边">{graph?.edges.length ?? 0}</Descriptions.Item>
          <Descriptions.Item label="环路">{graph?.cycles.length ?? 0}</Descriptions.Item>
          <Descriptions.Item label="赋值冲突">{graph?.conflicts.length ?? 0}</Descriptions.Item>
        </Descriptions>
      </Card>
      <Card
        size="small"
        title={(
          <Space>
            <span>上游 / 下游</span>
            <Select
              size="small"
              allowClear
              style={{ width: 220 }}
              placeholder="按字段筛选"
              value={focusField || undefined}
              onChange={(value) => setFocusField(value || '')}
              options={fields
                .filter((field) => field.status === 1)
                .map((field) => ({
                  value: field.field,
                  label: `${field.label}（${field.field}）`,
                }))}
            />
          </Space>
        )}
        extra={<Button size="small" onClick={() => void load()}>刷新</Button>}
      >
        <Table<DependencyEdgeDTO & { key: string }>
          rowKey="key"
          size="small"
          pagination={{ pageSize: 12, hideOnSinglePage: true }}
          dataSource={edgeRows}
          locale={{ emptyText: <Empty description="暂无依赖关系" /> }}
          columns={[
            {
              title: '上游 / 来源',
              dataIndex: 'from',
              render: (_, edge) => nodeLabels.get(edge.from) || edge.from,
            },
            {
              title: '关系',
              dataIndex: 'kind',
              width: 150,
              render: (_, edge) => (
                <Tag color="blue">{EDGE_KIND_LABEL[edge.kind] || edge.kind}</Tag>
              ),
            },
            {
              title: '下游 / 目标',
              dataIndex: 'to',
              render: (_, edge) => (
                <Space>
                  <span>{nodeLabels.get(edge.to) || edge.to}</span>
                  {edge.to.startsWith('field:') && (
                    <Button
                      size="small"
                      type="link"
                      style={{ padding: 0 }}
                      onClick={() => onLocate(edge.to.slice('field:'.length))}
                    >
                      查看字段
                    </Button>
                  )}
                </Space>
              ),
            },
          ]}
        />
      </Card>
    </Space>
  )
}
