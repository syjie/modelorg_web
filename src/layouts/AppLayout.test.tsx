import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { fetchMe } from '../api/auth'
import { fetchUnreadMessageCount } from '../api/support'
import { fetchMenuTree, type MenuDTO } from '../api/system'
import { useAuthStore } from '../store/auth'
import AppLayout from './AppLayout'

vi.mock('../api/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/auth')>()
  return {
    ...actual,
    fetchMe: vi.fn(),
  }
})

vi.mock('../api/support', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/support')>()
  return {
    ...actual,
    fetchUnreadMessageCount: vi.fn(),
  }
})

vi.mock('../api/system', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/system')>()
  return {
    ...actual,
    fetchMenuTree: vi.fn(),
  }
})

function renderLayout(initialEntry = '/app') {
  return render(
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route element={<AppLayout />}>
              <Route path="/app" element={<div>首页内容</div>} />
              <Route path="/app/settings" element={<div>设置页内容</div>} />
              <Route path="/app/entities/:id" element={<div>实体列表页</div>} />
              <Route path="/app/flows" element={<div>流程目录页</div>} />
              <Route path="/app/flows/:id/start" element={<div>流程发起页</div>} />
            </Route>
            <Route path="/admin" element={<div>管理端首页</div>} />
          </Routes>
        </MemoryRouter>
      </AntdApp>
    </ConfigProvider>,
  )
}

const superTree: MenuDTO[] = [
  { id: 1, parent_id: 0, title: '工作台', path: '/app', icon: 'home', sort: 0, status: 1, target_type: 'page', target_key: 'workbench', target_id: 0 },
  { id: 2, parent_id: 0, title: 'CRM', path: '', icon: 'folder_open', sort: 10, status: 1, target_type: 'group', target_key: '', target_id: 0, children: [
    { id: 3, parent_id: 2, title: '客户', path: '/app/entities/1', icon: 'folder_open', sort: 10, status: 1, target_type: 'entity', target_key: '', target_id: 1 },
  ] },
]

