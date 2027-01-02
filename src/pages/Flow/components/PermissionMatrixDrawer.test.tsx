import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { ProcessFormJson } from '../../../types/process'
import type { FlowGraphNode } from '../../../utils/process/flowDesign'
import PermissionMatrixDrawer from './PermissionMatrixDrawer'

afterEach(cleanup)

const matrixNodes: FlowGraphNode[] = [
  {
    nodeId: 'approval_1', nodeType: 4, type: 'approval',
    nodeName: '初审', nodeDisplayName: '初审',
    nodeFrom: 'start', nodeTo: ['end'], nodeProperty: {}, extra: {},
  },
  {
    nodeId: 'approval_2', nodeType: 4, type: 'approval',
    nodeName: '复核', nodeDisplayName: '复核',
    nodeFrom: 'approval_1', nodeTo: ['end'], nodeProperty: {}, extra: {},
  },
]

const groupedForm: ProcessFormJson = {
  rule: [
    { field: 'amount', type: 'number', title: '金额' },
    { field: 'reason', type: 'input', title: '事由' },
  ],
  options: {},
  designer: {
    layout: {
      version: 1,
      nodes: [
        { id: 'finance', type: 'group', title: '财务信息', children: [
          { id: 'amount-node', type: 'field', field: 'amount' },
        ] },
        { id: 'basic', type: 'group', title: '基础信息', children: [
          { id: 'reason-node', type: 'field', field: 'reason' },
        ] },
      ],
    },
  },
}

it('按真实布局字段组筛选并保留可见行与全部行口径', async () => {
  render(
    <PermissionMatrixDrawer
      open nodes={matrixNodes}
      formJson={groupedForm}
      onClose={vi.fn()} onNodesChange={vi.fn()}
    />,
  )
  const groupSelect = screen.getByRole('combobox', { name: '按字段组筛选' })
  fireEvent.mouseDown(groupSelect)
  const options = await screen.findAllByText('财务信息', {
    selector: '.ant-select-item-option-content',
  })
  fireEvent.click(options[options.length - 1])
  await waitFor(() => {
    expect(screen.queryByRole('button', { name: /事由 · 初审/ })).toBeNull()
  })
  expect(screen.getByRole('button', { name: /金额 · 初审/ })).toBeTruthy()
  expect(screen.getByRole('button', { name: /金额 · 复核/ })).toBeTruthy()
})

it('整列与整行选择分别覆盖全部节点和单个字段', () => {
  const change = vi.fn<(next: FlowGraphNode[]) => void>()
  const { unmount } = render(
    <PermissionMatrixDrawer
      open nodes={matrixNodes}
      formJson={groupedForm}
      onClose={vi.fn()} onNodesChange={change}
    />,
  )
  const columns = document.querySelectorAll<HTMLInputElement>(
    '.ant-table-thead input[type="checkbox"]',
  )
  expect(columns).toHaveLength(2)
  fireEvent.click(columns[0])
  fireEvent.click(columns[1])
  fireEvent.click(screen.getByText('设为隐藏'))
  expect(change).toHaveBeenCalledTimes(1)
  expect(change.mock.calls[0][0].every((node) =>
    node.nodeProperty.fieldPrems?.every((item) => item.perm === 'H'),
  )).toBe(true)
  unmount()

  change.mockClear()
  render(
    <PermissionMatrixDrawer
      open nodes={matrixNodes}
      formJson={groupedForm}
      onClose={vi.fn()} onNodesChange={change}
    />,
  )
  const row = document.querySelector<HTMLInputElement>(
    '.permission-matrix-field input[type="checkbox"]',
  )
  expect(row).toBeTruthy()
  fireEvent.click(row!)
  fireEvent.click(screen.getByText('设为隐藏'))
  expect(change).toHaveBeenCalledTimes(1)
  expect(change.mock.calls[0][0].every((node) =>
    node.nodeProperty.fieldPrems?.every((item) =>
      item.fieldId === 'amount' && item.perm === 'H',
    ),
  )).toBe(true)
})

it('旧审批节点显示实际可编辑，首次设只读能启用显式权限，未列字段默认只读', () => {
  const change = vi.fn<(next: FlowGraphNode[]) => void>()
  const { rerender } = render(<PermissionMatrixDrawer open nodes={matrixNodes}
    formJson={groupedForm} onClose={vi.fn()} onNodesChange={change} />)
  expect(change).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: '金额 · 复核 · 可编辑' }))
  fireEvent.click(screen.getByText('设为只读'))
  const changed = change.mock.calls[0][0]
  expect(changed[1].nodeProperty.fieldPrems).toEqual([{ fieldId: 'amount', fieldName: '金额', perm: 'R' }])
  expect(changed[0]).toEqual(matrixNodes[0])
  rerender(<PermissionMatrixDrawer open nodes={changed}
    formJson={groupedForm} onClose={vi.fn()} onNodesChange={change} />)
  expect(screen.getByRole('button', { name: '事由 · 复核 · 只读' })).toBeTruthy()
})

