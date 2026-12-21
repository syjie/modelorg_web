import { describe, expect, it } from 'vitest'

import type { FlowGraphNode } from './flowDesign'
import {
  FLOW_NODE_PALETTE,
  addFlowNode,
  arrangeFlowNodesByDirection,
  createDefaultFlowNodes,
  deleteFlowEdge,
  deleteFlowNode,
  getAvailableNextTargets,
  getFlowEdges,
  getFlowNodeSize,
  getFlowLayoutDirection,
  getSecondFlowNodeId,
  layoutFlowNodes,
  normalizeFlowJson,
  setConditionBranchLineShape,
  setConditionBranchTarget,
  setConditionDefaultLineShape,
  setConditionDefaultTarget,
  setNodeLineShape,
  setNodeNextTarget,
  toProcessFlowJson,
} from './flowDesign'

const makeNode = (
  nodeId: string,
  type: FlowGraphNode['type'],
  nodeTo: string[] = [],
): FlowGraphNode => ({
  nodeId,
  nodeType: type === 'start' ? 1 : type === 'end' ? 99 : type === 'condition' ? 3 : 4,
  type,
  nodeName: nodeId,
  nodeDisplayName: nodeId,
  nodeFrom: '',
  nodeTo,
  nodeProperty: type === 'condition' ? { groupConditions: [], defaultTransitionNodeId: '' } : {},
  extra: {},
})

