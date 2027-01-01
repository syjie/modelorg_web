import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createMenu, fetchAdminMenuTree, reorderMenus, updateMenu, type MenuDTO } from '../../api/system'
import { updateEntityNavigation } from '../../api/entity'
import { useAuthStore } from '../../store/auth'
import SystemMenus from './Menus'

vi.mock('../../api/system', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../api/system')>(),
  createMenu: vi.fn(), fetchAdminMenuTree: vi.fn(), updateMenu: vi.fn(), reorderMenus: vi.fn(),
}))
vi.mock('../../api/entity', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../api/entity')>(), updateEntityNavigation: vi.fn(),
}))

const crm: MenuDTO = { id: 10, parent_id: 0, title: 'CRM', path: '', icon: 'folder_open', sort: 10, status: 1, target_type: 'group', is_entity_group: true, target_key: '', target_id: 0 }
const workbench: MenuDTO = { id: 1, parent_id: 0, title: '工作台', path: '/app', icon: 'home', sort: 0, status: 1, target_type: 'page', target_key: 'workbench', target_id: 0 }

function EntityEntry() {
  const location = useLocation()
  return <div>所属模块：{new URLSearchParams(location.search).get('module_id')}</div>
}

function renderPage() {
  return render(<ConfigProvider locale={zhCN}><AntdApp><MemoryRouter initialEntries={['/admin/system/menus']}><Routes>
    <Route path="/admin/system/menus" element={<SystemMenus />} />
    <Route path="/admin/entities" element={<EntityEntry />} />
  </Routes></MemoryRouter></AntdApp></ConfigProvider>)
}

