import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { MenuDTO, RoleDTO } from '../../api/system'
import { fetchAdminMenuTree, fetchRoles, updateRoleMenus } from '../../api/system'
import { useAuthStore } from '../../store/auth'
import SystemRoles from './Roles'

vi.mock('../../api/system', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/system')>()
  return {
    ...actual,
    fetchRoles: vi.fn(),
    fetchAdminMenuTree: vi.fn(),
    updateRoleMenus: vi.fn(),
    createRole: vi.fn(),
    updateRole: vi.fn(),
    deleteRole: vi.fn(),
  }
})

const role: RoleDTO = {
  id: 5,
  name: '流程管理员',
  code: 'flow_admin',
  status: 1,
  menu_ids: [2],
  user_count: 2,
  create_time: '2026-12-16T09:00:00+08:00',
  update_time: '2026-12-16T09:00:00+08:00',
}

const menus: MenuDTO[] = [
  {
    id: 1,
    parent_id: 0,
    title: '业务应用',
    path: '',
    icon: 'account_tree',
    sort: 1,
    status: 1,
    target_type: 'group',
    target_key: '',
    target_id: 0,
    children: [
      {
        id: 2,
        parent_id: 1,
        title: '报价审批',
        path: '/app/flows/8/start',
        icon: 'account_tree',
        sort: 1,
        status: 1,
        target_type: 'flow',
        target_key: '',
        target_id: 8,
      },
      {
        id: 6,
        parent_id: 1,
        title: '客户',
        path: '/app/entities/3',
        icon: 'folder_open',
        sort: 2,
        status: 1,
        target_type: 'entity',
        target_key: '',
        target_id: 3,
      },
    ],
  },
  {
    id: 7,
    parent_id: 0,
    title: '待办',
    path: '/app/tasks',
    icon: 'task_alt',
    sort: 2,
    status: 1,
    target_type: 'page',
    target_key: 'tasks',
    target_id: 0,
  },
  {
    id: 4,
    parent_id: 0,
    title: '消息',
    path: '/app/messages',
    icon: 'notifications',
    sort: 3,
    status: 1,
    target_type: 'page',
    target_key: 'messages',
    target_id: 0,
  },
]

function renderPage() {
  return render(
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <MemoryRouter initialEntries={['/admin/system/roles']}>
          <SystemRoles />
        </MemoryRouter>
      </AntdApp>
    </ConfigProvider>,
  )
}

describe('角色管理 /admin/system/roles', () => {
  beforeEach(() => {
    useAuthStore.setState({
      token: 'test-token',
      user: { uid: 1, username: 'admin', nickname: '超级管理员', is_super: true },
    })
    vi.mocked(fetchRoles).mockResolvedValue({ list: [role] })
    vi.mocked(fetchAdminMenuTree).mockResolvedValue(menus)
    vi.mocked(updateRoleMenus).mockResolvedValue({ id: role.id })
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
    useAuthStore.setState({ token: '', user: null })
  })

  it('展示角色列表并完成菜单授权', async () => {
    renderPage()

    expect(await screen.findByText('流程管理员')).toBeTruthy()
    expect(screen.getByText('flow_admin')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /菜单授权/ }))
    expect(await screen.findByText('菜单授权：流程管理员')).toBeTruthy()
    expect(await screen.findByText('消息')).toBeTruthy()

    // 已授权菜单应回显为勾选状态。
    const flowNode = screen.getByText('报价审批').closest('.ant-tree-treenode')
    expect(flowNode?.querySelector('.ant-tree-checkbox-checked')).toBeTruthy()

    // 追加勾选「消息」后保存，应按排序后的 id 全量提交。
    const menuNode = screen.getByText('消息').closest('.ant-tree-treenode')
    const checkbox = menuNode?.querySelector('.ant-tree-checkbox') as HTMLElement | null
    expect(checkbox).toBeTruthy()
    fireEvent.click(checkbox!)
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }))

    await waitFor(() => expect(updateRoleMenus).toHaveBeenCalledWith(5, [2, 4]))
    expect(await screen.findByText('菜单授权已保存')).toBeTruthy()
  })

  it('菜单授权回显时独立勾选按钮权限', async () => {
    const flow = menus[0].children![0]
    const button: MenuDTO = { ...flow, id: 8, parent_id: flow.id, title: '发起', target_type: 'button', target_key: 'start', target_id: 0, path: '' }
    vi.mocked(fetchAdminMenuTree).mockResolvedValue([{ ...menus[0], children: [{ ...flow, children: [button] }, menus[0].children![1]] }, ...menus.slice(1)])
    renderPage()
    await screen.findByText('流程管理员')
    fireEvent.click(screen.getByRole('button', { name: /菜单授权/ }))
    const buttonNode = (await screen.findByText('发起（按钮）')).closest('.ant-tree-treenode')!
    expect(buttonNode.querySelector('.ant-tree-checkbox-checked')).toBeNull()
    fireEvent.click(buttonNode.querySelector('.ant-tree-checkbox')!)
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }))
    await waitFor(() => expect(updateRoleMenus).toHaveBeenCalledWith(5, [2, 8]))
  })
})
