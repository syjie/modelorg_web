import { useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Button, Checkbox, Input, InputNumber, Popconfirm, Radio, Select, Switch, Tabs, Tag } from 'antd'

import type { EntityFieldDTO, EntityListItem } from '../../../api/entity'
import { fetchEntityDetail } from '../../../api/entity'
import type { DeptOption, RoleDTO, UserOption } from '../../../api/system'
import Icon from '../../../components/icons'
import type {
  FillAssignee,
  FillAssigneeType,
  FlowConditionGroup,
  FlowConditionItem,
  FlowConditionOperator,
  FlowDeptRef,
  FlowFieldPermissionValue,
  FlowLineShape,
  FlowNodeProperty,
  FlowUpdateConfig,
  FlowUpdateMapping,
  ProcessFormJson,
} from '../../../types/process'
import { decimalText } from '../../../utils/decimal'
import { getFormFieldDescriptors } from '../../../utils/process/formJson'
import type {
  FlowGraphNode,
  FlowNodeKey,
  FlowReferenceFocus,
} from '../../../utils/process/flowDesign'
import {
  CONDITION_OPERATOR_OPTIONS,
  FLOW_LINE_SHAPE_OPTIONS,
  FLOW_NODE_TYPE_META,
  HANDLER_TYPE_OPTIONS,
  createConditionGroup,
  createConditionItem,
  getAvailableNextTargets,
  getConditionFieldOptions,
  getOperatorsForFieldType,
  nodeSupportsFieldPermissions,
  normalizeFlowLineShape,
  reconcileFieldPermissions,
  setConditionBranchTarget,
  setConditionBranchLineShape,
  setConditionDefaultTarget,
  setConditionDefaultLineShape,
  setNodeLineShape,
  setNodeNextTarget,
  updateFlowNode,
} from '../../../utils/process/flowDesign'
import AssigneeSelect from './AssigneeSelect'
import {
  DelayNodeFields,
  ExternalRequestNodeFields,
  SubflowNodeFields,
} from './FlowAdvancedNodeFields'

interface FlowNodeInspectorProps {
  computedFields?: ReadonlySet<string>
  node: FlowGraphNode | null
  nodes: FlowGraphNode[]
  formJson: ProcessFormJson
  currentFlowId?: number
  users: UserOption[]
  depts: DeptOption[]
  roles: RoleDTO[]
  entities?: EntityListItem[]
  disabled?: boolean
  referenceFocus?: FlowReferenceFocus
  onNodesChange: (nodes: FlowGraphNode[]) => void
  onDeleteNode: (nodeId: string) => void
  onAddNodeAfter: (type: FlowNodeKey) => void
}

type ConditionFieldOption = ReturnType<typeof getConditionFieldOptions>[number]

const HANDLER_DEPT_SOURCE_OPTIONS = [
  { value: 1, label: '发起人所在部门负责人' },
  { value: 2, label: '指定部门的负责人' },
  { value: 3, label: '表单部门字段对应负责人' },
  { value: 4, label: '上一节点处理人所在部门负责人' },
]

const ASSIGNEE_KIND_OPTIONS: Array<{ value: 1 | 2 | 4; label: string }> = [
  { value: 1, label: '成员' },
  { value: 2, label: '角色' },
  { value: 4, label: '部门' },
]

const getAssigneeKind = (list: FillAssignee[] | undefined): 1 | 2 | 4 => {
  const first = (list || []).find((item) => [1, 2, 4].includes(item.type))
  return first?.type && [1, 2, 4].includes(first.type) ? (first.type as 1 | 2 | 4) : 1
}

const normalizeConditionValueForOperator = (
  value: unknown,
  op: FlowConditionOperator,
  fieldType: string,
): unknown => {
  if (op === 'empty' || op === 'not_empty') return undefined
  if (op === 'in' || (fieldType === 'checkbox' && value !== undefined)) {
    if (Array.isArray(value)) return value
    if (value === undefined || value === null || value === '') return []
    return [value]
  }
  if (Array.isArray(value)) return value[0] ?? ''
  if (fieldType === 'switch' && (value === undefined || value === null || value === '')) return true
  return value ?? ''
}

const matchOptionValue = (raw: unknown, options: Array<{ value: string | number }>): unknown => {
  if (raw === undefined || raw === null || raw === '') return raw
  const matched = options.find(
    (option) => String(option.value) === String(raw),
  )
  return matched ? matched.value : raw
}

