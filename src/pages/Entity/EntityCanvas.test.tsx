import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App } from 'antd'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchAdminEntityDetail, fetchEntities } from '../../api/entity'
import { openEntityDraft, saveEntityDraft, type EntityDraft } from '../../api/entityDraft'
import { fetchRoles } from '../../api/system'
import EntityCanvas from './EntityCanvas'
import { ENTITY_COMPONENTS } from '../../components/fields/entityComponents'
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
  it('远程翻译字段名称时同步保留布局与标题引用', async () => {
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(draft.design_json)
    vi.mocked(openEntityDraft).mockResolvedValue(draft)
    vi.mocked(fetchRoles).mockResolvedValue({ list: [] })
    vi.mocked(fetchEntities).mockResolvedValue({ list: [], total: 0 })
    vi.mocked(saveEntityDraft).mockImplementation(async current => ({ ...current, revision: current.revision + 1 }))
    vi.spyOn(designTranslation, 'translateDesignText').mockResolvedValue({ code: 'tooling_return_location' })
    render(<App><MemoryRouter initialEntries={['/admin/entities/42']}><Routes>
      <Route path="/admin/entities/:id" element={<EntityCanvas />} />
    </Routes></MemoryRouter></App>)
    fireEvent.click(await screen.findByRole('button', { name: '单行文本' }))
    const source = screen.getByDisplayValue('单行文本')
    fireEvent.change(source, { target: { value: '工装归还地点' } })
    fireEvent.blur(source)
    await screen.findByDisplayValue('tooling_return_location')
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

})
