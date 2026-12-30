import { Button, Dropdown, Popconfirm, Tag } from 'antd'

import type { EntityFieldDTO } from '../../api/entity'
import type { DeptOption, UserOption } from '../../api/system'
import type { FlowNodeType } from '../../api/workflow'
import Icon from '../../components/icons'
import { FLOW_NODE_TYPE_META } from '../../utils/flowStatus'
import type { EditorNode } from './nodeUtils'
import { NODE_TYPE_META, approverSummary, conditionSummary } from './nodeUtils'

export interface NodeListProps {
  nodes: EditorNode[]
  fields: EntityFieldDTO[]
  users: UserOption[]
  depts: DeptOption[]
  selectedClientId: string | null
  disabled: boolean
  onSelect: (clientId: string) => void
  onAdd: (type: FlowNodeType) => void
  onMove: (clientId: string, direction: -1 | 1) => void
  onDelete: (clientId: string) => void
}

// NodeList 流程节点链：展示节点摘要，支持新增、上移/下移与删除。
export default function NodeList({
  nodes,
  fields,
  users,
  depts,
  selectedClientId,
  disabled,
  onSelect,
  onAdd,
  onMove,
  onDelete,
}: NodeListProps) {
  const hasStart = nodes.some((node) => node.type === 'start')
  const hasEnd = nodes.some((node) => node.type === 'end')
  const addItems: Array<{ key: FlowNodeType; label: string; disabled?: boolean }> = [
    { key: 'approval', label: '审批节点' },
    { key: 'cc', label: '抄送节点' },
    { key: 'update_data', label: '数据更新节点' },
    { key: 'delay', label: '延时节点' },
    { key: 'subflow', label: '子流程节点' },
    { key: 'external_request', label: '外部请求节点' },
    { key: 'condition', label: '条件分支' },
    { key: 'start', label: '开始节点', disabled: hasStart },
    { key: 'end', label: '结束节点', disabled: hasEnd },
  ]

  return (
    <section className="flow-node-panel">
      <div className="flow-panel-head">
        <span>流程节点（{nodes.length}）</span>
        <Dropdown
          disabled={disabled}
          trigger={['click']}
          menu={{
            items: addItems,
            onClick: ({ key }) => onAdd(key as FlowNodeType),
          }}
        >
          <Button size="small" type="primary" disabled={disabled} icon={<Icon name="add" size={13} />}>
            添加节点
          </Button>
        </Dropdown>
      </div>
      {disabled && (
        <div className="flow-readonly-tip">
          <Icon name="lock" size={13} />
          已发布/已下架流程节点只读，下架为草稿后可修改
        </div>
      )}
      {nodes.length === 0 ? (
        <div className="state-demo">
          <Icon name="account_tree" size={30} />
          <p>暂无流程节点</p>
          <span className="v-meta">点击「添加节点」开始设计流程</span>
        </div>
      ) : (
        <div className="flow-node-list">
          {nodes.map((node, index) => {
            const meta = NODE_TYPE_META[node.type]
            const active = node.clientId === selectedClientId
            let summary = meta.hint
            if (node.type === 'approval' || node.type === 'cc') {
              summary = approverSummary(node, users, depts)
            } else if (node.type === 'condition') {
              summary = conditionSummary(node, fields)
            }
            return (
              <div
                key={node.clientId}
                className={`flow-node-card${active ? ' is-active' : ''}`}
                onClick={() => onSelect(node.clientId)}
              >
                <span className="flow-node-order">{index + 1}</span>
                <div className="flow-node-body">
                  <div className="flow-node-title">
                    <span className="flow-node-icon">
                      <Icon name={meta.icon} size={15} />
                    </span>
                    <span className="flow-node-name">{node.name || '未命名节点'}</span>
                    <Tag className={`v-tag ${FLOW_NODE_TYPE_META[node.type].tagClass}`}>
                      {FLOW_NODE_TYPE_META[node.type].text}
                    </Tag>
                  </div>
                  <div className="flow-node-key">{node.node_key}</div>
                  <div className="flow-node-summary">{summary}</div>
                </div>
                {!disabled && (
                  <div className="flow-node-actions" onClick={(event) => event.stopPropagation()}>
                    <Button
                      size="small"
                      type="text"
                      title="上移"
                      aria-label={`上移 ${node.name}`}
                      icon={<Icon name="arrow_drop_up" size={16} />}
                      disabled={index === 0}
                      onClick={() => onMove(node.clientId, -1)}
                    />
                    <Button
                      size="small"
                      type="text"
                      title="下移"
                      aria-label={`下移 ${node.name}`}
                      icon={<Icon name="arrow_drop_down" size={16} />}
                      disabled={index === nodes.length - 1}
                      onClick={() => onMove(node.clientId, 1)}
                    />
                    <Popconfirm
                      title={`确定删除节点「${node.name}」？`}
                      onConfirm={() => onDelete(node.clientId)}
                    >
                      <Button
                        size="small"
                        type="text"
                        danger
                        title="删除"
                        aria-label={`删除 ${node.name}`}
                        icon={<Icon name="delete" size={14} />}
                      />
                    </Popconfirm>
                  </div>
                )}
                {index < nodes.length - 1 && <span className="flow-node-connector" />}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
