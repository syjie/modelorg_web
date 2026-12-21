import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { EntityDetailDTO } from '../../api/entity'
import {
  fetchAdminEntityDetail,
  fetchAdminEntityLayout,
  fetchEntities,
  saveEntityLayout,
  updateField,
} from '../../api/entity'
import EntityDesign from './Design'

vi.mock('../../api/entity', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/entity')>()
  return {
    ...actual,
    fetchAdminEntityDetail: vi.fn(),
    fetchAdminEntityLayout: vi.fn(),
    saveEntityLayout: vi.fn(),
    fetchEntities: vi.fn(),
    addField: vi.fn(),
    updateField: vi.fn(),
  }
})

const makeDetail = (): EntityDetailDTO => ({
  entity: {
    id: 1,
    name: '测试实体',
    api_name: 'test_entity',
    title_field: 'title',
    acl_mode: 'all',
    status: 1,
    version: 1,
    is_system: false,
    remark: '',
    create_uid: 1,
    update_uid: 1,
    create_time: '2026-12-16T00:00:00+08:00',
    update_time: '2026-12-16T00:00:00+08:00',
  },
  fields: [
    {
      id: 1,
      entity_id: 1,
      field: 'name',
      type: 'input',
      label: '名称',
      default_source: '',
      sort: 1,
      status: 1,
      is_system: false,
    },
    {
      id: 2,
      entity_id: 1,
      field: 'remark_text',
      type: 'textarea',
      label: '备注说明',
      default_source: '',
      sort: 2,
      status: 1,
      is_system: false,
    },
  ],
  relations: [],
  layouts: [],
  acls: [],
  enabled_count: 2,
})

const renderPage = () =>
  render(
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <MemoryRouter initialEntries={['/admin/entities/1']}>
          <Routes>
            <Route path="/admin/entities/:id" element={<EntityDesign />} />
          </Routes>
        </MemoryRouter>
      </AntdApp>
    </ConfigProvider>,
  )

const chooseSelectOption = async (combobox: HTMLElement, optionText: string) => {
  fireEvent.mouseDown(combobox)
  const options = await screen.findAllByText(optionText, {
    selector: '.ant-select-item-option-content',
  })
  const visibleOptions = options.filter((option) => {
    const dropdown = option.closest('.ant-select-dropdown')
    return dropdown && !dropdown.classList.contains('ant-select-dropdown-hidden')
  })
  const target = visibleOptions[visibleOptions.length - 1] || options[options.length - 1]
  fireEvent.click(target)
}

const selectCombobox = (label: string): HTMLElement => {
  const input = screen.getByRole('combobox', { name: label })
  return input.closest('.ant-select')?.querySelector('.ant-select-selector') || input
}

