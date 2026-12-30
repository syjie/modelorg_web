import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { createDefaultFlowNodes } from '../../../utils/process/flowDesign'
import FlowCanvas from './FlowCanvas'

const makeProps = () => ({
  nodes: createDefaultFlowNodes(),
  selectedNodeId: null as string | null,
  simulationNodeStates: {} as Record<string, string>,
  fieldLabelMap: new Map<string, string>(),
  userNameMap: new Map<string, string>(),
  roleNameMap: new Map<string, string>(),
  deptNameMap: new Map<string, string>(),
  onSelectNode: vi.fn(),
  onMoveNode: vi.fn(),
  onMoveNodeEnd: vi.fn(),
  onMoveEdge: vi.fn(),
  onMoveEdgeEnd: vi.fn(),
  onDeleteEdge: vi.fn(),
  onDeleteNode: vi.fn(),
  onConnect: vi.fn(),
})

const renderCanvas = (props: ReturnType<typeof makeProps>) =>
  render(
    <ConfigProvider>
      <AntdApp>
        <FlowCanvas {...props} />
      </AntdApp>
    </ConfigProvider>,
  )

describe('流程画布', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.clearAllMocks()
  })

  it('渲染横向流程节点与连线，并支持点击选中', () => {
    const props = makeProps()
    const { container } = renderCanvas(props)

    fireEvent.click(screen.getByRole('button', { name: '选择节点审批人' }))
    expect(props.onSelectNode).toHaveBeenCalledWith('approval')
    expect(container.querySelectorAll('.fc-node')).toHaveLength(3)
    expect(container.querySelectorAll('.fc-edge')).toHaveLength(2)
  })

  it('拖拽节点时按位移更新坐标', () => {
    const props = makeProps()
    renderCanvas(props)

    const startNode = screen.getByRole('button', { name: '选择节点发起人' })
    fireEvent.pointerDown(startNode, { clientX: 100, clientY: 100 })
    fireEvent.pointerMove(window, { clientX: 160, clientY: 140 })
    fireEvent.pointerUp(window)

    expect(props.onMoveNode).toHaveBeenCalledWith('start', 116, 96)
    expect(props.onMoveNodeEnd).toHaveBeenCalledWith('start', 116, 96, 56, 56)
  })

  it('节点无障碍名称包含模拟路径状态', () => {
    const props = makeProps()
    renderCanvas({
      ...props,
      simulationNodeStates: { approval: 'uncertain' },
    })

    expect(
      screen.getByRole('button', { name: '选择节点审批人，无法确定' }),
    ).toBeTruthy()
  })

  it('并行分叉节点不提供会破坏多分支入口的在后方添加入口', () => {
    const props = {
      ...makeProps(),
      onAddNodeAfter: vi.fn(),
    }
    const approval = props.nodes.find((node) => node.nodeId === 'approval')
    expect(approval).toBeTruthy()
    props.nodes = [
      ...props.nodes,
      {
        ...approval!,
        nodeId: 'fork',
        nodeType: 10,
        type: 'parallel_fork',
        nodeName: '并行分叉',
        nodeDisplayName: '并行分叉',
        nodeFrom: 'start',
        nodeTo: ['approval', 'end'],
        nodeProperty: {
          joinMode: 'all',
          requiredCount: 2,
          joinNodeId: 'join',
          fieldPrems: [],
        },
        nodeX: 480,
        nodeY: 66,
      },
    ]
    renderCanvas(props)

    expect(
      screen.getByRole('button', { name: '在审批人后添加审批节点' }),
    ).toBeTruthy()
    expect(
      screen.queryByRole('button', { name: '在并行分叉后添加审批节点' }),
    ).toBeNull()
  })

  it('画布自适应缩放后拖拽位移按缩放比例换算', () => {
    const originalWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
    const originalHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get() {
        return this.classList?.contains('fc-viewport') ? 360 : 0
      },
    })
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
      configurable: true,
      get() {
        return this.classList?.contains('fc-viewport') ? 300 : 0
      },
    })
    try {
      const props = makeProps()
      const { container } = renderCanvas(props)
      const stage = container.querySelector('.fc-stage') as HTMLElement
      const scale = Number(stage.style.transform.match(/scale\(([^)]+)\)/)?.[1])
      expect(scale).toBeGreaterThan(0)
      expect(scale).toBeLessThan(1)

      const startNode = screen.getByRole('button', { name: '选择节点发起人' })
      fireEvent.pointerDown(startNode, { clientX: 100, clientY: 100 })
      fireEvent.pointerMove(window, { clientX: 200, clientY: 150 })
      fireEvent.pointerUp(window)

      const calls = vi.mocked(props.onMoveNode).mock.calls
      const [, nextX, nextY] = calls[calls.length - 1] || []
      expect(nextX).toBeGreaterThan(56 + 100)
      expect(nextY).toBeGreaterThan(36 + 50)
    } finally {
      const restore = (key: 'clientWidth' | 'clientHeight', descriptor?: PropertyDescriptor) => {
        if (descriptor) {
          Object.defineProperty(HTMLElement.prototype, key, descriptor)
        } else {
          delete (HTMLElement.prototype as unknown as Record<string, unknown>)[key]
        }
      }
      restore('clientWidth', originalWidth)
      restore('clientHeight', originalHeight)
    }
  })

  it('点击节点端口后可自由选择任意目标节点完成连线', () => {
    const props = makeProps()
    renderCanvas(props)

    fireEvent.click(screen.getByRole('button', { name: '从发起人连线' }))
    expect(screen.getByRole('status').textContent).toContain('正在从「发起人」选择目标节点')

    fireEvent.click(screen.getByRole('button', { name: '选择节点结束' }))
    expect(props.onConnect).toHaveBeenCalledWith('start', 'end')
    expect(screen.getByRole('status').textContent).toContain('拖动节点调整位置')
  })

  it('从节点端口拖出连线到目标节点可直接完成关联', () => {
    const props = makeProps()
    const { container } = renderCanvas(props)
    const port = screen.getByRole('button', { name: '从发起人连线' })
    const end = screen.getByRole('button', { name: '选择节点结束' })
    const originalElementFromPoint = document.elementFromPoint
    document.elementFromPoint = () => end
    try {
      fireEvent.pointerDown(port, { clientX: 100, clientY: 100 })
      fireEvent.pointerMove(window, { clientX: 300, clientY: 120 })
      expect(container.querySelector('.fc-connection-preview')).toBeTruthy()
      fireEvent.pointerUp(window, { clientX: 300, clientY: 120 })
      expect(props.onConnect).toHaveBeenCalledWith('start', 'end')
      expect(container.querySelector('.fc-connection-preview')).toBeNull()
    } finally {
      document.elementFromPoint = originalElementFromPoint
    }
  })

  it('拖拽连线可调整路径，双击可恢复自动走向', () => {
    const props = makeProps()
    const { container } = renderCanvas(props)
    const hit = container.querySelector('.fc-edge-hit') as SVGPathElement

    fireEvent.pointerDown(hit, { clientX: 100, clientY: 100 })
    fireEvent.pointerMove(window, { clientX: 160, clientY: 140 })
    fireEvent.pointerUp(window)
    expect(props.onMoveEdge).toHaveBeenCalledWith('start-to-approval', 'start', {
      x: 264,
      y: 138,
    })

    fireEvent.doubleClick(hit)
    expect(props.onMoveEdge).toHaveBeenLastCalledWith('start-to-approval', 'start', null)
  })

  it('选中连线后拖动圆点，双击圆点也可恢复自动走向', () => {
    const props = makeProps()
    const { container } = renderCanvas(props)
    const hit = container.querySelector('.fc-edge-hit') as SVGPathElement

    fireEvent.pointerDown(hit, { clientX: 100, clientY: 100 })
    fireEvent.pointerMove(window, { clientX: 160, clientY: 140 })
    fireEvent.pointerUp(window)
    const handle = container.querySelector('.fc-edge-handle') as SVGGElement
    expect(handle).toBeTruthy()

    fireEvent.doubleClick(handle)
    expect(props.onMoveEdge).toHaveBeenLastCalledWith('start-to-approval', 'start', null)
  })

  it('按节点配置分别渲染曲线与直线关联', () => {
    const props = makeProps()
    props.nodes = props.nodes.map((node) =>
      node.nodeId === 'approval'
        ? {
            ...node,
            nodeProperty: { ...node.nodeProperty, transitionLineShape: 'curve' as const },
          }
        : node,
    )
    const { container } = renderCanvas(props)
    const straightEdge = container.querySelector('.fc-edge.is-straight')
    const curveEdge = container.querySelector('.fc-edge.is-curve')

    expect(straightEdge?.getAttribute('d')).toContain(' L ')
    expect(curveEdge?.getAttribute('d')).toContain(' C ')
  })

  it('选中节点后按 Delete/Backspace 删除，输入控件聚焦时不触发', () => {
    const props = { ...makeProps(), selectedNodeId: 'approval' }
    renderCanvas(props)

    fireEvent.keyDown(window, { key: 'Delete' })
    expect(props.onDeleteNode).toHaveBeenCalledWith('approval')

    const input = document.createElement('input')
    document.body.appendChild(input)
    input.focus()
    fireEvent.keyDown(input, { key: 'Backspace' })
    expect(props.onDeleteNode).toHaveBeenCalledTimes(1)
    input.remove()
  })

  it('发起/结束节点选中后按键盘删除不会触发删除', () => {
    const props = { ...makeProps(), selectedNodeId: 'start' }
    renderCanvas(props)

    fireEvent.keyDown(window, { key: 'Delete' })
    expect(props.onDeleteNode).not.toHaveBeenCalled()
  })

  it('选中连线后按键盘 Delete 删除连线', () => {
    const props = makeProps()
    const { container } = renderCanvas(props)
    const hit = container.querySelector('.fc-edge-hit') as SVGPathElement

    fireEvent.click(hit)
    expect(props.onSelectNode).toHaveBeenCalledWith(null)
    fireEvent.keyDown(window, { key: 'Delete' })
    expect(props.onDeleteEdge).toHaveBeenCalledWith('start-to-approval', 'start')
  })

  it('按下连线后点击事件落到外层分组时仍保持选中并可键盘删除', () => {
    const props = makeProps()
    const { container } = renderCanvas(props)
    const hit = container.querySelector('.fc-edge-hit') as SVGPathElement

    fireEvent.pointerDown(hit, { clientX: 100, clientY: 100 })
    const group = container.querySelector('.fc-edge-group.is-selected') as SVGGElement
    expect(group).toBeTruthy()

    fireEvent.click(group)
    expect(container.querySelector('.fc-edge-group.is-selected')).toBe(group)

    fireEvent.keyDown(window, { key: 'Backspace' })
    expect(props.onDeleteEdge).toHaveBeenCalledWith('start-to-approval', 'start')
  })

  it('连线拖动结束时通知同一手势', () => {
    const props = makeProps()
    const { container } = renderCanvas(props)
    const hit = container.querySelector('.fc-edge-hit') as SVGPathElement

    fireEvent.pointerDown(hit, { clientX: 100, clientY: 100 })
    fireEvent.pointerMove(window, { clientX: 130, clientY: 120 })
    fireEvent.pointerMove(window, { clientX: 160, clientY: 140 })
    fireEvent.pointerUp(window, { clientX: 160, clientY: 140 })

    expect(props.onMoveEdge).toHaveBeenCalledTimes(2)
    expect(props.onMoveEdgeEnd).toHaveBeenCalledWith(
      'start-to-approval',
      'start',
    )
  })
})
