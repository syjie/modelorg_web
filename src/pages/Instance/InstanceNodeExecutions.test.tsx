import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type {
  FlowInstanceDetailDTO,
  FlowNodeExecutionDTO,
} from '../../api/workflow'
import { retryFlowNodeExecution } from '../../api/workflow'
import InstanceNodeExecutions from './InstanceNodeExecutions'

vi.mock('../../api/workflow', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/workflow')>()
  return {
    ...actual,
    retryFlowNodeExecution: vi.fn(),
  }
})

const execution = (
  overrides: Partial<FlowNodeExecutionDTO> = {},
): FlowNodeExecutionDTO => ({
  id: 301,
  instance_id: 101,
  branch_id: 21,
  node_key: 'update',
  node_type: 'update_data',
  round_no: 1,
  status: 'failed',
  attempts: 1,
  remaining_seconds: 0,
  timing_mode: '',
  target_entity_id: 12,
  target_record_id: 88,
  child_instance_id: 0,
  result_summary: '',
  error_summary: '执行身份无权更新目标实体',
  reconciled_uid: 0,
  reconciliation_note: '',
  create_time: '2026-12-20T10:00:00+08:00',
  update_time: '2026-12-20T10:00:00+08:00',
  ...overrides,
})

const makeDetail = (item: FlowNodeExecutionDTO): FlowInstanceDetailDTO =>
  ({
    instance: { id: 101, status: 1 },
    nodes: [{ node_key: 'update', name: '回写目标', type: 'update_data', sort: 1 }],
    branches: [
      {
        id: 21,
        instance_id: 101,
        status: 'waiting',
        node_key: 'update',
        create_time: '2026-12-20T10:00:00+08:00',
      },
    ],
    node_executions: [item],
  }) as unknown as FlowInstanceDetailDTO

function renderComponent(detail: FlowInstanceDetailDTO, onUpdated = vi.fn()) {
  render(
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <InstanceNodeExecutions detail={detail} onUpdated={onUpdated} />
      </AntdApp>
    </ConfigProvider>,
  )
  return onUpdated
}