it('部分发起权限未列出的字段只读，首次修改旧节点保留其他字段的编辑权限', () => {
  const change = vi.fn<(next: FlowGraphNode[]) => void>()
  const node: FlowGraphNode = {
    nodeId: 'start', nodeType: 1, type: 'start', nodeName: '发起', nodeDisplayName: '发起',
    nodeFrom: '', nodeTo: [], extra: {}, nodeProperty: {},
  }
  const props = {
    open: true, onNodesChange: change, onClose: vi.fn(),
    formJson: { rule: [
      { field: 'qty', type: 'number', title: '数量' },
      { field: 'price', type: 'number', title: '单价' },
    ], options: {} },
  }
  const { rerender } = render(<PermissionMatrixDrawer {...props} nodes={[node]} />)
  fireEvent.doubleClick(screen.getByRole('button', { name: /数量 · 发起 · 可编辑/ }))
  expect(change.mock.calls[0][0][0].nodeProperty.fieldPrems).toContainEqual(
    expect.objectContaining({ fieldId: 'price', perm: 'E' }),
  )
  rerender(<PermissionMatrixDrawer {...props} nodes={[{ ...node, nodeProperty: {
    fieldPrems: [{ fieldId: 'qty', fieldName: '数量', perm: 'E' }],
  } }]} />)
  expect(screen.getByRole('button', { name: /单价 · 发起 · 只读/ })).toBeTruthy()
})

it('预览批量变更并跳过只读计算字段，双击隐藏的计算字段只能恢复为只读', () => {
  const change = vi.fn<(next: FlowGraphNode[]) => void>()
  const nodes: FlowGraphNode[] = [{
    nodeId: 'start', nodeType: 1, type: 'start', nodeName: '发起', nodeDisplayName: '发起',
    nodeFrom: '', nodeTo: [], extra: {},
    nodeProperty: { fieldPrems: [
      { fieldId: 'total', fieldName: '合计', perm: 'H' },
      { fieldId: 'qty', fieldName: '数量', perm: 'R' },
    ] },
  }]
  render(
    <PermissionMatrixDrawer
      open nodes={nodes} computedFields={new Set(['total'])}
      formJson={{ rule: [
        { field: 'qty', type: 'number', title: '数量' },
        { field: 'total', type: 'number', title: '合计' },
      ], options: {} }}
      onClose={vi.fn()} onNodesChange={change}
    />,
  )
  const cells = document.querySelectorAll<HTMLButtonElement>('.permission-matrix-cell')
  fireEvent.mouseDown(cells[0])
  fireEvent.mouseEnter(cells[1])
  fireEvent.mouseUp(window)
  expect(screen.getByText(/可编辑变更 1 格，跳过 1 格/)).toBeTruthy()
  expect(change).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('设为可编辑'))
  expect(change.mock.calls[0][0][0].nodeProperty.fieldPrems).toEqual([
    { fieldId: 'total', fieldName: '合计', perm: 'H' },
    { fieldId: 'qty', fieldName: '数量', perm: 'E' },
  ])
  fireEvent.doubleClick(cells[1])
  expect(change.mock.calls[1][0][0].nodeProperty.fieldPrems).toContainEqual(
    { fieldId: 'total', fieldName: '合计', perm: 'R' },
  )
})

it('50 字段 × 12 节点矩阵框选不串列，键盘激活只选择当前格', async () => {
  const nodes = Array.from({ length: 12 }, (_, index): FlowGraphNode => ({
    nodeId: `approval_${index}`, nodeType: 4, type: 'approval',
    nodeName: `审批${index}`, nodeDisplayName: `审批${index}`,
    nodeFrom: '', nodeTo: [], nodeProperty: {}, extra: {},
  }))
  const rule = Array.from({ length: 50 }, (_, index) => ({
    type: 'input', field: `field_${index}`, title: `字段${index}`,
  }))
  const change = vi.fn<(next: FlowGraphNode[]) => void>()
  render(
    <PermissionMatrixDrawer
      open nodes={nodes} formJson={{ rule, options: {} }}
      onClose={vi.fn()} onNodesChange={change}
    />,
  )
  await screen.findByText('字段49')
  expect(change).not.toHaveBeenCalled()
  const cells = document.querySelectorAll<HTMLButtonElement>('.permission-matrix-cell')
  expect(cells).toHaveLength(600)
  fireEvent.mouseDown(cells[48 * 12 + 10])
  fireEvent.mouseEnter(cells[599])
  fireEvent.mouseUp(window)
  fireEvent.click(screen.getByText('设为隐藏'))
  const updated = change.mock.calls[0][0]
  expect(updated.slice(0, 10)).toEqual(nodes.slice(0, 10))
  for (const node of updated.slice(10)) {
    expect(node.nodeProperty.fieldPrems).toEqual([
      { fieldId: 'field_48', fieldName: '字段48', perm: 'H' },
      { fieldId: 'field_49', fieldName: '字段49', perm: 'H' },
    ])
  }
  fireEvent.click(cells[0], { detail: 0 })
  fireEvent.click(screen.getByText('设为可编辑'))
  const single = change.mock.calls[1][0]
  expect(single[0].nodeProperty.fieldPrems).toEqual([
    { fieldId: 'field_0', fieldName: '字段0', perm: 'E' },
  ])
  expect(single.slice(1)).toEqual(nodes.slice(1))
}, 20000)