describe('流程自动布局', () => {
  it('默认节点按从左到右横向排布并保持连线', () => {
    const nodes = createDefaultFlowNodes()
    const start = nodes.find((node) => node.type === 'start') as FlowGraphNode
    const approval = nodes.find((node) => node.type === 'approval') as FlowGraphNode
    const end = nodes.find((node) => node.type === 'end') as FlowGraphNode

    expect(start.nodeX).toBeLessThan(approval.nodeX as number)
    expect(approval.nodeX).toBeLessThan(end.nodeX as number)
    expect(Math.abs((start.nodeY as number) - (approval.nodeY as number))).toBeLessThan(20)
    expect(getFlowEdges(nodes)).toHaveLength(2)
  })

  it('缺少坐标的历史节点默认转为横向布局', () => {
    const nodes = layoutFlowNodes([
      makeNode('start', 'start', ['approve']),
      makeNode('approve', 'approval', ['end']),
      makeNode('end', 'end'),
    ])
    const start = nodes.find((node) => node.nodeId === 'start') as FlowGraphNode
    const approve = nodes.find((node) => node.nodeId === 'approve') as FlowGraphNode
    const end = nodes.find((node) => node.nodeId === 'end') as FlowGraphNode

    expect(start.nodeX).toBeLessThan(approve.nodeX as number)
    expect(approve.nodeX).toBeLessThan(end.nodeX as number)
    expect(Math.abs((start.nodeY as number) - (end.nodeY as number))).toBeLessThan(20)
  })

  it('第二个节点位于发起节点下方时切换为纵向布局', () => {
    const vertical = layoutFlowNodes([
      { ...makeNode('start', 'start', ['approve']), nodeX: 56, nodeY: 56 },
      { ...makeNode('approve', 'approval', ['end']), nodeX: 56, nodeY: 188 },
      makeNode('end', 'end'),
    ])
    const start = vertical.find((node) => node.nodeId === 'start') as FlowGraphNode
    const approve = vertical.find((node) => node.nodeId === 'approve') as FlowGraphNode
    const end = vertical.find((node) => node.nodeId === 'end') as FlowGraphNode
    const centerX = (node: FlowGraphNode) =>
      (node.nodeX ?? 0) + getFlowNodeSize(node.type).width / 2

    expect(getFlowLayoutDirection(vertical)).toBe('vertical')
    expect(centerX(start)).toBe(centerX(approve))
    expect(centerX(approve)).toBe(centerX(end))
    expect(start.nodeY).toBeLessThan(approve.nodeY as number)
    expect(approve.nodeY).toBeLessThan(end.nodeY as number)
  })

  it('横向布局下条件分支同列上下排布，结束节点位于分支右侧', () => {
    const condition = makeNode('condition', 'condition', ['approval_a', 'approval_b', 'end'])
    condition.nodeProperty = {
      groupConditions: [
        {
          groupId: 'g1',
          groupName: '条件组1',
          weight: 1,
          condRelation: true,
          conditionList: [],
          targetNodeId: 'approval_a',
        },
        {
          groupId: 'g2',
          groupName: '条件组2',
          weight: 2,
          condRelation: true,
          conditionList: [],
          targetNodeId: 'approval_b',
        },
      ],
      defaultTransitionNodeId: 'end',
    }
    const nodes = layoutFlowNodes([
      makeNode('start', 'start', ['condition']),
      condition,
      makeNode('approval_a', 'approval', ['end']),
      makeNode('approval_b', 'approval', ['end']),
      makeNode('end', 'end'),
    ])
    const byId = new Map(nodes.map((node) => [node.nodeId, node]))
    const start = byId.get('start') as FlowGraphNode
    const approvalA = byId.get('approval_a') as FlowGraphNode
    const approvalB = byId.get('approval_b') as FlowGraphNode
    const end = byId.get('end') as FlowGraphNode

    expect(approvalA.nodeX).toBe(approvalB.nodeX)
    expect(Math.abs((approvalA.nodeY as number) - (approvalB.nodeY as number))).toBeGreaterThan(0)
    expect(start.nodeX).toBeLessThan(byId.get('condition')?.nodeX as number)
    expect((byId.get('condition')?.nodeX as number)).toBeLessThan(approvalA.nodeX as number)
    expect(approvalA.nodeX).toBeLessThan(end.nodeX as number)
  })

  it('已有显式坐标的节点保持用户拖拽位置', () => {
    const nodes = [
      { ...makeNode('start', 'start', ['end']), nodeX: 120, nodeY: 80 },
      { ...makeNode('end', 'end'), nodeX: 420, nodeY: 310 },
    ]
    expect(layoutFlowNodes(nodes)).toEqual(nodes)
  })

  it('第二个节点拖到发起节点下方后，后续节点自动切换为纵向排布', () => {
    const nodes = createDefaultFlowNodes().map((node) =>
      node.nodeId === 'approval' ? { ...node, nodeX: 40, nodeY: 260 } : node,
    )
    const arranged = arrangeFlowNodesByDirection(nodes, 'vertical', {
      nodeId: 'approval',
      position: { x: 40, y: 260 },
    })
    const start = arranged.find((node) => node.type === 'start') as FlowGraphNode
    const approval = arranged.find((node) => node.type === 'approval') as FlowGraphNode
    const end = arranged.find((node) => node.type === 'end') as FlowGraphNode
    const centerX = (node: FlowGraphNode) =>
      (node.nodeX ?? 0) + getFlowNodeSize(node.type).width / 2

    expect(start.nodeX).toBe(56)
    expect(start.nodeY).toBe(56)
    expect(centerX(start)).toBe(centerX(approval))
    expect(centerX(approval)).toBe(centerX(end))
    expect(approval.nodeY).toBe(260)
    expect(end.nodeY).toBe(392)
    expect(getSecondFlowNodeId(arranged)).toBe('approval')
  })

  it('第二个节点拖到发起节点右侧后，后续节点自动切换回横向排布', () => {
    const nodes = createDefaultFlowNodes().map((node) => {
      if (node.nodeId === 'approval') return { ...node, nodeX: 350, nodeY: 400 }
      if (node.nodeId === 'end') return { ...node, nodeX: 56, nodeY: 392 }
      return node
    })
    const arranged = arrangeFlowNodesByDirection(nodes, 'horizontal', {
      nodeId: 'approval',
      position: { x: 350, y: 400 },
    })
    const start = arranged.find((node) => node.type === 'start') as FlowGraphNode
    const approval = arranged.find((node) => node.type === 'approval') as FlowGraphNode
    const end = arranged.find((node) => node.type === 'end') as FlowGraphNode
    const centerY = (node: FlowGraphNode) =>
      (node.nodeY ?? 0) + getFlowNodeSize(node.type).height / 2

    expect(start.nodeX).toBe(56)
    expect(approval.nodeX).toBe(350)
    expect(end.nodeX).toBe(562)
    expect(centerY(start)).toBe(centerY(approval))
    expect(centerY(approval)).toBe(centerY(end))
  })

  it('纵向布局下条件分支左右排布在同一行并避开画布左边界', () => {
    const condition = makeNode('condition', 'condition', ['approval_a', 'approval_b', 'end'])
    condition.nodeProperty = {
      groupConditions: [
        {
          groupId: 'g1',
          groupName: '条件组1',
          weight: 1,
          condRelation: true,
          conditionList: [],
          targetNodeId: 'approval_a',
        },
        {
          groupId: 'g2',
          groupName: '条件组2',
          weight: 2,
          condRelation: true,
          conditionList: [],
          targetNodeId: 'approval_b',
        },
      ],
      defaultTransitionNodeId: 'end',
    }
    const nodes = [
      { ...makeNode('start', 'start', ['condition']), nodeX: 56, nodeY: 56 },
      { ...condition, nodeX: 42, nodeY: 200 },
      { ...makeNode('approval_a', 'approval', ['end']), nodeX: 20, nodeY: 340 },
      { ...makeNode('approval_b', 'approval', ['end']), nodeX: 240, nodeY: 340 },
      { ...makeNode('end', 'end'), nodeX: 120, nodeY: 470 },
    ]
    const arranged = arrangeFlowNodesByDirection(nodes, 'vertical', {
      nodeId: 'condition',
      position: { x: 42, y: 200 },
    })
    const byId = new Map(arranged.map((node) => [node.nodeId, node]))
    const approvalA = byId.get('approval_a') as FlowGraphNode
    const approvalB = byId.get('approval_b') as FlowGraphNode
    const end = byId.get('end') as FlowGraphNode

    expect(Math.min(...arranged.map((node) => node.nodeX ?? 0))).toBeGreaterThanOrEqual(12)
    expect(approvalA.nodeY).toBe(approvalB.nodeY)
    expect(approvalA.nodeX).not.toBe(approvalB.nodeX)
    expect(end.nodeY).toBeGreaterThan(approvalA.nodeY as number)
  })

  it('连线拖拽折点随 flow_json 保存并回显', () => {
    const nodes = createDefaultFlowNodes().map((node) =>
      node.nodeId === 'start'
        ? {
            ...node,
            extra: {
              ...node.extra,
              edgeRoutes: {
                'start-to-approval': { bend: { x: 210, y: 128 } },
              },
            },
          }
        : node,
    )
    const edge = getFlowEdges(nodes).find((item) => item.id === 'start-to-approval')
    expect(edge?.route?.bend).toEqual({ x: 210, y: 128 })

    const saved = toProcessFlowJson(nodes, { rule: [], options: {} })
    const restored = normalizeFlowJson(saved)
    expect(
      getFlowEdges(restored).find((item) => item.id === 'start-to-approval')?.route?.bend,
    ).toEqual({ x: 210, y: 128 })
  })

  it('删除线性连线会移除流转关系并清理折点配置', () => {
    const nodes = createDefaultFlowNodes().map((node) =>
      node.nodeId === 'start'
        ? {
            ...node,
            extra: {
              ...node.extra,
              edgeRoutes: {
                'start-to-approval': { bend: { x: 210, y: 128 } },
              },
            },
          }
        : node,
    )
    const edge = getFlowEdges(nodes).find((item) => item.id === 'start-to-approval')
    expect(edge).toBeTruthy()
    const next = deleteFlowEdge(nodes, edge as NonNullable<typeof edge>)
    const start = next.find((node) => node.nodeId === 'start') as FlowGraphNode

    expect(start.nodeTo).toEqual([])
    expect(start.extra.edgeRoutes).toBeUndefined()
    expect(getFlowEdges(next).some((item) => item.id === 'start-to-approval')).toBe(false)
  })

  it('删除中间节点会同时移除前后连线，不自动桥接下一节点', () => {
    const nodes = createDefaultFlowNodes().map((node) =>
      node.nodeId === 'start'
        ? {
            ...node,
            extra: {
              ...node.extra,
              edgeRoutes: {
                'start-to-approval': { bend: { x: 180, y: 120 } },
              },
            },
          }
        : node,
    )
    const next = deleteFlowNode(nodes, 'approval')
    const start = next.find((node) => node.nodeId === 'start') as FlowGraphNode
    const end = next.find((node) => node.nodeId === 'end') as FlowGraphNode

    expect(next.map((node) => node.nodeId)).toEqual(['start', 'end'])
    expect(start.nodeTo).toEqual([])
    expect(start.extra.edgeRoutes).toBeUndefined()
    expect(end.nodeFrom).toBe('')
    expect(getFlowEdges(next)).toHaveLength(0)
  })

  it('删除条件分支目标节点会清空对应分支和默认分支，不自动改接其他节点', () => {
    const condition = makeNode('condition', 'condition', ['approval_a', 'approval_b', 'end'])
    condition.nodeProperty = {
      groupConditions: [
        {
          groupId: 'g1',
          groupName: '条件组1',
          weight: 1,
          condRelation: true,
          conditionList: [],
          targetNodeId: 'approval_a',
        },
        {
          groupId: 'g2',
          groupName: '条件组2',
          weight: 2,
          condRelation: true,
          conditionList: [],
          targetNodeId: 'approval_b',
        },
      ],
      defaultTransitionNodeId: 'approval_a',
    }
    const nodes = [
      makeNode('start', 'start', ['condition']),
      condition,
      makeNode('approval_a', 'approval', ['end']),
      makeNode('approval_b', 'approval', ['end']),
      makeNode('end', 'end'),
    ]

    const next = deleteFlowNode(nodes, 'approval_a')
    const updatedCondition = next.find(
      (node) => node.nodeId === 'condition',
    ) as FlowGraphNode

    expect(updatedCondition.nodeProperty.groupConditions?.[0]?.targetNodeId).toBe('')
    expect(updatedCondition.nodeProperty.groupConditions?.[1]?.targetNodeId).toBe(
      'approval_b',
    )
    expect(updatedCondition.nodeProperty.defaultTransitionNodeId).toBe('')
    expect(updatedCondition.nodeTo).toEqual(['approval_b'])
    expect(getFlowEdges(next).some((edge) => edge.target === 'approval_a')).toBe(false)
  })

  it('删除条件连线会清空对应分支目标并保留其他分支', () => {
    const condition = makeNode('condition', 'condition', ['approval_a', 'approval_b', 'end'])
    condition.nodeProperty = {
      groupConditions: [
        {
          groupId: 'g1',
          groupName: '条件组1',
          weight: 1,
          condRelation: true,
          conditionList: [],
          targetNodeId: 'approval_a',
        },
        {
          groupId: 'g2',
          groupName: '条件组2',
          weight: 2,
          condRelation: true,
          conditionList: [],
          targetNodeId: 'approval_b',
        },
      ],
      defaultTransitionNodeId: 'end',
    }
    const nodes = [
      makeNode('start', 'start', ['condition']),
      condition,
      makeNode('approval_a', 'approval', ['end']),
      makeNode('approval_b', 'approval', ['end']),
      makeNode('end', 'end'),
    ]
    const groupEdge = getFlowEdges(nodes).find((item) => item.id === 'condition-group-g1')
    expect(groupEdge).toBeTruthy()
    const afterGroupDelete = deleteFlowEdge(nodes, groupEdge as NonNullable<typeof groupEdge>)
    const conditionAfterGroupDelete = afterGroupDelete.find(
      (node) => node.nodeId === 'condition',
    ) as FlowGraphNode
    expect(
      conditionAfterGroupDelete.nodeProperty.groupConditions?.[0]?.targetNodeId,
    ).toBe('')
    expect(
      conditionAfterGroupDelete.nodeProperty.groupConditions?.[1]?.targetNodeId,
    ).toBe('approval_b')
    expect(
      getFlowEdges(afterGroupDelete).some((item) => item.id === 'condition-group-g1'),
    ).toBe(false)

    const defaultEdge = getFlowEdges(afterGroupDelete).find(
      (item) => item.id === 'condition-default',
    )
    expect(defaultEdge).toBeTruthy()
    const afterDefaultDelete = deleteFlowEdge(
      afterGroupDelete,
      defaultEdge as NonNullable<typeof defaultEdge>,
    )
    const conditionAfterDefaultDelete = afterDefaultDelete.find(
      (node) => node.nodeId === 'condition',
    ) as FlowGraphNode
    expect(conditionAfterDefaultDelete.nodeProperty.defaultTransitionNodeId).toBe('')
  })

  it('新增节点后坐标不重叠', () => {
    const base = createDefaultFlowNodes()
    const result = addFlowNode(base, 'approval', { afterNodeId: 'start' })
    const positions = new Set(
      result.nodes.map((node) => `${String(node.nodeX)}:${String(node.nodeY)}`),
    )
    expect(result.nodes).toHaveLength(4)
    expect(positions.size).toBe(4)
    expect(result.nodes.some((node) => node.nodeId === 'end')).toBe(true)
    expect(getFlowEdges(result.nodes)).toHaveLength(3)
  })

  it('新增节点不会重置用户已拖拽的节点位置', () => {
    const nodes = [
      makeNode('start', 'start', ['approval_a']),
      makeNode('approval_a', 'approval', ['approval_b']),
      makeNode('approval_b', 'approval', ['end']),
      makeNode('end', 'end'),
    ].map((node, index) => ({
      ...node,
      nodeX: 120 + index * 280,
      nodeY: 90 + index * 70,
    }))
    const result = addFlowNode(nodes, 'approval', { afterNodeId: 'approval_a' })

    expect(result.nodes.find((node) => node.nodeId === 'start')).toMatchObject({
      nodeX: 120,
      nodeY: 90,
    })
    expect(result.nodes.find((node) => node.nodeId === 'approval_a')).toMatchObject({
      nodeX: 400,
      nodeY: 160,
    })
    expect(result.nodes.find((node) => node.nodeId === 'end')).toMatchObject({
      nodeX: 960,
      nodeY: 300,
    })
  })
})

