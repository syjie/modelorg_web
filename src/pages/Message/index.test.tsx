import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { MessageDTO } from '../../api/support'
import {
  deleteMessage,
  fetchMessages,
  markAllMessagesRead,
  markMessageRead,
  sendMessage,
} from '../../api/support'
import { fetchUsers } from '../../api/system'
import MessageCenter from './index'

vi.mock('../../api/support', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/support')>()
  return {
    ...actual,
    fetchMessages: vi.fn(),
    markMessageRead: vi.fn(),
    markAllMessagesRead: vi.fn(),
    deleteMessage: vi.fn(),
    sendMessage: vi.fn(),
  }
})

vi.mock('../../api/system', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/system')>()
  return {
    ...actual,
    fetchUsers: vi.fn(),
  }
})

const unreadMessage: MessageDTO = {
  id: 1,
  title: '审批提醒',
  content: '您有新的待办任务',
  type: 'todo',
  sender_uid: 1,
  receiver_uid: 2,
  biz_type: 'flow_instance',
  biz_id: 101,
  is_read: false,
  create_time: '2026-12-16T10:00:00+08:00',
}

const readMessage: MessageDTO = {
  id: 2,
  title: '系统通知',
  content: '系统将于今晚维护',
  type: 'system',
  sender_uid: 1,
  receiver_uid: 2,
  biz_type: '',
  biz_id: 0,
  is_read: true,
  create_time: '2026-12-15T18:00:00+08:00',
}

function renderPage() {
  return render(
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <MemoryRouter initialEntries={['/messages']}>
          <MessageCenter />
        </MemoryRouter>
      </AntdApp>
    </ConfigProvider>,
  )
}

describe('站内消息 /messages', () => {
  beforeEach(() => {
    vi.mocked(fetchMessages).mockResolvedValue({
      total: 2,
      unread_count: 1,
      list: [unreadMessage, readMessage],
    })
    vi.mocked(markMessageRead).mockResolvedValue({ id: 1 })
    vi.mocked(markAllMessagesRead).mockResolvedValue({ updated: 1 })
    vi.mocked(deleteMessage).mockResolvedValue({ id: 1 })
    vi.mocked(sendMessage).mockResolvedValue({ ids: [3] })
    vi.mocked(fetchUsers).mockResolvedValue({
      total: 1,
      list: [{ id: 2, username: 'zhangsan', nickname: '张三' }],
    })
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('展示消息与未读数，支持未读筛选、标记已读、全部已读和删除', async () => {
    renderPage()
    expect(await screen.findByText('审批提醒')).toBeTruthy()
    expect(screen.getByText('系统通知')).toBeTruthy()
    expect(screen.getByRole('button', { name: '未读（1）' })).toBeTruthy()
    expect(fetchMessages).toHaveBeenCalledWith(expect.objectContaining({ page: 1, limit: 20 }))

    fireEvent.click(screen.getByRole('button', { name: '未读（1）' }))
    await waitFor(() =>
      expect(fetchMessages).toHaveBeenCalledWith(expect.objectContaining({ unread: 1 })),
    )

    fireEvent.click(screen.getByRole('button', { name: '标记已读' }))
    await waitFor(() => expect(markMessageRead).toHaveBeenCalledWith(1))

    fireEvent.click(screen.getByRole('button', { name: '全部已读' }))
    await waitFor(() => expect(markAllMessagesRead).toHaveBeenCalled())

    fireEvent.click(screen.getAllByRole('button', { name: '删除' })[0])
    fireEvent.click(await screen.findByRole('button', { name: /确\s*定/ }))
    await waitFor(() => expect(deleteMessage).toHaveBeenCalledWith(1))
  })

  it('打开发送消息弹窗并加载用户列表', async () => {
    renderPage()
    await screen.findByText('审批提醒')
    fireEvent.click(screen.getByRole('button', { name: '发送消息' }))
    expect(await screen.findByPlaceholderText('消息标题')).toBeTruthy()
    await waitFor(() => expect(fetchUsers).toHaveBeenCalled())
  })

  it('操作失败时透出后端错误文案', async () => {
    vi.mocked(markMessageRead).mockRejectedValueOnce(new Error('消息不存在'))
    renderPage()
    await screen.findByText('审批提醒')
    fireEvent.click(screen.getByRole('button', { name: '标记已读' }))
    expect(await screen.findByText('消息不存在')).toBeTruthy()
  })
})
