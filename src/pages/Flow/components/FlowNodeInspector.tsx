import { useMemo } from 'react'
import { Alert, Button, Checkbox, Input, InputNumber, Popconfirm, Radio, Select, Switch, Tag } from 'antd'

import type { DeptOption, RoleDTO, UserOption } from '../../../api/system'
import Icon from '../../../components/icons'
import type {
  FillAssignee,
  FillAssigneeType,
  FlowConditionGroup,
  FlowConditionItem,
  FlowConditionOperator,
  FlowDeptRef,
  FlowFieldPermission,
  FlowFieldPermissionValue,
  FlowLineShape,
  FlowNodeProperty,
  ProcessFormJson,
} from '../../../types/process'
import { getFormFieldDescriptors } from '../../../utils/process/formJson'
import type { FlowGraphNode, FlowNodeKey } from '../../../utils/process/flowDesign'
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
  normalizeFlowLineShape,
  setConditionBranchTarget,
  setConditionBranchLineShape,
  setConditionDefaultTarget,
  setConditionDefaultLineShape,
  setNodeLineShape,
  setNodeNextTarget,
  updateFlowNode,
} from '../../../utils/process/flowDesign'
import AssigneeSelect from './AssigneeSelect'

interface FlowNodeInspectorProps {
  node: FlowGraphNode | null
  nodes: FlowGraphNode[]
  formJson: ProcessFormJson
  users: UserOption[]
  depts: DeptOption[]
  roles: RoleDTO[]
  disabled?: boolean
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
  node,
  nodes,
  formJson,
  users,
  depts,
  roles,
  disabled = false,
  onNodesChange,
  onDeleteNode,
  onAddNodeAfter,
}: FlowNodeInspectorProps) {
  const conditionFieldOptions = useMemo(() => getConditionFieldOptions(formJson), [formJson])
  const fieldDescriptors = useMemo(() => getFormFieldDescriptors(formJson), [formJson])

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

  return (
    <aside className="fi-shell">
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

        <section className="fi-section">
          <div className="fi-section-title">基础信息</div>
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
          {node.type !== 'condition' && node.type !== 'end' && (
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

        {node.type === 'start' && (
          <StartNodeFields node={node} disabled={disabled} patchProperty={patchProperty} />
        )}

        {node.type === 'approval' && (
          <ApprovalNodeFields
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

        {node.type !== 'condition' && node.type !== 'end' && (
          <FieldPermissionEditor
            node={node}
            descriptors={fieldDescriptors}
            disabled={disabled}
            patchProperty={patchProperty}
          />
        )}

        {!disabled && (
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
                icon={<Icon name="account_tree" size={14} />}
                onClick={() => onAddNodeAfter('condition')}
              >
                条件分支
              </Button>
            </div>
          </section>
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
  node,
  nodes,
  formJson,
  users,
  depts,
  roles,
  disabled,
  patchProperty,
}: {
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
    <section className="fi-section">
      <div className="fi-section-title">审批人配置</div>
      <div className="fi-form-item">
        <label className="fi-label">审批人类型</label>
        <Select
          aria-label="审批人类型"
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
        <Alert type="info" showIcon message="由流程发起人本人处理该节点" />
      )}

      {handlerType !== 1 && (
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
      <div className="fi-form-item">
        <label className="fi-label">超时时间（小时）</label>
        <InputNumber
          aria-label="超时时间"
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
    <section className="fi-section">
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

  if (fieldType === 'number' && !multiple) {
    return (
      <InputNumber
        aria-label="条件比较值"
        style={{ flex: 1, minWidth: 100 }}
        disabled={disabled}
        placeholder="请输入数值"
        value={value === '' || value === undefined || value === null ? null : Number(value)}
        onChange={(next) => onChange(next === null ? '' : Number(next))}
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
  node,
  descriptors,
  disabled,
  patchProperty,
}: {
  node: FlowGraphNode
  descriptors: ReturnType<typeof getFormFieldDescriptors>
  disabled: boolean
  patchProperty: (patch: Partial<FlowNodeProperty>) => void
}) {
  const defaultPerm: FlowFieldPermissionValue = node.type === 'start' ? 'E' : 'R'
  const existingMap = new Map(
    (node.nodeProperty.fieldPrems || []).map((item) => [item.fieldId, item]),
  )
  const buildPermissions = (
    targetField?: string,
    targetPerm?: FlowFieldPermissionValue,
    targetAllowCreate?: boolean,
  ): FlowFieldPermission[] =>
    descriptors.map((descriptor) => {
      const existing = existingMap.get(descriptor.field)
      const perm =
        descriptor.field === targetField
          ? targetPerm || existing?.perm || defaultPerm
          : existing?.perm || defaultPerm
      const allowCreate =
        descriptor.field === targetField
          ? targetAllowCreate ?? existing?.allowCreate
          : existing?.allowCreate
      return {
        fieldId: descriptor.field,
        fieldName: descriptor.label,
        perm,
        ...(descriptor.type === 'lookup' || allowCreate !== undefined
          ? { allowCreate: Boolean(allowCreate) }
          : {}),
      }
    })

  return (
    <section className="fi-section">
      <div className="fi-section-title">字段权限</div>
      <div className="fi-hint">
        控制该节点处理表单时每个字段的可编辑（E）、只读（R）或隐藏（H）状态
      </div>
      {descriptors.length === 0 ? (
        <Alert type="info" showIcon message="表单暂无业务字段，请先到「表单设计」添加字段" />
      ) : (
        <div className="fi-perm-list">
          {descriptors.map((descriptor) => {
            const existing = existingMap.get(descriptor.field)
            const perm = existing?.perm || defaultPerm
            return (
              <div key={descriptor.field} className="fi-perm-item">
                <div className="fi-perm-field">
                  <div className="fi-perm-label">{descriptor.label}</div>
                  <div className="fi-perm-key">{descriptor.field}</div>
                </div>
                <Radio.Group
                  size="small"
                  disabled={disabled}
                  value={perm}
                  aria-label={`${descriptor.label}字段权限`}
                  onChange={(event) =>
                    patchProperty({
                      fieldPrems: buildPermissions(
                        descriptor.field,
                        event.target.value as FlowFieldPermissionValue,
                      ),
                    })
                  }
                >
                  <Radio value="E">可编辑</Radio>
                  <Radio value="R">只读</Radio>
                  <Radio value="H">隐藏</Radio>
                </Radio.Group>
                {descriptor.type === 'lookup' && (
                  <Checkbox
                    disabled={disabled || perm !== 'E'}
                    checked={Boolean(existing?.allowCreate)}
                    onChange={(event) =>
                      patchProperty({
                        fieldPrems: buildPermissions(
                          descriptor.field,
                          perm,
                          event.target.checked,
                        ),
                      })
                    }
                  >
                    允许新增关联记录
                  </Checkbox>
                )}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
