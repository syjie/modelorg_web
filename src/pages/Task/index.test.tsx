import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { FlowInstanceDTO } from '../../api/workflow'
import { fetchFlowInstances } from '../../api/workflow'
import TaskWorkbench from './index'

vi.mock('../../api/workflow', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/workflow')>()
  return {
    ...actual,
    fetchFlowInstances: vi.fn(),
  }
})

const instance: FlowInstanceDTO = {
  id: 101,
  flow_id: 1,
  flow_name: '费用报销',
  entity_id: 10,
  record_id: 88,
  title: '费用报销申请',
  status: 1,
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
}

function renderPage() {
  return render(
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <MemoryRouter initialEntries={['/app/tasks']}>
          <Routes>
            <Route path="/app/tasks" element={<TaskWorkbench />} />
            <Route path="/app/instances/:id" element={<div>实例详情页</div>} />
            <Route path="/app" element={<div>应用工作台</div>} />
          </Routes>
        </MemoryRouter>
      </AntdApp>
    </ConfigProvider>,
  )
}

describe('任务工作台 /app/tasks', () => {
  beforeEach(() => {
    vi.mocked(fetchFlowInstances).mockResolvedValue({ total: 1, list: [instance] })
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('展示待办实例并支持切换范围与进入详情', async () => {
    renderPage()
    expect(await screen.findByText('费用报销申请')).toBeTruthy()
    expect(screen.getByText('部门审批')).toBeTruthy()
    expect(screen.getByText('张伟')).toBeTruthy()
    expect(fetchFlowInstances).toHaveBeenCalledWith(
      expect.objectContaining({ scope: 'todo', page: 1 }),
    )

    fireEvent.click(screen.getByRole('button', { name: '已办' }))
    await waitFor(() =>
      expect(fetchFlowInstances).toHaveBeenCalledWith(
        expect.objectContaining({ scope: 'done', page: 1 }),
      ),
    )

    fireEvent.click(screen.getByText('费用报销申请'))
    expect(await screen.findByText('实例详情页')).toBeTruthy()
  })

  it('发起流程入口返回应用工作台而非管理端流程配置', async () => {
    renderPage()
    await screen.findByText('费用报销申请')

    fireEvent.click(screen.getByRole('button', { name: '发起流程' }))
    expect(await screen.findByText('应用工作台')).toBeTruthy()
  })
})
