import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { Popconfirm, Tooltip } from 'antd'

import { hasVisibleDesignOverlay } from '../../../utils/designOverlay'
import Icon from '../../../components/icons'
import type {
  FlowCanvasEdge,
  FlowEdgePoint,
  FlowGraphNode,
  FlowNodeKey,
} from '../../../utils/process/flowDesign'
import {
  FLOW_NODE_TYPE_META,
  getFlowEdges,
  getFlowNodeSize,
  getNodeSummary,
} from '../../../utils/process/flowDesign'

export const FLOW_NODE_WIDTH = 168
export const FLOW_NODE_HEIGHT = 64

const STAGE_PADDING = 40
const FIT_MARGIN = 12
const MIN_FIT_SCALE = 0.25
const SIMULATION_STATE_TEXT: Record<string, string> = {
  passed: '已走',
  current: '当前',
  not_taken: '未走',
  uncertain: '无法确定',
}

interface FlowCanvasProps {
  nodes: FlowGraphNode[]
  selectedNodeId: string | null
  errorNodeIds?: string[]
  simulationNodeStates?: Record<string, string>
  simulationEdgeStates?: Record<string, string>
  disabled?: boolean
  fieldLabelMap: Map<string, string>
  userNameMap: Map<string, string>
  roleNameMap: Map<string, string>
  deptNameMap: Map<string, string>
  onSelectNode: (nodeId: string | null) => void
  onMoveNode: (nodeId: string, x: number, y: number) => void
  onMoveNodeEnd?: (
    nodeId: string,
    x: number,
    y: number,
    originX: number,
    originY: number,
  ) => void
  onDeleteNode: (nodeId: string) => void
  onAddNodeAfter?: (nodeId: string, type: FlowNodeKey) => void
  onConnect?: (sourceNodeId: string, targetNodeId: string) => void
  onMoveEdge?: (edgeId: string, sourceNodeId: string, bend: FlowEdgePoint | null) => void
  onMoveEdgeEnd?: (edgeId: string, sourceNodeId: string) => void
  onDeleteEdge?: (edgeId: string, sourceNodeId: string) => void
  onDropNode?: (type: FlowNodeKey, x: number, y: number) => void
}

interface DragState {
  nodeId: string
  startClientX: number
  startClientY: number
  originX: number
  originY: number
  lastX: number
  lastY: number
}

interface EdgeGeometry {
  path: string
  labelX: number
  labelY: number
  midX: number
  midY: number
}

interface EdgeDragState {
  edgeId: string
  sourceNodeId: string
  startClientX: number
  startClientY: number
  originX: number
  originY: number
}

interface ConnectionDragState {
  sourceNodeId: string
  startClientX: number
  startClientY: number
  pointerX: number
  pointerY: number
  moved: boolean
}

interface FitState {
  scale: number
  offsetX: number
  offsetY: number
}

const DEFAULT_FIT: FitState = { scale: 1, offsetX: 0, offsetY: 0 }

const computeFitState = (
  contentWidth: number,
  contentHeight: number,
  viewportWidth: number,
  viewportHeight: number,
): FitState => {
  if (!contentWidth || !contentHeight || !viewportWidth || !viewportHeight) return DEFAULT_FIT
  const availableWidth = Math.max(1, viewportWidth - FIT_MARGIN * 2)
  const availableHeight = Math.max(1, viewportHeight - FIT_MARGIN * 2)
  const scale = Math.max(
    MIN_FIT_SCALE,
    Math.min(1, availableWidth / contentWidth, availableHeight / contentHeight),
  )
  return {
    scale,
    offsetX: Math.max(0, (viewportWidth - contentWidth * scale) / 2),
    offsetY: Math.max(0, (viewportHeight - contentHeight * scale) / 2),
  }
}

const getNodePosition = (node: FlowGraphNode) => ({
  x: node.nodeX ?? 90,
  y: node.nodeY ?? 250,
})

