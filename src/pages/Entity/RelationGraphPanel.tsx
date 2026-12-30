import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent as ReactMouseEvent } from 'react'
import { Alert, App, Button, Input, Modal, Segmented, Space, Table, Tag } from 'antd'

import type {
  EntityRelationGraphDTO,
  EntityRelationGraphEdge,
  RelationCandidatePageDTO,
} from '../../api/entity'
import { fetchEntityRelationGraph, previewEntityRelation } from '../../api/entity'
import Icon from '../../components/icons'

interface RelationGraphPanelProps {
  entityId: number
  revision?: number
  focusRelationId?: number
  focusField?: string
  onOpenRelation: (edge: EntityRelationGraphEdge) => void
  onJumpEntity?: (entityId: number, entityName: string) => void
}

const GRAPH_WIDTH = 1400
const CARD_TOP = 56
const CARD_HEIGHT = 140
const CARD_GAP = 180
const LEFT_CARD_X = 20
const SIDE_CARD_WIDTH = 330
const CENTER_X = 520
const CENTER_WIDTH = 360
const CENTER_HEIGHT = 150
const RIGHT_CARD_X = 1050

interface DragState {
  source: 'center' | 'edge'
  edge?: EntityRelationGraphEdge
  origin: { x: number; y: number }
  pointer: { x: number; y: number }
}

function cardinalityLabel(value: string): string {
  const normalized = value.replace(/-/g, '_')
  const labels: Record<string, string> = {
    one_to_one: '1 : 1',
    one_to_many: '1 : N',
    many_to_one: 'N : 1',
    many_to_many: 'N : N',
  }
  return labels[normalized] || value || '未知基数'
}

function edgeTypeLabel(edge: EntityRelationGraphEdge): string {
  return edge.type === 'lookup' ? '查找关联' : '主从'
}

function edgeOtherEntity(edge: EntityRelationGraphEdge) {
  if (edge.direction === 'incoming') {
    return { id: edge.source_entity_id, name: edge.source_entity_name }
  }
  return { id: edge.target_entity_id, name: edge.target_entity_name }
}

function truncateText(value: string, maxLength = 18): string {
  return value.length > maxLength ? `${value.slice(0, maxLength - 1)}…` : value
}

