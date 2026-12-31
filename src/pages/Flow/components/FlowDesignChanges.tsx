import { Alert, Collapse, Empty, Table, Tag } from 'antd'
import type { FlowDesignChange, FlowReleasePlan } from '../../../api/workflow'

function displayValue(value: unknown) {
  if (value == null) return '—'
  if (value === 'E') return <Tag color="orange">可编辑</Tag>
  if (value === 'H') return <Tag>隐藏</Tag>
  if (value === 'R') return <Tag color="blue">只读</Tag>
  return <span style={{ overflowWrap: 'anywhere' }}>{typeof value === 'string' ? value : JSON.stringify(value)}</span>
}

/** 按设计区域展示有稳定路径的版本差异。 */
export function FlowDesignChanges({ changes }: { changes: FlowDesignChange[] }) {
  const groups = [...new Set(changes.map((change) => change.group))]
  if (!groups.length) return <Empty description="两份设计一致" />
  return (
    <Collapse
      defaultActiveKey={groups}
      items={groups.map((group) => {
        const rows = changes.filter((item) => item.group === group)
        return {
          key: group,
          label: `${group}（${rows.length}）`,
          children: (
            <Table
              size="small" pagination={false} dataSource={rows}
              rowKey={(item) => item.kind + item.path}
              scroll={{ x: 560 }} tableLayout="fixed"
              columns={[
                { title: '变更', dataIndex: 'kind', width: 64 },
                { title: '位置', dataIndex: 'path', render: displayValue },
                { title: '之前', dataIndex: 'before', render: displayValue },
                { title: '之后', dataIndex: 'after', render: displayValue },
              ]}
            />
          ),
        }
      })}
    />
  )
}

/** 发布前核对实体影响、在途实例和阻断项。 */
export function FlowReleaseSummary({ plan }: { plan: FlowReleasePlan }) {
  const errors = [...plan.blockers, ...plan.validation.issues.filter((issue) => issue.severity === 'error').map((issue) => issue.message)]
  return (
    <>
      <Alert
        type={errors.length ? 'error' : 'info'}
        message={errors.length ? '请先解决阻断项' : `发布后仅新发起生效，${plan.running} 个在途实例继续使用原版本`}
        description={errors.join('；')}
      />
      <p>新增列：{plan.additions.join('、') || '无'}　移除绑定但保留列：{plan.retained.join('、') || '无'}</p>
      <p>引用同一实体的其他流程：{plan.consumers.join('、') || '无'}</p>
      {plan.permission_expansions.length > 0 && (
        <Alert type="warning" message="节点权限放宽，请确认" description={plan.permission_expansions.join('；')} />
      )}
      {!!plan.entity_plan?.ddl.length && <><Alert type="warning" message="私有表单需要结构准备" description="请将以下 SQL 加入迁移，执行后重新预演。" />
        <pre style={{ whiteSpace: 'pre-wrap', maxHeight: 240, overflow: 'auto' }}>{plan.entity_plan.ddl.join('\n\n')}</pre></>}
      <FlowDesignChanges changes={plan.changes} />
    </>
  )
}
