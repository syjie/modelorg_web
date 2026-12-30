import { useEffect, useMemo, useState, type CSSProperties, type DragEvent, type ReactNode } from 'react'
import { Button, Tooltip } from 'antd'

import Icon from '../../../components/icons'
import type { ProcessFormRule } from '../../../types/process'
import {
  getRuleField,
  getRuleTitle,
} from '../../../utils/process/formJson'
import {
  dissolveLayoutNode,
  getFormLayoutDeviceSettings,
  moveLayoutNodeBefore,
  moveLayoutNodeToContainer,
  updateLayoutNodeSpan,
  type FormLayout,
  type FormLayoutNode,
} from '../../../utils/process/formLayout'

interface FormLayoutCanvasProps {
  layout: FormLayout
  rules: ProcessFormRule[]
  disabled: boolean
  device: 'desktop' | 'mobile'
  selectedField: string | null
  activeContainerId: string | null
  showHierarchy: boolean
  onChange: (next: FormLayout) => void
  onSelectField: (field: string | null) => void
  onSelectContainer: (containerId: string | null) => void
  onDeleteField: (rule: ProcessFormRule) => void
  onDuplicateField: (rule: ProcessFormRule) => void
  onAddField: (fieldType: string, containerId: string | null) => void
  renderPreview: (rule: ProcessFormRule) => ReactNode
}

interface ResizeState {
  id: string
  startX: number
  startSpan: number
}

const spanStyle = (
  node: FormLayoutNode,
  device: 'desktop' | 'mobile',
  columns: number,
): CSSProperties => ({
  gridColumn: `span ${
    device === 'mobile'
      ? Math.max(1, Math.min(columns, node.mobileSpan ?? columns))
      : Math.max(1, Math.min(24, node.span ?? 24))
  }`,
  minWidth: 0,
})

const dragIdFrom = (event: DragEvent<HTMLElement>): string =>
  event.dataTransfer.getData('application/x-form-layout-node')

const FIELD_DRAG_TYPE = 'application/x-form-field-type'

const hasFieldDrag = (event: DragEvent<HTMLElement>): boolean =>
  Array.from(event.dataTransfer.types).includes(FIELD_DRAG_TYPE)

const parentContainerOf = (
  nodes: FormLayoutNode[],
  targetId: string,
  parentId: string | null = null,
): string | null | undefined => {
  for (const node of nodes) {
    if (node.id === targetId) return parentId
    if (node.type === 'tabs' || node.type === 'steps') {
      for (const section of node.sections) {
        const found = parentContainerOf(section.children, targetId, section.id)
        if (found !== undefined) return found
      }
    } else if (node.type === 'table') {
      for (const column of node.columns) {
        const found = parentContainerOf(column.children, targetId, column.id)
        if (found !== undefined) return found
      }
    } else if (node.type !== 'field') {
      const found = parentContainerOf(node.children, targetId, node.id)
      if (found !== undefined) return found
    }
  }
  return undefined
}

function nodeKindLabel(node: FormLayoutNode): string {
  switch (node.type) {
    case 'field':
      return `字段 ${node.field}`
    case 'grid':
      return '栅格'
    case 'group':
      return `分组：${node.title}`
    case 'collapse':
      return `折叠面板：${node.title}`
    case 'tabs':
      return '标签页'
    case 'steps':
      return '分步骤'
    case 'table':
      return '表格布局'
  }
}