/** 关系设计器：提供双向 SVG 关系图、列表替代视图、目标搜索和候选权限验证。 */
export default function RelationGraphPanel({
  entityId,
  revision,
  focusRelationId,
  focusField,
  onOpenRelation,
  onJumpEntity,
}: RelationGraphPanelProps) {
  const { message } = App.useApp()
  const markerPrefix = useId().replace(/:/g, '')
  const [graph, setGraph] = useState<EntityRelationGraphDTO | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [view, setView] = useState<'graph' | 'list'>('graph')
  const [keyword, setKeyword] = useState('')
  const [focusedId, setFocusedId] = useState<number>()
  const [candidateEdge, setCandidateEdge] = useState<EntityRelationGraphEdge | null>(null)
  const [candidateKeyword, setCandidateKeyword] = useState('')
  const [candidates, setCandidates] = useState<RelationCandidatePageDTO | null>(null)
  const [candidateLoading, setCandidateLoading] = useState(false)
  const [dragState, setDragState] = useState<DragState | null>(null)
  const [dragTargetId, setDragTargetId] = useState<number>()
  const relationCardsRef = useRef(new Map<number, HTMLButtonElement>())
  const canvasRef = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setGraph(await fetchEntityRelationGraph(entityId))
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : '加载关系图失败')
    } finally {
      setLoading(false)
    }
  }, [entityId])

  useEffect(() => {
    void load()
  }, [load, revision])

  useEffect(() => {
    if (!focusRelationId) return
    setFocusedId(focusRelationId)
    setKeyword('')
    setView('graph')
  }, [focusRelationId])

  useEffect(() => {
    if (!focusRelationId || !graph || view !== 'graph') return
    const timer = window.setTimeout(() => {
      const card = relationCardsRef.current.get(focusRelationId)
      if (!card) return
      card.scrollIntoView?.({ block: 'center', inline: 'nearest' })
      card.focus()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [focusRelationId, graph, view])

  const filtered = useMemo(() => {
    const search = keyword.trim().toLowerCase()
    if (!search || !graph) return graph?.edges || []
    return graph.edges.filter((edge) =>
      [
        edge.source_entity_name,
        edge.target_entity_name,
        edge.field,
        edge.relation_name,
        edge.inverse_relation_name,
      ].some((value) => value.toLowerCase().includes(search)),
    )
  }, [graph, keyword])

  const incoming = useMemo(
    () => filtered.filter((edge) => edge.direction === 'incoming'),
    [filtered],
  )
  const outgoing = useMemo(
    () => filtered.filter((edge) => edge.direction === 'outgoing'),
    [filtered],
  )
  const rowCount = Math.max(1, incoming.length, outgoing.length)
  const graphHeight = Math.max(340, CARD_TOP + rowCount * CARD_GAP + 28)
  const centerTop = Math.max(42, (graphHeight - CENTER_HEIGHT) / 2)
  const centerMiddleY = centerTop + CENTER_HEIGHT / 2

  const cardTopOf = (edges: EntityRelationGraphEdge[], relationId: number) => {
    const index = edges.findIndex((edge) => edge.relation_id === relationId)
    return CARD_TOP + Math.max(0, index) * CARD_GAP
  }

  const edgeGeometry = (edge: EntityRelationGraphEdge) => {
    const cardTop = cardTopOf(
      edge.direction === 'incoming' ? incoming : outgoing,
      edge.relation_id,
    )
    const cardMiddleY = cardTop + CARD_HEIGHT / 2
    if (edge.direction === 'incoming') {
      return {
        startX: LEFT_CARD_X + SIDE_CARD_WIDTH,
        startY: cardMiddleY,
        endX: CENTER_X,
        endY: centerMiddleY,
        labelX: 435,
        labelY: (cardMiddleY + centerMiddleY) / 2,
        handleX: LEFT_CARD_X + SIDE_CARD_WIDTH,
        handleY: cardMiddleY,
      }
    }
    return {
      startX: CENTER_X + CENTER_WIDTH,
      startY: centerMiddleY,
      endX: RIGHT_CARD_X,
      endY: cardMiddleY,
      labelX: 965,
      labelY: (centerMiddleY + cardMiddleY) / 2,
      handleX: CENTER_X + CENTER_WIDTH,
      handleY: centerMiddleY,
    }
  }

  const previewCandidates = async (edge: EntityRelationGraphEdge, nextKeyword = candidateKeyword) => {
    setCandidateLoading(true)
    try {
      setCandidates(
        await previewEntityRelation(edge.source_entity_id, {
          relation_id: edge.relation_id,
          keyword: nextKeyword,
          page: 1,
          limit: 50,
        }),
      )
    } catch (previewError) {
      message.error(previewError instanceof Error ? previewError.message : '读取候选记录失败')
      setCandidates(null)
    } finally {
      setCandidateLoading(false)
    }
  }

  const openCandidate = (edge: EntityRelationGraphEdge) => {
    setCandidateEdge(edge)
    setCandidateKeyword('')
    setCandidates(null)
    void previewCandidates(edge, '')
  }

  const jumpToEntity = (edge: EntityRelationGraphEdge) => {
    const target = edgeOtherEntity(edge)
    if (!target.id) return
    if (onJumpEntity) {
      onJumpEntity(target.id, target.name)
      return
    }
    message.info(`目标实体：${target.name}`)
  }

  const startCenterDrag = (event: ReactMouseEvent) => {
    if (event.button !== 0) return
    event.preventDefault()
    const origin = {
      x: CENTER_X + CENTER_WIDTH / 2,
      y: centerTop + CENTER_HEIGHT,
    }
    setDragState({
      source: 'center',
      origin,
      pointer: origin,
    })
    setDragTargetId(undefined)
  }

  const startEdgeDrag = (event: ReactMouseEvent, edge: EntityRelationGraphEdge) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    const geometry = edgeGeometry(edge)
    const origin = { x: geometry.handleX, y: geometry.handleY }
    setDragState({
      source: 'edge',
      edge,
      origin,
      pointer: origin,
    })
    setFocusedId(edge.relation_id)
  }

  const moveDrag = (event: ReactMouseEvent) => {
    if (!dragState) return
    const rect = canvasRef.current?.getBoundingClientRect()
    const pointer = rect && rect.width > 0
      ? {
          x: ((event.clientX - rect.left) * GRAPH_WIDTH) / rect.width,
          y: event.clientY - rect.top,
        }
      : { x: dragState.pointer.x, y: dragState.pointer.y }
    setDragState((current) => current ? { ...current, pointer } : current)
  }

  const finishDrag = (targetEdge?: EntityRelationGraphEdge) => {
    if (!dragState) return
    const edge = dragState.source === 'edge' ? dragState.edge : targetEdge
    setDragState(null)
    setDragTargetId(undefined)
    if (!edge) {
      message.info('请拖到已有关系节点上打开配置入口，模型不会自动变更')
      return
    }
    setFocusedId(edge.relation_id)
    onOpenRelation(edge)
  }

  if (error) {
    return (
      <Alert
        type="error"
        showIcon
        message="关系图不可用"
        description={error}
        action={<Button onClick={() => void load()}>重试</Button>}
      />
    )
  }

  return (
    <div className="relation-graph-panel">
      <div className="v-panel-head">
        <span>
          关系图
          {graph && (
            <span className="v-meta" style={{ marginLeft: 10 }}>
              出向 {graph.outgoing_count} · 入向 {graph.incoming_count}
            </span>
          )}
        </span>
        <Space wrap>
          <Input.Search
            allowClear
            placeholder="搜索目标实体、字段或关系名称"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            style={{ width: 270 }}
          />
          <Segmented
            value={view}
            options={[
              { value: 'graph', label: '关系图' },
              { value: 'list', label: '列表' },
            ]}
            onChange={(value) => {
              setView(value as 'graph' | 'list')
              setDragState(null)
            }}
          />
          <Button icon={<Icon name="refresh" size={14} />} loading={loading} onClick={() => void load()}>
            刷新
          </Button>
        </Space>
      </div>
      {view === 'list' ? (
        <Table
          rowKey="relation_id"
          size="small"
          loading={loading}
          pagination={false}
          dataSource={filtered}
          columns={[
            {
              title: '方向',
              dataIndex: 'direction',
              width: 90,
              render: (value: string) => (
                <Tag color={value === 'outgoing' ? 'blue' : 'purple'}>
                  {value === 'outgoing' ? '出向' : '入向'}
                </Tag>
              ),
            },
            {
              title: '来源 → 目标',
              render: (_, edge) => `${edge.source_entity_name} → ${edge.target_entity_name}`,
            },
            {
              title: '类型',
              dataIndex: 'type',
              width: 120,
              render: (value: string) => (value === 'lookup' ? '查找关联' : '主从'),
            },
            { title: '字段', dataIndex: 'field', width: 130 },
            {
              title: '基数',
              dataIndex: 'cardinality',
              width: 150,
              render: (value: string) => `${value}（${cardinalityLabel(value)}）`,
            },
            { title: '引用数', dataIndex: 'reference_count', width: 90 },
            {
              title: '操作',
              width: 230,
              render: (_, edge) => (
                <Space size={2}>
                  <Button size="small" type="link" onClick={() => onOpenRelation(edge)}>
                    配置
                  </Button>
                  <Button size="small" type="link" onClick={() => jumpToEntity(edge)}>
                    跳转
                  </Button>
                  {edge.type === 'lookup' && (
                    <Button
                      size="small"
                      type="link"
                      onClick={() => openCandidate(edge)}
                    >
                      候选
                    </Button>
                  )}
                </Space>
              ),
            },
          ]}
        />
      ) : (
        <div className="relation-graph-scroll">
          <div
            ref={canvasRef}
            className={`relation-graph-canvas${dragState ? ' is-dragging' : ''}`}
            style={{ width: GRAPH_WIDTH, height: graphHeight }}
            aria-label="实体关系图"
            onMouseMove={moveDrag}
            onMouseUp={() => finishDrag()}
            onMouseLeave={() => {
              if (dragState?.source === 'center') {
                setDragState(null)
                setDragTargetId(undefined)
              }
            }}
          >
            <div className="relation-graph-region-title is-incoming">入向关系</div>
            <div className="relation-graph-region-title is-center">当前实体</div>
            <div className="relation-graph-region-title is-outgoing">出向关系</div>
            <svg
              className="relation-graph-svg"
              width={GRAPH_WIDTH}
              height={graphHeight}
              viewBox={`0 0 ${GRAPH_WIDTH} ${graphHeight}`}
              role="img"
              aria-label="实体关系连线图，箭头从来源实体指向目标实体"
            >
              <defs>
                {[
                  { key: 'lookup', color: '#1677ff' },
                  { key: 'master', color: '#d46b08' },
                  { key: 'focus', color: '#7a5af8' },
                  { key: 'drag', color: '#1677ff' },
                ].map((marker) => (
                  <marker
                    key={marker.key}
                    id={`${markerPrefix}-${marker.key}`}
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="7"
                    markerHeight="7"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 0 L 10 5 L 0 10 z" fill={marker.color} />
                  </marker>
                ))}
              </defs>
              {filtered.map((edge) => {
                const geometry = edgeGeometry(edge)
                const focused = focusedId === edge.relation_id
                const dragTarget = dragTargetId === edge.relation_id
                const markerKey = edge.type === 'lookup' ? 'lookup' : 'master'
                const path = [
                  `M ${geometry.startX} ${geometry.startY}`,
                  `C ${geometry.startX + 55} ${geometry.startY},`,
                  `${geometry.endX - 55} ${geometry.endY},`,
                  `${geometry.endX} ${geometry.endY}`,
                ].join(' ')
                return (
                  <g
                    key={edge.relation_id}
                    className={`relation-graph-edge${focused ? ' is-focused' : ''}${dragTarget ? ' is-drag-target' : ''}`}
                    data-relation-id={edge.relation_id}
                    data-direction={edge.direction}
                    data-cardinality={edge.cardinality}
                    data-type={edge.type}
                    data-testid={`relation-edge-${edge.relation_id}`}
                  >
                    <path
                      className="relation-graph-edge-line"
                      d={path}
                      fill="none"
                      markerEnd={`url(#${markerPrefix}-${markerKey})`}
                    />
                    <path
                      className="relation-graph-edge-hit"
                      d={path}
                      fill="none"
                      role="button"
                      tabIndex={0}
                      aria-label={`${edgeTypeLabel(edge)}，${edge.source_entity_name} 到 ${edge.target_entity_name}，字段 ${edge.field}，基数 ${cardinalityLabel(edge.cardinality)}`}
                      onClick={() => {
                        setFocusedId(edge.relation_id)
                        onOpenRelation(edge)
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          setFocusedId(edge.relation_id)
                          onOpenRelation(edge)
                        }
                      }}
                    />
                    <rect
                      className="relation-graph-edge-label-bg"
                      x={geometry.labelX - 80}
                      y={geometry.labelY - 34}
                      width={160}
                      height={68}
                      rx={7}
                    />
                    <text
                      className="relation-graph-edge-label"
                      x={geometry.labelX}
                      y={geometry.labelY - 18}
                      textAnchor="middle"
                    >
                      <tspan x={geometry.labelX} dy="0">
                        {edgeTypeLabel(edge)} · {edge.direction === 'incoming' ? '入向' : '出向'}
                      </tspan>
                      <tspan x={geometry.labelX} dy="15">
                        字段 {truncateText(edge.field || edge.relation_name)}
                      </tspan>
                      <tspan x={geometry.labelX} dy="15">
                        {cardinalityLabel(edge.cardinality)} · 引用 {edge.reference_count}
                      </tspan>
                    </text>
                    <circle
                      className="relation-graph-edge-handle"
                      data-testid={`relation-edge-handle-${edge.relation_id}`}
                      cx={geometry.handleX}
                      cy={geometry.handleY}
                      r={7}
                      role="button"
                      tabIndex={0}
                      aria-label={`拖动关系 ${edge.field} 的连线打开配置`}
                      onMouseDown={(event) => startEdgeDrag(event, edge)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          onOpenRelation(edge)
                        }
                      }}
                    />
                  </g>
                )
              })}
              {dragState && (
                <line
                  className="relation-graph-drag-preview"
                  data-testid="relation-graph-drag-preview"
                  x1={dragState.origin.x}
                  y1={dragState.origin.y}
                  x2={dragState.pointer.x}
                  y2={dragState.pointer.y}
                  markerEnd={`url(#${markerPrefix}-drag)`}
                />
              )}
            </svg>
            {incoming.length === 0 && (
              <div className="relation-graph-empty is-incoming">无入向关系</div>
            )}
            <div
              className="relation-graph-center"
              style={{
                left: CENTER_X,
                top: centerTop,
                width: CENTER_WIDTH,
                height: CENTER_HEIGHT,
              }}
            >
              <span className="v-meta">当前实体</span>
              <strong>{graph?.entity_name || '…'}</strong>
              <small>
                出向 {graph?.outgoing_count || 0} · 入向 {graph?.incoming_count || 0}
              </small>
              <button
                type="button"
                className="relation-graph-drag-handle"
                aria-label="从当前实体拖拽关系连线"
                onMouseDown={startCenterDrag}
              >
                拖拽连线
              </button>
            </div>
            {incoming.map((edge) => (
              <RelationNode
                key={edge.relation_id}
                edge={edge}
                style={{ left: LEFT_CARD_X, top: cardTopOf(incoming, edge.relation_id) }}
                focused={focusedId === edge.relation_id}
                fieldFocused={
                  Boolean(focusField) &&
                  (edge.field === focusField || edge.title_field === focusField)
                }
                focusField={focusField}
                dragTarget={dragTargetId === edge.relation_id}
                cardRef={(node) => {
                  if (node) relationCardsRef.current.set(edge.relation_id, node)
                  else relationCardsRef.current.delete(edge.relation_id)
                }}
                onFocus={() => setFocusedId(edge.relation_id)}
                onOpen={() => onOpenRelation(edge)}
                onJump={() => jumpToEntity(edge)}
                onCandidate={edge.type === 'lookup' ? () => openCandidate(edge) : undefined}
                onMouseEnter={() => {
                  if (dragState?.source === 'center') setDragTargetId(edge.relation_id)
                }}
                onMouseUp={(event) => {
                  if (!dragState) return
                  event.stopPropagation()
                  finishDrag(edge)
                }}
              />
            ))}
            {outgoing.length === 0 && (
              <div className="relation-graph-empty is-outgoing">无出向关系</div>
            )}
            {outgoing.map((edge) => (
              <RelationNode
                key={edge.relation_id}
                edge={edge}
                style={{ left: RIGHT_CARD_X, top: cardTopOf(outgoing, edge.relation_id) }}
                focused={focusedId === edge.relation_id}
                fieldFocused={
                  Boolean(focusField) &&
                  (edge.field === focusField || edge.title_field === focusField)
                }
                focusField={focusField}
                dragTarget={dragTargetId === edge.relation_id}
                cardRef={(node) => {
                  if (node) relationCardsRef.current.set(edge.relation_id, node)
                  else relationCardsRef.current.delete(edge.relation_id)
                }}
                onFocus={() => setFocusedId(edge.relation_id)}
                onOpen={() => onOpenRelation(edge)}
                onJump={() => jumpToEntity(edge)}
                onCandidate={edge.type === 'lookup' ? () => openCandidate(edge) : undefined}
                onMouseEnter={() => {
                  if (dragState?.source === 'center') setDragTargetId(edge.relation_id)
                }}
                onMouseUp={(event) => {
                  if (!dragState) return
                  event.stopPropagation()
                  finishDrag(edge)
                }}
              />
            ))}
            <div className="relation-graph-note">
              拖拽连线只打开配置抽屉；确认保存前不会改变关系模型。
            </div>
          </div>
        </div>
      )}
      <Modal
        open={Boolean(candidateEdge)}
        title={`候选记录 · ${candidateEdge?.target_entity_name || ''}`}
        width={840}
        footer={null}
        onCancel={() => setCandidateEdge(null)}
      >
        {candidateEdge && (
          <>
            <Space style={{ marginBottom: 12 }}>
              <Input.Search
                allowClear
                value={candidateKeyword}
                placeholder="搜索标题"
                onChange={(event) => setCandidateKeyword(event.target.value)}
                onSearch={(value) => void previewCandidates(candidateEdge, value)}
                style={{ width: 280 }}
              />
              <span className="v-meta">
                结果同时应用目标记录权限、软删除状态与关系过滤条件
              </span>
            </Space>
            <Alert
              type="info"
              showIcon
              message={`已配置过滤：${JSON.stringify(candidates?.filters || {})}`}
              style={{ marginBottom: 12 }}
            />
            <Table
              rowKey={(row) => String(row.id)}
              size="small"
              loading={candidateLoading}
              pagination={false}
              dataSource={candidates?.records.list || []}
              columns={[
                {
                  title: candidates?.title_field_label || '标题',
                  render: (_, row) =>
                    String(
                      row[candidates?.title_field || 'title'] ??
                        row.title ??
                        row.id ??
                        '',
                    ),
                },
                { title: 'ID', dataIndex: 'id', width: 90 },
                { title: '归属部门', dataIndex: 'owner_dept', width: 120 },
              ]}
            />
          </>
        )}
      </Modal>
    </div>
  )
}