const buildEdgeGeometry = (
  source: FlowGraphNode,
  target: FlowGraphNode,
  lineShape: FlowCanvasEdge['lineShape'],
  bendPoint?: FlowEdgePoint,
): EdgeGeometry => {
  const sourcePos = getNodePosition(source)
  const targetPos = getNodePosition(target)
  const sourceSize = getFlowNodeSize(source.type)
  const targetSize = getFlowNodeSize(target.type)
  const sourceRight = sourcePos.x + sourceSize.width
  const sourceCenterY = sourcePos.y + sourceSize.height / 2
  const targetLeft = targetPos.x
  const targetCenterY = targetPos.y + targetSize.height / 2
  const buildRoute = (
    startX: number,
    startY: number,
    endX: number,
    endY: number,
    autoPath: string,
    labelOffsetY: number,
  ): EdgeGeometry => {
    const midX = (startX + endX) / 2
    const midY = (startY + endY) / 2
    if (!bendPoint) {
      return {
        path: autoPath,
        labelX: midX,
        labelY: midY + labelOffsetY,
        midX,
        midY,
      }
    }
    return {
      path:
        lineShape === 'curve'
          ? `M ${startX} ${startY} Q ${2 * bendPoint.x - midX} ${2 * bendPoint.y - midY} ${endX} ${endY}`
          : `M ${startX} ${startY} L ${bendPoint.x} ${bendPoint.y} L ${endX} ${endY}`,
      labelX: bendPoint.x,
      labelY: bendPoint.y - 10,
      midX: bendPoint.x,
      midY: bendPoint.y,
    }
  }

  if (targetLeft >= sourceRight + 20) {
    const dx = Math.max(48, Math.min(140, (targetLeft - sourceRight) * 0.5))
    const startX = sourceRight
    const startY = sourceCenterY
    const endX = targetLeft
    const endY = targetCenterY
    const midX = startX + Math.max(28, Math.min(60, (endX - startX) / 2))
    const autoPath =
      lineShape === 'curve'
        ? `M ${startX} ${startY} C ${startX + dx} ${startY}, ${endX - dx} ${endY}, ${endX} ${endY}`
        : Math.abs(endY - startY) > 8
          ? `M ${startX} ${startY} L ${midX} ${startY} L ${midX} ${endY} L ${endX} ${endY}`
          : `M ${startX} ${startY} L ${endX} ${endY}`
    return buildRoute(
      startX,
      startY,
      endX,
      endY,
      autoPath,
      -10,
    )
  }

  if (targetPos.y >= sourcePos.y) {
    const startX = sourcePos.x + sourceSize.width / 2
    const startY = sourcePos.y + sourceSize.height
    const endX = targetPos.x + targetSize.width / 2
    const endY = targetPos.y
    const bend = Math.max(36, Math.min(80, Math.abs(endY - startY) * 0.45))
    const midY = startY + Math.max(28, Math.min(56, (endY - startY) / 2))
    const autoPath =
      lineShape === 'curve'
        ? `M ${startX} ${startY} C ${startX} ${startY + bend}, ${endX} ${endY - bend}, ${endX} ${endY}`
        : Math.abs(endX - startX) > 8
          ? `M ${startX} ${startY} L ${startX} ${midY} L ${endX} ${midY} L ${endX} ${endY}`
          : `M ${startX} ${startY} L ${endX} ${endY}`
    return buildRoute(
      startX,
      startY,
      endX,
      endY,
      autoPath,
      -8,
    )
  }

  const startX = sourcePos.x + sourceSize.width / 2
  const startY = sourcePos.y
  const endX = targetPos.x + targetSize.width / 2
  const endY = targetPos.y + targetSize.height
  const bend = Math.max(34, Math.min(76, Math.abs(startY - endY) * 0.45))
  const midY = startY - Math.max(28, Math.min(56, (startY - endY) / 2))
  const autoPath =
    lineShape === 'curve'
      ? `M ${startX} ${startY} C ${startX} ${startY - bend}, ${endX} ${endY + bend}, ${endX} ${endY}`
      : Math.abs(endX - startX) > 8
        ? `M ${startX} ${startY} L ${startX} ${midY} L ${endX} ${midY} L ${endX} ${endY}`
        : `M ${startX} ${startY} L ${endX} ${endY}`
  return buildRoute(
    startX,
    startY,
    endX,
    endY,
    autoPath,
    14,
  )
}

