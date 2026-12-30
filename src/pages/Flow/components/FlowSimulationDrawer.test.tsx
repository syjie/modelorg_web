import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { App as AntdApp } from 'antd'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { DeptOption, UserOption } from '../../../api/system'
import type {
  FlowSimulationAction,
  FlowSimulationResult,
  FlowSimulationStep,
  FlowSimulationTask,
  SaveFlowDesignPayload,
} from '../../../api/workflow'
import { simulateFlowDefinition } from '../../../api/workflow'
import FlowSimulationDrawer from './FlowSimulationDrawer'

vi.mock('../../../api/entity', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../api/entity')>(),
  fetchEntityDetail: async () => ({
    fields: [{ id: 8, field: 'items', type: 'masterDetail', label: '明细' }],
    relations: [{ id: 9, field_id: 8, target_entity_id: 32 }],
  }),
}))

vi.mock('../../../components/entity/MasterDetailEditor', () => ({
  default: ({ onChange }: { onChange: (value: unknown) => void }) => (
    <button onClick={() => onChange({
      relation_id: 9, rows: [{ op: 'create', client_row_id: 'sample', fields: { amount: 5001 } }],
    })}>添加试填明细</button>
  ),
}))

vi.mock('../../../api/workflow', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api/workflow')>()
  return { ...actual, simulateFlowDefinition: vi.fn() }
})

const USERS: UserOption[] = [
  { id: 1, username: 'zhangsan', nickname: '张三', dept_id: 3 },
  { id: 2, username: 'lisi', nickname: '李四', dept_id: 4 },
]

const DEPTS: DeptOption[] = [
  { id: 3, name: '研发部', parent_id: 0 },
  { id: 4, name: '财务部', parent_id: 0 },
]

const PAYLOAD: SaveFlowDesignPayload = {
  name: '费用报销',
  group_id: 3,
  type: 2,
  bg_color: '#1677ff',
  form_json: {
    rule: [
      {
        type: 'input',
        field: 'reason',
        title: '事由',
        props: { formFieldType: 'input' },
        validate: [{ required: true, message: '请填写事由' }],
      },
    ],
    options: { form: { labelWidth: 120, labelPosition: 'left' } },
  },
  flow_json: [
    {
      nodeId: 'start',
      nodeType: 1,
      nodeName: '发起人',
      nodeTo: ['condition_1'],
      nodeX: 80,
      nodeY: 120,
      nodeProperty: {},
    },
    {
      nodeId: 'condition_1',
      nodeType: 3,
      nodeName: '金额判断',
      nodeFrom: 'start',
      nodeTo: ['approval_a', 'approval_b'],
      nodeX: 320,
      nodeY: 120,
      nodeProperty: {},
    },
    {
      nodeId: 'approval_a',
      nodeType: 4,
      nodeName: '部门审批',
      nodeFrom: 'condition_1',
      nodeTo: ['end'],
      nodeX: 560,
      nodeY: 60,
      nodeProperty: {},
    },
    {
      nodeId: 'approval_b',
      nodeType: 4,
      nodeName: '财务审批',
      nodeFrom: 'condition_1',
      nodeTo: ['end'],
      nodeX: 560,
      nodeY: 180,
      nodeProperty: {},
    },
    {
      nodeId: 'end',
      nodeType: 99,
      nodeName: '结束',
      nodeFrom: 'approval_a',
      nodeTo: [],
      nodeX: 800,
      nodeY: 120,
      nodeProperty: {},
    },
  ],
}

const task = (
  taskId: string,
  nodeId: string,
  assigneeUid: number,
  status = 'pending',
): FlowSimulationTask => ({
  task_id: taskId,
  node_id: nodeId,
  assignee_uid: assigneeUid,
  status,
  synthetic: true,
})

const step = (
  seq: number,
  nodeId: string,
  status: FlowSimulationStep['status'],
  options: {
    tasks?: FlowSimulationTask[]
    nodeType?: string
    editable?: boolean
  } = {},
): FlowSimulationStep => ({
  seq,
  round: 1,
  node_id: nodeId,
  node_key: nodeId,
  node_type: options.nodeType || 'approval',
  status,
  actor_ids: [1],
  actor_source: { kind: 'config', label: '节点配置审批人', resolved: true },
  field_permissions: options.editable
    ? [
        {
          field_id: 'reason',
          field_name: '事由',
          state: 'edit',
          visible: true,
          editable: true,
          required: true,
          reasons: ['当前节点允许编辑'],
        },
      ]
    : [],
  tasks: options.tasks,
  reason: '按节点配置解析处理人',
  assumption: false,
})

