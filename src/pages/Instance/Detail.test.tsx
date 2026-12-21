import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { FlowInstanceDetailDTO, FlowInstancePermissions } from '../../api/workflow'
import {
  approveFlowTask,
  fetchFlowInstanceDetail,
  resubmitFlowInstance,
} from '../../api/workflow'
import InstanceDetail from './Detail'

vi.mock('../../api/workflow', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/workflow')>()
  return {
    ...actual,
    fetchFlowInstanceDetail: vi.fn(),
    approveFlowTask: vi.fn(),
    resubmitFlowInstance: vi.fn(),
  }
})

const allPermissions: FlowInstancePermissions = {
  can_handle: true,
  can_approve: true,
  can_reject: true,
  can_withdraw: false,
  can_resubmit: false,
  can_pause: true,
  can_urge: true,
  can_close: true,
}

function makeDetail(overrides: {
  status?: FlowInstanceDetailDTO['instance']['status']
  permissions?: Partial<FlowInstancePermissions>
} = {}): FlowInstanceDetailDTO {
  const status = overrides.status ?? 1
  return {
    instance: {
      id: 101,
      flow_id: 1,
      flow_name: '费用报销',
      entity_id: 10,
      record_id: 88,
      title: '差旅报销申请',
      status,
      current_node_key: 'approval_1',
      current_node_name: '部门审批',
      applicant_uid: 7,
      applicant_name: '张伟',
      applicant_dept_id: 3,
      paused: false,
      pause_reason: '',
      version: 1,
      create_time: '2026-12-16T10:00:00+08:00',
      update_time: '2026-12-16T10:05:00+08:00',
    },
    flow: {
      id: 1,
      name: '费用报销',
      api_name: 'expense_approval',
      form_mode: 'reference',
      entity_id: 10,
      status: 1,
      version: 1,
      icon: 'account_tree',
      description: '',
      create_uid: 1,
      update_uid: 1,
      create_time: '2026-12-16T09:00:00+08:00',
      update_time: '2026-12-16T09:00:00+08:00',
    },
    nodes: [
      { node_key: 'start', name: '发起', type: 'start', sort: 0 },
      { node_key: 'approval_1', name: '部门审批', type: 'approval', sort: 1 },
      { node_key: 'end', name: '结束', type: 'end', sort: 2 },
    ],
    entity: {
      id: 10,
      name: '报销单',
      api_name: 'expense_form',
      title_field: 'title',
      acl_mode: 'all',
      status: 1,
      version: 1,
      is_system: false,
      remark: '',
      create_uid: 1,
      update_uid: 1,
      create_time: '2026-12-16T09:00:00+08:00',
      update_time: '2026-12-16T09:00:00+08:00',
    },
    fields: [
      {
        id: 1,
        entity_id: 10,
        field: 'amount',
        type: 'number',
        label: '金额',
        default_source: '',
        sort: 1,
        status: 1,
        is_system: false,
      },
      {
        id: 2,
        entity_id: 10,
        field: 'reason',
        type: 'input',
        label: '说明',
        default_source: '',
        sort: 2,
        status: 1,
        is_system: false,
      },
    ],
    relations: [],
    record: {
      id: 88,
      title: '差旅报销记录',
      amount: 1200,
      reason: '出差',
      create_time: '2026-12-16T10:00:00+08:00',
      update_time: '2026-12-16T10:05:00+08:00',
    },
    tasks: [
      {
        id: 501,
        instance_id: 101,
        node_key: 'approval_1',
        node_name: '部门审批',
        assignee_uid: 9,
        assignee_name: '李经理',
        status: 0,
        comment: '',
        urged_count: 0,
        is_current: true,
        create_time: '2026-12-16T10:00:00+08:00',
        update_time: '2026-12-16T10:00:00+08:00',
      },
    ],
    comments: [
      {
        id: 1,
        instance_id: 101,
        task_id: 0,
        node_key: 'start',
        uid: 7,
        user_name: '张伟',
        action: 'comment',
        content: '请尽快审批',
        create_time: '2026-12-16T10:01:00+08:00',
      },
    ],
    ccs: [
      {
        id: 1,
        instance_id: 101,
        node_key: 'start',
        uid: 12,
        user_name: '王芳',
        is_read: false,
        create_time: '2026-12-16T10:00:00+08:00',
      },
    ],
    logs: [
      {
        id: 1,
        instance_id: 101,
        action: 'submit',
        node_key: 'start',
        uid: 7,
        user_name: '张伟',
        content: '提交审批',
        create_time: '2026-12-16T10:00:00+08:00',
      },
    ],
    current_tasks: [
      {
        id: 501,
        instance_id: 101,
        node_key: 'approval_1',
        node_name: '部门审批',
        assignee_uid: 9,
        assignee_name: '李经理',
        status: 0,
        comment: '',
        urged_count: 0,
        is_current: true,
        create_time: '2026-12-16T10:00:00+08:00',
        update_time: '2026-12-16T10:00:00+08:00',
      },
    ],
    permissions: { ...allPermissions, ...overrides.permissions },
  }
}

