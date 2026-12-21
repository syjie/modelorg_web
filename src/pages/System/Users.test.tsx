import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { DeptDTO, RoleDTO, UserDTO } from '../../api/system'
import {
  createUser,
  downloadUserImportTemplate,
  fetchDeptList,
  fetchRoles,
  fetchUserList,
  importUsers,
} from '../../api/system'
import { useAuthStore } from '../../store/auth'
import SystemUsers from './Users'

vi.mock('../../api/system', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/system')>()
  return {
    ...actual,
    fetchUserList: vi.fn(),
    fetchDeptList: vi.fn(),
    fetchRoles: vi.fn(),
    createUser: vi.fn(),
    updateUser: vi.fn(),
    resetUserPassword: vi.fn(),
    disableUser: vi.fn(),
    downloadUserImportTemplate: vi.fn(),
    importUsers: vi.fn(),
  }
})

const dept: DeptDTO = {
  id: 3,
  name: '研发部',
  parent_id: 0,
  sort: 1,
  status: 1,
  leader_uid: 0,
  create_time: '2026-12-16T09:00:00+08:00',
  update_time: '2026-12-16T09:00:00+08:00',
}

const role: RoleDTO = {
  id: 2,
  name: '流程管理员',
  code: 'flow_admin',
  status: 1,
  menu_ids: [],
  user_count: 1,
  create_time: '2026-12-16T09:00:00+08:00',
  update_time: '2026-12-16T09:00:00+08:00',
}

const user: UserDTO = {
  id: 8,
  username: 'zhangsan',
  nickname: '张三',
  dept_id: 3,
  status: 1,
  is_super: false,
  role_ids: [2],
  create_time: '2026-12-16T09:00:00+08:00',
  update_time: '2026-12-16T09:00:00+08:00',
}

function renderPage() {
  return render(
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <MemoryRouter initialEntries={['/system/users']}>
          <SystemUsers />
        </MemoryRouter>
      </AntdApp>
    </ConfigProvider>,
  )
}

describe('用户管理 /system/users', () => {
  beforeEach(() => {
    useAuthStore.setState({
      token: 'test-token',
      user: { uid: 1, username: 'admin', nickname: '超级管理员', is_super: true },
    })
    vi.mocked(fetchUserList).mockResolvedValue({ total: 1, list: [user] })
    vi.mocked(fetchDeptList).mockResolvedValue([dept])
    vi.mocked(fetchRoles).mockResolvedValue({ list: [role] })
    vi.mocked(createUser).mockResolvedValue({
      ...user,
      id: 9,
      username: 'lisi',
      nickname: '李四',
      role_ids: [],
    })
    vi.mocked(downloadUserImportTemplate).mockResolvedValue(new Blob(['template']))
    vi.mocked(importUsers).mockResolvedValue({
      total: 1,
      success: 1,
      failed: [],
      user_ids: [10],
    })
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
    useAuthStore.setState({ token: '', user: null })
  })

  it('展示用户列表并新建用户', async () => {
    renderPage()

    expect(await screen.findByText('zhangsan')).toBeTruthy()
    expect(screen.getByText('张三')).toBeTruthy()
    expect(screen.getByText('研发部')).toBeTruthy()
    expect(screen.getByText('流程管理员')).toBeTruthy()
    expect(fetchUserList).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1, limit: 20 }),
    )

    fireEvent.click(screen.getByRole('button', { name: /新建用户/ }))
    expect(await screen.findByText('新建用户', { selector: '.ant-modal-title' })).toBeTruthy()

    fireEvent.change(screen.getByPlaceholderText('请输入用户名'), {
      target: { value: 'lisi' },
    })
    fireEvent.change(screen.getByPlaceholderText('请输入昵称'), {
      target: { value: '李四' },
    })
    fireEvent.change(screen.getByPlaceholderText('至少 6 位'), {
      target: { value: 'secret1' },
    })
    fireEvent.click(screen.getByRole('button', { name: /创\s*建/ }))

    await waitFor(() =>
      expect(createUser).toHaveBeenCalledWith({
        username: 'lisi',
        nickname: '李四',
        password: 'secret1',
        dept_id: 0,
        status: 1,
        role_ids: [],
      }),
    )
    expect(await screen.findByText('用户已创建')).toBeTruthy()
  })

  it('超管可打开用户批量导入弹窗', async () => {
    renderPage()
    await screen.findByText('zhangsan')
    const importButton = screen.getByRole('button', { name: /导入用户/ })
    expect(importButton).toBeTruthy()
    fireEvent.click(importButton)
    expect(await screen.findByText('导入用户', { selector: '.ant-modal-title' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /下载导入模板/ })).toBeTruthy()
  })

  it('普通用户只读：隐藏新建与写操作按钮', async () => {
    useAuthStore.setState({
      token: 'test-token',
      user: { uid: 8, username: 'zhangsan', nickname: '张三', is_super: false },
    })
    renderPage()

    expect(await screen.findByText('zhangsan')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /新建用户/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /导入用户/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /编辑/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /重置密码/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /停用/ })).toBeNull()
  })
})
