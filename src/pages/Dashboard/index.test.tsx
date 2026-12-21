import { cleanup, render, screen } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { fetchDashboardSummary } from '../../api/dashboard'
import { useAuthStore } from '../../store/auth'
import Dashboard from './index'

vi.mock('../../api/dashboard', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/dashboard')>()
  return {
    ...actual,
    fetchDashboardSummary: vi.fn(),
  }
})

function renderPage() {
  return render(
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <MemoryRouter initialEntries={['/']}>
          <Dashboard />
        </MemoryRouter>
      </AntdApp>
    </ConfigProvider>,
  )
}

describe('工作台 /app', () => {
  beforeEach(() => {
    useAuthStore.setState({
      token: 'test-token',
      user: { uid: 1, username: 'admin', nickname: '管理员', is_super: true },
    })
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
    useAuthStore.setState({ token: '', user: null })
  })

  it('展示后端真实统计、待办与最近流程', async () => {
    vi.mocked(fetchDashboardSummary).mockResolvedValue({
      stats: {
        published_entities: 2,
        published_flows: 1,
        pending_tasks: 1,
        unread_messages: 3,
      },
      todos: [
        {
          task_id: 9,
          instance_id: 5,
          title: '费用报销申请',
          flow_name: '费用报销',
          node_name: '部门审批',
          create_time: '2026-12-16T10:00:00+08:00',
        },
      ],
      recents: [
        {
          instance_id: 5,
          title: '费用报销申请',
          flow_name: '费用报销',
          status: 1,
          update_time: '2026-12-16T10:05:00+08:00',
        },
      ],
    })
    renderPage()

    expect((await screen.findAllByText('费用报销申请')).length).toBeGreaterThan(0)
    expect(screen.queryByText('已发布对象')).toBeNull()
    expect(screen.queryByText('流程设计')).toBeNull()
    expect(screen.getByText('部门审批')).toBeTruthy()
    expect(screen.getByText('3')).toBeTruthy()
  })
})
