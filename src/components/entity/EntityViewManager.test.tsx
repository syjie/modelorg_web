import { useState } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type {
  EntityFieldDTO,
  EntityViewCatalogDTO,
  EntityViewDTO,
} from '../../api/entity'
import {
  cloneAdminEntityView,
  createAdminEntityView,
  createEntityView,
  deleteAdminEntityView,
  fetchAdminEntityViews,
  fetchEntityViews,
  setDefaultAdminEntityView,
  updateAdminEntityView,
} from '../../api/entity'
import { fetchRoles, type RoleDTO } from '../../api/system'
import EntityViewManager from './EntityViewManager'

vi.mock('../../api/entity', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/entity')>()
  return {
    ...actual,
    cloneAdminEntityView: vi.fn(),
    createAdminEntityView: vi.fn(),
    createEntityView: vi.fn(),
    deleteAdminEntityView: vi.fn(),
    fetchAdminEntityViews: vi.fn(),
    updateEntityView: vi.fn(),
    fetchEntityViews: vi.fn(),
    setDefaultAdminEntityView: vi.fn(),
    updateAdminEntityView: vi.fn(),
  }
})

vi.mock('../../api/system', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/system')>()
  return {
    ...actual,
    fetchRoles: vi.fn(),
  }
})

const FIELDS: EntityFieldDTO[] = [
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
    field: 'status',
    type: 'select',
    label: '状态',
    options_json: [
      { label: '打开', value: 'open' },
      { label: '关闭', value: 'done' },
    ],
    default_source: '',
    sort: 2,
    status: 1,
    is_system: false,
  },
]

const CATALOG: EntityViewCatalogDTO = {
  entity_id: 1,
  preferred_view_id: 0,
  views: [],
  default_view: {
    id: 0,
    entity_id: 1,
    name: '默认视图',
    scope: 'default',
    owner_uid: 0,
    view_type: 'list',
    config_json: {
      fields: ['title', 'name', 'status'],
      filter_logic: 'and',
      filter_groups: [],
      sorts: [],
      group_by: [],
    },
    role_ids: [],
    is_default: true,
    available: true,
    issues: [],
    field_access: { title: 'edit', name: 'edit', status: 'edit' },
    can_edit: false,
    can_delete: false,
    can_clone: false,
    create_uid: 1,
    update_uid: 1,
    create_time: '2026-12-16T10:00:00+08:00',
    update_time: '2026-12-16T10:00:00+08:00',
  },
}

