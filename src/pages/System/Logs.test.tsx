import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import dayjs from 'dayjs'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AuditLogDTO } from '../../api/system'
import { fetchLogList } from '../../api/system'
import SystemLogs from './Logs'

vi.mock('../../api/system', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/system')>()
  return {
    ...actual,
    fetchLogList: vi.fn(),
  }
})

const logs: AuditLogDTO[] = [
  {
    id: 21,
    table: 'ya_entity',
    pk_id: 12,
    event: 'update',
    field: 'name',
    old_value: '客户',
    new_value: '重点客户\n备注：需跟进',
    create_uid: 1,
    operator_name: '超级管理员',
    create_time: '2026-12-16T10:30:00+08:00',
  },
  {
    id: 20,
    table: 'ya_user',
    pk_id: 8,
    event: 'add',
    field: '',
    old_value: null,
    new_value: '{"username":"zhangsan"}',
    create_uid: 2,
    operator_name: '',
    create_time: '2026-12-16T09:15:00+08:00',
  },
]

function renderPage() {
  return render(
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <MemoryRouter initialEntries={['/system/logs']}>
          <SystemLogs />
        </MemoryRouter>
      </AntdApp>
    </ConfigProvider>,
  )
}

describe('审计日志 /system/logs', () => {
  beforeEach(() => {
    vi.mocked(fetchLogList).mockResolvedValue({ total: 2, list: logs })
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('默认分页加载日志并展示列表与完整详情', async () => {
    renderPage()

    expect(await screen.findByText('超级管理员')).toBeTruthy()
    expect(fetchLogList).toHaveBeenCalledWith({ page: 1, limit: 20 })
    expect(screen.getByText('ya_entity')).toBeTruthy()
    expect(screen.getByText('修改')).toBeTruthy()
    expect(screen.getByText('新增')).toBeTruthy()
    expect(screen.getByText('用户 #2')).toBeTruthy()
    expect(screen.getByText('共 2 条')).toBeTruthy()

    fireEvent.click(screen.getAllByRole('button', { name: '详情' })[0])
    expect(await screen.findByText('日志详情')).toBeTruthy()
    const modal = document.querySelector('.ant-modal') as HTMLElement
    expect(modal).toBeTruthy()
    const valueBlocks = modal.querySelectorAll('pre')
    expect(valueBlocks[0].textContent).toBe('客户')
    expect(valueBlocks[1].textContent).toBe('重点客户\n备注：需跟进')
  })

  it('按表名、事件、操作人、记录 ID、关键词与日期范围筛选并支持重置', async () => {
    renderPage()
    await screen.findByText('超级管理员')

    fireEvent.change(screen.getByPlaceholderText('数据表名'), {
      target: { value: 'ya_entity' },
    })
    fireEvent.change(screen.getByPlaceholderText('操作人 UID'), {
      target: { value: '1' },
    })
    fireEvent.change(screen.getByPlaceholderText('记录 ID'), {
      target: { value: '12' },
    })
    fireEvent.change(screen.getByPlaceholderText('关键词'), {
      target: { value: 'name' },
    })

    const eventSelect = document.getElementById('event') as HTMLInputElement
    expect(eventSelect).toBeTruthy()
    fireEvent.mouseDown(eventSelect)
    const eventOption = await screen.findByText('删除', {
      selector: '.ant-select-item-option-content',
    })
    fireEvent.click(eventOption)

    const startInput = screen.getByPlaceholderText('开始日期')
    fireEvent.click(startInput)
    const start = dayjs().startOf('month').format('YYYY-MM-DD')
    const end = dayjs().startOf('month').add(15, 'day').format('YYYY-MM-DD')
    fireEvent.click(await screen.findByTitle(start))
    fireEvent.click(await screen.findByTitle(end))

    fireEvent.click(screen.getByRole('button', { name: /查\s*询/ }))

    await waitFor(() =>
      expect(fetchLogList).toHaveBeenLastCalledWith({
        page: 1,
        limit: 20,
        table: 'ya_entity',
        event: 'delete',
        uid: 1,
        pk_id: 12,
        keyword: 'name',
        start,
        end,
      }),
    )

    fireEvent.click(screen.getByRole('button', { name: /重\s*置/ }))
    await waitFor(() =>
      expect(fetchLogList).toHaveBeenLastCalledWith({ page: 1, limit: 20 }),
    )
  })

  it('加载失败时透出后端错误文案', async () => {
    vi.mocked(fetchLogList).mockRejectedValueOnce(new Error('仅超级管理员可查看审计日志'))
    renderPage()

    expect(await screen.findByText('仅超级管理员可查看审计日志')).toBeTruthy()
  })
})
