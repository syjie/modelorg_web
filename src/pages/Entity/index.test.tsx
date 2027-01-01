import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EntityListItem } from '../../api/entity'
import { createEntity, fetchEntities, fetchEntityNavigation, updateEntityNavigation } from '../../api/entity'
import EntityList from './index'
import http from '../../api/http'
import { createMenu, fetchAdminMenuTree, reorderMenus, type MenuDTO } from '../../api/system'

vi.mock('../../api/system', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../api/system')>(), fetchAdminMenuTree: vi.fn(), createMenu: vi.fn(), reorderMenus: vi.fn(),
}))

vi.mock('../../api/entity', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../api/entity')>(),
  fetchEntities: vi.fn(), fetchEntityNavigation: vi.fn(), createEntity: vi.fn(), updateEntityNavigation: vi.fn(),
}))

const entity: EntityListItem = {
  id: 1, name: '客户', api_name: 'customer', title_field: 'title', acl_mode: 'all', status: 1,
  version: 1, is_system: false, remark: '客户主数据', create_uid: 1, update_uid: 1,
  create_time: '2026-12-16T09:00:00+08:00', update_time: '2026-12-16T09:00:00+08:00',
  field_count: 3, creator_name: '张三', updater_name: '李四', has_unpublished_changes: true,
}
function DesignRoute() {
  const location = useLocation()
  return <div>实体设计页 <span data-testid="location-search">{location.search}</span></div>
}
function renderPage(initialEntry: string | { pathname: string; state: { module: MenuDTO } } = '/admin/entities') {
  return render(<ConfigProvider locale={zhCN}><AntdApp><MemoryRouter initialEntries={[initialEntry]}><Routes>
    <Route path="/admin/entities" element={<EntityList />} />
    <Route path="/admin/entities/:id" element={<DesignRoute />} />
    <Route path="/admin/entities/import" element={<div>从表格新建页面</div>} />
  </Routes></MemoryRouter></AntdApp></ConfigProvider>)
}