function RelationNode({
  edge,
  style,
  focused,
  fieldFocused,
  focusField,
  dragTarget,
  cardRef,
  onFocus,
  onOpen,
  onJump,
  onCandidate,
  onMouseEnter,
  onMouseUp,
}: {
  edge: EntityRelationGraphEdge
  style: CSSProperties
  focused: boolean
  fieldFocused: boolean
  focusField?: string
  dragTarget: boolean
  cardRef: (node: HTMLButtonElement | null) => void
  onFocus: () => void
  onOpen: () => void
  onJump: () => void
  onCandidate?: () => void
  onMouseEnter: () => void
  onMouseUp: (event: ReactMouseEvent<HTMLDivElement>) => void
}) {
  return (
    <div
      className={`relation-graph-node${dragTarget ? ' is-drag-target' : ''}`}
      style={style}
      onMouseEnter={onMouseEnter}
      onMouseUp={onMouseUp}
    >
      <button
        ref={cardRef}
        type="button"
        className={`relation-graph-card${focused ? ' is-focused' : ''}${fieldFocused ? ' is-field-focused' : ''}`}
        onClick={() => {
          onFocus()
          onOpen()
        }}
      >
        <Tag color={edge.type === 'lookup' ? 'blue' : 'orange'}>
          {edgeTypeLabel(edge)}
        </Tag>
        <strong className={fieldFocused ? 'is-field-focused' : undefined}>
          {edge.type === 'lookup' ? edge.field : edge.relation_name}
        </strong>
        {focusField && (
          <Tag color="error">定位字段：{focusField}</Tag>
        )}
        <span>
          {edge.source_entity_name} → {edge.target_entity_name}
        </span>
        <small>
          {edge.direction === 'incoming' ? '入向' : '出向'} · {edge.field} ·{' '}
          {edge.cardinality}（{cardinalityLabel(edge.cardinality)}） · 引用 {edge.reference_count}
          {edge.cascade_delete ? ' · 级联删除' : ' · 有明细禁止删除'}
        </small>
      </button>
      <div className="relation-graph-node-actions">
        <Button size="small" type="link" onClick={onJump}>
          跳转
        </Button>
        {onCandidate && (
          <Button size="small" type="link" onClick={onCandidate}>
            候选
          </Button>
        )}
      </div>
    </div>
  )
}