/** 流程画布：节点卡片、SVG 连线与拖拽定位 */
export default function FlowCanvas({
  nodes,
  selectedNodeId,
  errorNodeIds = [],
  simulationNodeStates,
  simulationEdgeStates,
  disabled = false,
  fieldLabelMap,
  userNameMap,
  roleNameMap,
  deptNameMap,
  onSelectNode,
  onMoveNode,
  onMoveNodeEnd,
  onDeleteNode,
  onAddNodeAfter,
  onConnect,
  onMoveEdge,
  onMoveEdgeEnd,
  onDeleteEdge,
  onDropNode,
}: FlowCanvasProps) {
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null)
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null)
  const [hoverEdgeId, setHoverEdgeId] = useState<string | null>(null)
  const [draggingEdgeId, setDraggingEdgeId] = useState<string | null>(null)
  const [connectingSourceId, setConnectingSourceId] = useState<string | null>(null)
  const [connectionPreview, setConnectionPreview] = useState<{
    sourceNodeId: string
    x: number
    y: number
  } | null>(null)
  const [connectionTargetId, setConnectionTargetId] = useState<string | null>(null)
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 })
  const [fit, setFit] = useState<FitState>(DEFAULT_FIT)
  const dragRef = useRef<DragState | null>(null)
  const edgeDragRef = useRef<EdgeDragState | null>(null)
  const connectionDragRef = useRef<ConnectionDragState | null>(null)
  const suppressPortClickRef = useRef(false)
  const moveNodeRef = useRef(onMoveNode)
  const moveNodeEndRef = useRef(onMoveNodeEnd)
  const moveEdgeRef = useRef(onMoveEdge)
  const moveEdgeEndRef = useRef(onMoveEdgeEnd)
  const connectRef = useRef(onConnect)
  const nodesRef = useRef(nodes)
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const scaleRef = useRef(fit.scale)
  scaleRef.current = fit.scale
  nodesRef.current = nodes

  useEffect(() => {
    moveNodeRef.current = onMoveNode
  }, [onMoveNode])

  useEffect(() => {
    moveNodeEndRef.current = onMoveNodeEnd
  }, [onMoveNodeEnd])

  useEffect(() => {
    moveEdgeRef.current = onMoveEdge
  }, [onMoveEdge])

  useEffect(() => {
    moveEdgeEndRef.current = onMoveEdgeEnd
  }, [onMoveEdgeEnd])

  useEffect(() => {
    connectRef.current = onConnect
  }, [onConnect])

  useEffect(() => {
    const handlePointerMove = (event: PointerEvent) => {
      const connectionDrag = connectionDragRef.current
      if (connectionDrag) {
        if (
          !connectionDrag.moved &&
          Math.hypot(
            event.clientX - connectionDrag.startClientX,
            event.clientY - connectionDrag.startClientY,
          ) >= 6
        ) {
          connectionDrag.moved = true
        }
        if (connectionDrag.moved) {
          const rect = stageRef.current?.getBoundingClientRect()
          const scale = scaleRef.current || 1
          const pointerX = rect
            ? Math.max(0, Math.round((event.clientX - rect.left) / scale))
            : event.clientX
          const pointerY = rect
            ? Math.max(0, Math.round((event.clientY - rect.top) / scale))
            : event.clientY
          connectionDrag.pointerX = pointerX
          connectionDrag.pointerY = pointerY
          setConnectionPreview({
            sourceNodeId: connectionDrag.sourceNodeId,
            x: pointerX,
            y: pointerY,
          })
          const element =
            typeof document.elementFromPoint === 'function'
              ? document.elementFromPoint(event.clientX, event.clientY)
              : null
          const targetNodeId =
            element?.closest<HTMLElement>('[data-node-id]')?.dataset.nodeId || ''
          const target = targetNodeId
            ? nodesRef.current.find((node) => node.nodeId === targetNodeId)
            : undefined
          const nextTargetId =
            target &&
            target.nodeId !== connectionDrag.sourceNodeId &&
            target.type !== 'start'
              ? target.nodeId
              : null
          setConnectionTargetId((current) =>
            current === nextTargetId ? current : nextTargetId,
          )
        }
        return
      }
      const edgeDrag = edgeDragRef.current
      if (edgeDrag) {
        const scale = scaleRef.current || 1
        const nextX = Math.max(
          0,
          Math.round(edgeDrag.originX + (event.clientX - edgeDrag.startClientX) / scale),
        )
        const nextY = Math.max(
          0,
          Math.round(edgeDrag.originY + (event.clientY - edgeDrag.startClientY) / scale),
        )
        moveEdgeRef.current?.(edgeDrag.edgeId, edgeDrag.sourceNodeId, {
          x: nextX,
          y: nextY,
        })
        return
      }
      const drag = dragRef.current
      if (!drag) return
      const scale = scaleRef.current || 1
      const nextX = Math.max(
        20,
        Math.round(drag.originX + (event.clientX - drag.startClientX) / scale),
      )
      const nextY = Math.max(
        20,
        Math.round(drag.originY + (event.clientY - drag.startClientY) / scale),
      )
      drag.lastX = nextX
      drag.lastY = nextY
      moveNodeRef.current(drag.nodeId, nextX, nextY)
    }
    const handlePointerUp = (event: PointerEvent) => {
      const connectionDrag = connectionDragRef.current
      if (connectionDrag) {
        connectionDragRef.current = null
        setConnectionPreview(null)
        setConnectionTargetId(null)
        if (connectionDrag.moved && event.type !== 'pointercancel') {
          suppressPortClickRef.current = true
          window.setTimeout(() => {
            suppressPortClickRef.current = false
          }, 0)
          const element =
            typeof document.elementFromPoint === 'function'
              ? document.elementFromPoint(event.clientX, event.clientY)
              : null
          const targetNodeId =
            element?.closest<HTMLElement>('[data-node-id]')?.dataset.nodeId || ''
          const target = targetNodeId
            ? nodesRef.current.find((node) => node.nodeId === targetNodeId)
            : undefined
          if (
            target &&
            target.nodeId !== connectionDrag.sourceNodeId &&
            target.type !== 'start'
          ) {
            connectRef.current?.(connectionDrag.sourceNodeId, target.nodeId)
          }
        }
        return
      }
      if (edgeDragRef.current) {
        moveEdgeEndRef.current?.(
          edgeDragRef.current.edgeId,
          edgeDragRef.current.sourceNodeId,
        )
        edgeDragRef.current = null
        setDraggingEdgeId(null)
      }
      const drag = dragRef.current
      if (drag) {
        moveNodeEndRef.current?.(
          drag.nodeId,
          drag.lastX,
          drag.lastY,
          drag.originX,
          drag.originY,
        )
      }
      dragRef.current = null
      setDraggingNodeId(null)
    }
    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('pointercancel', handlePointerUp)
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('pointercancel', handlePointerUp)
    }
  }, [])

  useEffect(() => {
    const element = viewportRef.current
    if (!element) return
    const updateSize = () => {
      const next = { width: element.clientWidth, height: element.clientHeight }
      setViewportSize((previous) =>
        previous.width === next.width && previous.height === next.height ? previous : next,
      )
    }
    updateSize()
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateSize)
      observer.observe(element)
      return () => observer.disconnect()
    }
    window.addEventListener('resize', updateSize)
    return () => window.removeEventListener('resize', updateSize)
  }, [])

  const nodeMap = useMemo(() => new Map(nodes.map((node) => [node.nodeId, node])), [nodes])
  const edges = useMemo(() => getFlowEdges(nodes), [nodes])
  const connectingSource = connectingSourceId ? nodeMap.get(connectingSourceId) || null : null
  const selectedEdge = selectedEdgeId
    ? edges.find((edge) => edge.id === selectedEdgeId) || null
    : null

  useEffect(() => {
    setConnectingSourceId((current) => {
      if (!current) return null
      return nodes.some((node) => node.nodeId === current) ? current : null
    })
  }, [nodes])

  useEffect(() => {
    setSelectedEdgeId((current) => {
      if (!current) return null
      return edges.some((edge) => edge.id === current) ? current : null
    })
  }, [edges])

  useEffect(() => {
    if (disabled) {
      setConnectingSourceId(null)
      setConnectionPreview(null)
      setConnectionTargetId(null)
      connectionDragRef.current = null
      return
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      connectionDragRef.current = null
      setConnectionPreview(null)
      setConnectionTargetId(null)
      setConnectingSourceId(null)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [disabled])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (disabled || event.repeat) return
      if (event.key !== 'Delete' && event.key !== 'Backspace') return
      if (event.isComposing || event.defaultPrevented || hasVisibleDesignOverlay()) return
      const eventTarget =
        event.target instanceof HTMLElement ? event.target : null
      if (
        eventTarget &&
        (eventTarget.closest('input, textarea, select, [contenteditable="true"]') ||
          eventTarget.closest('.ant-modal, .ant-drawer, .ant-popover, .ant-select-dropdown'))
      ) {
        return
      }
      const activeElement = document.activeElement as HTMLElement | null
      if (
        activeElement?.closest(
          'input, textarea, select, [contenteditable="true"], .ant-modal, .ant-drawer, .ant-popover, .ant-select-dropdown',
        )
      ) {
        return
      }
      if (selectedEdgeId) {
        const edge = edges.find((item) => item.id === selectedEdgeId)
        if (!edge || !onDeleteEdge) return
        event.preventDefault()
        onDeleteEdge(edge.id, edge.source)
        setSelectedEdgeId(null)
        return
      }
      if (selectedNodeId) {
        const node = nodeMap.get(selectedNodeId)
        if (!node || node.type === 'start' || node.type === 'end') return
        event.preventDefault()
        onDeleteNode(node.nodeId)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [disabled, edges, nodeMap, onDeleteEdge, onDeleteNode, selectedEdgeId, selectedNodeId])

  const contentWidth = Math.max(
    320,
    ...nodes.map(
      (node) => (node.nodeX ?? 90) + getFlowNodeSize(node.type).width + STAGE_PADDING,
    ),
    ...edges.map((edge) =>
      edge.route?.bend ? edge.route.bend.x + STAGE_PADDING : 0,
    ),
  )
  const contentHeight = Math.max(
    260,
    ...nodes.map(
      (node) => (node.nodeY ?? 250) + getFlowNodeSize(node.type).height + STAGE_PADDING,
    ),
    ...edges.map((edge) =>
      edge.route?.bend ? edge.route.bend.y + STAGE_PADDING : 0,
    ),
  )
  const layoutKey = useMemo(
    () => nodes.map((node) => `${node.nodeId}:${node.type}`).join('|'),
    [nodes],
  )
  const contentBoundsRef = useRef({ width: contentWidth, height: contentHeight })
  contentBoundsRef.current = { width: contentWidth, height: contentHeight }

  const applyFit = useCallback((viewportWidth: number, viewportHeight: number) => {
    const bounds = contentBoundsRef.current
    setFit(computeFitState(bounds.width, bounds.height, viewportWidth, viewportHeight))
  }, [])

  useEffect(() => {
    applyFit(viewportSize.width, viewportSize.height)
  }, [applyFit, layoutKey, viewportSize.width, viewportSize.height])

  const handleFit = () => {
    const element = viewportRef.current
    if (!element) return
    applyFit(element.clientWidth, element.clientHeight)
  }

  const handleDropNode = (event: ReactDragEvent<HTMLDivElement>) => {
    if (!onDropNode || disabled) return
    const type = (
      event.dataTransfer.getData('application/x-flow-node') ||
      event.dataTransfer.getData('text/plain')
    ) as FlowNodeKey
    if (
      ![
        'start',
        'approval',
        'handle',
        'update_data',
        'cc',
        'condition',
        'end',
      ].includes(type)
    ) {
      return
    }
    const rect = stageRef.current?.getBoundingClientRect()
    if (!rect) return
    event.preventDefault()
    const scale = fit.scale || 1
    const size = getFlowNodeSize(type)
    const x = Math.max(20, Math.round((event.clientX - rect.left) / scale - size.width / 2))
    const y = Math.max(20, Math.round((event.clientY - rect.top) / scale - size.height / 2))
    onDropNode(type, x, y)
  }

  const spaceWidth = Math.max(
    viewportSize.width,
    contentWidth * fit.scale + fit.offsetX * 2,
  )
  const spaceHeight = Math.max(
    viewportSize.height,
    contentHeight * fit.scale + fit.offsetY * 2,
  )

  const startDrag = (node: FlowGraphNode, event: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled) return
    if ((event.target as HTMLElement).closest('button')) return
    if (connectingSourceId) {
      event.stopPropagation()
      return
    }
    event.stopPropagation()
    setSelectedEdgeId(null)
    const position = getNodePosition(node)
    dragRef.current = {
      nodeId: node.nodeId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      originX: position.x,
      originY: position.y,
      lastX: position.x,
      lastY: position.y,
    }
    setDraggingNodeId(node.nodeId)
    onSelectNode(node.nodeId)
  }

  const startConnectionDrag = (
    node: FlowGraphNode,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    if (disabled || !onConnect) return
    event.stopPropagation()
    const position = getNodePosition(node)
    const size = getFlowNodeSize(node.type)
    suppressPortClickRef.current = false
    connectionDragRef.current = {
      sourceNodeId: node.nodeId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      pointerX: position.x + size.width,
      pointerY: position.y + size.height / 2,
      moved: false,
    }
    setConnectingSourceId(null)
    setConnectionTargetId(null)
    onSelectNode(node.nodeId)
  }

  const startEdgeDrag = (edge: FlowCanvasEdge, event: ReactPointerEvent<SVGElement>) => {
    if (disabled || !onMoveEdge) return
    event.stopPropagation()
    event.preventDefault()
    const source = nodeMap.get(edge.source)
    const target = nodeMap.get(edge.target)
    if (!source || !target) return
    const geometry = buildEdgeGeometry(source, target, edge.lineShape, edge.route?.bend)
    const origin = edge.route?.bend ?? { x: geometry.midX, y: geometry.midY }
    edgeDragRef.current = {
      edgeId: edge.id,
      sourceNodeId: edge.source,
      startClientX: event.clientX,
      startClientY: event.clientY,
      originX: origin.x,
      originY: origin.y,
    }
    setSelectedEdgeId(edge.id)
    onSelectNode(null)
    setDraggingEdgeId(edge.id)
  }

  const handleNodeActivate = (node: FlowGraphNode) => {
    setSelectedEdgeId(null)
    if (connectingSourceId && onConnect) {
      if (node.nodeId === connectingSourceId) {
        setConnectingSourceId(null)
        onSelectNode(node.nodeId)
        return
      }
      if (node.type !== 'start') {
        onConnect(connectingSourceId, node.nodeId)
        setConnectingSourceId(null)
        onSelectNode(connectingSourceId)
        return
      }
      onSelectNode(connectingSourceId)
      return
    }
    onSelectNode(node.nodeId)
  }

  const toggleConnectionSource = (node: FlowGraphNode) => {
    if (disabled || !onConnect) return
    setConnectingSourceId((current) => (current === node.nodeId ? null : node.nodeId))
    onSelectNode(node.nodeId)
  }

  const renderEdge = (edge: FlowCanvasEdge) => {
    const source = nodeMap.get(edge.source)
    const target = nodeMap.get(edge.target)
    if (!source || !target) return null
    const geometry = buildEdgeGeometry(source, target, edge.lineShape, edge.route?.bend)
    const label = edge.label || ''
    const labelWidth = Array.from(label).length * 12 + 16
    const selected = selectedEdgeId === edge.id
    const dragging = draggingEdgeId === edge.id
    const simulationState = simulationEdgeStates?.[`${edge.source}->${edge.target}`]
    const simulationStateText = simulationState
      ? SIMULATION_STATE_TEXT[simulationState] || simulationState
      : ''
    const showHandle =
      !disabled && Boolean(onMoveEdge) && (selected || hoverEdgeId === edge.id)
    return (
      <g
        key={edge.id}
        className={`fc-edge-group is-${edge.kind}${selected ? ' is-selected' : ''}${
          dragging ? ' is-dragging' : ''
        }${simulationState ? ` is-simulation-${simulationState}` : ''}`}
        data-simulation-state={simulationState}
        role="group"
        aria-label={`${source.nodeName}到${target.nodeName}${
          simulationStateText ? `，${simulationStateText}` : ''
        }`}
        onClick={(event) => {
          event.stopPropagation()
          setSelectedEdgeId(edge.id)
          onSelectNode(null)
        }}
      >
        {simulationStateText && (
          <title>
            {source.nodeName}到{target.nodeName}：{simulationStateText}
          </title>
        )}
        <path
          className={`fc-edge is-${edge.kind} is-${edge.lineShape}`}
          data-line-shape={edge.lineShape}
          d={geometry.path}
          fill="none"
          markerEnd="url(#flow-arrow)"
        />
        {!disabled && onMoveEdge && (
          <path
            className="fc-edge-hit"
            d={geometry.path}
            fill="none"
            aria-label={`调整连线${source.nodeName}到${target.nodeName}`}
            onPointerDown={(event) => startEdgeDrag(edge, event)}
            onPointerEnter={() => setHoverEdgeId(edge.id)}
            onPointerLeave={() =>
              setHoverEdgeId((current) => (current === edge.id ? null : current))
            }
            onClick={(event) => {
              event.stopPropagation()
              setSelectedEdgeId(edge.id)
              onSelectNode(null)
            }}
            onDoubleClick={(event) => {
              event.stopPropagation()
              onMoveEdge?.(edge.id, edge.source, null)
            }}
          />
        )}
        {label && (
          <g className="fc-edge-label">
            <rect
              x={geometry.labelX - labelWidth / 2}
              y={geometry.labelY - 10}
              width={labelWidth}
              height={20}
              rx={10}
            />
            <text x={geometry.labelX} y={geometry.labelY + 4} textAnchor="middle">
              {label}
            </text>
          </g>
        )}
        {showHandle && (
          <g
            className="fc-edge-handle"
            transform={`translate(${geometry.midX} ${geometry.midY})`}
            onPointerDown={(event) => startEdgeDrag(edge, event)}
            onClick={(event) => {
              event.stopPropagation()
              setSelectedEdgeId(edge.id)
              onSelectNode(null)
            }}
            onDoubleClick={(event) => {
              event.stopPropagation()
              onMoveEdge?.(edge.id, edge.source, null)
            }}
          >
            <circle r={7} className="fc-edge-handle-ring" />
            <circle r={3.5} className="fc-edge-handle-dot" />
          </g>
        )}
      </g>
    )
  }

  return (
    <div className="fc-wrap">
      <div className="fc-toolbar">
        <div className="fc-toolbar-hint" role="status">
          {connectingSource
            ? `正在从「${connectingSource.nodeName}」选择目标节点，点击任意允许的节点完成关联，Esc 取消`
            : selectedEdge
              ? '拖动连线或圆点可自由调整路径，双击恢复自动走向，按 Delete/Backspace 删除连线'
            : onConnect && !disabled
              ? '拖动节点调整位置 · 选中后 Delete 删除 · 拖动圆点连线'
              : '拖动节点可自由调整位置，点击节点配置属性'}
        </div>
        <div className="fc-toolbar-actions">
          {selectedEdge && selectedEdge.route?.bend && onMoveEdge && !disabled && (
            <button
              type="button"
              className="fc-fit-btn"
              onClick={() => onMoveEdge(selectedEdge.id, selectedEdge.source, null)}
            >
              重置连线
            </button>
          )}
          {connectingSource && (
            <button
              type="button"
              className="fc-fit-btn"
              onClick={() => setConnectingSourceId(null)}
            >
              取消连线
            </button>
          )}
          <button type="button" className="fc-fit-btn" onClick={handleFit}>
            适应画布
          </button>
          <span className="fc-toolbar-meta">{nodes.length} 个节点 · {edges.length} 条连线</span>
        </div>
      </div>
      <div
        className="fc-viewport"
        ref={viewportRef}
        onDragOver={(event) => {
          if (!onDropNode || disabled) return
          event.preventDefault()
          event.dataTransfer.dropEffect = 'copy'
        }}
        onDrop={handleDropNode}
        onClick={() => {
          if (connectingSourceId) setConnectingSourceId(null)
          if (selectedEdgeId) setSelectedEdgeId(null)
          onSelectNode(null)
        }}
      >
        <div className="fc-canvas-space" style={{ width: spaceWidth, height: spaceHeight }}>
          <div
            className="fc-stage"
            ref={stageRef}
            style={{
              width: contentWidth,
              height: contentHeight,
              left: fit.offsetX,
              top: fit.offsetY,
              transform: `scale(${fit.scale})`,
            }}
          >
            <svg className="fc-svg" width={contentWidth} height={contentHeight}>
            <defs>
              <marker
                id="flow-arrow"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" />
              </marker>
            </defs>
            {edges.map(renderEdge)}
            {connectionPreview && (() => {
              const source = nodeMap.get(connectionPreview.sourceNodeId)
              if (!source) return null
              const position = getNodePosition(source)
              const size = getFlowNodeSize(source.type)
              const startX = position.x + size.width
              const startY = position.y + size.height / 2
              const dx = connectionPreview.x - startX
              const cornerX = Math.abs(dx) > 24 ? startX + dx / 2 : startX + 24
              return (
                <path
                  className="fc-connection-preview"
                  d={`M ${startX} ${startY} L ${cornerX} ${startY} L ${cornerX} ${connectionPreview.y} L ${connectionPreview.x} ${connectionPreview.y}`}
                  fill="none"
                  markerEnd="url(#flow-arrow)"
                />
              )
            })()}
          </svg>
          {nodes.map((node) => {
            const meta = FLOW_NODE_TYPE_META[node.type]
            const position = getNodePosition(node)
            const size = getFlowNodeSize(node.type)
            const isShapeNode =
              node.type === 'start' || node.type === 'end' || node.type === 'condition'
            const selected = node.nodeId === selectedNodeId
            const hasError = errorNodeIds.includes(node.nodeId)
            const simulationState = simulationNodeStates?.[node.nodeId]
            const simulationStateText = simulationState
              ? SIMULATION_STATE_TEXT[simulationState] || simulationState
              : ''
            const dragging = node.nodeId === draggingNodeId
            const isConnectionSource =
              node.nodeId === connectingSourceId ||
              node.nodeId === connectionPreview?.sourceNodeId
            const canReceiveConnection =
              (Boolean(connectingSourceId) && !isConnectionSource && node.type !== 'start') ||
              node.nodeId === connectionTargetId
            const canStartConnection =
              !disabled && Boolean(onConnect) && node.type !== 'condition' && node.type !== 'end'
            const summary = getNodeSummary(
              node,
              fieldLabelMap,
              userNameMap,
              roleNameMap,
              deptNameMap,
            )
            const canDelete = node.type !== 'start' && node.type !== 'end'
            return (
              <div
                key={node.nodeId}
                data-node-id={node.nodeId}
                role="button"
                tabIndex={0}
                aria-label={`选择节点${node.nodeName}${
                  simulationStateText ? `，${simulationStateText}` : ''
                }`}
                className={`fc-node${selected ? ' is-selected' : ''}${dragging ? ' is-dragging' : ''}${
                  disabled ? ' is-readonly' : ''
                }${hasError ? ' is-error' : ''}${isConnectionSource ? ' is-connecting-source' : ''}${
                  canReceiveConnection ? ' is-connect-target' : ''
                }${simulationState ? ` is-simulation-${simulationState}` : ''} fc-node--${node.type}`}
                data-simulation-state={simulationState}
                style={{
                  left: position.x,
                  top: position.y,
                  width: size.width,
                  height: size.height,
                }}
                onPointerDown={(event) => startDrag(node, event)}
                onClick={(event) => {
                  event.stopPropagation()
                  handleNodeActivate(node)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    handleNodeActivate(node)
                  }
                }}
              >
                <svg
                  className="fc-node-shape"
                  viewBox={`0 0 ${size.width} ${size.height}`}
                  aria-hidden="true"
                >
                  {node.type === 'start' || node.type === 'end' ? (
                    <circle
                      cx={size.width / 2}
                      cy={size.height / 2}
                      r={Math.min(size.width, size.height) / 2 - 1}
                    />
                  ) : node.type === 'condition' ? (
                    <polygon
                      points={`${size.width / 2},1 ${size.width - 1},${size.height / 2} ${
                        size.width / 2
                      },${size.height - 1} 1,${size.height / 2}`}
                    />
                  ) : (
                    <rect x={1} y={1} width={size.width - 2} height={size.height - 2} rx={10} />
                  )}
                </svg>
                <div className="fc-node-card-label" title={summary}>
                  <span className="fc-node-card-name">{node.nodeName}</span>
                  {!isShapeNode && summary && (
                    <span className="fc-node-card-summary">{summary}</span>
                  )}
                </div>
                {!disabled && (
                  <div
                    className="fc-node-actions"
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={(event) => event.stopPropagation()}
                  >
                    {onAddNodeAfter &&
                      node.type !== 'end' &&
                      node.type !== 'parallel_fork' && (
                      <Tooltip title="在后方添加审批节点">
                        <button
                          type="button"
                          className="fc-node-action"
                          aria-label={`在${node.nodeName}后添加审批节点`}
                          onClick={() => onAddNodeAfter(node.nodeId, 'approval')}
                        >
                          <Icon name="add" size={14} />
                        </button>
                      </Tooltip>
                    )}
                    {canDelete && (
                      <Popconfirm
                        title="删除该节点？"
                        description="与该节点相连的连线会一并删除，需重新选择流转节点"
                        okText="删除"
                        cancelText="取消"
                        onConfirm={() => onDeleteNode(node.nodeId)}
                      >
                        <button
                          type="button"
                          className="fc-node-action is-danger"
                          aria-label={`删除节点${node.nodeName}`}
                        >
                          <Icon name="delete" size={13} />
                        </button>
                      </Popconfirm>
                    )}
                  </div>
                )}
                {canStartConnection && (
                  <button
                    type="button"
                    className={`fc-node-port${isConnectionSource ? ' is-active' : ''}`}
                    style={{ borderColor: meta.color }}
                    aria-label={`从${node.nodeName}连线`}
                    title={
                      isConnectionSource
                        ? '取消连线'
                        : `按住拖动到目标节点，或点击后选择目标节点`
                    }
                    onPointerDown={(event) => startConnectionDrag(node, event)}
                    onClick={(event) => {
                      event.stopPropagation()
                      if (suppressPortClickRef.current) {
                        suppressPortClickRef.current = false
                        return
                      }
                      toggleConnectionSource(node)
                    }}
                  />
                )}
              </div>
            )
          })}
          </div>
        </div>
      </div>
    </div>
  )
}