describe('InstanceNodeExecutions', () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('人工暂停期间不允许通过待执行节点重试解除暂停', () => {
    const detail = makeDetail(execution({ status: 'pending' }))
    detail.instance.paused = true
    renderComponent(detail)
    expect(screen.queryByRole('button', { name: /重试/ })).toBeNull()
  })

  it('展示失败原因、分支和执行目标，并可安全重试', async () => {
    const detail = makeDetail(execution())
    const updated = makeDetail(
      execution({ status: 'completed', result_summary: '已更新记录 #88' }),
    )
    vi.mocked(retryFlowNodeExecution).mockResolvedValue(updated)
    const onUpdated = renderComponent(detail)

    expect(screen.getByText('节点执行与分支')).toBeTruthy()
    expect(screen.getByText('执行身份无权更新目标实体')).toBeTruthy()
    expect(screen.getByText(/实体 #12 \/ 记录 #88/)).toBeTruthy()
    expect(screen.getByText('分支 #21')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /重试/ }))
    await waitFor(() =>
      expect(retryFlowNodeExecution).toHaveBeenCalledWith(101, 301, {}),
    )
    expect(onUpdated).toHaveBeenCalledWith(updated)
  })

  it('不确定结果必须先填写对账说明并选择处理结论', async () => {
    const detail = makeDetail(
      execution({ status: 'uncertain', error_summary: '外部调用结果不确定' }),
    )
    const updated = makeDetail(execution({ status: 'completed' }))
    vi.mocked(retryFlowNodeExecution).mockResolvedValue(updated)
    renderComponent(detail)

    fireEvent.click(screen.getByRole('button', { name: /对账/ }))
    expect(await screen.findByText('不确定结果对账')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: /确认目标已经写入/ }))
    fireEvent.change(screen.getByPlaceholderText(/填写核对依据/), {
      target: { value: '已查询目标记录，确认写入成功' },
    })
    fireEvent.click(screen.getByRole('button', { name: /确认并继续/ }))

    await waitFor(() =>
      expect(retryFlowNodeExecution).toHaveBeenCalledWith(101, 301, {
        confirm_uncertain: true,
        reconciliation_note: '已查询目标记录，确认写入成功',
        resolution: 'completed',
      }),
    )
  })

  it('展示并行批次进度、到达数量和分支归属', () => {
    const detail = makeDetail(execution({ status: 'canceled' }))
    detail.nodes = [
      { node_key: 'fork', name: '并行分叉', type: 'parallel_fork', sort: 1 },
      { node_key: 'branch_a', name: '分支 A', type: 'approval', sort: 2 },
      { node_key: 'branch_b', name: '分支 B', type: 'approval', sort: 3 },
      { node_key: 'join', name: '全部汇合', type: 'parallel_join', sort: 4 },
    ] as FlowInstanceDetailDTO['nodes']
    detail.branches = [
      {
        id: 20,
        instance_id: 101,
        fork_batch_id: 7,
        parent_branch_id: 0,
        fork_node_key: 'fork',
        node_key: 'join',
        branch_no: 0,
        status: 'waiting',
        version: 1,
        create_time: '2026-12-20T10:00:00+08:00',
        update_time: '2026-12-20T10:00:00+08:00',
      },
      {
        id: 21,
        instance_id: 101,
        fork_batch_id: 7,
        parent_branch_id: 20,
        fork_node_key: 'fork',
        node_key: 'join',
        branch_no: 1,
        status: 'completed',
        version: 1,
        create_time: '2026-12-20T10:00:00+08:00',
        update_time: '2026-12-20T10:00:00+08:00',
      },
      {
        id: 22,
        instance_id: 101,
        fork_batch_id: 7,
        parent_branch_id: 20,
        fork_node_key: 'fork',
        node_key: 'branch_b',
        branch_no: 2,
        status: 'waiting',
        version: 1,
        create_time: '2026-12-20T10:00:00+08:00',
        update_time: '2026-12-20T10:00:00+08:00',
      },
    ]
    detail.fork_batches = [
      {
        id: 7,
        instance_id: 101,
        fork_node_key: 'fork',
        join_node_key: 'join',
        join_mode: 'all',
        required_count: 2,
        source_branch_id: 20,
        status: 'running',
        create_time: '2026-12-20T10:00:00+08:00',
        update_time: '2026-12-20T10:00:00+08:00',
      },
    ]
    detail.join_arrivals = [
      {
        id: 31,
        instance_id: 101,
        fork_batch_id: 7,
        join_node_key: 'join',
        branch_id: 21,
        create_time: '2026-12-20T10:03:00+08:00',
      },
    ]

    renderComponent(detail)

    expect(screen.getByText('并行批次 #7')).toBeTruthy()
    expect(screen.getByText('等待全部完成')).toBeTruthy()
    expect(screen.getByText('已到达 1/2')).toBeTruthy()
    expect(screen.getByText('批次 #7 · 第 2 支')).toBeTruthy()
    expect(screen.getAllByText('当前节点：全部汇合').length).toBeGreaterThan(0)
  })

  it('等待子流程时展示固定关联、到期时间且不提供普通重试', () => {
    const detail = makeDetail(execution({
      node_type: 'subflow',
      node_key: 'subflow',
      status: 'waiting',
      child_instance_id: 555,
      due_at: '2027-01-01T09:00:00+08:00',
      remaining_seconds: 60,
      timing_mode: 'subflow',
      pause_started_at: '2027-01-01T08:30:00+08:00',
      error_summary: '',
    }))
    detail.nodes = [
      { node_key: 'subflow', name: '同步子流程', type: 'subflow', sort: 1 },
    ] as FlowInstanceDetailDTO['nodes']
    renderComponent(detail)
    expect(screen.getByText(/关联子流程实例 #555/)).toBeTruthy()
    expect(screen.getByText(/超时 60 秒/)).toBeTruthy()
    expect(screen.getByText(/计时暂停于/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /重试/ })).toBeNull()
  })
})