describe('EntityViewManager', () => {
  beforeEach(() => {
    vi.mocked(fetchRoles).mockResolvedValue({ list: [] })
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('保存个人视图时携带字段、过滤组、排序和默认打开方式', async () => {
    vi.mocked(createEntityView).mockImplementation(async (_entityId, input) => ({
      ...CATALOG.default_view,
      id: 21,
      name: input.name,
      scope: 'personal',
      view_type: input.view_type,
      config_json: input.config_json,
      can_edit: true,
      can_delete: true,
      can_clone: true,
    } as EntityViewDTO))
    vi.mocked(fetchEntityViews).mockResolvedValue({
      ...CATALOG,
      preferred_view_id: 21,
      views: [
        {
          ...CATALOG.default_view,
          id: 21,
          name: '我的打开记录',
          scope: 'personal',
          can_edit: true,
          can_delete: true,
          can_clone: true,
        },
      ],
    })

    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <EntityViewManager
            entityId={1}
            fields={FIELDS}
            mode="runtime"
            catalog={CATALOG}
            onCatalogChange={vi.fn()}
          />
        </AntdApp>
      </ConfigProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: '新建视图' }))
    fireEvent.change(screen.getByLabelText('视图名称'), {
      target: { value: '我的打开记录' },
    })
    fireEvent.click(screen.getByRole('button', { name: '添加筛选组' }))
    fireEvent.change(screen.getByLabelText('筛选值1-1'), {
      target: { value: '待处理' },
    })

    fireEvent.click(screen.getByRole('button', { name: '保存视图' }))
    await waitFor(() => expect(createEntityView).toHaveBeenCalledTimes(1))
    expect(createEntityView).toHaveBeenCalledWith(
      1,
      expect.objectContaining({
        name: '我的打开记录',
        scope: 'personal',
        view_type: 'list',
        config_json: expect.objectContaining({
          fields: ['title', 'name', 'status'],
          filter_groups: [
            {
              logic: 'and',
              filters: [{ field: 'title', operator: 'eq', value: '待处理' }],
            },
          ],
        }),
      }),
    )
  })

  it('管理端选择共享视图后支持编辑、设为默认、复制和删除', async () => {
    let currentCatalog = adminCatalog()
    const shared = currentCatalog.views[0]
    vi.mocked(fetchAdminEntityViews).mockImplementation(async () => currentCatalog)
    vi.mocked(updateAdminEntityView).mockResolvedValue({
      ...shared,
      name: '销售视图改',
    })
    vi.mocked(setDefaultAdminEntityView).mockResolvedValue({
      ...shared,
      is_default: true,
    })
    const cloned: EntityViewDTO = {
      ...shared,
      id: 42,
      name: '销售视图 副本',
      is_default: false,
    }
    vi.mocked(cloneAdminEntityView).mockImplementation(async () => {
      currentCatalog = { ...currentCatalog, views: [...currentCatalog.views, cloned] }
      return cloned
    })
    vi.mocked(deleteAdminEntityView).mockImplementation(async () => {
      currentCatalog = {
        ...currentCatalog,
        views: currentCatalog.views.filter((view) => view.id !== 42),
      }
      return {} as never
    })

    renderAdmin(currentCatalog)
    await waitFor(() => expect(fetchRoles).toHaveBeenCalled())
    await chooseSelectOption(
      screen.getByRole('combobox', { name: '切换视图' }),
      '销售视图',
    )
    expect(screen.getByText('1 个授权角色')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /编\s*辑/ }))
    expect((screen.getByLabelText('视图名称') as HTMLInputElement).value).toBe('销售视图')
    fireEvent.change(screen.getByLabelText('视图名称'), {
      target: { value: '销售视图改' },
    })
    fireEvent.click(screen.getByRole('button', { name: '保存视图' }))
    await waitFor(() =>
      expect(updateAdminEntityView).toHaveBeenCalledWith(
        1,
        41,
        expect.objectContaining({
          name: '销售视图改',
          scope: 'shared',
          expected_update_time: shared.update_time,
        }),
      ),
    )

    fireEvent.click(screen.getByRole('button', { name: '设为默认' }))
    await waitFor(() =>
      expect(setDefaultAdminEntityView).toHaveBeenCalledWith(
        1,
        41,
        shared.update_time,
      ),
    )

    fireEvent.click(screen.getByRole('button', { name: /复\s*制/ }))
    await waitFor(() => expect(cloneAdminEntityView).toHaveBeenCalledWith(1, 41))
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: '切换视图' })).toBeTruthy(),
    )

    fireEvent.click(screen.getByRole('button', { name: /删\s*除/ }))
    fireEvent.click(await screen.findByRole('button', { name: /^确\s*定$/ }))
    await waitFor(() => expect(deleteAdminEntityView).toHaveBeenCalledWith(1, 42))
  })

  it('管理端明确标记失效共享视图并展示修复入口', async () => {
    const catalog = adminCatalog()
    catalog.views[0] = {
      ...catalog.views[0],
      name: '失效销售视图',
      available: false,
      issues: ['筛选字段 name 不存在或已停用'],
    }

    renderAdmin(catalog)
    await chooseSelectOption(
      screen.getByRole('combobox', { name: '切换视图' }),
      '失效销售视图（不可用）',
    )

    expect(screen.getAllByText('视图当前不可用').length).toBeGreaterThan(0)
    expect(screen.getByText('筛选字段 name 不存在或已停用')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '修复视图' }))
    expect((screen.getByLabelText('视图名称') as HTMLInputElement).value).toBe('失效销售视图')
  })

  it('管理端保存共享看板视图时携带角色授权、排序、分组和分列字段', async () => {
    const role: RoleDTO = {
      id: 2,
      name: '销售角色',
      code: 'sales',
      status: 1,
      create_time: '',
      update_time: '',
    }
    vi.mocked(fetchRoles).mockResolvedValue({ list: [role] })
    const emptyCatalog: EntityViewCatalogDTO = {
      ...CATALOG,
      preferred_view_id: 0,
      views: [],
    }
    let savedView: EntityViewDTO | null = null
    vi.mocked(createAdminEntityView).mockImplementation(async (_entityId, input) => {
      savedView = {
        ...CATALOG.default_view,
        id: 43,
        name: input.name,
        scope: 'shared',
        view_type: input.view_type,
        config_json: input.config_json,
        role_ids: input.role_ids || [],
        is_default: Boolean(input.is_default),
        can_edit: true,
        can_delete: true,
        can_clone: true,
      }
      return savedView
    })
    vi.mocked(fetchAdminEntityViews).mockImplementation(async () => ({
      ...CATALOG,
      preferred_view_id: 43,
      views: savedView ? [savedView] : [],
    }))

    renderAdmin(emptyCatalog)
    fireEvent.click(screen.getByRole('button', { name: '新建视图' }))
    fireEvent.change(screen.getByLabelText('视图名称'), {
      target: { value: '共享状态看板' },
    })
    await chooseSelectOption(
      screen.getByRole('combobox', { name: '视图类型' }),
      '看板',
    )
    fireEvent.click(screen.getByRole('button', { name: '添加排序' }))
    await chooseSelectOption(
      screen.getByRole('combobox', { name: '排序字段1' }),
      '状态（status）',
    )
    await chooseSelectOption(
      screen.getByRole('combobox', { name: '排序方向1' }),
      '降序',
    )
    await chooseSelectOption(
      screen.getByRole('combobox', { name: '分组字段' }),
      '状态（status）',
    )
    await chooseSelectOption(
      screen.getByRole('combobox', { name: '授权角色' }),
      '销售角色（sales）',
    )
    fireEvent.click(screen.getByRole('button', { name: '保存视图' }))
    await waitFor(() => expect(createAdminEntityView).toHaveBeenCalledTimes(1))
    expect(createAdminEntityView).toHaveBeenCalledWith(
      1,
      expect.objectContaining({
        name: '共享状态看板',
        scope: 'shared',
        view_type: 'kanban',
        role_ids: [2],
        config_json: expect.objectContaining({
          kanban: { field: 'status' },
          group_by: ['status'],
          sorts: [{ field: 'status', direction: 'desc' }],
        }),
      }),
    )
  })

  it('管理端保存共享日历视图时携带日期字段', async () => {
    const withDate: EntityFieldDTO[] = [
      ...FIELDS,
      {
        id: 3,
        entity_id: 1,
        field: 'due_date',
        type: 'date',
        label: '到期日',
        default_source: '',
        sort: 3,
        status: 1,
        is_system: false,
      },
    ]
    vi.mocked(createAdminEntityView).mockResolvedValue({
      ...CATALOG.default_view,
      id: 44,
      name: '共享到期日历',
      scope: 'shared',
      view_type: 'calendar',
      can_edit: true,
      can_delete: true,
      can_clone: true,
    })
    vi.mocked(fetchAdminEntityViews).mockResolvedValue({
      ...CATALOG,
      preferred_view_id: 44,
      views: [
        {
          ...CATALOG.default_view,
          id: 44,
          name: '共享到期日历',
          scope: 'shared',
          view_type: 'calendar',
          can_edit: true,
          can_delete: true,
          can_clone: true,
        },
      ],
    })

    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <EntityViewManager
            entityId={1}
            fields={withDate}
            mode="admin"
            catalog={{ ...CATALOG, preferred_view_id: 0, views: [] }}
            onCatalogChange={vi.fn()}
          />
        </AntdApp>
      </ConfigProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: '新建视图' }))
    fireEvent.change(screen.getByLabelText('视图名称'), {
      target: { value: '共享到期日历' },
    })
    await chooseSelectOption(
      screen.getByRole('combobox', { name: '视图类型' }),
      '日历',
    )
    await chooseSelectOption(
      screen.getByRole('combobox', { name: '日历日期字段' }),
      '到期日（due_date）',
    )
    fireEvent.click(screen.getByRole('button', { name: '保存视图' }))
    await waitFor(() => expect(createAdminEntityView).toHaveBeenCalledTimes(1))
    expect(createAdminEntityView).toHaveBeenCalledWith(
      1,
      expect.objectContaining({
        name: '共享到期日历',
        scope: 'shared',
        view_type: 'calendar',
        config_json: expect.objectContaining({
          calendar: { date_field: 'due_date' },
        }),
      }),
    )
  })
})