const result = (
  steps: FlowSimulationStep[],
  overrides: Partial<FlowSimulationResult> = {},
): FlowSimulationResult => ({
  design_revision: 7,
  identity: {
    uid: 1,
    name: '张三',
    dept_id: 3,
    applicant_dept_id: 3,
    is_super: false,
  },
  started_at: '2026-12-24T09:00:00+08:00',
  validation: {
    valid: true,
    issues: [],
    counts: { error: 0, warning: 0, suggestion: 0 },
  },
  steps,
  edges: [],
  active_node_id: 'approval_a',
  stop_reason: 'awaiting_action',
  required_inputs: [],
  assumptions: [],
  hypothetical: false,
  limits: {
    max_steps: 100,
    max_edges: 200,
    max_design_nodes: 300,
    max_duration_ms: 5000,
    max_response_bytes: 1048576,
    steps_used: steps.length,
    edges_used: 0,
    duration_ms: 12,
    response_bytes: 768,
  },
  context_fingerprint: 'fingerprint-one',
  preview_only: true,
  ...overrides,
})

const pendingResult = () =>
  result([
    step(1, 'start', 'passed', { nodeType: 'start' }),
    step(2, 'condition_1', 'passed', { nodeType: 'condition' }),
    step(3, 'approval_a', 'current', {
      editable: true,
      tasks: [task('sim-v7-approval_a-1', 'approval_a', 1)],
    }),
  ])

const renderDrawer = (
  onResultChange = vi.fn(),
  onLocate = vi.fn(),
  onLocateNode = vi.fn(),
) =>
  render(
    <AntdApp>
      <FlowSimulationDrawer
        open
        flowId={55}
        payload={PAYLOAD}
        clientRevision={7}
        users={USERS}
        depts={DEPTS}
        currentUserId={1}
        onClose={vi.fn()}
        onResultChange={onResultChange}
        onLocate={onLocate}
        onLocateNode={onLocateNode}
      />
    </AntdApp>,
  )

const lastActions = (callIndex: number): FlowSimulationAction[] | undefined =>
  vi.mocked(simulateFlowDefinition).mock.calls[callIndex]?.[1].actions