describe('AppLayout 应用端动态菜单', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'test-token', user: null })
    vi.mocked(fetchUnreadMessageCount).mockResolvedValue({ count: 0 })
    vi.mocked(fetchMenuTree).mockResolvedValue([])
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
    useAuthStore.setState({ token: '', user: null })
  })

  it('应用端只渲染已授权应用菜单，系统配置不再出现在应用导航', async () => {
    vi.mocked(fetchMe).mockResolvedValue({
      uid: 1,
      username: 'admin',
      nickname: '超级管理员',
      is_super: true,
    })
    vi.mocked(fetchMenuTree).mockResolvedValue(superTree)
    renderLayout()

    fireEvent.click(await screen.findByRole('button', { name: 'CRM' }))
    expect(await screen.findByText('客户')).toBeTruthy()
    expect(screen.queryByText('菜单管理')).toBeNull()
  })

  it('普通用户仅渲染后端返回的已授权菜单，不显示系统管理', async () => {
    vi.mocked(fetchMe).mockResolvedValue({
      uid: 2,
      username: 'zhangsan',
      nickname: '张三',
      is_super: false,
    })
    vi.mocked(fetchMenuTree).mockResolvedValue([
      { id: 5, parent_id: 0, title: '流程', path: '/app/flows', icon: 'account_tree', sort: 20, status: 1, target_type: 'page', target_key: 'flows', target_id: 0, children: [
        { id: 3, parent_id: 5, title: '报价审批', path: '/app/flows/8/start', icon: 'account_tree', sort: 20, status: 1, target_type: 'flow', target_key: '', target_id: 8 },
      ] },
    ])
    renderLayout()

    expect(await screen.findByText('张三')).toBeTruthy()
    await waitFor(() => expect(useAuthStore.getState().user?.is_super).toBe(false))
    expect((await screen.findAllByText('报价审批')).length).toBeGreaterThan(0)
    expect(screen.queryByText('系统管理')).toBeNull()
    expect(screen.queryByText('用户管理')).toBeNull()
  })

  it('超管点击左下角设置直接进入管理端', async () => {
    vi.mocked(fetchMe).mockResolvedValue({
      uid: 1,
      username: 'admin',
      nickname: '超级管理员',
      is_super: true,
    })
    renderLayout()

    const settingButton = await screen.findByRole('button', { name: '管理端' })
    expect(settingButton.getAttribute('title')).toBe('管理端')
    fireEvent.click(settingButton)
    expect(await screen.findByText('管理端首页')).toBeTruthy()
  })

  it('普通用户可通过配置的个人设置模块进入设置', async () => {
    vi.mocked(fetchMe).mockResolvedValue({
      uid: 2,
      username: 'zhangsan',
      nickname: '张三',
      is_super: false,
    })
    vi.mocked(fetchMenuTree).mockResolvedValue([{ id: 5, parent_id: 0, title: '个人设置', path: '/app/settings', icon: 'settings', sort: 1, status: 1, target_type: 'page', target_key: 'settings', target_id: 0 }])
    renderLayout()

    await waitFor(() => expect(useAuthStore.getState().user?.is_super).toBe(false))
    const settingButton = screen.getByRole('button', { name: '个人设置' })
    expect(settingButton.getAttribute('title')).toBe('个人设置')
    fireEvent.click(settingButton)
    expect(await screen.findByText('设置页内容')).toBeTruthy()
  })

  it('强制改密超管点击左下角设置仍进入个人设置，不绕过改密', async () => {
    vi.mocked(fetchMe).mockResolvedValue({
      uid: 3,
      username: 'newadmin',
      nickname: '新管理员',
      is_super: true,
      must_change_password: true,
    })
    renderLayout('/app')

    expect(await screen.findByText('设置页内容')).toBeTruthy()
    await waitFor(() => expect(useAuthStore.getState().user?.is_super).toBe(true))
    expect(screen.queryByRole('button', { name: '管理端' })).toBeNull()
    expect(screen.queryByText('管理端首页')).toBeNull()
    expect(screen.getByText('设置页内容')).toBeTruthy()
  })

  it('首次登录需修改密码时自动跳转个人设置且不会循环跳转', async () => {
    vi.mocked(fetchMe).mockResolvedValue({
      uid: 3,
      username: 'newuser',
      nickname: '新用户',
      is_super: false,
      must_change_password: true,
    })
    renderLayout('/app')

    expect(await screen.findByText('设置页内容')).toBeTruthy()
    expect(screen.queryByText('首页内容')).toBeNull()
    expect(fetchMenuTree).toHaveBeenCalledTimes(1)
  })

  it('处于个人设置页时不会因首次登录标记重复跳转', async () => {
    vi.mocked(fetchMe).mockResolvedValue({
      uid: 3,
      username: 'newuser',
      nickname: '新用户',
      is_super: false,
      must_change_password: true,
    })
    renderLayout('/app/settings')

    expect(await screen.findByText('设置页内容')).toBeTruthy()
    expect(screen.queryByText('首页内容')).toBeNull()
  })

  it('一级菜单作为左侧大模块，中间栏只展示当前大模块的子模块', async () => {
    vi.mocked(fetchMe).mockResolvedValue({
      uid: 1,
      username: 'admin',
      nickname: '超级管理员',
      is_super: true,
    })
    vi.mocked(fetchMenuTree).mockResolvedValue([
      superTree[0],
      {
        id: 10,
        parent_id: 0,
        title: '业务数据',
        path: '',
        icon: 'folder_open',
        sort: 10,
        status: 1,
        target_type: 'group',
        target_key: '',
        target_id: 0,
        children: [
          {
            id: 11,
            parent_id: 10,
            title: '供应商档案',
            path: '/app/entities/1',
            icon: 'folder_open',
            sort: 10,
            status: 1,
            target_type: 'entity',
            target_key: '',
            target_id: 1,
          },
          {
            id: 12,
            parent_id: 10,
            title: '试剂库存',
            path: '/app/entities/2',
            icon: 'folder_open',
            sort: 20,
            status: 1,
            target_type: 'entity',
            target_key: '',
            target_id: 2,
          },
        ],
      },
      {
        id: 20,
        parent_id: 0,
        title: '流程',
        path: '/app/flows',
        icon: 'account_tree',
        sort: 20,
        status: 1,
        target_type: 'page',
        target_key: 'flows',
        target_id: 0,
        children: [
          {
            id: 21,
            parent_id: 20,
            title: '采购申请',
            path: '/app/flows/8/start',
            icon: 'account_tree',
            sort: 10,
            status: 1,
            target_type: 'flow',
            target_key: '',
            target_id: 8,
          },
        ],
      },
    ])
    renderLayout()

    expect(await screen.findByRole('button', { name: '业务数据' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '流程' })).toBeTruthy()
    expect(screen.queryByText('供应商档案')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '业务数据' }))
    expect(await screen.findByText('实体列表页')).toBeTruthy()
    expect(screen.getByText('供应商档案')).toBeTruthy()
    expect(screen.getByText('试剂库存')).toBeTruthy()
    expect(screen.queryByText('采购申请')).toBeNull()
  })

  it('中间栏支持展开和收起一级菜单分组中的二级菜单', async () => {
    vi.mocked(fetchMe).mockResolvedValue({ uid: 1, username: 'admin', nickname: '管理员', is_super: true })
    const module = superTree[1]
    const group: MenuDTO = { ...module, id: 10, parent_id: module.id, title: '客户管理', children: [{ ...module.children![0], parent_id: 10 }] }
    vi.mocked(fetchMenuTree).mockResolvedValue([superTree[0], { ...module, children: [group] }])
    renderLayout()
    fireEvent.click(await screen.findByRole('button', { name: 'CRM' }))
    expect(await screen.findByText('实体列表页')).toBeTruthy()
    const groupButton = screen.getByRole('button', { name: '客户管理' })
    expect(screen.getByRole('button', { name: '客户' })).toBeTruthy()
    fireEvent.click(groupButton)
    expect(screen.queryByRole('button', { name: '客户' })).toBeNull()
    fireEvent.click(groupButton)
    expect(screen.getByRole('button', { name: '客户' })).toBeTruthy()
  })

  it('固定流程模块可独立打开目录，即使没有已配置的流程子菜单', async () => {
    vi.mocked(fetchMe).mockResolvedValue({ uid: 1, username: 'admin', nickname: '管理员', is_super: true })
    vi.mocked(fetchMenuTree).mockResolvedValue([superTree[0], { id: 20, parent_id: 0, title: '流程', path: '/app/flows', icon: 'account_tree', sort: 20, status: 1, target_type: 'page', target_key: 'flows', target_id: 0 }])
    renderLayout()
    fireEvent.click(await screen.findByRole('button', { name: '流程' }))
    expect(await screen.findByText('流程目录页')).toBeTruthy()
  })

  it('工作台等默认模块隐藏后，仅显示配置的模块并进入首个实体', async () => {
    vi.mocked(fetchMe).mockResolvedValue({ uid: 1, username: 'admin', nickname: '管理员', is_super: true })
    vi.mocked(fetchMenuTree).mockResolvedValue([superTree[1]])
    renderLayout()
    expect(await screen.findByText('实体列表页')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'CRM' })).toBeTruthy()
    expect(screen.getByText('客户')).toBeTruthy()
    expect(screen.queryByRole('button', { name: '工作台' })).toBeNull()
    expect(screen.queryByTitle('消息')).toBeNull()
    expect(screen.queryByRole('button', { name: '个人设置' })).toBeNull()
  })

  it('直接进入子菜单地址时自动选中所属大模块并展示其子模块', async () => {
    vi.mocked(fetchMe).mockResolvedValue({
      uid: 1,
      username: 'admin',
      nickname: '超级管理员',
      is_super: true,
    })
    vi.mocked(fetchMenuTree).mockResolvedValue([
      {
        id: 10,
        parent_id: 0,
        title: '业务数据',
        path: '',
        icon: 'folder_open',
        sort: 10,
        status: 1,
        target_type: 'group',
        target_key: '',
        target_id: 0,
        children: [
          {
            id: 11,
            parent_id: 10,
            title: '供应商档案',
            path: '/app/entities/1',
            icon: 'folder_open',
            sort: 10,
            status: 1,
            target_type: 'entity',
            target_key: '',
            target_id: 1,
          },
        ],
      },
    ])
    renderLayout('/app/entities/1')

    expect(await screen.findByText('供应商档案')).toBeTruthy()
    expect(screen.getByRole('button', { name: '业务数据' }).className).toContain('is-active')
    expect(screen.getByText('实体列表页')).toBeTruthy()
  })
})