function renderPage() {
  return render(
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <MemoryRouter initialEntries={['/app/instances/101']}>
          <Routes>
            <Route path="/app/instances/:id" element={<InstanceDetail />} />
            <Route path="/app/tasks" element={<div>任务列表页</div>} />
          </Routes>
        </MemoryRouter>
      </AntdApp>
    </ConfigProvider>,
  )
}

describe('流程实例详情 /app/instances/:id', () => {
  beforeEach(() => {
    vi.mocked(fetchFlowInstanceDetail).mockResolvedValue(makeDetail())
    vi.mocked(approveFlowTask).mockResolvedValue(makeDetail())
    vi.mocked(resubmitFlowInstance).mockResolvedValue(makeDetail())
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('展示表单、进度与评论日志，并按权限提交审批意见', async () => {
    renderPage()
    expect(await screen.findByText('差旅报销申请')).toBeTruthy()
    expect(screen.getByText('差旅报销记录')).toBeTruthy()
    expect(screen.getByText('1200')).toBeTruthy()
    expect(screen.getByText('李经理')).toBeTruthy()
    expect(screen.getByText('请尽快审批')).toBeTruthy()
    expect(screen.getByText('提交审批')).toBeTruthy()

    fireEvent.change(screen.getByPlaceholderText('审批意见（可选，同意/驳回/撤回时一并记录）'), {
      target: { value: '同意报销' },
    })
    fireEvent.click(screen.getByRole('button', { name: /同\s*意/ }))

    await waitFor(() =>
      expect(approveFlowTask).toHaveBeenCalledWith(101, 501, { comment: '同意报销' }),
    )
  })

  it('退审后重提可编辑业务字段并仅提交变更项', async () => {
    vi.mocked(fetchFlowInstanceDetail).mockResolvedValue(
      makeDetail({
        status: 3,
        permissions: {
          can_handle: false,
          can_approve: false,
          can_reject: false,
          can_withdraw: false,
          can_resubmit: true,
          can_pause: false,
          can_urge: false,
          can_close: false,
        },
      }),
    )
    renderPage()
    await screen.findByText('差旅报销申请')

    fireEvent.click(screen.getByRole('button', { name: /重\s*提/ }))
    expect(await screen.findByText('重新提交')).toBeTruthy()
    const reasonInput = await screen.findByDisplayValue('出差')
    fireEvent.change(reasonInput, { target: { value: '修改后的说明' } })
    fireEvent.click(screen.getByRole('button', { name: /确\s*定/ }))

    await waitFor(() =>
      expect(resubmitFlowInstance).toHaveBeenCalledWith(101, {
        fields: { reason: '修改后的说明' },
        comment: undefined,
      }),
    )
  })

  it('返回按钮跳转应用端任务列表', async () => {
    renderPage()
    await screen.findByText('差旅报销申请')

    fireEvent.click(screen.getByRole('button', { name: '任务列表' }))
    expect(await screen.findByText('任务列表页')).toBeTruthy()
  })
})