describe('流程模拟抽屉', () => {
  beforeEach(() => {
    vi.mocked(simulateFlowDefinition).mockResolvedValue(pendingResult())
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('试填明细单独提交，子表列不进入主表样例和设计', async () => {
    const payload = { ...PAYLOAD, form_json: { options: {}, rule: [{
      type: 'subform', field: 'items', title: '明细',
      children: [{ type: 'number', field: 'amount', title: '行金额' }],
    }] } }
    render(<AntdApp><FlowSimulationDrawer
      open entityId={22} flowId={55} payload={payload} clientRevision={1}
      users={USERS} depts={DEPTS} currentUserId={1}
      onClose={vi.fn()} onResultChange={vi.fn()}
    /></AntdApp>)
    fireEvent.click(await screen.findByText('添加试填明细'))
    expect(screen.queryByLabelText('行金额')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /运行模拟/ }))
    await waitFor(() => expect(simulateFlowDefinition).toHaveBeenCalledWith(55, expect.objectContaining({
      form_json: payload.form_json, form_data: {},
      details: [{ relation_id: 9, rows: [{ op: 'create', client_row_id: 'sample', fields: { amount: 5001 } }] }],
    })))
  })

  it('每次提交完整未保存设计、固定上下文、样例和动作序列', async () => {
    const onResultChange = vi.fn()
    renderDrawer(onResultChange)

    fireEvent.change(screen.getByLabelText('固定业务时间'), {
      target: { value: '2026-12-24T09:00:00+08:00' },
    })
    fireEvent.change(screen.getByLabelText(/事由/), {
      target: { value: '差旅报销' },
    })
    fireEvent.click(screen.getByRole('button', { name: /运行模拟/ }))

    await waitFor(() => expect(simulateFlowDefinition).toHaveBeenCalledTimes(1))
    expect(simulateFlowDefinition).toHaveBeenCalledWith(55, {
      ...PAYLOAD,
      client_revision: 7,
      identity_uid: 1,
      applicant_dept_id: 3,
      fixed_time: '2026-12-24T09:00:00+08:00',
      form_data: { reason: '差旅报销' },
      actions: [],
      stop_at: undefined,
    })
    expect(onResultChange).toHaveBeenCalledWith(
      expect.objectContaining({
        stop_reason: 'awaiting_action',
        preview_only: true,
      }),
    )
    expect(await screen.findByText('等待人工处理')).toBeTruthy()
    expect(screen.getByText('当前节点：approval_a')).toBeTruthy()
    expect(screen.getByText(/3\. 部门审批/)).toBeTruthy()
    expect(screen.getByText('3/100')).toBeTruthy()
  })

  it('同意当前任务时携带服务端任务标识并显示两次运行差异', async () => {
    const next = result(
      [
        step(1, 'start', 'passed', { nodeType: 'start' }),
        step(2, 'condition_1', 'passed', { nodeType: 'condition' }),
        step(3, 'approval_a', 'passed'),
        step(4, 'approval_b', 'current', {
          tasks: [task('sim-v7-approval_b-1', 'approval_b', 1)],
        }),
      ],
      {
        active_node_id: 'approval_b',
        context_fingerprint: 'fingerprint-two',
      },
    )
    vi.mocked(simulateFlowDefinition)
      .mockResolvedValueOnce(pendingResult())
      .mockResolvedValueOnce(next)
    const onLocateNode = vi.fn()
    renderDrawer(vi.fn(), vi.fn(), onLocateNode)

    fireEvent.click(screen.getByRole('button', { name: '运行模拟' }))
    expect(await screen.findByText('等待人工处理')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '设为对比基线' }))
    const reasonInputs = screen.getAllByLabelText(/事由/)
    fireEvent.change(reasonInputs[reasonInputs.length - 1], {
      target: { value: '审批补充说明' },
    })
    fireEvent.click(screen.getByRole('button', { name: '同意并继续' }))

    await waitFor(() => expect(simulateFlowDefinition).toHaveBeenCalledTimes(2))
    expect(lastActions(1)).toEqual([
      {
        type: 'approve',
        node_id: 'approval_a',
        task_id: 'sim-v7-approval_a-1',
        assignee_uid: 1,
        data: { reason: '审批补充说明' },
      },
    ])
    expect(
      await screen.findByText(/第 4 步在条件「condition_1」后产生差异/),
    ).toBeTruthy()
    expect(
      screen.getByText('流程、关联元数据或组织结构上下文已变化，请重新运行当前动作序列。'),
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '定位差异条件' }))
    expect(onLocateNode).toHaveBeenCalledWith('condition_1')
  })

  it('展示延时到期计划、子流程固定版本和不产生真实执行的停止原因', async () => {
    const waitingTimer = result([
      step(1, 'start', 'passed', { nodeType: 'start' }),
      {
        ...step(2, 'delay', 'current', { nodeType: 'delay' }),
        reason: '按持久化到期时间继续；模拟不等待真实时长',
        scheduled_at: '2027-01-01T09:00:00+08:00',
      },
      {
        ...step(3, 'subflow', 'current', { nodeType: 'subflow' }),
        reason: '同步等待固定发布版本；模拟不创建真实子流程',
        child_flow_id: 22,
        child_version_id: 201,
      },
    ], {
      active_node_id: 'delay',
      stop_reason: 'awaiting_timer',
    })
    vi.mocked(simulateFlowDefinition).mockResolvedValue(waitingTimer)
    renderDrawer()
    fireEvent.click(screen.getByRole('button', { name: '运行模拟' }))
    expect(await screen.findByText('等待延时到期')).toBeTruthy()
    expect(screen.getByText(/计划到期：/)).toBeTruthy()
    expect(screen.getByText(/子流程 #22 · 固定版本 #201/)).toBeTruthy()
  })

  it('驳回后追加 reject，并在下一轮追加 resubmit', async () => {
    const rejected = result(
      [
        step(1, 'start', 'passed', { nodeType: 'start' }),
        step(2, 'condition_1', 'passed', { nodeType: 'condition' }),
        step(3, 'approval_a', 'passed', {
          tasks: [task('sim-v7-approval_a-1', 'approval_a', 1, 'rejected')],
        }),
      ],
      {
        active_node_id: 'approval_a',
        stop_reason: 'rejected',
      },
    )
    const resubmitted = result(
      [
        step(1, 'start', 'passed', { nodeType: 'start' }),
        step(2, 'condition_1', 'passed', { nodeType: 'condition' }),
        step(3, 'approval_a', 'current', {
          tasks: [task('sim-v7-approval_a-2', 'approval_a', 1)],
        }),
      ],
      { active_node_id: 'approval_a' },
    )
    vi.mocked(simulateFlowDefinition)
      .mockResolvedValueOnce(pendingResult())
      .mockResolvedValueOnce(rejected)
      .mockResolvedValueOnce(resubmitted)
    renderDrawer()

    fireEvent.click(screen.getByRole('button', { name: '运行模拟' }))
    expect(await screen.findByText('等待人工处理')).toBeTruthy()
    fireEvent.change(screen.getByPlaceholderText('驳回原因（可选）'), {
      target: { value: '票据不完整' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^驳\s*回$/ }))

    await waitFor(() => expect(simulateFlowDefinition).toHaveBeenCalledTimes(2))
    expect(lastActions(1)).toEqual([
      {
        type: 'reject',
        node_id: 'approval_a',
        task_id: 'sim-v7-approval_a-1',
        assignee_uid: 1,
        reason: '票据不完整',
      },
    ])
    expect(await screen.findByText('已驳回，等待重提')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '修改并重提' }))

    await waitFor(() => expect(simulateFlowDefinition).toHaveBeenCalledTimes(3))
    expect(lastActions(2)).toEqual([
      expect.objectContaining({ type: 'reject', reason: '票据不完整' }),
      {
        type: 'resubmit',
        node_id: 'approval_a',
        task_id: 'sim-v7-approval_a-1',
        data: {},
      },
    ])
  })

  it('办理节点只提供完成动作并隐藏驳回', async () => {
    const handlePending = result(
      [
        step(1, 'start', 'passed', { nodeType: 'start' }),
        step(2, 'handle', 'current', {
          nodeType: 'handle',
          editable: true,
          tasks: [task('sim-v7-handle-1', 'handle', 1)],
        }),
      ],
      { active_node_id: 'handle' },
    )
    vi.mocked(simulateFlowDefinition)
      .mockResolvedValueOnce(handlePending)
      .mockResolvedValueOnce(pendingResult())
    renderDrawer()

    fireEvent.click(screen.getByRole('button', { name: '运行模拟' }))
    expect(
      await screen.findByRole('button', { name: '完成并继续' }),
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^驳\s*回$/ })).toBeNull()
    expect(screen.queryByPlaceholderText('驳回原因（可选）')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '完成并继续' }))
    await waitFor(() => expect(simulateFlowDefinition).toHaveBeenCalledTimes(2))
    expect(lastActions(1)).toEqual([
      {
        type: 'approve',
        node_id: 'handle',
        task_id: 'sim-v7-handle-1',
        assignee_uid: 1,
        data: {},
      },
    ])
  })

  it('审批人无法解析时只提交显式假设处理人', async () => {
    const unresolved = result(
      [
        step(1, 'start', 'passed', { nodeType: 'start' }),
        step(2, 'approval_a', 'uncertain'),
      ],
      {
        required_inputs: [
          {
            kind: 'approver',
            node_id: 'approval_a',
            step_seq: 2,
            message: '节点未配置审批人',
            fix_path: 'flow_json.node[approval_a].approver',
            action: 'approve',
          },
        ],
        stop_reason: 'approver_unresolved',
      },
    )
    vi.mocked(simulateFlowDefinition).mockResolvedValueOnce(unresolved)
    renderDrawer()

    fireEvent.click(screen.getByRole('button', { name: '运行模拟' }))
    expect(await screen.findByText('审批人无法解析')).toBeTruthy()
    expect(screen.getByText(/flow_json\.node\[approval_a\]\.approver/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '假设并继续' }))

    await waitFor(() => expect(simulateFlowDefinition).toHaveBeenCalledTimes(2))
    expect(lastActions(1)).toEqual([
      {
        type: 'approve',
        node_id: 'approval_a',
        task_id: '',
        assignee_uid: 1,
        data: {},
        assume: true,
      },
    ])
  })

  it('条件缺失输入既可补充值继续，也可显式假设空值', async () => {
    const awaitingInput = result(
      [
        step(1, 'start', 'passed', { nodeType: 'start' }),
        step(2, 'condition_1', 'uncertain', { nodeType: 'condition' }),
      ],
      {
        active_node_id: 'condition_1',
        required_inputs: [
          {
            kind: 'field',
            node_id: 'condition_1',
            step_seq: 2,
            field: 'condition_score',
            message: '条件分支缺少可判断字段',
            fix_path: 'form_data.condition_score',
            action: 'assume_or_fill',
          },
        ],
        stop_reason: 'awaiting_input',
      },
    )
    vi.mocked(simulateFlowDefinition).mockResolvedValue(awaitingInput)
    renderDrawer()

    fireEvent.click(screen.getByRole('button', { name: '运行模拟' }))
    expect(await screen.findByText('缺少条件输入')).toBeTruthy()
    const input = document.querySelector(
      '.flow-simulation-required-row input',
    ) as HTMLInputElement
    expect(input).toBeTruthy()
    fireEvent.change(input, { target: { value: '5000.01' } })
    fireEvent.click(screen.getByRole('button', { name: '按补充值继续' }))

    await waitFor(() => expect(simulateFlowDefinition).toHaveBeenCalledTimes(2))
    expect(vi.mocked(simulateFlowDefinition).mock.calls[1][1].form_data).toEqual({
      condition_score: '5000.01',
    })
    expect(lastActions(1)).toEqual([])

    fireEvent.click(
      screen.getByRole('button', { name: /显式假设并用空值判断/ }),
    )
    await waitFor(() => expect(simulateFlowDefinition).toHaveBeenCalledTimes(3))
    expect(lastActions(2)).toEqual([
      {
        type: 'approve',
        node_id: 'condition_1',
        task_id: '',
        data: {},
        assume: true,
      },
    ])
  })

  it('上下文变化后清除动作、时间线和画布结果并可从头重跑', async () => {
    const onResultChange = vi.fn()
    renderDrawer(onResultChange)

    fireEvent.click(screen.getByRole('button', { name: '运行模拟' }))
    expect(await screen.findByText('等待人工处理')).toBeTruthy()
    expect(screen.getByText(/3\. 部门审批/)).toBeTruthy()

    fireEvent.change(screen.getByLabelText('固定业务时间'), {
      target: { value: '2026-12-25T10:00:00+08:00' },
    })
    expect(
      await screen.findByText('选择测试上下文后点击“运行模拟”'),
    ).toBeTruthy()
    expect(screen.queryByText('等待人工处理')).toBeNull()
    expect(onResultChange).toHaveBeenLastCalledWith(null)

    fireEvent.click(screen.getByRole('button', { name: /运行模拟/ }))
    await waitFor(() => expect(simulateFlowDefinition).toHaveBeenCalledTimes(2))
    expect(lastActions(1)).toEqual([])
    expect(vi.mocked(simulateFlowDefinition).mock.calls[1][1]).toMatchObject({
      fixed_time: '2026-12-25T10:00:00+08:00',
      actions: [],
    })
  })

  it('当前审批必填输入只写回该审批动作，不污染发起数据', async () => {
    const awaitingRequired = result(
      [
        step(1, 'start', 'passed', { nodeType: 'start' }),
        step(2, 'condition_1', 'passed', { nodeType: 'condition' }),
        step(3, 'approval_a', 'current', {
          editable: true,
          tasks: [task('sim-v7-approval_a-1', 'approval_a', 1)],
        }),
      ],
      {
        active_node_id: 'approval_a',
        required_inputs: [
          {
            kind: 'field',
            node_id: 'approval_a',
            step_seq: 3,
            field: 'reason',
            message: '字段“事由”为当前节点必填项',
            fix_path: 'form.reason',
            action: 'approve',
          },
        ],
        stop_reason: 'awaiting_input',
      },
    )
    vi.mocked(simulateFlowDefinition)
      .mockResolvedValueOnce(pendingResult())
      .mockResolvedValueOnce(awaitingRequired)
      .mockResolvedValue(awaitingRequired)
    renderDrawer()

    fireEvent.click(screen.getByRole('button', { name: '运行模拟' }))
    expect(await screen.findByText('等待人工处理')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '同意并继续' }))
    expect(await screen.findByText('缺少条件输入')).toBeTruthy()
    const requiredInput = document.querySelector(
      '.flow-simulation-required-row input',
    ) as HTMLInputElement
    fireEvent.change(requiredInput, { target: { value: '审批补充原因' } })
    fireEvent.click(screen.getByRole('button', { name: /按补充值继续/ }))

    await waitFor(() => expect(simulateFlowDefinition).toHaveBeenCalledTimes(3))
    const request = vi.mocked(simulateFlowDefinition).mock.calls[2][1]
    expect(request.form_data).toEqual({})
    expect(request.actions).toEqual([
      {
        type: 'approve',
        node_id: 'approval_a',
        task_id: 'sim-v7-approval_a-1',
        assignee_uid: 1,
        data: { reason: '审批补充原因' },
      },
    ])
  })

  it('后续审批缺失输入找不到同节点动作时写入 form_data', async () => {
    const awaitingLaterApproval = result(
      [
        step(1, 'start', 'passed', { nodeType: 'start' }),
        step(2, 'approval_a', 'passed'),
        step(3, 'approval_b', 'current', {
          editable: true,
          tasks: [task('sim-v7-approval_b-1', 'approval_b', 1)],
        }),
      ],
      {
        active_node_id: 'approval_b',
        required_inputs: [
          {
            kind: 'field',
            node_id: 'approval_b',
            step_seq: 3,
            field: 'reason',
            message: '字段“事由”为后续审批节点必填项',
            fix_path: 'form.reason',
            action: 'approve',
          },
        ],
        stop_reason: 'awaiting_input',
      },
    )
    vi.mocked(simulateFlowDefinition)
      .mockResolvedValueOnce(pendingResult())
      .mockResolvedValueOnce(awaitingLaterApproval)
      .mockResolvedValue(awaitingLaterApproval)
    renderDrawer()

    fireEvent.click(screen.getByRole('button', { name: '运行模拟' }))
    expect(await screen.findByText('等待人工处理')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '同意并继续' }))
    expect(await screen.findByText('缺少条件输入')).toBeTruthy()
    const requiredInput = document.querySelector(
      '.flow-simulation-required-row input',
    ) as HTMLInputElement
    fireEvent.change(requiredInput, { target: { value: '后续审批补充' } })
    fireEvent.click(screen.getByRole('button', { name: /按补充值继续/ }))

    await waitFor(() => expect(simulateFlowDefinition).toHaveBeenCalledTimes(3))
    const request = vi.mocked(simulateFlowDefinition).mock.calls[2][1]
    expect(request.form_data).toEqual({ reason: '后续审批补充' })
    expect(request.actions).toEqual([
      {
        type: 'approve',
        node_id: 'approval_a',
        task_id: 'sim-v7-approval_a-1',
        assignee_uid: 1,
        data: {},
      },
    ])
  })

  it('已有审批动作后显式假设条件空值会追加条件节点动作', async () => {
    const awaitingCondition = result(
      [
        step(1, 'start', 'passed', { nodeType: 'start' }),
        step(2, 'condition_1', 'uncertain', { nodeType: 'condition' }),
      ],
      {
        active_node_id: 'condition_1',
        required_inputs: [
          {
            kind: 'field',
            node_id: 'condition_1',
            step_seq: 2,
            field: 'condition_score',
            message: '条件分支缺少可判断字段',
            fix_path: 'form_data.condition_score',
            action: 'assume_or_fill',
          },
        ],
        stop_reason: 'awaiting_input',
      },
    )
    vi.mocked(simulateFlowDefinition)
      .mockResolvedValueOnce(pendingResult())
      .mockResolvedValueOnce(awaitingCondition)
      .mockResolvedValue(awaitingCondition)
    renderDrawer()

    fireEvent.click(screen.getByRole('button', { name: '运行模拟' }))
    expect(await screen.findByText('等待人工处理')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '同意并继续' }))
    expect(await screen.findByText('缺少条件输入')).toBeTruthy()
    fireEvent.click(
      screen.getByRole('button', { name: /显式假设并用空值判断/ }),
    )

    await waitFor(() => expect(simulateFlowDefinition).toHaveBeenCalledTimes(3))
    expect(lastActions(2)).toEqual([
      {
        type: 'approve',
        node_id: 'approval_a',
        task_id: 'sim-v7-approval_a-1',
        assignee_uid: 1,
        data: {},
      },
      {
        type: 'approve',
        node_id: 'condition_1',
        task_id: '',
        assume: true,
        data: {},
      },
    ])
  })

  it('时间线保留并标明隐藏字段权限', async () => {
    const simulation = pendingResult()
    simulation.steps[2].field_permissions = [
      {
        field_id: 'internal_note',
        field_name: '内部意见',
        state: 'hidden',
        visible: false,
        editable: false,
        required: false,
        reasons: ['当前节点字段权限为隐藏'],
      },
    ]
    vi.mocked(simulateFlowDefinition).mockResolvedValue(simulation)
    renderDrawer()

    fireEvent.click(screen.getByRole('button', { name: '运行模拟' }))
    expect(await screen.findByText(/内部意见 · 隐藏/)).toBeTruthy()
  })

  it('运行校验问题可由抽屉直接回调定位', async () => {
    const onLocate = vi.fn()
    const simulation = result([step(1, 'approval_a', 'current')], {
      validation: {
        valid: false,
        issues: [
          {
            rule: 'flow.approver_missing',
            severity: 'error',
            step: 'flow',
            node_id: 'approval_a',
            message: '审批节点缺少处理人',
          },
        ],
        counts: { error: 1, warning: 0, suggestion: 0 },
      },
    })
    vi.mocked(simulateFlowDefinition).mockResolvedValue(simulation)
    renderDrawer(vi.fn(), onLocate)

    fireEvent.click(screen.getByRole('button', { name: '运行模拟' }))
    fireEvent.click(await screen.findByText('设计/运行校验（1）'))
    fireEvent.click(await screen.findByRole('button', { name: '定位' }))
    expect(onLocate).toHaveBeenCalledWith(
      expect.objectContaining({
        node_id: 'approval_a',
        message: '审批节点缺少处理人',
      }),
    )
  })

  it('下一步每次只提交当前节点的单个处理动作', async () => {
    vi.mocked(simulateFlowDefinition)
      .mockResolvedValueOnce(pendingResult())
      .mockResolvedValueOnce(result([
        step(1, 'start', 'passed', { nodeType: 'start' }),
        step(2, 'condition_1', 'passed', { nodeType: 'condition' }),
        step(3, 'approval_a', 'passed', {
          tasks: [task('sim-v7-approval_a-1', 'approval_a', 1, 'approved')],
        }),
        step(4, 'approval_b', 'current', {
          tasks: [task('sim-v7-approval_b-1', 'approval_b', 1)],
        }),
      ], { active_node_id: 'approval_b' }))
    renderDrawer()

    fireEvent.click(screen.getByRole('button', { name: '运行模拟' }))
    expect(await screen.findByText('等待人工处理')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '下一步' }))

    await waitFor(() => expect(simulateFlowDefinition).toHaveBeenCalledTimes(2))
    expect(lastActions(1)).toEqual([
      {
        type: 'approve',
        node_id: 'approval_a',
        task_id: 'sim-v7-approval_a-1',
        assignee_uid: 1,
        data: {},
      },
    ])
  })

  it('自动推演等待响应时修改上下文会立即停止后续请求', async () => {
    let resolveSecond: ((value: FlowSimulationResult) => void) | undefined
    const secondResponse = new Promise<FlowSimulationResult>((resolve) => {
      resolveSecond = resolve
    })
    vi.mocked(simulateFlowDefinition)
      .mockResolvedValueOnce(pendingResult())
      .mockImplementationOnce(() => secondResponse)
      .mockResolvedValue(pendingResult())
    renderDrawer()

    fireEvent.click(screen.getByRole('button', { name: '运行模拟' }))
    expect(await screen.findByText('等待人工处理')).toBeTruthy()
    fireEvent.click(
      screen.getByRole('button', { name: '按全部通过推演' }),
    )
    await waitFor(() => expect(simulateFlowDefinition).toHaveBeenCalledTimes(2))

    fireEvent.change(screen.getByLabelText('固定业务时间'), {
      target: { value: '2026-12-25T12:00:00+08:00' },
    })
    await act(async () => {
      resolveSecond?.(pendingResult())
      await secondResponse
    })
    expect(simulateFlowDefinition).toHaveBeenCalledTimes(2)
    expect(
      screen.getByText('选择测试上下文后点击“运行模拟”'),
    ).toBeTruthy()
  })

  it('显示并行区各分支状态和步骤的分支归属', async () => {
    const simulation = result(
      [
        step(1, 'start', 'passed', { nodeType: 'start' }),
        {
          ...step(2, 'approval_a', 'current', {
            editable: true,
            tasks: [task('sim-v7-approval_a-1', 'approval_a', 1)],
          }),
          branch_id: 'fork:b1',
        },
        {
          ...step(3, 'approval_b', 'current'),
          branch_id: 'fork:b2',
        },
      ],
      {
        parallel_regions: [
          {
            fork_node_id: 'fork',
            join_node_id: 'join',
            join_mode: 'all',
            required_count: 2,
            branches: [
              {
                branch_id: 'fork:b1',
                branch_no: 1,
                target_node_id: 'approval_a',
                node_ids: ['approval_a'],
                status: 'completed',
              },
              {
                branch_id: 'fork:b2',
                branch_no: 2,
                target_node_id: 'approval_b',
                node_ids: ['approval_b'],
                status: 'waiting',
              },
            ],
          },
        ],
      },
    )
    vi.mocked(simulateFlowDefinition).mockResolvedValue(simulation)
    renderDrawer()

    fireEvent.click(screen.getByRole('button', { name: '运行模拟' }))
    expect(await screen.findByText('并行分支')).toBeTruthy()
    expect(screen.getByText('全部 2 个分支完成')).toBeTruthy()
    expect(screen.getByText(/fork:b1：部门审批 · 已完成/)).toBeTruthy()
    expect(screen.getByText(/fork:b2：财务审批 · 等待处理/)).toBeTruthy()
    expect(screen.getAllByText('分支 fork:b1').length).toBeGreaterThan(0)
  })

  it('展示外部请求的只读样例模拟和拟写字段，明确不会真实外呼', async () => {
    const simulation = result(
      [
        step(1, 'start', 'passed', { nodeType: 'start' }),
        {
          ...step(2, 'external', 'current', { nodeType: 'external_request' }),
          reason: '使用 POST /invoices 的样例响应推演外部请求 #31 和字段映射；不会真实外呼',
          external_request: {
            connection_id: 3,
            connection_name: '发票系统',
            operation_id: 31,
            operation_name: '开票',
            method: 'POST',
            path: '/invoices',
            timeout_seconds: 5,
            idempotent: true,
            request: { memo: '报销' },
            sample_response: { result: { invoice_no: 'SAMPLE' } },
            mapped_fields: { invoice_no: 'SAMPLE' },
          },
        },
      ],
      { active_node_id: 'external' },
    )
    vi.mocked(simulateFlowDefinition).mockResolvedValue(simulation)
    renderDrawer()

    fireEvent.click(screen.getByRole('button', { name: '运行模拟' }))
    expect(await screen.findByText('只读样例模拟，不会真实外呼')).toBeTruthy()
    expect(
      screen.getAllByText(/发票系统 #3 · 开票 #31 · POST \/invoices · 超时 5s · 幂等/)
        .length,
    ).toBeGreaterThan(0)
    expect(screen.getByText('{"result":{"invoice_no":"SAMPLE"}}')).toBeTruthy()
    expect(screen.getByText('{"invoice_no":"SAMPLE"}')).toBeTruthy()
  })
})