/** 容器布局画布：编辑栅格、容器、拖放与层级树。 */
export default function FormLayoutCanvas({
  layout,
  rules,
  disabled,
  device,
  selectedField,
  activeContainerId,
  showHierarchy,
  onChange,
  onSelectField,
  onSelectContainer,
  onDeleteField,
  onDuplicateField,
  onAddField,
  renderPreview,
}: FormLayoutCanvasProps) {
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dropTargetId, setDropTargetId] = useState<string | null>(null)
  const [resize, setResize] = useState<ResizeState | null>(null)
  const ruleByField = useMemo(
    () => new Map(
      rules
        .map((rule) => [getRuleField(rule), rule] as const)
        .filter((item): item is readonly [string, ProcessFormRule] => Boolean(item[0])),
    ),
    [rules],
  )
  const deviceSettings = useMemo(
    () => getFormLayoutDeviceSettings(layout, device),
    [device, layout],
  )

  useEffect(() => {
    if (!resize || disabled) return
    const move = (event: MouseEvent) => {
      const delta = Math.round((event.clientX - resize.startX) / 36)
      onChange(updateLayoutNodeSpan(layout, resize.id, resize.startSpan + delta))
    }
    const stop = () => setResize(null)
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', stop)
    return () => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', stop)
    }
  }, [disabled, layout, onChange, resize])

  const startNodeDrag = (event: DragEvent<HTMLElement>, nodeId: string) => {
    if (disabled) {
      event.preventDefault()
      return
    }
    event.stopPropagation()
    setDraggingId(nodeId)
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('application/x-form-layout-node', nodeId)
  }

  const dropBefore = (event: DragEvent<HTMLElement>, targetId: string) => {
    event.preventDefault()
    event.stopPropagation()
    const fieldType = event.dataTransfer.getData(FIELD_DRAG_TYPE)
    const sourceId = draggingId || dragIdFrom(event)
    setDraggingId(null)
    setDropTargetId(null)
    if (fieldType) {
      const containerId = parentContainerOf(layout.nodes, targetId)
      if (!disabled && containerId !== undefined) onAddField(fieldType, containerId)
      return
    }
    if (!sourceId || sourceId === targetId || disabled) return
    onChange(moveLayoutNodeBefore(layout, sourceId, targetId))
  }

  const dropInto = (event: DragEvent<HTMLElement>, targetId: string | null) => {
    event.preventDefault()
    event.stopPropagation()
    const fieldType = event.dataTransfer.getData(FIELD_DRAG_TYPE)
    const sourceId = draggingId || dragIdFrom(event)
    setDraggingId(null)
    setDropTargetId(null)
    if (fieldType) {
      if (!disabled) onAddField(fieldType, targetId)
      return
    }
    if (!sourceId || sourceId === targetId || disabled) return
    onChange(moveLayoutNodeToContainer(layout, sourceId, targetId))
  }

  const dropProps = (targetId: string) => ({
    onDragOver: (event: DragEvent<HTMLElement>) => {
      if (disabled || (!draggingId && !hasFieldDrag(event))) return
      event.preventDefault()
      event.stopPropagation()
      setDropTargetId(targetId)
    },
    onDragLeave: () => {
      if (dropTargetId === targetId) setDropTargetId(null)
    },
  })

  const renderTree = (nodes: FormLayoutNode[], depth = 0): ReactNode => (
    <ul className="fd-layout-tree-list" style={{ paddingLeft: depth ? 16 : 0 }}>
      {nodes.map((node) => (
        <li key={node.id} data-layout-tree-node={node.id}>
          <span>{nodeKindLabel(node)}</span>
          {!disabled && node.type !== 'field' && (
            <Button
              type="link"
              size="small"
              onClick={() => onChange(dissolveLayoutNode(layout, node.id))}
            >
              移出
            </Button>
          )}
          {node.type === 'tabs' || node.type === 'steps'
            ? node.sections.map((section) => (
                <div key={section.id}>
                  <span className="fd-layout-tree-section">{section.title}</span>
                  {renderTree(section.children, depth + 1)}
                </div>
              ))
            : node.type === 'table'
              ? node.columns.map((column) => (
                  <div key={column.id}>
                    <span className="fd-layout-tree-section">{column.title}</span>
                    {renderTree(column.children, depth + 1)}
                  </div>
                ))
              : node.type === 'field'
                ? null
                : renderTree(node.children, depth + 1)}
        </li>
      ))}
    </ul>
  )

  const renderNode = (node: FormLayoutNode, inGrid = false): ReactNode => {
    const dragHandle = (
      <span
        className="fd-layout-drag-handle"
        draggable={!disabled}
        onDragStart={(event) => startNodeDrag(event, node.id)}
        onDragEnd={() => {
          setDraggingId(null)
          setDropTargetId(null)
        }}
        title="拖动布局节点"
      >
        <Icon name="drag_indicator" size={15} />
      </span>
    )
    const resizeHandle = inGrid && device === 'desktop' ? (
      <span
        className="fd-layout-resize-handle"
        role="separator"
        aria-label={`调整${nodeKindLabel(node)}列宽`}
        onMouseDown={(event) => {
          if (disabled) return
          event.preventDefault()
          setResize({ id: node.id, startX: event.clientX, startSpan: node.span ?? 24 })
        }}
      />
    ) : null

    if (node.type === 'field') {
      const rule = ruleByField.get(node.field)
      if (!rule) {
        return (
          <div
            className="fd-layout-field is-missing"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => dropBefore(event, node.id)}
          >
            缺失字段 {node.field}
          </div>
        )
      }
      const active = selectedField === node.field
      return (
        <div
          data-form-field={node.field}
          className={`fd-layout-field${active ? ' is-active' : ''}`}
          draggable={!disabled}
          onDragStart={(event) => startNodeDrag(event, node.id)}
          onDragEnd={() => setDraggingId(null)}
          onDragOver={(event) => {
            if (!disabled && draggingId && draggingId !== node.id) event.preventDefault()
          }}
          onDrop={(event) => dropBefore(event, node.id)}
          onClick={(event) => {
            event.stopPropagation()
            onSelectField(node.field)
            onSelectContainer(null)
          }}
        >
          <div className="fd-layout-field-head">
            {dragHandle}
            <strong>{getRuleTitle(rule)}</strong>
            <span className="fd-field-key">{node.field}</span>
            {inGrid && <span className="fd-layout-span">{node.span ?? 24}/24</span>}
            <span className="fd-layout-field-actions">
              <Tooltip title="复制字段">
                <Button
                  type="text"
                  size="small"
                  disabled={disabled}
                  aria-label={`复制${getRuleTitle(rule)}`}
                  icon={<Icon name="link" size={14} />}
                  onClick={(event) => {
                    event.stopPropagation()
                    onDuplicateField(rule)
                  }}
                />
              </Tooltip>
              <Tooltip title="删除字段">
                <Button
                  type="text"
                  size="small"
                  danger
                  disabled={disabled}
                  aria-label={`删除${getRuleTitle(rule)}`}
                  icon={<Icon name="delete" size={14} />}
                  onClick={(event) => {
                    event.stopPropagation()
                    onDeleteField(rule)
                  }}
                />
              </Tooltip>
            </span>
          </div>
          <div className="fd-layout-field-preview" onClick={(event) => event.stopPropagation()}>
            {renderPreview(rule)}
          </div>
          {resizeHandle}
        </div>
      )
    }

    const containerClass = `fd-layout-container fd-layout-${node.type}${activeContainerId === node.id ? ' is-active' : ''}${dropTargetId === node.id ? ' is-drop-target' : ''}`
    const children = 'children' in node ? node.children : []
    const header = (
      <div className="fd-layout-container-head">
        {dragHandle}
        <strong>{nodeKindLabel(node)}</strong>
        {inGrid && <span className="fd-layout-span">{node.span ?? 24}/24</span>}
        <Button
          type="text"
          size="small"
          disabled={disabled}
          onClick={(event) => {
            event.stopPropagation()
            onSelectContainer(node.id)
            onSelectField(null)
          }}
        >
          设为拖入目标
        </Button>
        <Button
          type="link"
          size="small"
          disabled={disabled}
          onClick={(event) => {
            event.stopPropagation()
            onChange(dissolveLayoutNode(layout, node.id))
          }}
        >
          移出容器
        </Button>
      </div>
    )

    if (node.type === 'grid') {
      return (
        <div
          className={containerClass}
          onDragOver={dropProps(node.id).onDragOver}
          onDragLeave={dropProps(node.id).onDragLeave}
          onDrop={(event) => dropInto(event, node.id)}
        >
          {header}
          <div
            className="fd-layout-grid-preview"
            style={{
              gridTemplateColumns: `repeat(${deviceSettings.columns}, minmax(0, 1fr))`,
              gap: deviceSettings.gap,
            }}
          >
            {node.children.map((child) => (
              <div
                key={child.id}
                style={spanStyle(child, device, deviceSettings.columns)}
                onDrop={(event) => dropBefore(event, child.id)}
              >
                {renderNode(child, true)}
              </div>
            ))}
            {node.children.length === 0 && (
              <div className="fd-layout-drop-hint">拖动字段或其他节点到这里（24 列栅格）</div>
            )}
          </div>
          {resizeHandle}
        </div>
      )
    }

    if (node.type === 'tabs' || node.type === 'steps') {
      return (
        <div
          className={containerClass}
          onDragOver={dropProps(node.id).onDragOver}
          onDragLeave={dropProps(node.id).onDragLeave}
          onDrop={(event) => dropInto(event, node.id)}
        >
          {header}
          <div className="fd-layout-sections">
            {node.sections.map((section) => (
              <section
                key={section.id}
                className={`fd-layout-section${dropTargetId === section.id ? ' is-drop-target' : ''}`}
                onDragOver={dropProps(section.id).onDragOver}
                onDragLeave={dropProps(section.id).onDragLeave}
                onDrop={(event) => dropInto(event, section.id)}
              >
                <div className="fd-layout-section-title">{section.title}</div>
                {section.children.map((child) => (
                  <div key={child.id}>{renderNode(child)}</div>
                ))}
                {section.children.length === 0 && (
                  <div className="fd-layout-drop-hint">拖入此分区</div>
                )}
              </section>
            ))}
          </div>
          {resizeHandle}
        </div>
      )
    }

    if (node.type === 'table') {
      return (
        <div
          className={containerClass}
          onDragOver={dropProps(node.id).onDragOver}
          onDragLeave={dropProps(node.id).onDragLeave}
          onDrop={(event) => dropInto(event, node.id)}
        >
          {header}
          <table className="fd-layout-table-preview">
            <thead>
              <tr>
                {node.columns.map((column) => (
                  <th key={column.id} style={{ width: column.width }}>{column.title}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                {node.columns.map((column) => (
                  <td
                    key={column.id}
                    className={dropTargetId === column.id ? 'is-drop-target' : ''}
                    onDragOver={dropProps(column.id).onDragOver}
                    onDragLeave={dropProps(column.id).onDragLeave}
                    onDrop={(event) => dropInto(event, column.id)}
                  >
                    {column.children.map((child) => (
                      <div key={child.id}>{renderNode(child)}</div>
                    ))}
                    {column.children.length === 0 && (
                      <div className="fd-layout-drop-hint">拖入单元格</div>
                    )}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
          {resizeHandle}
        </div>
      )
    }

    return (
      <div
        className={containerClass}
        onDragOver={dropProps(node.id).onDragOver}
        onDragLeave={dropProps(node.id).onDragLeave}
        onDrop={(event) => dropInto(event, node.id)}
      >
        {header}
        <div className="fd-layout-container-body">
          {children.map((child) => (
            <div key={child.id}>{renderNode(child)}</div>
          ))}
          {children.length === 0 && (
            <div className="fd-layout-drop-hint">拖动字段或其他节点到这里</div>
          )}
        </div>
        {resizeHandle}
      </div>
    )
  }

  return (
    <div className={`fd-layout-canvas${device === 'mobile' ? ' is-mobile' : ''}`}>
      {showHierarchy && (
        <aside className="fd-layout-hierarchy" aria-label="容器层级树">
          <div className="fd-layout-hierarchy-title">容器层级树</div>
          {layout.nodes.length > 0 ? renderTree(layout.nodes) : (
            <span className="v-meta">暂无布局节点</span>
          )}
        </aside>
      )}
      <div
        className={`fd-layout-root-drop${dropTargetId === ROOT_DROP ? ' is-drop-target' : ''}`}
        onDragOver={(event) => {
          if (disabled || (!draggingId && !hasFieldDrag(event))) return
          event.preventDefault()
          setDropTargetId(ROOT_DROP)
        }}
        onDragLeave={() => {
          if (dropTargetId === ROOT_DROP) setDropTargetId(null)
        }}
        onDrop={(event) => dropInto(event, null)}
      >
        {layout.nodes.length === 0 ? (
          <div className="fd-layout-drop-hint">拖动字段或容器到根布局</div>
        ) : layout.nodes.map((node) => (
          <div
            key={node.id}
            className={dropTargetId === node.id ? 'fd-layout-root-child is-drop-target' : 'fd-layout-root-child'}
            onDragOver={(event) => {
              if (!disabled && draggingId && draggingId !== node.id) event.preventDefault()
            }}
            onDrop={(event) => dropBefore(event, node.id)}
          >
            {renderNode(node)}
          </div>
        ))}
      </div>
    </div>
  )
}

const ROOT_DROP = '__layout_root__'