describe('应用模块管理', () => {
  beforeEach(() => {
    useAuthStore.setState({ user: { uid: 1, username: 'admin', nickname: '管理员', is_super: true } })
    vi.mocked(fetchAdminMenuTree).mockResolvedValue([workbench, crm])
    vi.mocked(createMenu).mockResolvedValue(crm)
    vi.mocked(updateMenu).mockResolvedValue({ ...workbench, status: 0 })
  })
  afterEach(() => { cleanup(); vi.clearAllMocks(); useAuthStore.setState({ user: null }) })

  it('菜单管理新建内置菜单，不重复新建实体或业务模块', async () => {
    renderPage()
    await screen.findByText('CRM')
    expect(screen.queryByRole('button', { name: '新建模块' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '新建内置菜单' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('菜单标题'), { target: { value: '待办' } })
    fireEvent.mouseDown(within(dialog).getByLabelText('应用页面'))
    fireEvent.click(await screen.findByText('我的待办（/app/tasks）', { selector: '.ant-select-item-option-content' }))
    fireEvent.click(within(dialog).getByRole('button', { name: /创\s*建/ }))
    await waitFor(() => expect(createMenu).toHaveBeenCalledWith(expect.objectContaining({ parent_id: 0, title: '待办', target_type: 'page', target_key: 'tasks' })))
  })

  it('可将模块下的菜单移动到目录下', async () => {
    const group: MenuDTO = { ...crm, id: 11, parent_id: crm.id, title: '客户管理', is_entity_group: false }
    const page: MenuDTO = { ...workbench, id: 12, parent_id: crm.id, title: '我的工作台' }
    vi.mocked(fetchAdminMenuTree).mockResolvedValue([{ ...crm, children: [group, page] }])
    renderPage()
    const groupRow = (await screen.findByText('客户管理')).closest('tr')!
    expect(within(groupRow).getAllByText('目录')[0]).toBeTruthy()
    expect(within(groupRow).getByRole('button', { name: '添加内置菜单' })).toBeTruthy()
    const pageRow = screen.getByText('我的工作台').closest('tr')!
    fireEvent.click(within(pageRow).getByRole('button', { name: '编辑' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.mouseDown(within(dialog).getByLabelText('菜单层级及上级'))
    fireEvent.click(await screen.findByText('CRM / 客户管理', { selector: '.ant-select-item-option-content' }))
    fireEvent.click(within(dialog).getByRole('button', { name: /保\s*存/ }))
    await waitFor(() => expect(updateMenu).toHaveBeenCalledWith(page.id, expect.objectContaining({ parent_id: group.id })))
  })

  it('固定流程模块只能配置流程菜单和显示状态', async () => {
    const flow: MenuDTO = { id: 30, parent_id: 0, title: '流程', path: '/app/flows', icon: 'account_tree', sort: 20, status: 1, target_type: 'page', target_key: 'flows', target_id: 0, is_entity_group: false }
    vi.mocked(fetchAdminMenuTree).mockResolvedValue([workbench, crm, flow])
    renderPage()
    const row = (await screen.findByText('流程')).closest('tr')!
    expect(within(row).getByRole('button', { name: '添加流程菜单' })).toBeTruthy()
    expect(within(row).queryByRole('button', { name: '新建实体' })).toBeNull()
    expect(within(row).queryByRole('button', { name: '删除' })).toBeNull()
    fireEvent.click(within(row).getByRole('switch', { name: '流程显示' }))
    await waitFor(() => expect(updateMenu).toHaveBeenCalledWith(flow.id, { status: 0 }))
  })

  it('在目录下的菜单中添加按钮权限', async () => {
    const page: MenuDTO = { ...workbench, id: 12, parent_id: 11, title: '项目管理' }
    const directory: MenuDTO = { ...crm, id: 11, parent_id: crm.id, title: '项目目录', is_entity_group: false, children: [page] }
    vi.mocked(fetchAdminMenuTree).mockResolvedValue([{ ...crm, children: [directory] }])
    renderPage()
    const row = (await screen.findByText('项目管理')).closest('tr')!
    expect(within(row).getByText('菜单')).toBeTruthy()
    fireEvent.click(within(row).getByRole('button', { name: '添加按钮' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('按钮名称'), { target: { value: '新增' } })
    fireEvent.change(within(dialog).getByLabelText('权限标识'), { target: { value: 'create' } })
    fireEvent.click(within(dialog).getByRole('button', { name: /创\s*建/ }))
    await waitFor(() => expect(createMenu).toHaveBeenCalledWith(expect.objectContaining({ parent_id: page.id, title: '新增', target_type: 'button', target_key: 'create', target_id: 0 })))
  })

  it('可以隐藏内置模块，并从模块进入实体管理', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('switch', { name: '工作台显示' }))
    await waitFor(() => expect(updateMenu).toHaveBeenCalledWith(workbench.id, { status: 0 }))
    fireEvent.click(screen.getByRole('button', { name: '实体管理' }))
    expect(await screen.findByText(`所属模块：${crm.id}`)).toBeTruthy()
  })

  it('实体入口只能通过共享实体导航设置切换显示', async () => {
    const entry: MenuDTO = { ...workbench, id: 12, parent_id: crm.id, title: '项目管理', target_type: 'entity', target_id: 7, target_key: '', path: '/app/entities/7' }
    vi.mocked(fetchAdminMenuTree).mockResolvedValue([{ ...crm, children: [entry] }])
    vi.mocked(updateEntityNavigation).mockResolvedValue({ id: 7 })
    renderPage()
    const row = (await screen.findByText('项目管理')).closest('tr')!
    expect(within(row).queryByRole('button', { name: '编辑' })).toBeNull()
    expect(within(row).queryByRole('button', { name: '删除' })).toBeNull()
    fireEvent.click(within(row).getByRole('switch', { name: '项目管理显示' }))
    await waitFor(() => expect(updateEntityNavigation).toHaveBeenCalledWith(7, { menu_visible: false }))
    expect(updateMenu).not.toHaveBeenCalled()
  })

  it('拖动同级模块提交完整排序', async () => {
    vi.mocked(reorderMenus).mockResolvedValue({ parent_id: 0 })
    renderPage()
    const handle = await screen.findByLabelText('拖拽排序 CRM')
    const target = screen.getByText('工作台').closest('tr')!
    const dataTransfer = { setData: vi.fn(), effectAllowed: '', dropEffect: '' }
    fireEvent.dragStart(handle, { dataTransfer })
    fireEvent.dragOver(target, { dataTransfer, clientY: 0 })
    fireEvent.drop(target, { dataTransfer, clientY: 0 })
    await waitFor(() => expect(reorderMenus).toHaveBeenCalledWith(0, [crm.id, workbench.id]))
  })
})
