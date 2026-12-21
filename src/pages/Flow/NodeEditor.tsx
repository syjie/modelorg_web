import { Input, InputNumber, Select, Switch, Tag } from 'antd'

import type { EntityFieldDTO } from '../../api/entity'
import type { DeptOption, UserOption } from '../../api/system'
import type { FlowApproverType, FlowConditionOp, FlowNodeSettings } from '../../api/workflow'
import Icon from '../../components/icons'
import { FLOW_APPROVER_TYPE_LABEL, FLOW_NODE_TYPE_META } from '../../utils/flowStatus'
import type { EditorNode } from './nodeUtils'
import {
  APPROVER_TYPES,
  CONDITION_OP_OPTIONS,
  NODE_TYPE_META,
  formatConditionValue,
} from './nodeUtils'

export interface NodeEditorProps {
  node: EditorNode | null
  nodes: EditorNode[]
  fields: EntityFieldDTO[]
  users: UserOption[]
  depts: DeptOption[]
  disabled: boolean
  onChange: (node: EditorNode) => void
}

// NodeEditor 节点属性面板：配置审批人、超时/驳回策略与条件分支表达式。
export default function NodeEditor({
  node,
  nodes,
  fields,
  users,
  depts,
  disabled,
  onChange,
}: NodeEditorProps) {
  if (!node) {
    return (
      <div className="state-demo">
        <Icon name="account_tree" size={30} />
        <p>请选择流程节点</p>
        <span className="v-meta">在左侧节点链中点击节点进行配置</span>
      </div>
    )
  }

  const meta = NODE_TYPE_META[node.type]
  const approverIds = node.approver_ids_json || []
  const otherNodes = nodes.filter((item) => item.clientId !== node.clientId)
  const nodeOptions = otherNodes.map((item) => ({
    value: item.node_key,
    label: `${item.name}（${item.node_key}）`,
  }))

  const updateSettings = (patch: Partial<FlowNodeSettings>) => {
    onChange({
      ...node,
      settings_json: { ...(node.settings_json || {}), ...patch },
    })
  }

  const updateCondition = (patch: { field?: string; op?: FlowConditionOp; value?: unknown }) => {
    onChange({
      ...node,
      condition_json: {
        field: node.condition_json?.field || '',
        op: node.condition_json?.op || 'eq',
        value: node.condition_json?.value ?? '',
        ...patch,
      },
    })
  }

  const showApprover = node.type === 'approval' || node.type === 'cc'

  return (
    <div className="flow-node-editor">
      <div className="flow-editor-section">
        <div className="flow-editor-title">
          <span className="flow-node-icon">
            <Icon name={meta.icon} size={15} />
          </span>
          <span>节点配置</span>
          <Tag className={`v-tag ${FLOW_NODE_TYPE_META[node.type].tagClass}`}>
            {FLOW_NODE_TYPE_META[node.type].text}
          </Tag>
        </div>
        <div className="form-grid">
          <div className="flow-field-block">
            <label className="flow-field-label">
              <span className="flow-required">*</span> 节点名称
            </label>
            <Input
              value={node.name}
              disabled={disabled}
              maxLength={64}
              onChange={(event) => onChange({ ...node, name: event.target.value })}
            />
          </div>
          <div className="flow-field-block">
            <label className="flow-field-label">
              <span className="flow-required">*</span> 节点标识（流程内唯一）
            </label>
            <Input
              value={node.node_key}
              disabled={disabled}
              onChange={(event) => onChange({ ...node, node_key: event.target.value })}
            />
          </div>
        </div>
        <div className="flow-editor-hint">{meta.hint}</div>
      </div>

      {showApprover && (
        <div className="flow-editor-section">
          <div className="flow-editor-title">{node.type === 'cc' ? '抄送人配置' : '审批人配置'}</div>
          <div className="flow-field-block">
            <label className="flow-field-label">{node.type === 'cc' ? '抄送人类型' : '审批人类型'}</label>
            <Select
              value={node.approver_type || 'user'}
              disabled={disabled}
              style={{ width: '100%' }}
              options={APPROVER_TYPES.map((value) => ({
                value,
                label: FLOW_APPROVER_TYPE_LABEL[value],
              }))}
              onChange={(value: FlowApproverType) =>
                onChange({
                  ...node,
                  approver_type: value,
                  approver_ids_json: [],
                })
              }
            />
          </div>

          {(node.approver_type === 'user' || !node.approver_type) && (
            <div className="flow-field-block">
              <label className="flow-field-label">选择用户</label>
              <Select
                mode="multiple"
                showSearch
                optionFilterProp="label"
                disabled={disabled}
                value={approverIds}
                style={{ width: '100%' }}
                placeholder="选择用户（可多选）"
                options={users.map((user) => ({
                  value: user.id,
                  label: `${user.nickname || user.username}（${user.username}）`,
                }))}
                onChange={(values: number[]) => onChange({ ...node, approver_ids_json: values })}
              />
              {users.length === 0 && (
                <div className="flow-editor-hint">暂未加载到用户列表，请确认账号接口可用后重试。</div>
              )}
            </div>
          )}

          {node.approver_type === 'role' && (
            <div className="flow-field-block">
              <label className="flow-field-label">角色 ID</label>
              <Select
                mode="tags"
                tokenSeparators={[',', '，']}
                disabled={disabled}
                value={approverIds.map(String)}
                style={{ width: '100%' }}
                placeholder="输入角色 ID 后回车，可填多个"
                options={[]}
                onChange={(values: string[]) =>
                  onChange({
                    ...node,
                    approver_ids_json: values
                      .map((value) => Number(value.trim()))
                      .filter((value) => Number.isInteger(value) && value > 0),
                  })
                }
              />
              <div className="flow-editor-hint">当前系统尚未提供角色选择接口，可输入角色 ID（多个以逗号分隔）。</div>
            </div>
          )}

          {node.approver_type === 'dept_leader' && (
            <div className="flow-field-block">
              <label className="flow-field-label">指定部门</label>
              <Select
                allowClear
                showSearch
                optionFilterProp="label"
                disabled={disabled}
                value={approverIds[0]}
                style={{ width: '100%' }}
                placeholder="选择部门，由部门负责人审批"
                options={depts.map((dept) => ({ value: dept.id, label: dept.name }))}
                onChange={(value?: number) =>
                  onChange({ ...node, approver_ids_json: value ? [value] : [] })
                }
              />
            </div>
          )}

          {node.approver_type === 'initiator_dept_leader' && (
            <div className="flow-editor-hint">由发起人所属部门的负责人处理，无需指定人员。</div>
          )}

          {node.type === 'approval' && (
            <>
              <div className="form-grid" style={{ marginTop: 14 }}>
                <div className="flow-field-block">
                  <label className="flow-field-label">超时时间（小时）</label>
                  <InputNumber
                    min={0}
                    disabled={disabled}
                    style={{ width: '100%' }}
                    value={node.settings_json?.timeout_hours}
                    placeholder="不限制"
                    onChange={(value) =>
                      updateSettings({
                        timeout_hours: value == null ? undefined : Number(value),
                      })
                    }
                  />
                </div>
                <div className="flow-switch-block">
                  <span>允许驳回</span>
                  <Switch
                    disabled={disabled}
                    checked={node.settings_json?.allow_reject !== false}
                    onChange={(checked) => updateSettings({ allow_reject: checked })}
                  />
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {node.type === 'condition' && (
        <div className="flow-editor-section">
          <div className="flow-editor-title">条件配置</div>
          <div className="form-grid">
            <div className="flow-field-block">
              <label className="flow-field-label">
                <span className="flow-required">*</span> 判断字段
              </label>
              <Select
                showSearch
                optionFilterProp="label"
                disabled={disabled}
                value={node.condition_json?.field || undefined}
                style={{ width: '100%' }}
                placeholder="选择表单字段"
                options={fields.map((field) => ({
                  value: field.field,
                  label: `${field.label}（${field.field}）`,
                }))}
                onChange={(value: string) => updateCondition({ field: value })}
              />
            </div>
            <div className="flow-field-block">
              <label className="flow-field-label">比较方式</label>
              <Select
                disabled={disabled}
                value={node.condition_json?.op || 'eq'}
                style={{ width: '100%' }}
                options={CONDITION_OP_OPTIONS}
                onChange={(value: FlowConditionOp) => updateCondition({ op: value })}
              />
            </div>
          </div>
          <div className="flow-field-block" style={{ marginTop: 12 }}>
            <label className="flow-field-label">比较值</label>
            <Input
              disabled={disabled}
              value={formatConditionValue(node.condition_json?.value)}
              placeholder={node.condition_json?.op === 'in' ? '多个值用逗号分隔，如：1,2,3' : '输入比较值'}
              onChange={(event) => updateCondition({ value: event.target.value })}
            />
          </div>
          <div className="form-grid" style={{ marginTop: 12 }}>
            <div className="flow-field-block">
              <label className="flow-field-label">条件成立下一节点</label>
              <Select
                allowClear
                disabled={disabled}
                value={node.settings_json?.next_node_key || undefined}
                style={{ width: '100%' }}
                placeholder="默认按排序流转"
                options={nodeOptions}
                onChange={(value?: string) => updateSettings({ next_node_key: value || '' })}
              />
            </div>
            <div className="flow-field-block">
              <label className="flow-field-label">条件不成立下一节点</label>
              <Select
                allowClear
                disabled={disabled}
                value={node.settings_json?.else_node_key || undefined}
                style={{ width: '100%' }}
                placeholder="默认按排序流转"
                options={nodeOptions}
                onChange={(value?: string) => updateSettings({ else_node_key: value || '' })}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