function adminCatalog(): EntityViewCatalogDTO {
  return {
    ...CATALOG,
    preferred_view_id: 0,
    views: [
      {
        ...CATALOG.default_view,
        id: 41,
        name: '销售视图',
        scope: 'shared',
        is_default: false,
        role_ids: [2],
        config_json: {
          ...CATALOG.default_view.config_json,
          sorts: [{ field: 'name', direction: 'asc' }],
          group_by: ['status'],
        },
        can_edit: true,
        can_delete: true,
        can_clone: true,
      },
    ],
  }
}

function AdminHarness({ catalog }: { catalog: EntityViewCatalogDTO }) {
  const [currentCatalog, setCurrentCatalog] = useState(catalog)
  const [activeViewId, setActiveViewId] = useState(0)
  return (
    <EntityViewManager
      entityId={1}
      fields={FIELDS}
      mode="admin"
      catalog={currentCatalog}
      activeViewId={activeViewId}
      display="panel"
      onCatalogChange={setCurrentCatalog}
      onActiveViewChange={setActiveViewId}
    />
  )
}

function renderAdmin(catalog: EntityViewCatalogDTO) {
  return render(
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <AdminHarness catalog={catalog} />
      </AntdApp>
    </ConfigProvider>,
  )
}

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
  fireEvent.keyDown(combobox, { key: 'Escape' })
}