describe('实体管理所见即所得入口', () => {
  beforeEach(() => {
    vi.mocked(fetchEntities).mockResolvedValue({ total: 1, list: [entity] })
    vi.mocked(fetchEntityNavigation).mockResolvedValue([{ id: entity.id, name: entity.name, module_id: 0, directory_id: 0, menu_id: 0 }])
    vi.mocked(fetchAdminMenuTree).mockResolvedValue([])
    vi.mocked(createEntity).mockResolvedValue({ ...entity, id: 2, status: 0 })
    window.sessionStorage.clear()
  })
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.clearAllMocks() })

  it('管理表包含模块与菜单显示，并展示未发布修订', async () => {
    renderPage()
    await screen.findByRole('button', { name: '客户' })
    expect(screen.getAllByRole('columnheader').map(item => item.textContent)).toEqual(['实体名称', 'API Name', '模块', '目录', '菜单显示', '状态', '最近修改', '操作'])
    expect(screen.getByText('有未发布修改')).toBeTruthy()
    expect(vi.mocked(fetchEntities)).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: '导出' })).toBeNull()
  })

  it('设计操作和名称链接进入同一画布并保留查询条件', async () => {
    renderPage('/admin/entities?keyword=客户&status=1&page=2&limit=10')
    await screen.findByRole('button', { name: '客户' })
    expect(vi.mocked(fetchEntities)).toHaveBeenCalledWith({ page: 2, limit: 10, keyword: '客户', status: 1 })
    fireEvent.click(screen.getByRole('button', { name: '设计' }))
    expect(await screen.findByText('实体设计页')).toBeTruthy()
    expect(screen.getByTestId('location-search').textContent).toBe('?keyword=%E5%AE%A2%E6%88%B7&status=1&page=2&limit=10')
    expect(JSON.parse(sessionStorage.getItem('modelorg:entity-list-return') || '{}').query).toContain('page=2')
  })

  it('两项新建字段按词表生成名称，手填后不自动覆盖', async () => {
    renderPage()
    await screen.findByRole('button', { name: '客户' })
    fireEvent.click(screen.getByRole('button', { name: '新建实体' }))
    fireEvent.change(await screen.findByLabelText('实体名称'), { target: { value: '销售合同' } })
    const apiName = screen.getByLabelText('API Name') as HTMLInputElement
    expect(apiName.value).toBe('sales_contract')
    fireEvent.change(apiName, { target: { value: 'my_contract' } })
    fireEvent.change(screen.getByLabelText('实体名称'), { target: { value: '采购订单' } })
    expect(apiName.value).toBe('my_contract')
    fireEvent.click(screen.getByRole('button', { name: '创建并设计' }))
    await waitFor(() => expect(createEntity).toHaveBeenCalledWith({ name: '采购订单', api_name: 'my_contract' }))
    expect(await screen.findByText('实体设计页')).toBeTruthy()
  })
  it('从大模块新建实体时保存模块 ID', async () => {
    const module: MenuDTO = { id: 20, title: 'CRM', parent_id: 0, path: '', icon: 'folder', sort: 1, status: 1, target_type: 'group', is_entity_group: true, target_id: 0, target_key: '' }
    vi.mocked(fetchAdminMenuTree).mockResolvedValue([module])
    renderPage({ pathname: '/admin/entities', state: { module } })
    const name = await screen.findByLabelText('实体名称')
    fireEvent.change(name, { target: { value: '销售合同' } })
    fireEvent.click(screen.getByRole('button', { name: '创建并设计' }))
    await waitFor(() => expect(createEntity).toHaveBeenCalledWith({ name: '销售合同', api_name: 'sales_contract', module_id: 20 }))
  })

  it('模块栏仅展示明确的业务模块', async () => {
    vi.mocked(fetchAdminMenuTree).mockResolvedValue([
      { id: 21, title: 'CRM', parent_id: 0, path: '', icon: 'folder_open', sort: 1, status: 1, target_type: 'group', is_entity_group: true, target_id: 0, target_key: '' },
      { id: 22, title: '流程', parent_id: 0, path: '/app/flows', icon: 'account_tree', sort: 2, status: 1, target_type: 'page', is_entity_group: false, target_id: 0, target_key: 'flows' },
      { id: 23, title: '系统管理', parent_id: 0, path: '', icon: 'settings', sort: 3, status: 0, target_type: 'group', is_entity_group: false, target_id: 0, target_key: '' },
    ])
    renderPage()
    const tree = within(screen.getByRole('tree'))
    expect(await tree.findByText('CRM')).toBeTruthy()
    expect(tree.queryByText('流程')).toBeNull()
    expect(tree.queryByText('系统管理')).toBeNull()
  })

  it('添加模块创建一级模块，选中后按模块查询实体', async () => {
    const module: MenuDTO = { id: 21, title: 'CRM', parent_id: 0, path: '', icon: 'folder_open', sort: 1, status: 1, target_type: 'group', is_entity_group: true, target_id: 0, target_key: '' }
    vi.mocked(createMenu).mockResolvedValue(module)
    renderPage()
    await screen.findByRole('button', { name: '客户' })
    fireEvent.click(screen.getByRole('button', { name: '添加模块' }))
    fireEvent.change(await screen.findByLabelText('模块名称'), { target: { value: 'CRM' } })
    vi.mocked(fetchAdminMenuTree).mockResolvedValue([module])
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }))
    await waitFor(() => expect(createMenu).toHaveBeenCalledWith(expect.objectContaining({ parent_id: 0, target_type: 'group', title: 'CRM' })))
    await waitFor(() => expect(fetchEntities).toHaveBeenCalledWith(expect.objectContaining({ module_id: 21 })))
    expect(await within(screen.getByRole('tree')).findByText('CRM')).toBeTruthy()
  })

  it('未归属模块的实体可直接开启菜单显示并选择所属模块', async () => {
    const module: MenuDTO = { id: 21, title: '业务数据', parent_id: 0, path: '', icon: 'folder_open', sort: 1, status: 1, target_type: 'group', is_entity_group: true, target_id: 0, target_key: '' }
    const otherModule: MenuDTO = { ...module, id: 22, title: '项目管理' }
    vi.mocked(fetchAdminMenuTree).mockResolvedValue([module, otherModule])
    vi.mocked(fetchEntities).mockResolvedValue({ total: 1, list: [{ ...entity, module_id: 0, menu_visible: false }] })
    vi.mocked(updateEntityNavigation).mockResolvedValue({ id: entity.id })
    renderPage()
    await within(screen.getByRole('tree')).findByText('业务数据')
    const visibility = await screen.findByRole('switch', { name: '客户菜单显示' })
    expect(visibility.hasAttribute('disabled')).toBe(false)
    fireEvent.click(visibility)
    const dialog = await screen.findByRole('dialog', { name: '开启菜单显示' })
    expect(updateEntityNavigation).not.toHaveBeenCalled()
    fireEvent.mouseDown(within(dialog).getByLabelText('所属模块'))
    fireEvent.click(await screen.findByText('业务数据', { selector: '.ant-select-item-option-content' }))
    vi.mocked(fetchEntities).mockResolvedValue({ total: 1, list: [{ ...entity, module_id: 21, menu_visible: true }] })
    fireEvent.click(within(dialog).getByRole('button', { name: /保\s*存/ }))
    await waitFor(() => expect(updateEntityNavigation).toHaveBeenCalledWith(entity.id, { module_id: 21, directory_id: 0, menu_visible: true }))
    await waitFor(() => expect(screen.getByRole('switch', { name: '客户菜单显示' }).getAttribute('aria-checked')).toBe('true'))
  })

  it('关闭实体菜单时仍留在原模块，模块内新建可设为隐藏', async () => {
    const module: MenuDTO = { id: 21, title: 'CRM', parent_id: 0, path: '', icon: 'folder_open', sort: 1, status: 1, target_type: 'group', is_entity_group: true, target_id: 0, target_key: '' }
    vi.mocked(fetchAdminMenuTree).mockResolvedValue([module])
    vi.mocked(fetchEntities).mockResolvedValue({ total: 1, list: [{ ...entity, module_id: 21, menu_visible: true }] })
    vi.mocked(updateEntityNavigation).mockResolvedValue({ id: entity.id })
    renderPage('/admin/entities?module_id=21')
    const visibility = await screen.findByRole('switch', { name: '客户菜单显示' })
    vi.mocked(fetchEntities).mockResolvedValue({ total: 1, list: [{ ...entity, module_id: 21, menu_visible: false }] })
    fireEvent.click(visibility)
    await waitFor(() => expect(updateEntityNavigation).toHaveBeenCalledWith(entity.id, { menu_visible: false }))
    await waitFor(() => expect(screen.getByRole('switch', { name: '客户菜单显示' }).getAttribute('aria-checked')).toBe('false'))
    expect(screen.getByRole('button', { name: '客户' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '新建实体' }))
    fireEvent.change(await screen.findByLabelText('实体名称'), { target: { value: '销售合同' } })
    fireEvent.click(screen.getByRole('switch', { name: '在应用端菜单显示' }))
    fireEvent.click(screen.getByRole('button', { name: '创建并设计' }))
    await waitFor(() => expect(createEntity).toHaveBeenCalledWith({ name: '销售合同', api_name: 'sales_contract', module_id: 21, menu_visible: false }))
  })

  it('未知中文失焦后自动填充英文 API Name，仅保存实体名称和编码', async () => {
    const translate = vi.spyOn(http, 'post').mockResolvedValue({ code: 'tooling_handover_record' })
    renderPage()
    await screen.findByRole('button', { name: '客户' })
    fireEvent.click(screen.getByRole('button', { name: '新建实体' }))
    const name = await screen.findByLabelText('实体名称')
    fireEvent.change(name, { target: { value: '工装' } })
    fireEvent.change(name, { target: { value: '工装交接凭证' } })
    expect(translate).not.toHaveBeenCalled()
    fireEvent.blur(name)
    await waitFor(() => expect((screen.getByLabelText('API Name') as HTMLInputElement).value).toBe('tooling_handover_record'))
    fireEvent.focus(name)
    fireEvent.blur(name)
    expect(translate).toHaveBeenCalledTimes(1)
    expect(translate).toHaveBeenCalledWith('/admin/entity-translation', { text: '工装交接凭证' })
    expect(screen.queryByLabelText('英文名称')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '创建并设计' }))
    await waitFor(() => expect(createEntity).toHaveBeenCalledWith({
      name: '工装交接凭证', api_name: 'tooling_handover_record',
    }))
  })

  it('在实体管理中创建目录并在新建实体时选择所属目录', async () => {
    const module: MenuDTO = { id: 21, title: '工程管理', parent_id: 0, path: '', icon: 'folder_open', sort: 1, status: 1, target_type: 'group', is_entity_group: true, target_id: 0, target_key: '' }
    const directory: MenuDTO = { ...module, id: 22, parent_id: module.id, title: '项目目录', is_entity_group: false }
    vi.mocked(fetchAdminMenuTree).mockResolvedValue([module])
    vi.mocked(createMenu).mockResolvedValue(directory)
    renderPage('/admin/entities?module_id=21')
    fireEvent.click(await screen.findByRole('button', { name: '添加目录' }))
    fireEvent.change(await screen.findByLabelText('目录名称'), { target: { value: directory.title } })
    vi.mocked(fetchAdminMenuTree).mockResolvedValue([{ ...module, children: [directory] }])
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }))
    await waitFor(() => expect(createMenu).toHaveBeenCalledWith(expect.objectContaining({ parent_id: module.id, target_type: 'group', title: directory.title })))
    await screen.findByText(directory.title)
    await waitFor(() => expect(fetchEntities).toHaveBeenCalledWith(expect.objectContaining({ module_id: module.id, directory_id: directory.id })))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '添加目录' })).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: '新建实体' }))
    const dialog = await screen.findByRole('dialog', { name: '新建实体' })
    expect(within(dialog).getByText(directory.title)).toBeTruthy()
    fireEvent.change(within(dialog).getByLabelText('实体名称'), { target: { value: '销售合同' } })
    fireEvent.click(within(dialog).getByRole('button', { name: '创建并设计' }))
    await waitFor(() => expect(createEntity).toHaveBeenCalledWith(expect.objectContaining({ module_id: 21, directory_id: 22 })))
  })

  it('同时展示各模块的子目录，点击目录筛选，点击模块取消目录筛选', async () => {
    const module: MenuDTO = { id: 21, title: '工程管理', parent_id: 0, path: '', icon: 'folder_open', sort: 1, status: 1, target_type: 'group', is_entity_group: true, target_id: 0, target_key: '' }
    const directory: MenuDTO = { ...module, id: 22, parent_id: module.id, title: '项目目录', is_entity_group: false }
    const otherModule: MenuDTO = { ...module, id: 23, title: '销售管理' }
    const otherDirectory: MenuDTO = { ...directory, id: 24, parent_id: otherModule.id, title: '订单目录' }
    vi.mocked(fetchAdminMenuTree).mockResolvedValue([{ ...module, children: [directory] }, { ...otherModule, children: [otherDirectory] }])
    renderPage('/admin/entities?page=2')
    const tree = within(screen.getByRole('tree'))
    fireEvent.click(await tree.findByText(directory.title))
    expect(tree.getByText(otherDirectory.title)).toBeTruthy()
    await waitFor(() => expect(fetchEntities).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, module_id: module.id, directory_id: directory.id })))
    fireEvent.click(tree.getByText(otherDirectory.title))
    await waitFor(() => expect(fetchEntities).toHaveBeenLastCalledWith(expect.objectContaining({ module_id: otherModule.id, directory_id: otherDirectory.id })))
    fireEvent.click(tree.getByText(otherModule.title))
    await waitFor(() => expect(fetchEntities).toHaveBeenLastCalledWith({ page: 1, limit: 20, keyword: '', status: undefined, module_id: otherModule.id }))
    const switcher = tree.getByText(module.title).closest('[role="treeitem"]')!.querySelector('.ant-tree-switcher')!
    fireEvent.click(switcher)
    await waitFor(() => expect(tree.queryByText(directory.title)).toBeNull())
    expect(tree.getByText(otherDirectory.title)).toBeTruthy()
    fireEvent.click(switcher)
    expect(await tree.findByText(directory.title)).toBeTruthy()
  })

  it('实体列表拖拽与菜单树使用同一排序接口', async () => {
    const module: MenuDTO = { id: 21, title: '工程管理', parent_id: 0, path: '', icon: 'folder_open', sort: 1, status: 1, target_type: 'group', is_entity_group: true, target_id: 0, target_key: '' }
    const first: MenuDTO = { ...module, id: 22, parent_id: module.id, title: '客户', target_type: 'entity', target_id: 1 }
    const second: MenuDTO = { ...first, id: 23, title: '子项目', target_id: 2 }
    vi.mocked(fetchAdminMenuTree).mockResolvedValue([{ ...module, children: [first, second] }])
    vi.mocked(fetchEntityNavigation).mockResolvedValue([
      { id: 1, name: '客户', module_id: 21, directory_id: 0, menu_id: 22 },
      { id: 2, name: '子项目', module_id: 21, directory_id: 0, menu_id: 23 },
    ])
    vi.mocked(fetchEntities).mockResolvedValue({ total: 2, list: [{ ...entity, module_id: 21, menu_id: 22 }, { ...entity, id: 2, name: '子项目', module_id: 21, menu_id: 23 }] })
    vi.mocked(reorderMenus).mockResolvedValue({ parent_id: module.id })
    renderPage('/admin/entities?module_id=21')
    const handle = await within(screen.getByRole('table')).findByLabelText('拖拽排序 子项目')
    const target = screen.getByRole('button', { name: '客户' }).closest('tr')!
    const dataTransfer = { setData: vi.fn(), effectAllowed: '', dropEffect: '' }
    fireEvent.dragStart(handle, { dataTransfer })
    fireEvent.dragOver(target, { dataTransfer, clientY: 0 })
    fireEvent.drop(target, { dataTransfer, clientY: 0 })
    await waitFor(() => expect(reorderMenus).toHaveBeenCalledWith(module.id, [second.id, first.id]))
  })

  it('实体节点按模块、目录和未归属实体分组，独立于右侧分页并支持精确筛选', async () => {
    const module: MenuDTO = { id: 21, title: '工程管理', parent_id: 0, path: '', icon: 'folder_open', sort: 1, status: 1, target_type: 'group', is_entity_group: true, target_id: 0, target_key: '' }
    const directory: MenuDTO = { ...module, id: 22, parent_id: 21, title: '项目目录', is_entity_group: false }
    const entry: MenuDTO = { ...directory, id: 23, parent_id: 22, target_type: 'entity', target_id: 2, title: '项目' }
    vi.mocked(fetchAdminMenuTree).mockResolvedValue([{ ...module, children: [{ ...directory, children: [entry] }] }])
    vi.mocked(fetchEntityNavigation).mockResolvedValue([
      { id: 1, name: '未归属客户', module_id: 0, directory_id: 0, menu_id: 0 },
      { id: 2, name: '项目', module_id: 21, directory_id: 22, menu_id: 23 },
      { id: 3, name: '模块直属实体', module_id: 21, directory_id: 0, menu_id: 0 },
    ])
    renderPage('/admin/entities?page=2&keyword=客户')
    const tree = within(screen.getByRole('tree'))
    const item = await tree.findByText('项目')
    expect(tree.getByText('模块直属实体')).toBeTruthy()
    expect(tree.getByText('未归属客户')).toBeTruthy()
    const directorySwitch = tree.getByText('项目目录').closest('[role="treeitem"]')!.querySelector('.ant-tree-switcher')!
    fireEvent.click(directorySwitch)
    await waitFor(() => expect(tree.queryByText('项目')).toBeNull())
    expect(tree.getByText('模块直属实体')).toBeTruthy()
    expect(tree.getByText('未归属客户')).toBeTruthy()
    fireEvent.click(directorySwitch)
    fireEvent.click(await tree.findByText(item.textContent!))
    await waitFor(() => expect(fetchEntities).toHaveBeenLastCalledWith({ page: 1, limit: 20, keyword: '', status: undefined, module_id: 21, directory_id: 22, entity_id: 2 }))
    const unassignedSwitch = tree.getByText('未归属实体').closest('[role="treeitem"]')!.querySelector('.ant-tree-switcher')!
    fireEvent.click(unassignedSwitch)
    await waitFor(() => expect(tree.queryByText('未归属客户')).toBeNull())
    expect(tree.getByText('项目')).toBeTruthy()
    fireEvent.click(unassignedSwitch)
    fireEvent.click(await tree.findByText('未归属客户'))
    await waitFor(() => expect(fetchEntities).toHaveBeenLastCalledWith({ page: 1, limit: 20, keyword: '', status: undefined, module_id: 0, entity_id: 1 }))
    fireEvent.click(tree.getByText('未归属实体'))
    await waitFor(() => expect(fetchEntities).toHaveBeenLastCalledWith({ page: 1, limit: 20, keyword: '', status: undefined, module_id: 0 }))
    expect(fetchEntityNavigation).toHaveBeenCalledTimes(1)
  })

  it('将已选实体拖到其他模块的空目录下，保存归属并跟随新位置筛选', async () => {
    const module: MenuDTO = { id: 21, title: '工程管理', parent_id: 0, path: '', icon: 'folder_open', sort: 1, status: 1, target_type: 'group', is_entity_group: true, target_id: 0, target_key: '' }
    const destination: MenuDTO = { ...module, id: 30, title: '客户管理' }
    const directory: MenuDTO = { ...destination, id: 31, parent_id: destination.id, title: '重点客户', is_entity_group: false }
    const entry: MenuDTO = { ...module, id: 22, parent_id: module.id, target_type: 'entity', target_id: entity.id, title: entity.name, is_entity_group: false }
    const item = { id: entity.id, name: entity.name, module_id: module.id, directory_id: 0, menu_id: entry.id }
    vi.mocked(fetchAdminMenuTree).mockResolvedValue([{ ...module, children: [entry] }, { ...destination, children: [directory] }])
    vi.mocked(fetchEntityNavigation).mockResolvedValue([item])
    vi.mocked(updateEntityNavigation).mockImplementation(async () => {
      vi.mocked(fetchAdminMenuTree).mockResolvedValue([module, { ...destination, children: [{ ...directory, children: [{ ...entry, parent_id: directory.id }] }] }])
      vi.mocked(fetchEntityNavigation).mockResolvedValue([{ ...item, module_id: destination.id, directory_id: directory.id }])
      vi.mocked(fetchEntities).mockResolvedValue({ total: 1, list: [{ ...entity, module_id: destination.id, directory_id: directory.id, menu_id: entry.id }] })
      return { id: entity.id }
    })
    renderPage(`/admin/entities?module_id=${module.id}&entity_id=${entity.id}`)
    const tree = within(screen.getByRole('tree'))
    const source = await tree.findByLabelText('拖拽实体 客户')
    expect(source.getAttribute('draggable')).toBe('true')
    const dataTransfer = { setData: vi.fn(), effectAllowed: '', dropEffect: '' }
    fireEvent.dragStart(source, { dataTransfer })
    const target = tree.getByText(directory.title)
    fireEvent.dragOver(target, { dataTransfer })
    expect(dataTransfer.dropEffect).toBe('move')
    fireEvent.drop(target, { dataTransfer })
    await waitFor(() => expect(updateEntityNavigation).toHaveBeenCalledWith(entity.id, { module_id: destination.id, directory_id: directory.id }))
    await waitFor(() => expect(fetchEntities).toHaveBeenLastCalledWith(expect.objectContaining({ module_id: destination.id, directory_id: directory.id, entity_id: entity.id })))
    await waitFor(() => expect(fetchEntityNavigation).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(tree.getByText(directory.title).closest('[role="treeitem"]')!.getAttribute('aria-expanded')).toBe('true'))
    const switcher = tree.getByText(directory.title).closest('[role="treeitem"]')!.querySelector('.ant-tree-switcher')!
    fireEvent.click(switcher)
    await waitFor(() => expect(tree.queryByLabelText('拖拽实体 客户')).toBeNull())
  })

  it('没有菜单记录的未归属实体可以拖到模块，也可以拖回未归属实体', async () => {
    const module: MenuDTO = { id: 21, title: '工程管理', parent_id: 0, path: '', icon: 'folder_open', sort: 1, status: 1, target_type: 'group', is_entity_group: true, target_id: 0, target_key: '' }
    vi.mocked(fetchAdminMenuTree).mockResolvedValue([module])
    vi.mocked(updateEntityNavigation).mockImplementation(async (id, input) => {
      vi.mocked(fetchEntityNavigation).mockResolvedValue([{ id, name: entity.name, module_id: input.module_id || 0, directory_id: 0, menu_id: 0 }])
      return { id }
    })
    renderPage()
    const tree = within(screen.getByRole('tree'))
    const dataTransfer = { setData: vi.fn(), effectAllowed: '', dropEffect: '' }
    fireEvent.dragStart(await tree.findByLabelText('拖拽实体 客户'), { dataTransfer })
    fireEvent.dragOver(tree.getByText(module.title), { dataTransfer })
    fireEvent.drop(tree.getByText(module.title), { dataTransfer })
    await waitFor(() => expect(updateEntityNavigation).toHaveBeenLastCalledWith(entity.id, { module_id: module.id, directory_id: 0 }))
    await waitFor(() => expect(tree.getByLabelText('拖拽实体 客户').getAttribute('draggable')).toBe('true'))
    fireEvent.dragStart(tree.getByLabelText('拖拽实体 客户'), { dataTransfer })
    fireEvent.dragOver(tree.getByText('未归属实体'), { dataTransfer })
    fireEvent.drop(tree.getByText('未归属实体'), { dataTransfer })
    await waitFor(() => expect(updateEntityNavigation).toHaveBeenLastCalledWith(entity.id, { module_id: 0, directory_id: 0 }))
    await waitFor(() => expect(tree.getByText('未归属实体').closest('[role="treeitem"]')!.getAttribute('aria-expanded')).toBe('true'))
  })

})
