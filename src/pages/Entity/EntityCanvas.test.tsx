import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App } from 'antd'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchAdminEntityDetail, fetchEntities, type EntityFieldDTO } from '../../api/entity'
import { openEntityDraft, saveEntityDraft, type EntityDraft } from '../../api/entityDraft'
import { fetchRoles } from '../../api/system'
import EntityCanvas from './EntityCanvas'
import { ENTITY_COMPONENTS } from '../../components/fields/entityComponents'
import { updateCanvasLayout } from '../../utils/entityCanvasLayout'
import type { FormLayout } from '../../utils/process/formLayout'
import * as designTranslation from '../../utils/designTranslation'

vi.mock('../../api/entity', async (load) => ({
  ...await load<typeof import('../../api/entity')>(),
  fetchAdminEntityDetail: vi.fn(), fetchEntities: vi.fn(),
}))
vi.mock('../../api/entityDraft', async (load) => ({
  ...await load<typeof import('../../api/entityDraft')>(),
  openEntityDraft: vi.fn(), saveEntityDraft: vi.fn(),
}))
vi.mock('../../api/system', async (load) => ({
  ...await load<typeof import('../../api/system')>(),
  fetchRoles: vi.fn(),
}))

const draft: EntityDraft = {
  entity_id: 42, base_version_id: 0, revision: 1, source: 'initial',
  update_uid: 1, update_time: '2026-12-31T00:00:00+08:00',
  design_json: {
    entity: { id: 42, name: '客户表', api_name: 'customers', title_field: 'title', acl_mode: 'all', status: 0,
      version: 0, is_system: false, remark: '', create_uid: 1, update_uid: 1, create_time: '', update_time: '' },
    fields: [], layouts: [], relations: [], acls: [], field_acls: [], unique_rules: [], enabled_count: 0,
  },
}
describe('三栏实体设计器', () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.clearAllMocks() })
  it('首次打开草稿，点击组件生成字段及布局，整体保存', async () => {
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(draft.design_json)
    vi.mocked(openEntityDraft).mockResolvedValue(draft)
    vi.mocked(fetchRoles).mockResolvedValue({ list: [] })
    vi.mocked(fetchEntities).mockResolvedValue({ list: [], total: 0 })
    vi.mocked(saveEntityDraft).mockImplementation(async current => ({ ...current, revision: current.revision + 1 }))
    render(<App><MemoryRouter initialEntries={['/admin/entities/42']}><Routes>
      <Route path="/admin/entities/:id" element={<EntityCanvas />} />
    </Routes></MemoryRouter></App>)
    await screen.findByRole('button', { name: '单行文本' })
    // All categories remain visible, including those previously collapsed by default.
    for (const component of ENTITY_COMPONENTS) {
      expect(screen.getByRole('button', { name: component.label })).toBeTruthy()
    }
    fireEvent.click(screen.getByRole('heading', { name: '组织与业务' }))
    expect(screen.getByRole('button', { name: '手写签名' })).toBeTruthy()
    fireEvent.change(screen.getByPlaceholderText('搜索组件'), { target: { value: '关联记录' } })
    expect(screen.queryByRole('button', { name: '单行文本' })).toBeNull()
    expect(screen.getByRole('button', { name: '关联记录' })).toBeTruthy()
    fireEvent.change(screen.getByPlaceholderText('搜索组件'), { target: { value: '' } })
    expect(screen.getByRole('button', { name: '标签页' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '单行文本' }))
    expect(screen.getByDisplayValue('单行文本')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() => expect(saveEntityDraft).toHaveBeenCalled())
    const stored = vi.mocked(saveEntityDraft).mock.calls[0][0]
    expect(stored.revision).toBe(1)
    expect(stored.design_json.fields).toHaveLength(1)
    expect(stored.design_json.entity.title_field).toBe(stored.design_json.fields[0].field)
    expect(stored.design_json.layouts[0].schema_json.form_layout.nodes[0].field).toBe(stored.design_json.fields[0].field)
  })
  it('列表设计按字段配置点击打开详情并完整保存草稿', async () => {
    const field = (id: number, code: string, label: string): EntityFieldDTO => ({
      id, entity_id: 42, field: code, type: 'input', label, default_source: '',
      sort: id, status: 1, is_system: false,
    })
    const config = {
      ...draft,
      design_json: { ...draft.design_json, fields: [field(1, 'project_name', '项目名称'), field(2, 'project_no', '项目编号')] },
    }
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(config.design_json)
    vi.mocked(openEntityDraft).mockResolvedValue(config)
    vi.mocked(fetchRoles).mockResolvedValue({ list: [] })
    vi.mocked(fetchEntities).mockResolvedValue({ list: [], total: 0 })
    vi.mocked(saveEntityDraft).mockImplementation(async current => ({ ...current, revision: current.revision + 1 }))
    render(<App><MemoryRouter initialEntries={['/admin/entities/42']}><Routes>
      <Route path="/admin/entities/:id" element={<EntityCanvas />} />
    </Routes></MemoryRouter></App>)
    fireEvent.click(await screen.findByText('列表设计'))
    const project = await screen.findByRole('checkbox', { name: '项目名称点击打开详情' })
    const code = screen.getByRole('checkbox', { name: '项目编号点击打开详情' })
    expect(project).toHaveProperty('checked', false)
    expect(code).toHaveProperty('checked', false)
    fireEvent.click(project)
    expect(project).toHaveProperty('checked', true)
    expect(code).toHaveProperty('checked', false)
    fireEvent.click(code)
    fireEvent.click(project)
    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() => expect(saveEntityDraft).toHaveBeenCalled())
    const stored = vi.mocked(saveEntityDraft).mock.calls[0][0].design_json.layouts.find(layout => layout.layout_type === 'list')
    expect(stored?.schema_json.fields).toEqual([
      expect.objectContaining({ field: 'id', visible: true }),
      expect.objectContaining({ field: 'title', visible: true }),
      expect.objectContaining({ field: 'project_name', visible: true, openDetail: false }),
      expect.objectContaining({ field: 'project_no', visible: true, openDetail: true }),
      expect.objectContaining({ field: 'create_uid', visible: true }),
      expect.objectContaining({ field: 'update_time', visible: true }),
    ])
  })
  it('在字段库添加系统只读字段只保存布局，不新增业务字段或开放内部列', async () => {
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(draft.design_json)
    vi.mocked(openEntityDraft).mockResolvedValue(draft)
    vi.mocked(fetchRoles).mockResolvedValue({ list: [] })
    vi.mocked(fetchEntities).mockResolvedValue({ list: [], total: 0 })
    vi.mocked(saveEntityDraft).mockImplementation(async current => ({ ...current, revision: current.revision + 1 }))
    render(<App><MemoryRouter initialEntries={['/admin/entities/42']}><Routes>
      <Route path="/admin/entities/:id" element={<EntityCanvas />} />
    </Routes></MemoryRouter></App>)
    await screen.findByRole('button', { name: '单行文本' })
    fireEvent.click(screen.getByText('字段', { exact: true }))
    fireEvent.click(screen.getByText('系统字段', { exact: true }))
    fireEvent.click(await screen.findByRole('button', { name: /创建时间.*只读/ }))
    expect(await screen.findByText('系统字段 · 只读')).toBeTruthy()
    expect(screen.queryByDisplayValue('is_deleted')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() => expect(saveEntityDraft).toHaveBeenCalled())
    const stored = vi.mocked(saveEntityDraft).mock.calls[0][0].design_json
    expect(stored.fields).toHaveLength(0)
    expect(stored.layouts.find(layout => layout.layout_type === 'new')?.schema_json.fields).toEqual([expect.objectContaining({ field: 'create_time', visible: true })])
    expect(stored.layouts.find(layout => layout.layout_type === 'detail')?.schema_json.fields).toEqual([expect.objectContaining({ field: 'create_time', visible: true })])
  })
  it('远程翻译字段名称时同步保留布局与标题引用', async () => {
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(draft.design_json)
    vi.mocked(openEntityDraft).mockResolvedValue(draft)
    vi.mocked(fetchRoles).mockResolvedValue({ list: [] })
    vi.mocked(fetchEntities).mockResolvedValue({ list: [], total: 0 })
    vi.mocked(saveEntityDraft).mockImplementation(async current => ({ ...current, revision: current.revision + 1 }))
    const translate = vi.spyOn(designTranslation, 'translateDesignText').mockResolvedValue({ code: 'tooling_return_location' })
    render(<App><MemoryRouter initialEntries={['/admin/entities/42']}><Routes>
      <Route path="/admin/entities/:id" element={<EntityCanvas />} />
    </Routes></MemoryRouter></App>)
    fireEvent.click(await screen.findByRole('button', { name: '单行文本' }))
    const source = screen.getByDisplayValue('单行文本')
    fireEvent.change(source, { target: { value: '工装归还地点' } })
    expect(translate).not.toHaveBeenCalled()
    fireEvent.blur(source)
    await screen.findByDisplayValue('tooling_return_location')
    expect(translate).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() => expect(saveEntityDraft).toHaveBeenCalled())
    const stored = vi.mocked(saveEntityDraft).mock.calls[0][0].design_json
    expect(stored.fields[0]).toMatchObject({ field: 'tooling_return_location', label: '工装归还地点' })
    expect(stored.fields[0]).not.toHaveProperty('labels_json')
    expect(stored.entity.title_field).toBe('tooling_return_location')
    expect(stored.layouts[0].schema_json.form_layout.nodes[0].field).toBe('tooling_return_location')
  })

  it('新增选项失焦后保存中文展示名与英文存储值', async () => {
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(draft.design_json)
    vi.mocked(openEntityDraft).mockResolvedValue(draft)
    vi.mocked(fetchRoles).mockResolvedValue({ list: [] })
    vi.mocked(fetchEntities).mockResolvedValue({ list: [], total: 0 })
    vi.mocked(saveEntityDraft).mockImplementation(async current => ({ ...current, revision: current.revision + 1 }))
    render(<App><MemoryRouter initialEntries={['/admin/entities/42']}><Routes>
      <Route path="/admin/entities/:id" element={<EntityCanvas />} />
    </Routes></MemoryRouter></App>)
    fireEvent.click(await screen.findByRole('button', { name: '单选' }))
    const source = screen.getByDisplayValue('选项 1')
    fireEvent.change(source, { target: { value: '待审批' } })
    fireEvent.blur(source)
    await screen.findByText('pending_approval')
    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() => expect(saveEntityDraft).toHaveBeenCalled())
    const stored = vi.mocked(saveEntityDraft).mock.calls[0][0].design_json
    expect(stored.fields[0].options_json?.[0]).toEqual({ label: '待审批', value: 'pending_approval' })
  })

  it('拖入字段时显示实际并排或新行落点，重新拖动时保持已有字段', async () => {
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(draft.design_json)
    vi.mocked(openEntityDraft).mockResolvedValue(draft)
    vi.mocked(fetchRoles).mockResolvedValue({ list: [] })
    vi.mocked(fetchEntities).mockResolvedValue({ list: [], total: 0 })
    vi.mocked(saveEntityDraft).mockImplementation(async current => ({ ...current, revision: current.revision + 1 }))
    const { container } = render(<App><MemoryRouter initialEntries={['/admin/entities/42']}><Routes>
      <Route path="/admin/entities/:id" element={<EntityCanvas />} />
    </Routes></MemoryRouter></App>)
    fireEvent.click(await screen.findByRole('button', { name: '单行文本' }))
    const grid = container.querySelector<HTMLElement>('.ec-grid')!
    const fields = () => [...grid.querySelectorAll<HTMLElement>(':scope > .ec-field')]
    const tail = () => grid.querySelector<HTMLElement>(':scope > .ec-drop-tail')!
    const box = (element: HTMLElement, x: number, y: number, width: number, height: number) =>
      vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(new DOMRect(x, y, width, height))
    box(grid, 0, 0, 600, 400)
    box(fields()[0], 0, 0, 600, 80)
    box(tail(), 0, 92, 600, 46)
    const transfer = { setData: vi.fn(), effectAllowed: '', dropEffect: '' }
    const drag = (type: string, target: Element, x: number, y: number) =>
      fireEvent(target, Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
        dataTransfer: transfer, clientX: x, clientY: y,
      }))
    drag('dragstart', screen.getByRole('button', { name: '数字' }), 0, 0)
    drag('dragover', fields()[0], 580, 40)
    expect(screen.getByText('右侧并排插入')).toBeTruthy()
    drag('drop', fields()[0], 580, 40)
    expect(fields().map(field => field.style.gridColumn)).toEqual(['span 12', 'span 12'])

    box(fields()[0], 0, 0, 297, 80)
    box(fields()[1], 303, 0, 297, 80)
    drag('dragstart', screen.getByRole('button', { name: '日期' }), 0, 0)
    drag('dragover', fields()[1], 450, 5)
    expect(screen.getByText('在上方插入新行')).toBeTruthy()
    drag('drop', fields()[1], 450, 5)
    expect(fields().map(field => field.style.gridColumn)).toEqual(['span 24', 'span 12', 'span 12'])
    expect(fields()[0].textContent).toContain('日期')

    box(fields()[0], 0, 0, 600, 80)
    box(fields()[1], 0, 92, 297, 80)
    box(fields()[2], 303, 92, 297, 80)
    box(tail(), 0, 184, 600, 46)
    drag('dragstart', fields()[1], 0, 0)
    drag('dragover', tail(), 300, 200)
    expect(tail().classList.contains('is-drop-target')).toBe(true)
    drag('drop', tail(), 300, 200)
    expect(fields().map(field => field.style.gridColumn)).toEqual(['span 24', 'span 24', 'span 24'])
    expect(fields()[2].textContent).toContain('单行文本')
    expect(grid.querySelector('.ec-drop-indicator')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() => expect(saveEntityDraft).toHaveBeenCalled())
    const stored = vi.mocked(saveEntityDraft).mock.calls[0][0].design_json
    expect(stored.fields).toHaveLength(3)
    expect(stored.layouts[0].schema_json.form_layout.nodes.map((node: { span: number }) => node.span)).toEqual([24, 24, 24])
  })

  it('分组和标签页整块拖动，并将已有字段跨分组和标签移动', async () => {
    const fields: EntityFieldDTO[] = ['name', 'phone', 'email'].map((field, index) => ({
      id: index + 1, entity_id: 42, field, label: ['姓名', '电话字段', '邮箱字段'][index],
      type: 'input', status: 1, is_system: false, sort: index + 1,
      default_source: '', validate_json: { required: index === 0 }, props_json: { placeholder: field },
    }))
    const layout: FormLayout = {
      version: 1, nodes: [
        { id: 'group_a', type: 'group', title: '基本信息', children: [
          { id: 'node_name', type: 'field', field: 'name', span: 12 },
          { id: 'node_phone', type: 'field', field: 'phone', span: 12 },
        ] },
        { id: 'group_b', type: 'group', title: '联系方式', children: [
          { id: 'node_email', type: 'field', field: 'email', span: 24 },
        ] },
        { id: 'tabs', type: 'tabs', sections: [
          { id: 'tab_a', title: '第一页', children: [] },
          { id: 'tab_b', title: '第二页', children: [] },
        ] },
      ],
    }
    const initial = { ...draft, design_json: updateCanvasLayout({ ...draft.design_json, fields }, layout) }
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(initial.design_json)
    vi.mocked(openEntityDraft).mockResolvedValue(initial)
    vi.mocked(fetchRoles).mockResolvedValue({ list: [] })
    vi.mocked(fetchEntities).mockResolvedValue({ list: [], total: 0 })
    vi.mocked(saveEntityDraft).mockImplementation(async current => ({ ...current, revision: current.revision + 1 }))
    const { container } = render(<App><MemoryRouter initialEntries={['/admin/entities/42']}><Routes>
      <Route path="/admin/entities/:id" element={<EntityCanvas />} />
    </Routes></MemoryRouter></App>)
    await screen.findByRole('heading', { name: '基本信息' })
    const node = (id: string) => container.querySelector<HTMLElement>('[data-layout-node="' + id + '"]')!
    const head = (id: string) => node(id).querySelector<HTMLElement>(':scope > .ec-container-head')!
    const root = container.querySelector<HTMLElement>('.ec-paper > .ec-grid')!
    const rootNodes = () => [...root.querySelectorAll<HTMLElement>(':scope > [data-layout-node]')].map(element => element.dataset.layoutNode)
    const transfer = { setData: vi.fn(), effectAllowed: '', dropEffect: '' }
    const drag = (type: string, target: Element, x = 0, y = 0) =>
      fireEvent(target, Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
        dataTransfer: transfer, clientX: x, clientY: y,
      }))

    drag('dragstart', node('node_name'))
    drag('dragover', head('group_b'))
    expect(head('group_b').classList.contains('is-drop-target')).toBe(true)
    drag('drop', head('group_b'))
    expect(node('group_b').contains(node('node_name'))).toBe(true)
    expect(node('node_phone').style.gridColumn).toBe('span 24')

    expect(head('group_b').draggable).toBe(true)
    drag('dragstart', head('group_b'))
    const secondTab = screen.getByText('第二页', { selector: '.ec-tab-drop-label' })
    drag('dragenter', secondTab)
    expect(secondTab.closest('[role="tab"]')?.getAttribute('aria-selected')).toBe('true')
    expect(secondTab.classList.contains('is-drop-target')).toBe(true)
    drag('drop', secondTab)
    expect(rootNodes()).toEqual(['group_a', 'tabs'])
    expect(node('tabs').contains(node('group_b'))).toBe(true)
    expect(node('group_b').contains(node('node_name'))).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: /^撤\s*销$/ }))
    expect(rootNodes()).toEqual(['group_a', 'group_b', 'tabs'])
    expect(node('group_b').contains(node('node_name'))).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: /^重\s*做$/ }))
    expect(rootNodes()).toEqual(['group_a', 'tabs'])
    expect(node('tabs').contains(node('group_b'))).toBe(true)

    drag('dragstart', node('node_email'))
    const firstTab = screen.getByText('第一页', { selector: '.ec-tab-drop-label' })
    drag('dragenter', firstTab)
    drag('drop', firstTab)
    expect(node('node_email').closest('.ec-container')?.getAttribute('data-layout-node')).toBe('tabs')

    const box = (element: HTMLElement, x: number, y: number, width: number, height: number) =>
      vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(new DOMRect(x, y, width, height))
    const tail = root.querySelector<HTMLElement>(':scope > .ec-drop-tail')!
    box(root, 0, 0, 600, 550)
    box(node('group_a'), 0, 0, 600, 180)
    box(node('tabs'), 0, 192, 600, 300)
    box(tail, 0, 504, 600, 46)
    drag('dragstart', head('tabs'))
    // 内层分组无法接收标签容器，事件交给外层行落点。
    const groupGrid = node('group_a').querySelector<HTMLElement>('.ec-grid')!
    drag('dragover', groupGrid, 300, 50)
    expect(screen.getByText('在上方插入新行')).toBeTruthy()
    drag('drop', groupGrid, 300, 50)
    expect(rootNodes()).toEqual(['tabs', 'group_a'])

    fireEvent.click(screen.getByText('第二页', { selector: '.ec-tab-drop-label' }))
    drag('dragstart', head('group_b'))
    drag('dragover', tail, 300, 530)
    drag('drop', tail, 300, 530)
    expect(rootNodes()).toEqual(['tabs', 'group_a', 'group_b'])
    expect(node('group_b').contains(node('node_name'))).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() => expect(saveEntityDraft).toHaveBeenCalled())
    const stored = vi.mocked(saveEntityDraft).mock.calls[0][0].design_json
    expect(stored.fields).toEqual(fields)
    expect(stored.layouts[0].schema_json.form_layout.nodes).toEqual([
      { id: 'tabs', type: 'tabs', sections: [
        { id: 'tab_a', title: '第一页', children: [{ id: 'node_email', type: 'field', field: 'email', span: 24 }] },
        { id: 'tab_b', title: '第二页', children: [] },
      ] },
      { id: 'group_a', type: 'group', title: '基本信息', children: [{ id: 'node_phone', type: 'field', field: 'phone', span: 24 }] },
      { id: 'group_b', type: 'group', title: '联系方式', children: [{ id: 'node_name', type: 'field', field: 'name', span: 24 }] },
    ])
  })

})
