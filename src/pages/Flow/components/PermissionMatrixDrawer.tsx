import { useEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { Alert, Button, Checkbox, Drawer, Input, Select, Space, Table, Tag, Tooltip } from 'antd'
import type { ColumnsType } from 'antd/es/table'

import type { ProcessFormJson } from '../../../types/process'
import Icon from '../../../components/icons'
import {
  collectAllFieldKeys,
  getFormFieldDescriptors,
  resolveRuleFieldType,
} from '../../../utils/process/formJson'
import {
  parseFormLayout,
  type FormLayoutNode,
} from '../../../utils/process/formLayout'
import type { FlowGraphNode } from '../../../utils/process/flowDesign'
import {
  nodeSupportsFieldPermissions,
  normalizeFieldPermissions,
  reconcileFieldPermissions,
} from '../../../utils/process/flowDesign'

type PermissionValue = 'E' | 'R' | 'H'

interface FieldRow {
  field: string
  label: string
  type: string
  group: string
}

interface PermissionMatrixDrawerProps {
  initialTarget?: { nodeId: string; field: string }
  computedFields?: ReadonlySet<string>
  open: boolean
  nodes: FlowGraphNode[]
  formJson: ProcessFormJson
  disabled?: boolean
  onClose: () => void
  onNodesChange: (nodes: FlowGraphNode[]) => void
}

const PERMISSION_META: Record<PermissionValue, { text: string; color: string }> = {
  E: { text: '可编辑', color: 'blue' },
  R: { text: '只读', color: 'default' },
  H: { text: '隐藏', color: 'red' },
}

const selectionKey = (field: string, nodeId: string) => `${field}\u0000${nodeId}`

const defaultPermission = (node: FlowGraphNode): PermissionValue =>
  node.type === 'start' ? 'E' : 'R'

const nodePermissionMap = (
  node: FlowGraphNode,
  descriptors: ReturnType<typeof getFormFieldDescriptors>,
  explicit: boolean,
): Map<string, PermissionValue> => {
  const defaultPerm = defaultPermission(node)
  const permissions = explicit
    ? normalizeFieldPermissions(node.nodeProperty.fieldPrems, defaultPerm)
    : reconcileFieldPermissions(descriptors, node.nodeProperty.fieldPrems, 'E')
  return new Map(permissions.map((item) => [item.fieldId, item.perm]))
}

/** PermissionMatrixDrawer 提供字段 × 节点权限矩阵，复用单节点权限解析规则。 */
export default function PermissionMatrixDrawer({
  initialTarget,
  computedFields,
  open,
  nodes,
  formJson,
  disabled = false,
  onClose,
  onNodesChange,
}: PermissionMatrixDrawerProps) {
  const targetCell = useRef<HTMLButtonElement>(null)
  const [keyword, setKeyword] = useState('')
  const [groupFilter, setGroupFilter] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [copySource, setCopySource] = useState('')
  const [copyTargets, setCopyTargets] = useState<string[]>([])
  const dragRef = useRef<{
    active: boolean
    startRow: number
    startColumn: number
  } | null>(null)

  const descriptors = useMemo(() => getFormFieldDescriptors(formJson), [formJson])
  const fieldGroups = useMemo(() => {
    const groups = new Map<string, string>()
    const layout = parseFormLayout(
      formJson.designer?.layout,
      collectAllFieldKeys(formJson.rule),
    ).layout
    const visit = (items: FormLayoutNode[], current: string) => {
      items.forEach((item) => {
        if (item.type === 'field') {
          if (!groups.has(item.field)) groups.set(item.field, current || '未分组')
          return
        }
        if (item.type === 'group') {
          visit(item.children, item.title || current)
          return
        }
        if (item.type === 'collapse') {
          visit(item.children, item.title || current)
          return
        }
        if (item.type === 'grid') {
          visit(item.children, current)
          return
        }
        if (item.type === 'tabs' || item.type === 'steps') {
          item.sections.forEach((section) =>
            visit(section.children, section.title || current),
          )
          return
        }
        item.columns.forEach((column) =>
          visit(column.children, column.title || current),
        )
      })
    }
    if (layout) visit(layout.nodes, '')
    return groups
  }, [formJson])
  const fields = useMemo<FieldRow[]>(
    () =>
      descriptors.map((descriptor) => {
        const rule = formJson.rule.find((item) => item.field === descriptor.field) || {}
        return {
          field: descriptor.field,
          label: descriptor.label,
          type: resolveRuleFieldType(rule),
          group: fieldGroups.get(descriptor.field) || '未分组',
        }
      }),
    [descriptors, fieldGroups, formJson.rule],
  )
  const permissionNodes = useMemo(
    () => nodes.filter((node) => nodeSupportsFieldPermissions(node.type)),
    [nodes],
  )
  const groupOptions = useMemo(
    () =>
      [...new Set(fields.map((item) => item.group))].map((value) => ({
        value,
        label: value,
      })),
    [fields],
  )
  const visibleFields = useMemo(() => {
    const normalized = keyword.trim().toLowerCase()
    return fields.filter((item) => {
      if (groupFilter && item.group !== groupFilter) return false
      if (!normalized) return true
      return (
        item.field.toLowerCase().includes(normalized) ||
        item.label.toLowerCase().includes(normalized) ||
        item.type.toLowerCase().includes(normalized) ||
        item.group.toLowerCase().includes(normalized)
      )
    })
  }, [fields, groupFilter, keyword])

  useEffect(() => {
    const stop = () => {
      dragRef.current = null
    }
    window.addEventListener('mouseup', stop)
    return () => window.removeEventListener('mouseup', stop)
  }, [])

  useEffect(() => {
    if (open && initialTarget?.field) {
      setKeyword(initialTarget.field)
      setGroupFilter('')
      setSelected(new Set([selectionKey(initialTarget.field, initialTarget.nodeId)]))
    } else if (!open) {
      setKeyword('')
      setGroupFilter('')
      setSelected(new Set())
      dragRef.current = null
    }
  }, [open, initialTarget])

  useEffect(() => {
    const available = new Set(permissionNodes.map((node) => node.nodeId))
    const availableFields = new Set(fields.map((row) => row.field))
    setSelected(
      (current) =>
        new Set(
          [...current].filter((key) => {
            const separator = key.indexOf('\u0000')
            return separator > 0 && availableFields.has(key.slice(0, separator)) &&
              available.has(key.slice(separator + 1))
          }),
        ),
    )
    setCopySource((current) => (available.has(current) ? current : ''))
    setCopyTargets((current) => current.filter((nodeId) => available.has(nodeId)))
  }, [permissionNodes, fields])

  const explicitByNode = useMemo(
    () =>
      new Map(
        permissionNodes.map((node) => [
          node.nodeId,
          Array.isArray(node.nodeProperty.fieldPrems) &&
            node.nodeProperty.fieldPrems.length > 0,
        ]),
      ),
    [permissionNodes],
  )
  const displayMaps = useMemo(
    () =>
      new Map(
        permissionNodes.map((node) => [
          node.nodeId,
          nodePermissionMap(node, descriptors, explicitByNode.get(node.nodeId) === true),
        ]),
      ),
    [descriptors, explicitByNode, permissionNodes],
  )

  const effectivePermission = (node: FlowGraphNode, field: string) => {
    const value = displayMaps.get(node.nodeId)?.get(field) || (explicitByNode.get(node.nodeId) ? 'R' : 'E')
    return value === 'E' && computedFields?.has(field) ? 'R' : value
  }

  const selectRange = (endRow: number, endColumn: number) => {
    const drag = dragRef.current
    if (!drag) return
    const rowStart = Math.min(drag.startRow, endRow)
    const rowEnd = Math.max(drag.startRow, endRow)
    const columnStart = Math.min(drag.startColumn, endColumn)
    const columnEnd = Math.max(drag.startColumn, endColumn)
    const next = new Set<string>()
    for (let row = rowStart; row <= rowEnd; row += 1) {
      for (let column = columnStart; column <= columnEnd; column += 1) {
        const field = visibleFields[row]
        const node = permissionNodes[column]
        if (field && node) next.add(selectionKey(field.field, node.nodeId))
      }
    }
    setSelected(next)
  }

  const onCellMouseDown = (
    event: ReactMouseEvent,
    rowIndex: number,
    columnIndex: number,
  ) => {
    if (disabled || event.button !== 0) return
    event.preventDefault()
    if (event.shiftKey && dragRef.current) {
      selectRange(rowIndex, columnIndex)
      return
    }
    dragRef.current = {
      active: true,
      startRow: rowIndex,
      startColumn: columnIndex,
    }
    const field = visibleFields[rowIndex]
    const node = permissionNodes[columnIndex]
    if (field && node) setSelected(new Set([selectionKey(field.field, node.nodeId)]))
  }

  const onCellMouseEnter = (rowIndex: number, columnIndex: number) => {
    if (!dragRef.current?.active) return
    selectRange(rowIndex, columnIndex)
  }

  const patchPermissions = (
    patches: Map<string, Map<string, PermissionValue>>,
  ) => {
    if (!patches.size || disabled) return
    onNodesChange(
      nodes.map((node) => {
        const nodePatch = patches.get(node.nodeId)
        if (!nodePatch || nodePatch.size === 0) return node
        const defaultPerm = defaultPermission(node)
        const existing = node.type !== 'start' || explicitByNode.get(node.nodeId)
          ? normalizeFieldPermissions(node.nodeProperty.fieldPrems, defaultPerm)
          : reconcileFieldPermissions(descriptors, node.nodeProperty.fieldPrems, 'E').map((item) =>
            computedFields?.has(item.fieldId) ? { ...item, perm: 'R' as const } : item,
          )
        const byField = new Map(existing.map((item) => [item.fieldId, item]))
        nodePatch.forEach((permission, fieldId) => {
          byField.set(fieldId, {
            ...(byField.get(fieldId) || {}),
            fieldId,
            fieldName: fields.find((item) => item.field === fieldId)?.label || fieldId,
            perm: permission,
          })
        })
        return {
          ...node,
          nodeProperty: {
            ...node.nodeProperty,
            fieldPrems: [...byField.values()],
          },
        }
      }),
    )
  }

  const planChanges = (targets: Iterable<string>, source: PermissionValue | FlowGraphNode) => {
    const patches = new Map<string, Map<string, PermissionValue>>()
    let changed = 0
    const skipped = new Set<string>()
    for (const key of targets) {
      const separator = key.indexOf('\u0000')
      if (separator <= 0) continue
      const field = key.slice(0, separator)
      const nodeId = key.slice(separator + 1)
      const node = permissionNodes.find((item) => item.nodeId === nodeId)
      if (!node) continue
      const permission = typeof source === 'string' ? source : effectivePermission(source, field)
      if (permission === 'E' && computedFields?.has(field)) {
        skipped.add(key)
        continue
      }
      if (permission === effectivePermission(node, field) && explicitByNode.get(node.nodeId)) continue
      const nodePatch = patches.get(nodeId) || new Map<string, PermissionValue>()
      nodePatch.set(field, permission)
      patches.set(nodeId, nodePatch)
      changed++
    }
    return { patches, changed, skipped }
  }

  const source = permissionNodes.find((node) => node.nodeId === copySource)
  const copyPlan = source && planChanges(
    copyTargets.flatMap((nodeId) => fields.map((row) => selectionKey(row.field, nodeId))),
    source,
  )
  const plans = (['E', 'R', 'H'] as const).map((permission) => ({
    permission, ...planChanges(selected, permission),
  }))
  const skippedLabels = fields
    .filter((row) => permissionNodes.some((node) =>
      plans[0].skipped.has(selectionKey(row.field, node.nodeId)),
    ))
    .map((row) => row.label)

  const toggleRow = (field: string, checked: boolean) => {
    setSelected((current) => {
      const next = new Set(current)
      permissionNodes.forEach((node) => {
        const key = selectionKey(field, node.nodeId)
        if (checked) next.add(key)
        else next.delete(key)
      })
      return next
    })
  }

  const toggleColumn = (nodeId: string, checked: boolean) => {
    setSelected((current) => {
      const next = new Set(current)
      visibleFields.forEach((field) => {
        const key = selectionKey(field.field, nodeId)
        if (checked) next.add(key)
        else next.delete(key)
      })
      return next
    })
  }

  const permissionTags = useMemo(() => ({
    E: <Tag color={PERMISSION_META.E.color} icon={<Icon name="edit" size={12} />}>可编辑</Tag>,
    R: <Tag color={PERMISSION_META.R.color} icon={<Icon name="visibility" size={12} />}>只读</Tag>,
    H: <Tag color={PERMISSION_META.H.color} icon={<Icon name="lock" size={12} />}>隐藏</Tag>,
  }), [])

  const columns: ColumnsType<FieldRow> = [
    {
      title: '字段',
      dataIndex: 'field',
      fixed: 'left',
      width: 190,
      render: (_value, row) => {
        const rowKeys = permissionNodes.map((node) => selectionKey(row.field, node.nodeId))
        const checkedCount = rowKeys.filter((key) => selected.has(key)).length
        return (
          <div className="permission-matrix-field">
            <Checkbox
              checked={checkedCount > 0 && checkedCount === rowKeys.length}
              indeterminate={checkedCount > 0 && checkedCount < rowKeys.length}
              disabled={disabled || rowKeys.length === 0}
              onChange={(event) => toggleRow(row.field, event.target.checked)}
            />
            <div>
              <strong>{row.label}</strong>
              <code>{row.field}</code>
              <Tag>{row.group}</Tag>
            </div>
          </div>
        )
      },
    },
    ...permissionNodes.map((node) => {
      const columnKeys = visibleFields.map((field) => selectionKey(field.field, node.nodeId))
      const checkedCount = columnKeys.filter((key) => selected.has(key)).length
      return {
        title: (
          <div className="permission-matrix-node">
            <Checkbox
              checked={columnKeys.length > 0 && checkedCount === columnKeys.length}
              indeterminate={checkedCount > 0 && checkedCount < columnKeys.length}
              disabled={disabled || columnKeys.length === 0}
              onChange={(event) => toggleColumn(node.nodeId, event.target.checked)}
            />
            <span>{node.nodeName}</span>
            {!explicitByNode.get(node.nodeId) && (
              <Tooltip title="该节点尚未启用显式权限，运行时沿用旧配置。首次设置审批节点权限后，未列出的字段默认只读。">
                <Tag>沿用旧配置</Tag>
              </Tooltip>
            )}
          </div>
        ),
        key: node.nodeId,
        width: 112,
        align: 'center' as const,
        render: (_value: unknown, row: FieldRow) => {
          const current = effectivePermission(node, row.field)
          const key = selectionKey(row.field, node.nodeId)
          const active = selected.has(key)
          return (
            <button
              type="button"
              aria-label={`${row.label} · ${node.nodeName} · ${PERMISSION_META[current].text}`}
              ref={initialTarget?.field === row.field && initialTarget.nodeId === node.nodeId && active
                ? targetCell
                : undefined}
              aria-pressed={active}
              onClick={(event) => {
                if (event.detail === 0) setSelected(new Set([key]))
              }}
              className={`permission-matrix-cell${active ? ' is-selected' : ''} is-${current.toLowerCase()}`}
              disabled={disabled}
              onMouseDown={(event) =>
                onCellMouseDown(
                  event,
                  visibleFields.findIndex((item) => item.field === row.field),
                  permissionNodes.findIndex((item) => item.nodeId === node.nodeId),
                )
              }
              onMouseEnter={() =>
                onCellMouseEnter(
                  visibleFields.findIndex((item) => item.field === row.field),
                  permissionNodes.findIndex((item) => item.nodeId === node.nodeId),
                )
              }
              onDoubleClick={() => {
                if (disabled) return
                const order: PermissionValue[] = computedFields?.has(row.field) ? ['R', 'H'] : ['E', 'R', 'H']
                const next = order[(order.indexOf(current) + 1) % order.length]
                patchPermissions(
                  new Map([[node.nodeId, new Map([[row.field, next]])]]),
                )
              }}
            >
              {permissionTags[current]}
            </button>
          )
        },
      }
    }),
  ]

  return (
    <Drawer
      width="min(1120px, 96vw)"
      open={open}
      title="权限矩阵"
      afterOpenChange={(visible) => {
        if (visible) targetCell.current?.scrollIntoView?.({ block: 'nearest', inline: 'center' })
      }}
      onClose={onClose}
      destroyOnHidden
    >
      <Alert
        type="info"
        showIcon
        message="选择单格、整行、整列或拖拽矩形后批量应用；不覆盖节点其他属性。"
        description="沿用旧配置时普通字段可编辑；首次设置审批节点权限后，未明确设置的字段默认只读。仅查看不写入权限；双击可切换状态。"
        style={{ marginBottom: 12 }}
      />
      <div className="permission-matrix-toolbar">
        <Input.Search
          allowClear
          aria-label="搜索权限矩阵字段"
          placeholder="搜索字段名称、编码或分组"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
          style={{ width: 230 }}
        />
        <Select
          allowClear
          aria-label="按字段组筛选"
          placeholder="全部字段组"
          value={groupFilter || undefined}
          options={groupOptions}
          onChange={(value) => setGroupFilter(value || '')}
          style={{ width: 140 }}
        />
        <span className="v-meta">
          可见 {visibleFields.length} / 全部 {fields.length}，已选 {selected.size} 格
        </span>
        <Space>
          {plans.map(({ permission, patches, changed }) => (
            <Button
              key={permission}
              disabled={disabled || changed === 0}
              onClick={() => patchPermissions(patches)}
            >
              设为{PERMISSION_META[permission].text}
            </Button>
          ))}
          <Button disabled={selected.size === 0} onClick={() => setSelected(new Set())}>
            清空选择
          </Button>
        </Space>
      </div>
      {selected.size > 0 && (
        <div role="status">
          {plans.map(({ permission, changed, skipped }) =>
            `${PERMISSION_META[permission].text}变更 ${changed} 格，跳过 ${skipped.size} 格`,
          ).join(' · ')}
          {skippedLabels.length > 0 && `（只读计算字段：${skippedLabels.join('、')}）`}
        </div>
      )}
      <div className="permission-matrix-copy">
        <strong>复制节点权限</strong>
        <Select
          aria-label="权限复制来源节点"
          placeholder="来源节点"
          value={copySource || undefined}
          options={permissionNodes.map((node) => ({ value: node.nodeId, label: node.nodeName }))}
          onChange={setCopySource}
          style={{ width: 180 }}
        />
        <Select
          mode="multiple"
          aria-label="权限复制目标节点"
          placeholder="目标节点"
          value={copyTargets}
          options={permissionNodes.map((node) => ({ value: node.nodeId, label: node.nodeName }))}
          onChange={setCopyTargets}
          style={{ minWidth: 260 }}
        />
        <Button
          disabled={disabled || !copyPlan?.changed}
          onClick={() => copyPlan && patchPermissions(copyPlan.patches)}
        >
          复制
        </Button>
        {copyPlan && copyTargets.length > 0 && <span>将变更 {copyPlan.changed} 格</span>}
      </div>
      {permissionNodes.length === 0 || fields.length === 0 ? (
        <Alert
          type="warning"
          showIcon
          message={fields.length === 0 ? '表单暂无业务字段' : '当前没有支持字段权限的节点'}
        />
      ) : (
        <Table
          className="permission-matrix-table"
          rowKey="field"
          size="small"
          bordered
          sticky
          tableLayout="fixed"
          pagination={false}
          virtual={visibleFields.length * permissionNodes.length > 800}
          dataSource={visibleFields}
          columns={columns}
          scroll={{ x: 190 + permissionNodes.length * 112, y: 520 }}
        />
      )}
    </Drawer>
  )
}