describe('节点自由关联', () => {
  const makeLinearNodes = () => [
    makeNode('start', 'start', ['approval_a']),
    makeNode('approval_a', 'approval', ['approval_b']),
    makeNode('approval_b', 'approval', ['end']),
    makeNode('end', 'end'),
  ]

  it('候选目标排除当前节点与开始节点，可包含任意其他节点', () => {
    const nodes = makeLinearNodes()
    expect(getAvailableNextTargets(nodes, 'approval_a').map((node) => node.nodeId)).toEqual([
      'approval_b',
      'end',
    ])
    expect(getAvailableNextTargets(nodes, 'start').map((node) => node.nodeId)).toEqual([
      'approval_a',
      'approval_b',
      'end',
    ])
  })

  it('普通节点可跳过中间节点关联到任意目标，画布连线同步更新', () => {
    const next = setNodeNextTarget(makeLinearNodes(), 'approval_a', 'end')
    const edges = getFlowEdges(next)

    expect(next.find((node) => node.nodeId === 'approval_a')?.nodeTo).toEqual(['end'])
    expect(edges).toContainEqual({
      id: 'approval_a-to-end',
      source: 'approval_a',
      target: 'end',
      kind: 'linear',
      lineShape: 'straight',
    })
    expect(edges.some((edge) => edge.source === 'approval_a' && edge.target === 'approval_b')).toBe(
      false,
    )
  })

  it('条件组与默认分支都可自由关联任意其他节点', () => {
    const condition = makeNode('condition', 'condition', ['end'])
    condition.nodeProperty = {
      groupConditions: [
        {
          groupId: 'g1',
          groupName: '条件组1',
          weight: 1,
          condRelation: true,
          conditionList: [],
          targetNodeId: 'approval_a',
        },
      ],
      defaultTransitionNodeId: 'end',
    }
    const nodes = [
      makeNode('start', 'start', ['condition']),
      condition,
      makeNode('approval_a', 'approval', ['end']),
      makeNode('approval_b', 'approval', ['end']),
      makeNode('end', 'end'),
    ]
    const withBranch = setConditionBranchTarget(nodes, 'condition', 'g1', 'approval_b')
    const withDefault = setConditionDefaultTarget(withBranch, 'condition', 'approval_a')
    const updatedCondition = withDefault.find((node) => node.nodeId === 'condition')

    expect(updatedCondition?.nodeProperty.groupConditions?.[0].targetNodeId).toBe('approval_b')
    expect(updatedCondition?.nodeProperty.defaultTransitionNodeId).toBe('approval_a')
    expect(getFlowEdges(withDefault).filter((edge) => edge.source === 'condition')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ target: 'approval_b', kind: 'condition' }),
        expect.objectContaining({ target: 'approval_a', kind: 'default' }),
      ]),
    )
  })

  it('普通节点和条件分支可分别切换直线或曲线', () => {
    const linear = setNodeLineShape(makeLinearNodes(), 'approval_a', 'straight')
    expect(
      getFlowEdges(linear).find(
        (edge) => edge.source === 'approval_a' && edge.target === 'approval_b',
      )?.lineShape,
    ).toBe('straight')

    const condition = makeNode('condition', 'condition', ['approval_a', 'end'])
    condition.nodeProperty = {
      groupConditions: [
        {
          groupId: 'g1',
          groupName: '条件组1',
          weight: 1,
          condRelation: true,
          conditionList: [],
          targetNodeId: 'approval_a',
        },
      ],
      defaultTransitionNodeId: 'end',
    }
    const nodes = [
      makeNode('start', 'start', ['condition']),
      condition,
      makeNode('approval_a', 'approval', ['end']),
      makeNode('end', 'end'),
    ]
    const withBranchShape = setConditionBranchLineShape(
      nodes,
      'condition',
      'g1',
      'straight',
    )
    const withDefaultShape = setConditionDefaultLineShape(
      withBranchShape,
      'condition',
      'straight',
    )
    const edges = getFlowEdges(withDefaultShape).filter((edge) => edge.source === 'condition')
    expect(edges.find((edge) => edge.kind === 'condition')?.lineShape).toBe('straight')
    expect(edges.find((edge) => edge.kind === 'default')?.lineShape).toBe('straight')
  })

  it('普通节点与条件分支的连线形状可保存并回显', () => {
    const condition = makeNode('condition', 'condition', ['approval_a', 'end'])
    condition.nodeProperty = {
      groupConditions: [
        {
          groupId: 'g1',
          groupName: '条件组1',
          weight: 1,
          condRelation: true,
          conditionList: [],
          targetNodeId: 'approval_a',
        },
      ],
      defaultTransitionNodeId: 'end',
    }
    const nodes = setNodeLineShape(
      setConditionDefaultLineShape(
        setConditionBranchLineShape(
          [
            makeNode('start', 'start', ['condition']),
            condition,
            makeNode('approval_a', 'approval', ['end']),
            makeNode('end', 'end'),
          ],
          'condition',
          'g1',
          'straight',
        ),
        'condition',
        'straight',
      ),
      'approval_a',
      'straight',
    )

    const serialized = toProcessFlowJson(nodes, { rule: [], options: {} })
    const restored = normalizeFlowJson(serialized)
    const restoredApproval = restored.find((node) => node.nodeId === 'approval_a')
    const restoredCondition = restored.find((node) => node.nodeId === 'condition')

    expect(restoredApproval?.nodeProperty.transitionLineShape).toBe('straight')
    expect(restoredCondition?.nodeProperty.defaultTransitionLineShape).toBe('straight')
    expect(restoredCondition?.nodeProperty.groupConditions?.[0].lineShape).toBe('straight')
    expect(
      getFlowEdges(restored).find(
        (edge) => edge.source === 'condition' && edge.kind === 'condition',
      )?.lineShape,
    ).toBe('straight')
    expect(
      getFlowEdges(restored).find(
        (edge) => edge.source === 'condition' && edge.kind === 'default',
      )?.lineShape,
    ).toBe('straight')
  })

  it('节点面板不再提供抄送人节点', () => {
    expect(FLOW_NODE_PALETTE.map((item) => item.type)).toEqual([
      'approval',
      'condition',
      'start',
      'end',
    ])
  })
})