// 回归点：/admin/entities/999999 不再永久「正在加载」，直接访问不存在实体应展示错误态与返回列表入口。
describe('实体设计器 /admin/entities/:id', () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
    localStorage.clear()
  })

  it('实体不存在（接口报错）时展示错误态而非永久加载', async () => {
    vi.mocked(fetchAdminEntityDetail).mockRejectedValue(new Error('实体不存在'))
    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <MemoryRouter initialEntries={['/admin/entities/999999']}>
            <Routes>
              <Route path="/admin/entities/:id" element={<EntityDesign />} />
              <Route path="/admin/entities" element={<div>实体列表页</div>} />
            </Routes>
          </MemoryRouter>
        </AntdApp>
      </ConfigProvider>,
    )
    expect(await screen.findByText('实体不存在或已被删除')).toBeTruthy()
    expect(screen.getByRole('button', { name: '返回实体列表' })).toBeTruthy()
  })

  it('路径参数非数字时同样进入错误态', async () => {
    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <MemoryRouter initialEntries={['/admin/entities/abc']}>
            <Routes>
              <Route path="/admin/entities/:id" element={<EntityDesign />} />
              <Route path="/admin/entities" element={<div>实体列表页</div>} />
            </Routes>
          </MemoryRouter>
        </AntdApp>
      </ConfigProvider>,
    )
    expect(await screen.findByText('实体不存在或已被删除')).toBeTruthy()
    expect(screen.getByRole('button', { name: '返回实体列表' })).toBeTruthy()
  })

  it('布局配置页读取并保存字段顺序/显隐/宽度', async () => {
    const detail = makeDetail()
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(detail)
    vi.mocked(fetchAdminEntityLayout).mockResolvedValue({
      id: 1,
      entity_id: 1,
      layout_type: 'new',
      name: '默认新建布局',
      schema_json: {
        fields: [
          { field: 'title', visible: true, width: 'full' },
          { field: 'name', visible: true, width: 'half' },
        ],
      },
    })
    vi.mocked(saveEntityLayout).mockResolvedValue({
      id: 1,
      entity_id: 1,
      layout_type: 'new',
      name: '默认新建布局',
      schema_json: { fields: [] },
    })

    renderPage()

    expect(await screen.findByText('测试实体')).toBeTruthy()
    expect(screen.queryByRole('button', { name: '数据' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '布局配置' }))
    expect(await screen.findByText('可用字段')).toBeTruthy()
    expect(fetchAdminEntityLayout).toHaveBeenCalledWith(1, 'new')

    fireEvent.click(screen.getByRole('button', { name: '备注说明' }))
    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() => expect(saveEntityLayout).toHaveBeenCalled())
    const payload = vi.mocked(saveEntityLayout).mock.calls[0][2]
    expect(payload.schema_json.fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'name', width: 'half' }),
        expect.objectContaining({ field: 'remark_text', visible: true }),
      ]),
    )
  })

  it('编辑字段可配置固定默认值、文本格式并提交', async () => {
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(makeDetail())
    vi.mocked(fetchEntities).mockResolvedValue({ total: 0, list: [] })
    vi.mocked(updateField).mockResolvedValue({} as never)

    renderPage()
    expect(await screen.findByText('测试实体')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '字段' }))

    const editButtons = await screen.findAllByRole('button', { name: /编\s*辑/ })
    fireEvent.click(editButtons[0])
    expect(await screen.findByText('编辑字段')).toBeTruthy()

    await chooseSelectOption(selectCombobox('默认值来源'), '固定值')
    const fixedValueInput = await screen.findByLabelText('固定默认值')
    fireEvent.change(fixedValueInput, { target: { value: '默认名称' } })
    await chooseSelectOption(selectCombobox('文本格式'), '邮箱')

    const dialog = screen.getByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: /^确\s*定$/ }))

    await waitFor(() => expect(updateField).toHaveBeenCalledTimes(1))
    const [fieldId, payload] = vi.mocked(updateField).mock.calls[0]
    expect(fieldId).toBe(1)
    expect(payload).toMatchObject({
      default_source: 'fixed',
      validate_json: expect.objectContaining({ format: 'email' }),
      props_json: expect.objectContaining({ default_value: '默认名称' }),
    })
  })

  it('字段默认值来源支持填单人部门并兼容旧格式配置', async () => {
    const detail = makeDetail()
    detail.fields[0] = {
      ...detail.fields[0],
      default_source: '填单人部门',
      validate_json: { format: 'mobile' },
    }
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(detail)
    vi.mocked(fetchEntities).mockResolvedValue({ total: 0, list: [] })
    vi.mocked(updateField).mockResolvedValue({} as never)

    renderPage()
    expect(await screen.findByText('测试实体')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '字段' }))

    const editButtons = await screen.findAllByRole('button', { name: /编\s*辑/ })
    fireEvent.click(editButtons[0])
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('填单人部门')).toBeTruthy()
    expect(within(dialog).getByText('手机号')).toBeTruthy()

    fireEvent.click(within(dialog).getByRole('button', { name: /^确\s*定$/ }))
    await waitFor(() => expect(updateField).toHaveBeenCalledTimes(1))
    const [, payload] = vi.mocked(updateField).mock.calls[0]
    expect(payload).toMatchObject({
      default_source: 'filler_dept',
      validate_json: expect.objectContaining({ format: 'phone' }),
    })
  })
})