/** 节点属性面板：审批人、条件分支、流转目标与 E/R/H 字段权限 */
export default function FlowNodeInspector({
  computedFields,
  node,
  nodes,
  formJson,
  currentFlowId,
  users,
  depts,
  roles,
  entities = [],
  disabled = false,
  referenceFocus,
  onNodesChange,
  onDeleteNode,
  onAddNodeAfter,
}: FlowNodeInspectorProps) {
  const conditionFieldOptions = useMemo(() => getConditionFieldOptions(formJson), [formJson])
  const fieldDescriptors = useMemo(() => getFormFieldDescriptors(formJson), [formJson])
  const [activeTab, setActiveTab] = useState<'basic' | 'permissions'>('basic')
  const selectedNodeId = node?.nodeId
  const shellRef = useRef<HTMLElement>(null)

  useEffect(() => {
    setActiveTab('basic')
  }, [selectedNodeId])

  useEffect(() => {
    if (!node || !referenceFocus || referenceFocus.nodeId !== node.nodeId) return
    const section = referenceFocus.property || 'basic'
    setActiveTab(section === 'permissions' ? 'permissions' : 'basic')
    const frame = window.requestAnimationFrame(() => {
      const root = shellRef.current
      if (!root) return
      const target =
        root.querySelector<HTMLElement>(
          `[data-flow-reference-section="${section}"]`,
        ) ||
        root.querySelector<HTMLElement>('[data-flow-reference-section="basic"]') ||
        root
      if (!target) return
      target.classList.add('is-reference-focus')
      target.tabIndex = -1
      target.scrollIntoView?.({ block: 'center' })
      const focusTarget = target.querySelector<HTMLElement>(
        'input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )
      if (focusTarget) focusTarget.focus()
      else target.focus()
      window.setTimeout(() => target.classList.remove('is-reference-focus'), 1600)
    })
    return () => window.cancelAnimationFrame(frame)
  }, [node?.nodeId, referenceFocus])

  if (!node) {
    return (
      <aside className="fi-shell">
        <div className="fi-empty">
          <Icon name="account_tree" size={30} />
          <p>请选择流程节点</p>
          <span>点击画布中的节点后，可在这里配置审批人、条件分支与字段权限。</span>
        </div>
      </aside>
    )
  }

  const meta = FLOW_NODE_TYPE_META[node.type]
  const patchNode = (updater: (current: FlowGraphNode) => FlowGraphNode) => {
    onNodesChange(updateFlowNode(nodes, node.nodeId, updater))
  }
  const patchProperty = (patch: Partial<FlowNodeProperty>) => {
    patchNode((current) => ({
      ...current,
      nodeProperty: { ...current.nodeProperty, ...patch },
    }))
  }
  const canDelete = node.type !== 'start' && node.type !== 'end'
  const targetOptions = getAvailableNextTargets(nodes, node.nodeId).map((item) => ({
    value: item.nodeId,
    label: `${item.nodeName}（${FLOW_NODE_TYPE_META[item.type].label}）`,
  }))
  const forkOptions = nodes
    .filter((item) => item.type === 'parallel_fork' && item.nodeId !== node.nodeId)
    .map((item) => ({ value: item.nodeId, label: item.nodeName }))
  const supportsFieldPermissions = nodeSupportsFieldPermissions(node.type)

  const basicContent = (
    <>
      <section className="fi-section">
        {!supportsFieldPermissions && <div className="fi-section-title">基础信息</div>}
        <div className="fi-form-item">
          <label className="fi-label">节点名称</label>
          <Input
            aria-label="节点名称"
            disabled={disabled}
            value={node.nodeName}
            maxLength={60}
            onChange={(event) =>
              patchNode((current) => ({
                ...current,
                nodeName: event.target.value,
                nodeDisplayName: event.target.value,
              }))
            }
          />
        </div>
        <div className="fi-form-item">
          <label className="fi-label">节点标识</label>
          <Input value={node.nodeId} disabled />
        </div>
        {node.type !== 'condition' && node.type !== 'end' && node.type !== 'parallel_fork' && (
          <div className="fi-form-item">
            <label className="fi-label">节点关联（下一节点）</label>
            <Select
              aria-label="节点关联下一节点"
              style={{ width: '100%' }}
              disabled={disabled}
              showSearch
              optionFilterProp="label"
              value={node.nodeTo[0] || undefined}
              placeholder="搜索并选择任意目标节点"
              options={targetOptions}
              onChange={(value) =>
                onNodesChange(setNodeNextTarget(nodes, node.nodeId, value || ''))
              }
            />
            <div className="fi-hint">
              可自由选择任意其他节点（开始节点除外），无需按节点列表顺序；发布时会校验环路与可达性。
            </div>
            <div className="fi-line-shape-row">
              <span>连线形状</span>
              <FlowLineShapeSelector
                ariaLabel="节点关联连线形状"
                disabled={disabled}
                value={normalizeFlowLineShape(node.nodeProperty.transitionLineShape)}
                onChange={(lineShape) =>
                  onNodesChange(setNodeLineShape(nodes, node.nodeId, lineShape))
                }
              />
            </div>
          </div>
        )}
        {node.type === 'condition' && (
          <div className="fi-form-item">
            <label className="fi-label">默认（其他情况）流转到</label>
            <Select
              aria-label="默认流转节点"
              style={{ width: '100%' }}
              disabled={disabled}
              showSearch
              optionFilterProp="label"
              value={node.nodeProperty.defaultTransitionNodeId || undefined}
              placeholder="搜索并选择默认分支目标"
              options={targetOptions}
              onChange={(value) =>
                onNodesChange(setConditionDefaultTarget(nodes, node.nodeId, value || ''))
              }
            />
            <div className="fi-hint">默认分支可自由选择任意其他节点（开始节点除外）。</div>
            <div className="fi-line-shape-row">
              <span>连线形状</span>
              <FlowLineShapeSelector
                ariaLabel="默认分支连线形状"
                disabled={disabled}
                value={normalizeFlowLineShape(
                  node.nodeProperty.defaultTransitionLineShape,
                )}
                onChange={(lineShape) =>
                  onNodesChange(
                    setConditionDefaultLineShape(nodes, node.nodeId, lineShape),
                  )
                }
              />
            </div>
          </div>
        )}
      </section>

      {node.type === 'parallel_fork' && (
        <section className="fi-section">
          <div className="fi-section-title">并行分支</div>
          <div className="fi-form-item">
            <label className="fi-label">分支入口（至少两个）</label>
            <Select
              aria-label="并行分支入口"
              mode="multiple"
              style={{ width: '100%' }}
              disabled={disabled}
              showSearch
              optionFilterProp="label"
              value={node.nodeTo}
              placeholder="选择各分支的首个节点"
              options={targetOptions}
              onChange={(value) =>
                patchNode((current) => ({
                  ...current,
                  nodeTo: [...new Set(value.map(String).filter(Boolean))],
                }))
              }
            />
            <div className="fi-hint">
              当前版本仅支持全部分支完成后汇合；各分支必须进入同一个汇合节点，且禁止提前结束、交叉或嵌套。
            </div>
          </div>
          <div className="fi-form-item">
            <label className="fi-label">约定汇合节点（可选）</label>
            <Select
              aria-label="约定汇合节点"
              allowClear
              style={{ width: '100%' }}
              disabled={disabled}
              value={node.nodeProperty.joinNodeId || undefined}
              placeholder="可留空，由连线自动配对"
              options={nodes
                .filter((item) => item.type === 'parallel_join')
                .map((item) => ({ value: item.nodeId, label: item.nodeName }))}
              onChange={(value) =>
                patchProperty({ joinNodeId: value || '' })
              }
            />
          </div>
          <Alert
            type="info"
            showIcon
            message={`全部完成才继续 · ${node.nodeTo.length} 个分支`}
            description="并行区内多个分支可编辑的同一字段会在发布检查时阻断。"
          />
        </section>
      )}

      {node.type === 'parallel_join' && (
        <section className="fi-section">
          <div className="fi-section-title">汇合规则</div>
          <div className="fi-form-item">
            <label className="fi-label">成对分叉节点（可选）</label>
            <Select
              aria-label="成对分叉节点"
              allowClear
              style={{ width: '100%' }}
              disabled={disabled}
              value={node.nodeProperty.forkNodeId || undefined}
              placeholder="可留空，由连线自动配对"
              options={forkOptions}
              onChange={(value) => patchProperty({ forkNodeId: value || '' })}
            />
          </div>
          <Alert
            type="info"
            showIcon
            message="全部分支完成后统一继续"
            description="汇合后重新计算公式与条件；当前版本不提供任一完成或指定数量汇合。"
          />
        </section>
      )}

      {node.type === 'start' && (
        <StartNodeFields node={node} disabled={disabled} patchProperty={patchProperty} />
      )}

      {node.type === 'approval' && (
        <ApprovalNodeFields
          mode="approval"
          node={node}
          nodes={nodes}
          formJson={formJson}
          users={users}
          depts={depts}
          roles={roles}
          disabled={disabled}
          patchProperty={patchProperty}
        />
      )}

      {node.type === 'handle' && (
        <ApprovalNodeFields
          mode="handle"
          node={node}
          nodes={nodes}
          formJson={formJson}
          users={users}
          depts={depts}
          roles={roles}
          disabled={disabled}
          patchProperty={patchProperty}
        />
      )}

      {node.type === 'update_data' && (
        <UpdateNodeFields
          node={node}
          formJson={formJson}
          entities={entities}
          disabled={disabled}
          patchProperty={patchProperty}
        />
      )}

      {node.type === 'cc' && (
        <CcNodeFields
          node={node}
          users={users}
          depts={depts}
          roles={roles}
          disabled={disabled}
          patchProperty={patchProperty}
        />
      )}

      {node.type === 'delay' && (
        <DelayNodeFields
          node={node}
          nodes={nodes}
          formJson={formJson}
          disabled={disabled}
          patchProperty={patchProperty}
        />
      )}

      {node.type === 'subflow' && (
        <div data-flow-reference-section="mapping">
          <SubflowNodeFields
            node={node}
            nodes={nodes}
            formJson={formJson}
            currentFlowId={currentFlowId}
            disabled={disabled}
            patchProperty={patchProperty}
          />
        </div>
      )}

      {node.type === 'external_request' && (
        <div data-flow-reference-section="mapping">
          <ExternalRequestNodeFields
            node={node}
            nodes={nodes}
            formJson={formJson}
            currentFlowId={currentFlowId}
            disabled={disabled}
            patchProperty={patchProperty}
          />
        </div>
      )}

      {node.type === 'condition' && (
        <ConditionNodeFields
          node={node}
          nodes={nodes}
          fieldOptions={conditionFieldOptions}
          users={users}
          depts={depts}
          disabled={disabled}
          onNodesChange={onNodesChange}
        />
      )}

      {node.type === 'end' && (
        <section className="fi-section">
          <Alert
            type="success"
            showIcon
            message="流程结束节点"
            description="所有审批完成后流程到达该节点并归档，无需额外配置。"
          />
        </section>
      )}

      {!disabled && node.type !== 'parallel_fork' && (
        <section className="fi-section">
          <div className="fi-section-title">在当前节点后添加</div>
          <div className="fi-add-row">
            <Button
              size="small"
              icon={<Icon name="task_alt" size={14} />}
              onClick={() => onAddNodeAfter('approval')}
            >
              审批人
            </Button>
            <Button
              size="small"
              icon={<Icon name="assignment" size={14} />}
              onClick={() => onAddNodeAfter('handle')}
            >
              办理
            </Button>
            <Button
              size="small"
              icon={<Icon name="edit" size={14} />}
              onClick={() => onAddNodeAfter('update_data')}
            >
              数据更新
            </Button>
            <Button
              size="small"
              icon={<Icon name="account_tree" size={14} />}
              onClick={() => onAddNodeAfter('condition')}
            >
              条件分支
            </Button>
            <Button
              size="small"
              icon={<Icon name="account_tree" size={14} />}
              onClick={() => onAddNodeAfter('parallel_fork')}
            >
              并行分叉
            </Button>
            <Button
              size="small"
              icon={<Icon name="link" size={14} />}
              onClick={() => onAddNodeAfter('parallel_join')}
            >
              并行汇合
            </Button>
            <Button
              size="small"
              icon={<Icon name="history" size={14} />}
              onClick={() => onAddNodeAfter('delay')}
            >
              延时
            </Button>
            <Button
              size="small"
              icon={<Icon name="account_tree" size={14} />}
              onClick={() => onAddNodeAfter('subflow')}
            >
              子流程
            </Button>
            <Button
              size="small"
              icon={<Icon name="link" size={14} />}
              onClick={() => onAddNodeAfter('external_request')}
            >
              外部请求
            </Button>
          </div>
        </section>
      )}
    </>
  )

  return (
    <aside className="fi-shell" ref={shellRef}>
      <div className="fi-head">
        <div className="fi-head-title">
          <span
            className="fi-head-icon"
            style={{ color: meta.color, background: meta.background }}
          >
            <Icon name={meta.icon} size={17} />
          </span>
          <div>
            <div className="fi-node-name">{node.nodeName}</div>
            <div className="fi-node-meta">
              <Tag className="v-tag">{meta.label}</Tag>
              <span className="mono-text">{node.nodeId}</span>
            </div>
          </div>
        </div>
        {!disabled && canDelete && (
          <div className="fi-head-actions">
            <Popconfirm
              title="删除该节点？"
                        description="与该节点相连的连线会一并删除，需重新选择流转节点"
              okText="删除"
              cancelText="取消"
              onConfirm={() => onDeleteNode(node.nodeId)}
            >
              <Button
                size="small"
                type="text"
                danger
                icon={<Icon name="delete" size={14} />}
                aria-label="删除节点"
              />
            </Popconfirm>
          </div>
        )}
      </div>

      <div className="fi-body">
        {disabled && (
          <Alert
            type="info"
            showIcon
            message="流程已发布，节点配置只读"
            description="下架流程后可继续修改节点与连线。"
          />
        )}

        {supportsFieldPermissions ? (
          <Tabs
            className="fi-tabs"
            activeKey={activeTab}
            onChange={(key) =>
              setActiveTab(key === 'permissions' ? 'permissions' : 'basic')
            }
            items={[
              {
                key: 'basic',
                label: '基础信息',
                children: <div className="fi-tab-pane">{basicContent}</div>,
              },
              {
                key: 'permissions',
                label: '字段权限',
                children: (
                  <div className="fi-tab-pane">
                    <FieldPermissionEditor
                      computedFields={computedFields}
                      node={node}
                      descriptors={fieldDescriptors}
                      disabled={disabled}
                      patchProperty={patchProperty}
                    />
                  </div>
                ),
              },
            ]}
          />
        ) : (
          basicContent
        )}
      </div>
    </aside>
  )
}

function FlowLineShapeSelector({
  value,
  disabled,
  ariaLabel,
  onChange,
}: {
  value: FlowLineShape
  disabled: boolean
  ariaLabel: string
  onChange: (value: FlowLineShape) => void
}) {
  return (
    <Radio.Group
      aria-label={ariaLabel}
      size="small"
      disabled={disabled}
      value={value}
      onChange={(event) => onChange(event.target.value as FlowLineShape)}
    >
      {FLOW_LINE_SHAPE_OPTIONS.map((option) => (
        <Radio.Button key={option.value} value={option.value}>
          {option.label}
        </Radio.Button>
      ))}
    </Radio.Group>
  )
}

function StartNodeFields({
  node,
  disabled,
  patchProperty,
}: {
  node: FlowGraphNode
  disabled: boolean
  patchProperty: (patch: Partial<FlowNodeProperty>) => void
}) {
  return (
    <section className="fi-section">
      <div className="fi-section-title">发起设置</div>
      <div className="fi-switch-row">
        <div>
          <div>允许撤回上一节点</div>
          <span>发起人可撤回最近一个已处理节点</span>
        </div>
        <Switch
          aria-label="允许撤回上一节点"
          disabled={disabled}
          checked={node.nodeProperty.allowWithdrawOneNode !== false}
          onChange={(checked) => patchProperty({ allowWithdrawOneNode: checked })}
        />
      </div>
      <div className="fi-switch-row">
        <div>
          <div>允许撤回多节点</div>
          <span>发起人可撤回已流转的多个节点</span>
        </div>
        <Switch
          aria-label="允许撤回多节点"
          disabled={disabled}
          checked={Boolean(node.nodeProperty.allowWithdrawMultipleNodes)}
          onChange={(checked) => patchProperty({ allowWithdrawMultipleNodes: checked })}
        />
      </div>
      <div className="fi-switch-row">
        <div>
          <div>允许发起人催办</div>
          <span>发起人可对当前审批人发送催办</span>
        </div>
        <Switch
          aria-label="允许发起人催办"
          disabled={disabled}
          checked={node.nodeProperty.allowPromoterUrge !== false}
          onChange={(checked) => patchProperty({ allowPromoterUrge: checked })}
        />
      </div>
    </section>
  )
}

function ApprovalNodeFields({
  mode = 'approval',
  node,
  nodes,
  formJson,
  users,
  depts,
  roles,
  disabled,
  patchProperty,
}: {
  mode?: 'approval' | 'handle'
  node: FlowGraphNode
  nodes: FlowGraphNode[]
  formJson: ProcessFormJson
  users: UserOption[]
  depts: DeptOption[]
  roles: RoleDTO[]
  disabled: boolean
  patchProperty: (patch: Partial<FlowNodeProperty>) => void
}) {
  const prop = node.nodeProperty
  const isHandle = mode === 'handle'
  const actorLabel = isHandle ? '办理人' : '审批人'
  const handlerType = prop.handlerType ?? 4
  const handlerMeta = HANDLER_TYPE_OPTIONS.find((item) => item.value === handlerType)
  const descriptors = getFormFieldDescriptors(formJson)
  const departmentFields = descriptors.filter((item) => item.type === 'department')
  const memberFields = descriptors.filter((item) => item.type === 'member')
  const assignees = prop.assigneeList || []
  const assigneeKind = getAssigneeKind(assignees)
  const customDepts = prop.customDepts || []

  const handleHandlerTypeChange = (nextType: 1 | 2 | 3 | 4 | 6) => {
    const nextProp: Partial<FlowNodeProperty> = {
      handlerType: nextType,
      assigneeList: nextType === 1 ? [] : assignees,
      deptSourceType: nextType === 2 ? prop.deptSourceType ?? 1 : undefined,
      customDepts: nextType === 2 ? customDepts : undefined,
      formDeptFieldId: nextType === 2 ? prop.formDeptFieldId : undefined,
      formMemberFieldIds: nextType === 6 ? prop.formMemberFieldIds || [] : undefined,
    }
    patchProperty(nextProp)
  }

  return (
    <section className="fi-section" data-flow-reference-section="approver">
      <div className="fi-section-title">{actorLabel}配置</div>
      <div className="fi-form-item">
        <label className="fi-label">{actorLabel}类型</label>
        <Select
          aria-label={`${actorLabel}类型`}
          style={{ width: '100%' }}
          disabled={disabled}
          value={handlerType}
          options={HANDLER_TYPE_OPTIONS.map((item) => ({
            value: item.value,
            label: item.label,
          }))}
          onChange={handleHandlerTypeChange}
        />
        {handlerMeta && <div className="fi-hint">{handlerMeta.hint}</div>}
      </div>

      {(handlerType === 4 || handlerType === 3) && (
        <>
          {handlerType === 4 && (
            <div className="fi-form-item">
              <label className="fi-label">指定对象类型</label>
              <Radio.Group
                disabled={disabled}
                value={assigneeKind}
                options={ASSIGNEE_KIND_OPTIONS}
                onChange={(event) => {
                  const nextKind = Number(event.target.value) as FillAssigneeType
                  patchProperty({
                    assigneeList: assignees.filter((item) => item.type === nextKind),
                  })
                }}
              />
              <div className="fi-hint">同一审批节点只能配置一种对象类型</div>
            </div>
          )}
          <div className="fi-form-item">
            <label className="fi-label">
              {handlerType === 4 ? '审批对象' : '可选处理人（草稿可选）'}
            </label>
            <AssigneeSelect
              ariaLabel="审批对象"
              disabled={disabled}
              directory={{ users, depts, roles }}
              types={handlerType === 4 ? [assigneeKind] : [1]}
              value={handlerType === 4 ? assignees.filter((item) => item.type === assigneeKind) : assignees}
              placeholder={handlerType === 4 ? '请选择审批人' : '选择可供发起人挑选的成员'}
              onChange={(list) => patchProperty({ assigneeList: list })}
            />
          </div>
        </>
      )}

      {handlerType === 2 && (
        <>
          <div className="fi-form-item">
            <label className="fi-label">部门来源</label>
            <Radio.Group
              className="fi-radio-stack"
              disabled={disabled}
              value={prop.deptSourceType ?? 1}
              onChange={(event) =>
                patchProperty({ deptSourceType: Number(event.target.value) as 1 | 2 | 3 | 4 })
              }
            >
              {HANDLER_DEPT_SOURCE_OPTIONS.map((option) => (
                <Radio key={option.value} value={option.value}>
                  {option.label}
                </Radio>
              ))}
            </Radio.Group>
          </div>
          {prop.deptSourceType === 2 && (
            <div className="fi-form-item">
              <label className="fi-label">指定部门</label>
              <Select
                aria-label="指定部门"
                mode="multiple"
                style={{ width: '100%' }}
                disabled={disabled}
                value={customDepts.map((item) => item.deptId)}
                placeholder="请选择部门"
                options={[
                  ...depts.map((dept) => ({ value: dept.id, label: dept.name })),
                  ...customDepts
                    .filter((item) => !depts.some((dept) => dept.id === item.deptId))
                    .map((item) => ({
                      value: item.deptId,
                      label: item.name || `部门 #${item.deptId}`,
                    })),
                ]}
                onChange={(values) => {
                  const nextDepts: FlowDeptRef[] = values.map((deptId) => {
                    const matched = depts.find((dept) => dept.id === deptId)
                    return { deptId, ...(matched ? { name: matched.name } : {}) }
                  })
                  patchProperty({ customDepts: nextDepts })
                }}
              />
            </div>
          )}
          {prop.deptSourceType === 3 && (
            <div className="fi-form-item">
              <label className="fi-label">表单部门字段</label>
              <Select
                aria-label="表单部门字段"
                style={{ width: '100%' }}
                disabled={disabled}
                allowClear
                value={prop.formDeptFieldId || undefined}
                placeholder={departmentFields.length ? '请选择部门控件' : '表单中暂无部门控件'}
                options={departmentFields.map((item) => ({
                  value: item.field,
                  label: `${item.label}（${item.field}）`,
                }))}
                onChange={(value) => patchProperty({ formDeptFieldId: value || '' })}
              />
            </div>
          )}
          {prop.deptSourceType === 4 && (
            <Alert type="info" showIcon message="运行时取上一节点处理人所在部门的负责人" />
          )}
        </>
      )}

      {handlerType === 6 && (
        <div className="fi-form-item">
          <label className="fi-label">表单人员字段</label>
          <Select
            aria-label="表单人员字段"
            mode="multiple"
            style={{ width: '100%' }}
            disabled={disabled}
            value={prop.formMemberFieldIds || []}
            placeholder={memberFields.length ? '请选择人员控件' : '表单中暂无人员控件'}
            options={memberFields.map((item) => ({
              value: item.field,
              label: `${item.label}（${item.field}）`,
            }))}
            onChange={(values) => patchProperty({ formMemberFieldIds: values })}
          />
        </div>
      )}

      {handlerType === 1 && (
        <Alert type="info" showIcon message={`由流程发起人本人${isHandle ? '办理' : '处理'}该节点`} />
      )}

      {handlerType !== 1 && !isHandle && (
        <div className="fi-switch-row">
          <div>
            <div>会签</div>
            <span>同节点多人必须全部通过</span>
          </div>
          <Switch
            aria-label="会签"
            disabled={disabled}
            checked={Boolean(prop.enableCountersign)}
            onChange={(checked) => patchProperty({ enableCountersign: checked })}
          />
        </div>
      )}
      {!isHandle && (
        <div className="fi-switch-row">
          <div>
            <div>允许驳回</div>
            <span>审批人可将流程驳回至发起人或上一节点</span>
          </div>
          <Switch
            aria-label="允许驳回"
            disabled={disabled}
            checked={prop.allowReject !== false}
            onChange={(checked) => patchProperty({ allowReject: checked })}
          />
        </div>
      )}
      {isHandle && (
        <div className="fi-form-item" data-flow-reference-section="required">
          <label className="fi-label">完成前必须填写</label>
          <Select
            aria-label="办理必填字段"
            mode="multiple"
            style={{ width: '100%' }}
            disabled={disabled}
            value={prop.requiredFields || []}
            placeholder="选择办理完成前必须填写的字段"
            options={descriptors.map((item) => ({
              value: item.field,
              label: `${item.label}（${item.field}）`,
            }))}
            onChange={(values: string[]) => patchProperty({ requiredFields: values })}
          />
          <div className="fi-hint">办理完成时服务端会再次校验这些字段，不能通过前端绕过。</div>
        </div>
      )}
      <div className="fi-form-item">
        <label className="fi-label">{isHandle ? '逾期提醒（小时）' : '超时时间（小时）'}</label>
        <InputNumber
          aria-label={isHandle ? '逾期提醒（小时）' : '超时时间'}
          min={0}
          precision={0}
          disabled={disabled}
          style={{ width: '100%' }}
          placeholder="留空表示不限制"
          value={prop.timeoutHours ?? null}
          onChange={(value) => patchProperty({ timeoutHours: value === null ? undefined : Number(value) })}
        />
      </div>
      <div className="fi-hint">
        当前节点 ID：{node.nodeId}，共 {nodes.length} 个节点
      </div>
    </section>
  )
}

const UPDATE_SOURCE_KIND_OPTIONS: Array<{ value: FlowUpdateMapping['source']['kind']; label: string }> = [
  { value: 'field', label: '来源字段' },
  { value: 'system', label: '系统值' },
  { value: 'literal', label: '固定值' },
]

const UPDATE_SYSTEM_SOURCE_OPTIONS = [
  { value: 'record.id', label: '来源记录 ID' },
  { value: 'record.title', label: '来源记录标题' },
  { value: 'run_as.uid', label: '执行身份用户 ID' },
  { value: 'run_as.dept_id', label: '执行身份部门 ID' },
]

function UpdateNodeFields({
  node,
  formJson,
  entities,
  disabled,
  patchProperty,
}: {
  node: FlowGraphNode
  formJson: ProcessFormJson
  entities: EntityListItem[]
  disabled: boolean
  patchProperty: (patch: Partial<FlowNodeProperty>) => void
}) {
  const config: FlowUpdateConfig = node.nodeProperty.updateConfig || {
    record_ref: 'current',
    mapping: [],
  }
  const descriptors = getFormFieldDescriptors(formJson)
  const targetEntityID = Number(config.target_entity_id || 0)
  const [targetFields, setTargetFields] = useState<EntityFieldDTO[]>([])
  const [targetLoading, setTargetLoading] = useState(false)
  const [targetError, setTargetError] = useState('')

  useEffect(() => {
    let active = true
    if (!targetEntityID) {
      setTargetFields([])
      setTargetError('')
      return () => {
        active = false
      }
    }
    setTargetLoading(true)
    setTargetError('')
    fetchEntityDetail(targetEntityID)
      .then((detail) => {
        if (!active) return
        setTargetFields(detail.fields.filter((field) => field.status === 1))
      })
      .catch(() => {
        if (!active) return
        setTargetFields([])
        setTargetError('目标实体字段加载失败，请确认实体已发布且当前账号可管理')
      })
      .finally(() => {
        if (active) setTargetLoading(false)
      })
    return () => {
      active = false
    }
  }, [targetEntityID])

  const patchConfig = (patch: Partial<FlowUpdateConfig>) => {
    patchProperty({
      updateConfig: {
        ...config,
        ...patch,
        mapping: patch.mapping ?? config.mapping,
      },
    })
  }
  const patchMapping = (
    index: number,
    updater: (mapping: FlowUpdateMapping) => FlowUpdateMapping,
  ) => {
    patchConfig({
      mapping: config.mapping.map((mapping, mappingIndex) =>
        mappingIndex === index ? updater(mapping) : mapping,
      ),
    })
  }
  const recordRef = config.record_ref || 'current'
  const recordMode = recordRef.startsWith('id:')
    ? 'id'
    : recordRef.startsWith('field:')
      ? 'field'
      : 'current'
  const recordField = recordRef.startsWith('field:')
    ? recordRef.slice('field:'.length)
    : ''
  const recordID = recordRef.startsWith('id:') ? recordRef.slice('id:'.length) : ''
  const targetOptions = entities
    .filter((entity) => entity.status === 1)
    .map((entity) => ({ value: entity.id, label: `${entity.name}（${entity.api_name}）` }))
  if (
    targetEntityID &&
    !targetOptions.some((option) => option.value === targetEntityID)
  ) {
    targetOptions.push({
      value: targetEntityID,
      label: `实体 #${targetEntityID}（当前不可用）`,
    })
  }
  const targetFieldOptions = targetFields.map((field) => ({
    value: field.field,
    label: `${field.label || field.field}（${field.field}）`,
  }))
  const sourceFieldOptions = descriptors.map((field) => ({
    value: field.field,
    label: `${field.label}（${field.field}）`,
  }))

  return (
    <section className="fi-section" data-flow-reference-section="mapping">
      <div className="fi-section-title">数据更新配置</div>
      <Alert
        type="info"
        showIcon
        message="首批只更新单条目标记录"
        description="运行身份无权读取或写入目标时流程会暂停，处理后可安全重试；已完成的更新不会重复执行。"
      />
      <div className="fi-form-item">
        <label className="fi-label">目标实体</label>
        <Select
          aria-label="数据更新目标实体"
          style={{ width: '100%' }}
          disabled={disabled}
          showSearch
          optionFilterProp="label"
          value={targetEntityID || undefined}
          placeholder={
            entities.some((entity) => entity.status === 1)
              ? '请选择已发布的目标实体'
              : '暂无可选择的已发布实体'
          }
          options={targetOptions}
          onChange={(value: number) =>
            patchConfig({ target_entity_id: value, record_ref: 'current', mapping: [] })
          }
        />
      </div>
      {targetError && <Alert type="warning" showIcon message={targetError} />}
      <div className="fi-form-item">
        <label className="fi-label">目标记录定位</label>
        <Radio.Group
          disabled={disabled}
          value={recordMode}
          onChange={(event) => {
            const mode = event.target.value as 'current' | 'field' | 'id'
            patchConfig({
              record_ref:
                mode === 'current' ? 'current' : mode === 'field' ? 'field:' : 'id:',
            })
          }}
        >
          <Radio.Button value="current">当前记录</Radio.Button>
          <Radio.Button value="field">来源字段</Radio.Button>
          <Radio.Button value="id">记录 ID</Radio.Button>
        </Radio.Group>
        {recordMode === 'current' && (
          <div className="fi-hint">仅目标实体与流程来源实体相同时可用。</div>
        )}
        {recordMode === 'field' && (
          <Select
            aria-label="目标记录定位字段"
            style={{ width: '100%', marginTop: 8 }}
            disabled={disabled}
            showSearch
            optionFilterProp="label"
            value={recordField || undefined}
            placeholder="选择包含目标记录 ID 的来源字段"
            options={sourceFieldOptions}
            onChange={(value: string) => patchConfig({ record_ref: `field:${value}` })}
          />
        )}
        {recordMode === 'id' && (
          <Input
            aria-label="目标记录 ID"
            style={{ marginTop: 8 }}
            disabled={disabled}
            value={recordID}
            placeholder="填写正整数记录 ID"
            onChange={(event) =>
              patchConfig({
                record_ref: `id:${event.target.value.replace(/[^\d]/g, '')}`,
              })
            }
          />
        )}
      </div>
      <div className="fi-form-item">
        <label className="fi-label">字段映射</label>
        {!targetEntityID && (
          <div className="fi-hint">请先选择目标实体，再配置目标字段映射。</div>
        )}
        {targetEntityID && config.mapping.length === 0 && (
          <div className="fi-hint">至少添加一条字段映射。</div>
        )}
        {config.mapping.map((mapping, index) => (
          <div
            key={`${index}-${mapping.target}`}
            style={{
              border: '1px solid var(--c-border, #e5e7eb)',
              borderRadius: 8,
              padding: 10,
              marginTop: 8,
              display: 'grid',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span className="v-meta">映射 {index + 1}</span>
              <Button
                size="small"
                type="text"
                danger
                disabled={disabled}
                icon={<Icon name="delete" size={13} />}
                aria-label={`删除字段映射 ${index + 1}`}
                onClick={() =>
                  patchConfig({
                    mapping: config.mapping.filter(
                      (_item, mappingIndex) => mappingIndex !== index,
                    ),
                  })
                }
              />
            </div>
            <Select
              aria-label={`映射 ${index + 1} 目标字段`}
              disabled={disabled || targetLoading}
              showSearch
              optionFilterProp="label"
              value={mapping.target || undefined}
              placeholder={targetLoading ? '正在加载目标字段…' : '选择目标字段'}
              options={targetFieldOptions}
              onChange={(value: string) =>
                patchMapping(index, (current) => ({ ...current, target: value }))
              }
            />
            <Select
              aria-label={`映射 ${index + 1} 来源类型`}
              disabled={disabled}
              value={mapping.source.kind}
              options={UPDATE_SOURCE_KIND_OPTIONS}
              onChange={(value: FlowUpdateMapping['source']['kind']) =>
                patchMapping(index, (current) => ({
                  ...current,
                  source:
                    value === 'literal'
                      ? { kind: value, value: '' }
                      : value === 'system'
                        ? { kind: value, name: 'record.id' }
                        : { kind: value, field: '' },
                }))
              }
            />
            {mapping.source.kind === 'field' && (
              <Select
                aria-label={`映射 ${index + 1} 来源字段`}
                disabled={disabled}
                showSearch
                optionFilterProp="label"
                value={mapping.source.field || undefined}
                placeholder="选择来源表单字段"
                options={sourceFieldOptions}
                onChange={(value: string) =>
                  patchMapping(index, (current) => ({
                    ...current,
                    source: { kind: 'field', field: value },
                  }))
                }
              />
            )}
            {mapping.source.kind === 'system' && (
              <Select
                aria-label={`映射 ${index + 1} 系统值`}
                disabled={disabled}
                value={mapping.source.name || undefined}
                placeholder="选择系统值"
                options={UPDATE_SYSTEM_SOURCE_OPTIONS}
                onChange={(value: string) =>
                  patchMapping(index, (current) => ({
                    ...current,
                    source: { kind: 'system', name: value },
                  }))
                }
              />
            )}
            {mapping.source.kind === 'literal' && (
              <Input
                aria-label={`映射 ${index + 1} 固定值`}
                disabled={disabled}
                value={
                  mapping.source.value === undefined || mapping.source.value === null
                    ? ''
                    : String(mapping.source.value)
                }
                placeholder="填写固定值"
                onChange={(event) =>
                  patchMapping(index, (current) => ({
                    ...current,
                    source: { kind: 'literal', value: event.target.value },
                  }))
                }
              />
            )}
            <Select
              aria-label={`映射 ${index + 1} 缺值处理`}
              disabled={disabled}
              value={mapping.missing}
              options={[
                { value: 'error', label: '来源缺值时暂停并报错' },
                { value: 'default', label: '来源缺值时使用默认值' },
                { value: 'skip', label: '来源缺值时跳过该字段' },
              ]}
              onChange={(value: FlowUpdateMapping['missing']) =>
                patchMapping(index, (current) => ({ ...current, missing: value }))
              }
            />
            {mapping.missing === 'default' && (
              <Input
                aria-label={`映射 ${index + 1} 默认值`}
                disabled={disabled}
                value={
                  mapping.default === undefined || mapping.default === null
                    ? ''
                    : String(mapping.default)
                }
                placeholder="填写缺值时的默认值"
                onChange={(event) =>
                  patchMapping(index, (current) => ({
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
          disabled={disabled || !targetEntityID}
          style={{ marginTop: 8 }}
          icon={<Icon name="add" size={13} />}
          onClick={() =>
            patchConfig({
              mapping: [
                ...config.mapping,
                {
                  target: '',
                  source: { kind: 'field', field: '' },
                  missing: 'error',
                },
              ],
            })
          }
        >
          添加字段映射
        </Button>
      </div>
    </section>
  )
}

function CcNodeFields({
  node,
  users,
  depts,
  roles,
  disabled,
  patchProperty,
}: {
  node: FlowGraphNode
  users: UserOption[]
  depts: DeptOption[]
  roles: RoleDTO[]
  disabled: boolean
  patchProperty: (patch: Partial<FlowNodeProperty>) => void
}) {
  const value = node.nodeProperty.assigneeList || []
  return (
    <section className="fi-section">
      <div className="fi-section-title">抄送对象</div>
      <div className="fi-form-item">
        <label className="fi-label">抄送给</label>
        <AssigneeSelect
          ariaLabel="抄送对象"
          disabled={disabled}
          directory={{ users, depts, roles }}
          types={[1, 2, 4]}
          value={value}
          placeholder="请选择成员、角色或部门"
          onChange={(list) => patchProperty({ assigneeList: list, copyerAssigneeList: list })}
        />
        <div className="fi-hint">流程经过该节点时，所选对象会收到抄送通知</div>
      </div>
    </section>
  )
}

function ConditionNodeFields({
  node,
  nodes,
  fieldOptions,
  users,
  depts,
  disabled,
  onNodesChange,
}: {
  node: FlowGraphNode
  nodes: FlowGraphNode[]
  fieldOptions: ConditionFieldOption[]
  users: UserOption[]
  depts: DeptOption[]
  disabled: boolean
  onNodesChange: (nodes: FlowGraphNode[]) => void
}) {
  const groups = node.nodeProperty.groupConditions || []
  const targetOptions = getAvailableNextTargets(nodes, node.nodeId).map((item) => ({
    value: item.nodeId,
    label: `${item.nodeName}（${FLOW_NODE_TYPE_META[item.type].label}）`,
  }))
  const fieldMap = new Map(fieldOptions.map((item) => [item.field, item]))

  const updateGroups = (nextGroups: FlowConditionGroup[]) => {
    onNodesChange(
      updateFlowNode(nodes, node.nodeId, (current) => ({
        ...current,
        nodeProperty: { ...current.nodeProperty, groupConditions: nextGroups },
      })),
    )
  }

  const updateGroup = (groupId: string, updater: (group: FlowConditionGroup) => FlowConditionGroup) => {
    updateGroups(groups.map((group) => (group.groupId === groupId ? updater(group) : group)))
  }

  const updateCondition = (
    groupId: string,
    conditionId: string,
    updater: (item: FlowConditionItem) => FlowConditionItem,
  ) => {
    updateGroup(groupId, (group) => ({
      ...group,
      conditionList: group.conditionList.map((item) =>
        item.id === conditionId ? updater(item) : item,
      ),
    }))
  }

  return (
    <section className="fi-section" data-flow-reference-section="condition">
      <div className="fi-section-title">条件分支配置</div>
      <Alert
        type="info"
        showIcon
        message="按权重从小到大依次匹配，首个命中的条件组决定流转目标"
      />
      {groups.map((group, groupIndex) => {
        const groupTitle = group.groupName || `条件组${groupIndex + 1}`
        return (
          <div key={group.groupId} className="fi-condition-group">
            <div className="fi-condition-head">
              <Input
                aria-label={`条件组名称${groupIndex + 1}`}
                disabled={disabled}
                value={groupTitle}
                onChange={(event) =>
                  updateGroup(group.groupId, (current) => ({
                    ...current,
                    groupName: event.target.value,
                  }))
                }
              />
              <InputNumber
                aria-label={`条件组权重${groupIndex + 1}`}
                min={0}
                precision={0}
                disabled={disabled}
                value={group.weight}
                addonBefore="权重"
                onChange={(value) =>
                  updateGroup(group.groupId, (current) => ({
                    ...current,
                    weight: Number(value ?? 0),
                  }))
                }
              />
              <Button
                type="text"
                danger
                disabled={disabled || groups.length <= 1}
                icon={<Icon name="delete" size={14} />}
                aria-label={`删除条件组${groupIndex + 1}`}
                onClick={() =>
                  updateGroups(groups.filter((item) => item.groupId !== group.groupId))
                }
              />
            </div>
            <div className="fi-condition-relation">
              <span>组内条件关系</span>
              <Radio.Group
                size="small"
                disabled={disabled}
                value={group.condRelation !== false}
                onChange={(event) =>
                  updateGroup(group.groupId, (current) => ({
                    ...current,
                    condRelation: Boolean(event.target.value),
                  }))
                }
              >
                <Radio value>全部满足（且）</Radio>
                <Radio value={false}>任一满足（或）</Radio>
              </Radio.Group>
            </div>

            <div className="fi-condition-list">
              {group.conditionList.length === 0 && (
                <div className="fi-condition-empty">暂无条件，点击下方按钮添加</div>
              )}
              {group.conditionList.map((condition, conditionIndex) => {
                const fieldOption = fieldMap.get(condition.field)
                const fieldType = fieldOption?.type || condition.type || 'input'
                const operators = getOperatorsForFieldType(fieldType)
                const operatorOptions = CONDITION_OPERATOR_OPTIONS.filter((item) =>
                  operators.includes(item.value),
                )
                return (
                  <div key={condition.id} className="fi-condition-row">
                    <Select
                      aria-label={`条件字段${conditionIndex + 1}`}
                      style={{ width: '100%' }}
                      disabled={disabled}
                      showSearch
                      optionFilterProp="label"
                      value={condition.field || undefined}
                      placeholder="选择字段"
                      options={[
                        {
                          label: '表单字段',
                          options: fieldOptions
                            .filter((item) => !item.system)
                            .map((item) => ({ value: item.field, label: item.label })),
                        },
                        {
                          label: '系统字段',
                          options: fieldOptions
                            .filter((item) => item.system)
                            .map((item) => ({ value: item.field, label: item.label })),
                        },
                      ]}
                      onChange={(field) => {
                        const option = fieldMap.get(field)
                        if (!option) return
                        updateCondition(group.groupId, condition.id, (current) => {
                          const nextOperators = getOperatorsForFieldType(option.type)
                          const op = nextOperators[0] || 'eq'
                          return {
                            ...current,
                            field: option.field,
                            label: option.label,
                            type: option.type,
                            op,
                            value:
                              op === 'empty' || op === 'not_empty'
                                ? undefined
                                : option.type === 'switch'
                                  ? true
                                  : '',
                          }
                        })
                      }}
                    />
                    <Select
                      aria-label={`条件运算符${conditionIndex + 1}`}
                      style={{ width: 128 }}
                      disabled={disabled}
                      value={condition.op}
                      options={operatorOptions}
                      onChange={(op: FlowConditionOperator) =>
                        updateCondition(group.groupId, condition.id, (current) => ({
                          ...current,
                          op,
                          value: normalizeConditionValueForOperator(
                            current.value,
                            op,
                            fieldType,
                          ),
                        }))
                      }
                    />
                    <ConditionValueEditor
                      value={condition.value}
                      op={condition.op}
                      fieldType={fieldType}
                      fieldOptions={fieldOption?.options || []}
                      users={users}
                      depts={depts}
                      disabled={disabled}
                      onChange={(value) =>
                        updateCondition(group.groupId, condition.id, (current) => ({
                          ...current,
                          value,
                        }))
                      }
                    />
                    <Button
                      type="text"
                      danger
                      disabled={disabled}
                      icon={<Icon name="delete" size={14} />}
                      aria-label={`删除条件${conditionIndex + 1}`}
                      onClick={() =>
                        updateGroup(group.groupId, (current) => ({
                          ...current,
                          conditionList: current.conditionList.filter(
                            (item) => item.id !== condition.id,
                          ),
                        }))
                      }
                    />
                  </div>
                )
              })}
            </div>

            <div className="fi-condition-footer">
              <Button
                size="small"
                type="dashed"
                disabled={disabled}
                onClick={() =>
                  updateGroup(group.groupId, (current) => ({
                    ...current,
                    conditionList: [...current.conditionList, createConditionItem('input', '')],
                  }))
                }
              >
                + 添加条件
              </Button>
              <div className="fi-condition-target">
                <span>满足后流转到</span>
                <div className="fi-target-controls">
                  <Select
                    aria-label={`${groupTitle}流转目标`}
                    style={{ width: 164 }}
                    disabled={disabled}
                    showSearch
                    optionFilterProp="label"
                    value={group.targetNodeId || undefined}
                    placeholder="搜索目标节点"
                    options={targetOptions}
                    onChange={(targetNodeId) =>
                      onNodesChange(
                        setConditionBranchTarget(
                          nodes,
                          node.nodeId,
                          group.groupId,
                          targetNodeId || '',
                        ),
                      )
                    }
                  />
                  <FlowLineShapeSelector
                    ariaLabel={`${groupTitle}连线形状`}
                    disabled={disabled}
                    value={normalizeFlowLineShape(group.lineShape)}
                    onChange={(lineShape) =>
                      onNodesChange(
                        setConditionBranchLineShape(
                          nodes,
                          node.nodeId,
                          group.groupId,
                          lineShape,
                        ),
                      )
                    }
                  />
                </div>
              </div>
            </div>
          </div>
        )
      })}
      {!disabled && (
        <Button
          type="dashed"
          block
          icon={<Icon name="add" size={14} />}
          onClick={() => updateGroups([...groups, createConditionGroup(groups)])}
        >
          添加条件组
        </Button>
      )}
    </section>
  )
}

function ConditionValueEditor({
  value,
  op,
  fieldType,
  fieldOptions,
  users,
  depts,
  disabled,
  onChange,
}: {
  value: unknown
  op: FlowConditionOperator
  fieldType: string
  fieldOptions: Array<{ label: string; value: unknown }>
  users: UserOption[]
  depts: DeptOption[]
  disabled: boolean
  onChange: (value: unknown) => void
}) {
  if (op === 'empty' || op === 'not_empty') {
    return <div className="fi-condition-no-value">无需填写比较值</div>
  }

  const multiple = op === 'in' || op === 'contains' || op === 'not_contains' || fieldType === 'checkbox'

  if (fieldType === 'member') {
    const options = users.map((user) => ({
      value: user.id,
      label: user.nickname || user.username,
    }))
    const optionValue = multiple
      ? (Array.isArray(value) ? value : value === undefined || value === '' ? [] : [value]).map(
          (item) => matchOptionValue(item, options),
        )
      : matchOptionValue(value, options)
    return (
      <Select
        aria-label="条件比较值"
        style={{ flex: 1, minWidth: 100 }}
        mode={multiple ? 'multiple' : undefined}
        disabled={disabled}
        showSearch
        optionFilterProp="label"
        placeholder="选择成员"
        value={optionValue || (multiple ? [] : undefined)}
        options={options}
        onChange={(next) => onChange(next)}
      />
    )
  }

  if (fieldType === 'department') {
    const options = depts.map((dept) => ({ value: dept.id, label: dept.name }))
    const optionValue = multiple
      ? (Array.isArray(value) ? value : value === undefined || value === '' ? [] : [value]).map(
          (item) => matchOptionValue(item, options),
        )
      : matchOptionValue(value, options)
    return (
      <Select
        aria-label="条件比较值"
        style={{ flex: 1, minWidth: 100 }}
        mode={multiple ? 'multiple' : undefined}
        disabled={disabled}
        showSearch
        optionFilterProp="label"
        placeholder="选择部门"
        value={optionValue || (multiple ? [] : undefined)}
        options={options}
        onChange={(next) => onChange(next)}
      />
    )
  }

  if (fieldOptions.length > 0) {
    const options = fieldOptions.map((option) => ({
      value: String(option.value),
      label: String(option.label),
    }))
    const optionValue = multiple
      ? (Array.isArray(value) ? value : value === undefined || value === '' ? [] : [value]).map(
          (item) => matchOptionValue(item, options),
        )
      : matchOptionValue(value, options)
    return (
      <Select
        aria-label="条件比较值"
        style={{ flex: 1, minWidth: 100 }}
        mode={multiple ? 'multiple' : undefined}
        disabled={disabled}
        placeholder="请选择比较值"
        value={optionValue || (multiple ? [] : undefined)}
        options={options}
        onChange={(next) => onChange(next)}
      />
    )
  }

  if (fieldType === 'switch') {
    return (
      <Select
        aria-label="条件比较值"
        style={{ flex: 1, minWidth: 100 }}
        disabled={disabled}
        placeholder="请选择"
        value={value === undefined ? undefined : value ? 'true' : 'false'}
        options={[
          { value: 'true', label: '是' },
          { value: 'false', label: '否' },
        ]}
        onChange={(next) => onChange(next === 'true')}
      />
    )
  }

  if (['number', 'calculate', 'stat', 'rate'].includes(fieldType) && !multiple) {
    return (
      <InputNumber<string>
        stringMode
        aria-label="条件比较值"
        style={{ flex: 1, minWidth: 100 }}
        disabled={disabled}
        placeholder="请输入数值"
        value={decimalText(value) ?? null}
        onChange={(next) => onChange(next ?? '')}
      />
    )
  }

  if (fieldType === 'date' || fieldType === 'datetime') {
    return (
      <Input
        aria-label="条件比较值"
        style={{ flex: 1, minWidth: 100 }}
        disabled={disabled}
        type={fieldType === 'datetime' ? 'datetime-local' : 'date'}
        value={String(value ?? '')}
        onChange={(event) => onChange(event.target.value)}
      />
    )
  }

  return (
    <Input
      aria-label="条件比较值"
      style={{ flex: 1, minWidth: 100 }}
      disabled={disabled}
      placeholder={multiple ? '多个值请用英文逗号分隔' : '请输入比较值'}
      value={
        Array.isArray(value)
          ? value.join(',')
          : value === undefined || value === null
            ? ''
            : String(value)
      }
      onChange={(event) =>
        onChange(
          multiple
            ? event.target.value
                .split(',')
                .map((item) => item.trim())
                .filter(Boolean)
            : event.target.value,
        )
      }
    />
  )
}

function FieldPermissionEditor({
  computedFields,
  node,
  descriptors,
  disabled,
  patchProperty,
}: {
  node: FlowGraphNode
  descriptors: ReturnType<typeof getFormFieldDescriptors>
  computedFields?: ReadonlySet<string>
  disabled: boolean
  patchProperty: (patch: Partial<FlowNodeProperty>) => void
}) {
  const defaultPerm: FlowFieldPermissionValue =
    node.type === 'start' && !node.nodeProperty.fieldPrems?.length ? 'E' : 'R'
  const restrictComputed = (item: ReturnType<typeof reconcileFieldPermissions>[number]) =>
    computedFields?.has(item.fieldId) && item.perm === 'E' ? { ...item, perm: 'R' as const } : item
  const permissions = reconcileFieldPermissions(
    descriptors,
    node.nodeProperty.fieldPrems,
    defaultPerm,
  ).map(restrictComputed)
  const permissionMap = new Map(permissions.map((item) => [item.fieldId, item]))
  const descriptorMap = new Map(descriptors.map((item) => [item.field, item]))
  const childrenMap = new Map<string, string[]>()
  descriptors.forEach((descriptor) => {
    if (!descriptor.parentField) return
    const children = childrenMap.get(descriptor.parentField) || []
    children.push(descriptor.field)
    childrenMap.set(descriptor.parentField, children)
  })
  const getDescendantIds = (fieldId: string): string[] => {
    const result: string[] = []
    const visited = new Set<string>()
    const queue = [...(childrenMap.get(fieldId) || [])]
    while (queue.length) {
      const childFieldId = queue.shift()
      if (!childFieldId || visited.has(childFieldId)) continue
      visited.add(childFieldId)
      result.push(childFieldId)
      queue.push(...(childrenMap.get(childFieldId) || []))
    }
    return result
  }
  const getFieldDepth = (fieldId: string): number => {
    let depth = 0
    let parentField = descriptorMap.get(fieldId)?.parentField
    const visited = new Set<string>([fieldId])
    while (parentField && !visited.has(parentField)) {
      visited.add(parentField)
      depth += 1
      parentField = descriptorMap.get(parentField)?.parentField
    }
    return depth
  }
  const commit = (nextPermissions: typeof permissions) => {
    patchProperty({
      fieldPrems: reconcileFieldPermissions(descriptors, nextPermissions.map(restrictComputed), defaultPerm),
    })
  }
  const patchFields = (
    fieldIds: string[],
    updater: (item: (typeof permissions)[number]) => (typeof permissions)[number],
  ) => {
    const targets = new Set(fieldIds)
    commit(permissions.map((item) => (targets.has(item.fieldId) ? updater(item) : item)))
  }
  const setFieldVisible = (fieldId: string, visible: boolean) => {
    patchFields([fieldId, ...getDescendantIds(fieldId)], (item) => {
      if (!visible) return { ...item, perm: 'H' }
      return item.perm === 'H' ? { ...item, perm: 'R' } : item
    })
  }
  const setFieldEditable = (fieldId: string, editable: boolean) => {
    patchFields([fieldId, ...getDescendantIds(fieldId)], (item) => {
      if (editable) return { ...item, perm: 'E' }
      return item.perm === 'H' ? item : { ...item, perm: 'R' }
    })
  }
  const visiblePermissions = permissions.filter((item) => item.perm !== 'H')
  const editableCandidates = visiblePermissions.filter((item) => !computedFields?.has(item.fieldId))
  const editableCount = editableCandidates.filter((item) => item.perm === 'E').length
  const allEditable =
    editableCandidates.length > 0 && editableCount === editableCandidates.length
  const editableIndeterminate =
    editableCount > 0 && editableCount < editableCandidates.length
  const allVisible = permissions.length > 0 && visiblePermissions.length === permissions.length
  const visibleIndeterminate =
    visiblePermissions.length > 0 && visiblePermissions.length < permissions.length

  return (
    <section className="fi-section">
      <div className="fi-hint">
        勾选「可编辑」或「可见」设置当前节点字段权限；只可见不可编辑即为只读
      </div>
      {descriptors.length === 0 ? (
        <Alert type="info" showIcon message="表单暂无业务字段，请先到「表单设计」添加字段" />
      ) : (
        <div className="fi-perm-table">
          <div className="fi-perm-row fi-perm-row--head">
            <span>表单字段</span>
            <Checkbox
              checked={allEditable}
              indeterminate={editableIndeterminate}
              disabled={disabled || editableCandidates.length === 0}
              onChange={(event) => {
                const editable = event.target.checked
                const visibleIds = editableCandidates.map((item) => item.fieldId)
                patchFields(visibleIds, (item) => ({
                  ...item,
                  perm: editable ? 'E' : 'R',
                }))
              }}
            >
              可编辑
            </Checkbox>
            <Checkbox
              checked={allVisible}
              indeterminate={visibleIndeterminate}
              disabled={disabled}
              onChange={(event) => {
                patchFields(
                  permissions.map((item) => item.fieldId),
                  (item) => {
                    if (!event.target.checked) return { ...item, perm: 'H' }
                    return item.perm === 'H' ? { ...item, perm: 'R' } : item
                  },
                )
              }}
            >
              可见
            </Checkbox>
          </div>
          {descriptors.map((descriptor) => {
            const perm = permissionMap.get(descriptor.field)?.perm || defaultPerm
            return (
              <div key={descriptor.field} className="fi-perm-row">
                <div
                  className="fi-perm-field"
                  style={{ paddingLeft: getFieldDepth(descriptor.field) * 14 }}
                >
                  <div className="fi-perm-label">
                    {descriptor.required && <span className="fi-perm-required">*</span>}
                    {descriptor.label}
                  </div>
                  <div className="fi-perm-key">{descriptor.field}</div>
                  {descriptor.type === 'lookup' && (
                    <Checkbox
                      checked={Boolean(permissionMap.get(descriptor.field)?.allowCreate)}
                      disabled={disabled}
                      onChange={(event) => {
                        patchFields([descriptor.field], (item) => ({
                          ...item,
                          allowCreate: event.target.checked,
                        }))
                      }}
                    >
                      可新增
                    </Checkbox>
                  )}
                </div>
                <div className="fi-perm-control">
                  <Checkbox
                    aria-label={`${descriptor.label}可编辑`}
                    checked={perm === 'E'}
                    disabled={disabled || perm === 'H' || computedFields?.has(descriptor.field)}
                    onChange={(event) => setFieldEditable(descriptor.field, event.target.checked)}
                  />
                </div>
                <div className="fi-perm-control">
                  <Checkbox
                    aria-label={`${descriptor.label}可见`}
                    checked={perm !== 'H'}
                    disabled={disabled}
                    onChange={(event) => setFieldVisible(descriptor.field, event.target.checked)}
                  />
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
