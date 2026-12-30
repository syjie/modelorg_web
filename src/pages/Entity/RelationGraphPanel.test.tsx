import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { App as AntdApp } from 'antd'
import { afterEach, expect, it, vi } from 'vitest'

import type { EntityRelationGraphDTO } from '../../api/entity'
import { fetchEntityRelationGraph, previewEntityRelation } from '../../api/entity'
import RelationGraphPanel from './RelationGraphPanel'

vi.mock('../../api/entity', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/entity')>()
  return {
    ...actual,
    fetchEntityRelationGraph: vi.fn(),
    previewEntityRelation: vi.fn(),
  }
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

it('入向查找关系按边来源实体预览候选记录', async () => {
  const graph: EntityRelationGraphDTO = {
    entity_id: 2,
    entity_name: '订单',
    outgoing_count: 0,
    incoming_count: 1,
    edges: [{
      relation_id: 11,
      source_entity_id: 1,
      source_entity_name: '审批单',
      target_entity_id: 2,
      target_entity_name: '订单',
      type: 'lookup',
      field: 'order_id',
      direction: 'incoming',
      cardinality: 'many_to_one',
      relation_name: '关联订单',
      inverse_relation_name: '审批单',
      title_field: 'title',
      cascade_delete: false,
      reference_count: 1,
    }],
  }
  vi.mocked(fetchEntityRelationGraph).mockResolvedValue(graph)
  vi.mocked(previewEntityRelation).mockResolvedValue({
    relation_id: 11,
    target_entity_id: 2,
    target_entity_name: '订单',
    title_field: 'title',
    title_field_label: '标题',
    filters: {},
    records: { total: 1, list: [{ id: 7, title: '订单 A' }] },
  })
  render(
    <AntdApp>
      <RelationGraphPanel entityId={2} onOpenRelation={vi.fn()} />
    </AntdApp>,
  )
  fireEvent.click(screen.getByText('列表'))
  expect(await screen.findByText('审批单 → 订单')).toBeTruthy()
  fireEvent.click(await screen.findByRole('button', { name: /候\s*选/ }))
  await waitFor(() => expect(previewEntityRelation).toHaveBeenCalledWith(1, {
    relation_id: 11, keyword: '', page: 1, limit: 50,
  }))
  expect(await screen.findByText('订单 A')).toBeTruthy()
})

it('以 SVG 连线展示方向、类型、字段和基数，并保留聚焦搜索与跳转', async () => {
  const graph: EntityRelationGraphDTO = {
    entity_id: 2,
    entity_name: '订单',
    outgoing_count: 1,
    incoming_count: 1,
    edges: [
      {
        relation_id: 11,
        source_entity_id: 1,
        source_entity_name: '审批单',
        target_entity_id: 2,
        target_entity_name: '订单',
        type: 'lookup',
        field: 'order_id',
        direction: 'incoming',
        cardinality: 'many_to_one',
        relation_name: '关联订单',
        inverse_relation_name: '审批单',
        title_field: 'title',
        cascade_delete: false,
        reference_count: 1,
      },
      {
        relation_id: 12,
        source_entity_id: 2,
        source_entity_name: '订单',
        target_entity_id: 3,
        target_entity_name: '费用明细',
        type: 'master_detail',
        field: 'items',
        direction: 'outgoing',
        cardinality: 'one_to_many',
        relation_name: '费用明细',
        inverse_relation_name: '订单',
        title_field: 'title',
        cascade_delete: true,
        reference_count: 2,
      },
    ],
  }
  const onJumpEntity = vi.fn()
  vi.mocked(fetchEntityRelationGraph).mockResolvedValue(graph)
  render(
    <AntdApp>
      <RelationGraphPanel
        entityId={2}
        focusRelationId={11}
        focusField="order_id"
        onOpenRelation={vi.fn()}
        onJumpEntity={onJumpEntity}
      />
    </AntdApp>,
  )

  const incomingEdge = await screen.findByTestId('relation-edge-11')
  const outgoingEdge = screen.getByTestId('relation-edge-12')
  expect(incomingEdge.getAttribute('data-direction')).toBe('incoming')
  expect(incomingEdge.getAttribute('data-cardinality')).toBe('many_to_one')
  expect(incomingEdge.querySelector('.relation-graph-edge-line')?.getAttribute('marker-end'))
    .toContain('-lookup')
  expect(incomingEdge.textContent).toContain('查找关联 · 入向')
  expect(incomingEdge.textContent).toContain('字段 order_id')
  expect(incomingEdge.textContent).toContain('N : 1 · 引用 1')
  expect(outgoingEdge.getAttribute('data-direction')).toBe('outgoing')
  expect(outgoingEdge.querySelector('.relation-graph-edge-line')?.getAttribute('marker-end'))
    .toContain('-master')
  expect(outgoingEdge.textContent).toContain('主从 · 出向')
  expect(outgoingEdge.textContent).toContain('字段 items')
  expect(outgoingEdge.textContent).toContain('1 : N · 引用 2')

  const fieldLabel = screen.getByText('order_id', { selector: 'strong' })
  const card = fieldLabel.closest('button')
  expect(card).toBeTruthy()
  await waitFor(() => {
    expect(card?.className).toContain('is-focused')
    expect(card?.className).toContain('is-field-focused')
  })
  expect(card && document.activeElement).toBe(card)

  const incomingNode = fieldLabel.closest('.relation-graph-node')
  if (!(incomingNode instanceof HTMLElement)) throw new Error('未找到入向关系节点')
  fireEvent.click(within(incomingNode).getByRole('button', { name: '跳转' }))
  expect(onJumpEntity).toHaveBeenCalledWith(1, '审批单')

  fireEvent.change(screen.getByPlaceholderText('搜索目标实体、字段或关系名称'), {
    target: { value: '费用明细' },
  })
  expect(await screen.findByTestId('relation-edge-12')).toBeTruthy()
  expect(screen.queryByTestId('relation-edge-11')).toBeNull()
})

it('拖拽连线只在释放到关系节点时打开配置入口，确认前不改图模型', async () => {
  const edge = {
    relation_id: 11,
    source_entity_id: 2,
    source_entity_name: '订单',
    target_entity_id: 1,
    target_entity_name: '审批单',
    type: 'lookup' as const,
    field: 'target_ref',
    direction: 'outgoing' as const,
    cardinality: 'many_to_one',
    relation_name: '关联审批单',
    inverse_relation_name: '订单',
    title_field: 'title',
    cascade_delete: false,
    reference_count: 1,
  }
  const onOpenRelation = vi.fn()
  vi.mocked(fetchEntityRelationGraph).mockResolvedValue({
    entity_id: 2,
    entity_name: '订单',
    outgoing_count: 1,
    incoming_count: 0,
    edges: [edge],
  })
  render(
    <AntdApp>
      <RelationGraphPanel entityId={2} onOpenRelation={onOpenRelation} />
    </AntdApp>,
  )

  const edgeNode = await screen.findByTestId('relation-edge-11')
  const canvas = document.querySelector<HTMLElement>('.relation-graph-canvas')
  if (!canvas) throw new Error('未找到关系图画布')
  fireEvent.mouseDown(screen.getByTestId('relation-edge-handle-11'), { button: 0 })
  expect(screen.getByTestId('relation-graph-drag-preview')).toBeTruthy()
  fireEvent.mouseMove(canvas, { clientX: 1100, clientY: 120 })
  fireEvent.mouseUp(canvas)
  expect(onOpenRelation).toHaveBeenCalledTimes(1)
  expect(onOpenRelation).toHaveBeenLastCalledWith(edge)
  expect(screen.queryByTestId('relation-graph-drag-preview')).toBeNull()
  expect(edgeNode.isConnected).toBe(true)

  onOpenRelation.mockClear()
  fireEvent.mouseDown(
    screen.getByRole('button', { name: '从当前实体拖拽关系连线' }),
    { button: 0 },
  )
  const targetNode = screen.getByText('target_ref', { selector: 'strong' })
    .closest('.relation-graph-node')
  if (!(targetNode instanceof HTMLElement)) throw new Error('未找到目标关系节点')
  fireEvent.mouseEnter(targetNode)
  fireEvent.mouseUp(targetNode)

  expect(onOpenRelation).toHaveBeenCalledTimes(1)
  expect(onOpenRelation).toHaveBeenCalledWith(edge)
  expect(fetchEntityRelationGraph).toHaveBeenCalledTimes(1)
  expect(previewEntityRelation).not.toHaveBeenCalled()
  expect(screen.getByTestId('relation-edge-11')).toBeTruthy()
})
