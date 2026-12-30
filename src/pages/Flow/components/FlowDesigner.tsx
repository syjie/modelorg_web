import { useMemo, useRef } from 'react'
import { App, Tooltip } from 'antd'

import type { EntityListItem } from '../../../api/entity'
import type { DeptOption, RoleDTO, UserOption } from '../../../api/system'
import Icon from '../../../components/icons'
import type { ProcessFormJson } from '../../../types/process'
import { getFormFieldDescriptors } from '../../../utils/process/formJson'
import type {
  FlowEdgePoint,
  FlowGraphNode,
  FlowNodeKey,
  FlowReferenceFocus,
} from '../../../utils/process/flowDesign'
import {
  FLOW_NODE_PALETTE,
  FLOW_NODE_TYPE_META,
  addFlowNode,
  arrangeFlowNodesByDirection,
  deleteFlowNode,
  deleteFlowEdge,
  getFlowLayoutDirection,
  getFlowEdges,
  getSecondFlowNodeId,
  normalizeFlowEdgeRoutes,
  setNodeNextTarget,
} from '../../../utils/process/flowDesign'
import FlowCanvas from './FlowCanvas'
import FlowNodeInspector from './FlowNodeInspector'
import type {
  FlowSimulationEdgeState,
  FlowSimulationNodeState,
} from '../../../utils/process/flowSimulation'

interface FlowDesignerProps {
  computedFields?: ReadonlySet<string>
  currentFlowId?: number
  nodes: FlowGraphNode[]
  formJson: ProcessFormJson
  users: UserOption[]
  depts: DeptOption[]
  roles: RoleDTO[]
  entities?: EntityListItem[]
  disabled?: boolean
  selectedNodeId: string | null
  errorNodeIds?: string[]
  simulationNodeStates?: FlowSimulationNodeState
  simulationEdgeStates?: FlowSimulationEdgeState
  referenceFocus?: FlowReferenceFocus
  onSelectNode: (nodeId: string | null) => void
  onChange: (nodes: FlowGraphNode[], coalesceKey?: string) => void
}

/** 流程设计器：节点面板、可视化画布与属性配置 */
export default function FlowDesigner({
  computedFields,
  currentFlowId,
  nodes,
  formJson,
  users,
  depts,
  roles,
  entities = [],
  disabled = false,
  selectedNodeId,
  errorNodeIds = [],
  simulationNodeStates,
  simulationEdgeStates,
  referenceFocus,
  onSelectNode,
  onChange,
}: FlowDesignerProps) {
  const { message } = App.useApp()
  const selectedNode = nodes.find((node) => node.nodeId === selectedNodeId) || null
  const gestureSequenceRef = useRef(0)
  const nodeGestureKeyRef = useRef<string | null>(null)
  const edgeGestureKeyRef = useRef<string | null>(null)

  const nextGestureKey = (kind: string, targetId: string) => {
    gestureSequenceRef.current += 1
    return `${kind}:${targetId}:${Date.now()}:${gestureSequenceRef.current}`
  }

  const descriptors = useMemo(() => getFormFieldDescriptors(formJson), [formJson])
  const fieldLabelMap = useMemo(
    () => new Map(descriptors.map((item) => [item.field, item.label])),
    [descriptors],
  )
  const userNameMap = useMemo(
    () => new Map(users.map((user) => [String(user.id), user.nickname || user.username])),
    [users],
  )
  const roleNameMap = useMemo(
    () => new Map(roles.map((role) => [String(role.id), role.name])),
    [roles],
  )
  const deptNameMap = useMemo(
    () => new Map(depts.map((dept) => [String(dept.id), dept.name])),
    [depts],
  )

  const handleAddNode = (type: FlowNodeKey, afterNodeId?: string) => {
    if (disabled) return
    if ((type === 'start' || type === 'end') && nodes.some((node) => node.type === type)) {
      message.info(`${FLOW_NODE_TYPE_META[type].label}节点已存在`)
      return
    }
    const result = addFlowNode(nodes, type, {
      afterNodeId: afterNodeId ?? selectedNode?.nodeId,
    })
    if (!result.addedNodeId) return
    onChange(result.nodes)
    onSelectNode(result.addedNodeId)
  }

  const reflowIfDirectionChanged = (
    previousNodes: FlowGraphNode[],
    nextNodes: FlowGraphNode[],
    secondPosition?: FlowEdgePoint,
  ): FlowGraphNode[] => {
    const previousDirection = getFlowLayoutDirection(previousNodes)
    const nextDirection = getFlowLayoutDirection(nextNodes)
    if (previousDirection === nextDirection) return nextNodes
    const secondNodeId = getSecondFlowNodeId(nextNodes)
    return arrangeFlowNodesByDirection(nextNodes, nextDirection, {
      nodeId: secondNodeId || undefined,
      position: secondPosition,
    })
  }

  const handleDeleteNode = (nodeId: string) => {
    if (disabled) return
    const next = deleteFlowNode(nodes, nodeId)
    onChange(reflowIfDirectionChanged(nodes, next))
    if (selectedNodeId === nodeId) {
      const fallback = next.find((node) => node.type === 'approval') || next[0]
      onSelectNode(fallback?.nodeId || null)
    }
  }

  const handleMoveNode = (nodeId: string, x: number, y: number) => {
    if (disabled) return
    if (!nodeGestureKeyRef.current) {
      nodeGestureKeyRef.current = nextGestureKey('node', nodeId)
    }
    const gestureKey = nodeGestureKeyRef.current
    onChange(
      nodes.map((node) =>
        node.nodeId === nodeId ? { ...node, nodeX: x, nodeY: y } : node,
      ),
      gestureKey,
    )
  }

  const handleMoveNodeEnd = (
    nodeId: string,
    x: number,
    y: number,
    originX: number,
    originY: number,
  ) => {
    if (disabled) return
    const gestureKey =
      nodeGestureKeyRef.current || nextGestureKey('node', nodeId)
    nodeGestureKeyRef.current = null
    const finalNodes = nodes.map((node) =>
      node.nodeId === nodeId ? { ...node, nodeX: x, nodeY: y } : node,
    )
    const previousNodes = nodes.map((node) =>
      node.nodeId === nodeId ? { ...node, nodeX: originX, nodeY: originY } : node,
    )
    const secondNodeId = getSecondFlowNodeId(finalNodes)
    const next =
      nodeId === secondNodeId
        ? reflowIfDirectionChanged(previousNodes, finalNodes, { x, y })
        : finalNodes
    if (next !== finalNodes) onChange(next, gestureKey)
  }

  const handleConnect = (sourceNodeId: string, targetNodeId: string) => {
    if (disabled || sourceNodeId === targetNodeId) return
    const source = nodes.find((node) => node.nodeId === sourceNodeId)
    const target = nodes.find((node) => node.nodeId === targetNodeId)
    if (!source || !target || source.type === 'condition' || source.type === 'end') return
    if (target.type === 'start') return
    const next = setNodeNextTarget(nodes, sourceNodeId, targetNodeId)
    onChange(
      source.type === 'start' ? reflowIfDirectionChanged(nodes, next) : next,
    )
  }

  const handleMoveEdge = (
    edgeId: string,
    sourceNodeId: string,
    bend: FlowEdgePoint | null,
  ) => {
    if (disabled) return
    if (!edgeGestureKeyRef.current) {
      edgeGestureKeyRef.current = nextGestureKey('edge', edgeId)
    }
    const gestureKey = edgeGestureKeyRef.current
    onChange(
      nodes.map((node) => {
        if (node.nodeId !== sourceNodeId) return node
        const routes = normalizeFlowEdgeRoutes(node.extra.edgeRoutes)
        if (bend) {
          routes[edgeId] = { ...routes[edgeId], bend }
        } else {
          delete routes[edgeId]
        }
        const extra = { ...node.extra }
        if (Object.keys(routes).length > 0) {
          extra.edgeRoutes = routes
        } else {
          delete extra.edgeRoutes
        }
        return { ...node, extra }
      }),
      gestureKey,
    )
  }

  const handleMoveEdgeEnd = () => {
    edgeGestureKeyRef.current = null
  }

  const handleDeleteEdge = (edgeId: string, sourceNodeId: string) => {
    if (disabled) return
    const edge = getFlowEdges(nodes).find(
      (item) => item.id === edgeId && item.source === sourceNodeId,
    )
    if (!edge) return
    onChange(deleteFlowEdge(nodes, edge))
  }

  return (
    <div className="flow-designer-shell">
      <aside className="flow-designer-side">
        <div className="flow-designer-section">
          <div className="flow-designer-section-title">添加节点</div>
          <div className="flow-palette">
            {FLOW_NODE_PALETTE.map((item) => {
              const exists =
                (item.type === 'start' || item.type === 'end') &&
                nodes.some((node) => node.type === item.type)
              const meta = FLOW_NODE_TYPE_META[item.type]
              return (
                <Tooltip key={item.type} title={exists ? `${item.label}节点已存在` : item.hint}>
                  <button
                    type="button"
                    className="flow-palette-item"
                    disabled={disabled || exists}
                    draggable={!disabled && !exists}
                    aria-label={`添加${item.label}节点`}
                    onDragStart={(event) => {
                      event.dataTransfer.setData('application/x-flow-node', item.type)
                      event.dataTransfer.setData('text/plain', item.type)
                      event.dataTransfer.effectAllowed = 'copy'
                    }}
                    onClick={() => handleAddNode(item.type)}
                  >
                    <span
                      className="flow-palette-icon"
                      style={{ color: meta.color, background: meta.background }}
                    >
                      <Icon name={item.icon} size={16} />
                    </span>
                    <span>{item.label}</span>
                  </button>
                </Tooltip>
              )
            })}
          </div>
        </div>

      </aside>

      <section className="flow-designer-canvas">
        <FlowCanvas
          nodes={nodes}
          selectedNodeId={selectedNodeId}
          errorNodeIds={errorNodeIds}
          simulationNodeStates={simulationNodeStates}
          simulationEdgeStates={simulationEdgeStates}
          disabled={disabled}
          fieldLabelMap={fieldLabelMap}
          userNameMap={userNameMap}
          roleNameMap={roleNameMap}
          deptNameMap={deptNameMap}
          onSelectNode={(nodeId) => onSelectNode(nodeId)}
          onMoveNode={handleMoveNode}
          onMoveNodeEnd={handleMoveNodeEnd}
          onDeleteNode={handleDeleteNode}
          onAddNodeAfter={(nodeId, type) => handleAddNode(type, nodeId)}
          onConnect={handleConnect}
          onMoveEdge={handleMoveEdge}
          onMoveEdgeEnd={handleMoveEdgeEnd}
          onDeleteEdge={handleDeleteEdge}
          onDropNode={(type, x, y) => {
            if (disabled) return
            const result = addFlowNode(nodes, type, { x, y })
            if (!result.addedNodeId) {
              message.info(`${FLOW_NODE_TYPE_META[type].label}节点已存在`)
              return
            }
            onChange(reflowIfDirectionChanged(nodes, result.nodes, { x, y }))
            onSelectNode(result.addedNodeId)
          }}
        />
      </section>

      <FlowNodeInspector
        computedFields={computedFields}
        node={selectedNode}
        nodes={nodes}
        formJson={formJson}
        users={users}
        depts={depts}
        roles={roles}
        entities={entities}
        currentFlowId={currentFlowId}
        disabled={disabled}
        referenceFocus={referenceFocus}
        onNodesChange={onChange}
        onDeleteNode={handleDeleteNode}
        onAddNodeAfter={(type) => handleAddNode(type, selectedNode?.nodeId)}
      />
    </div>
  )
}
