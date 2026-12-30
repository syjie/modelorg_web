import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { EntityDetailDTO, EntityViewCatalogDTO } from '../../api/entity'
import {
  addField,
  previewFields,
  fetchAdminEntityViews,
  fetchAdminEntityDetail,
  fetchAdminEntityLayout,
  fetchEntityPermissions,
  fetchEntityRelationGraph,
  fetchEntityReferences,
  fetchEntities,
  saveEntityLayout,
  updateEntity,
  updateField,
  validateEntityDesign,
} from '../../api/entity'
import { fetchRoles } from '../../api/system'
import EntityDesign from './Design'
import EntityFields from './Fields'
import { useAuthStore } from '../../store/auth'

vi.mock('../../api/entity', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/entity')>()
  return {
    ...actual,
    fetchAdminEntityDetail: vi.fn(),
    fetchAdminEntityLayout: vi.fn(),
    fetchAdminEntityViews: vi.fn(),
    fetchEntityRelationGraph: vi.fn(),
    fetchEntityPermissions: vi.fn(),
    fetchEntityReferences: vi.fn(),
    saveEntityLayout: vi.fn(),
    fetchEntities: vi.fn(),
    addField: vi.fn(),
    previewFields: vi.fn(),
    updateEntity: vi.fn(),
    updateField: vi.fn(),
    validateEntityDesign: vi.fn(),
  }
})

vi.mock('../../api/system', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/system')>()
  return {
    ...actual,
    fetchRoles: vi.fn(),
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

const renderPage = (initialPath = '/admin/entities/1') =>
  render(
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <MemoryRouter initialEntries={[initialPath]}>
          <Routes>
            <Route path="/admin/entities/:id" element={<EntityDesign />} />
          </Routes>
        </MemoryRouter>
      </AntdApp>
    </ConfigProvider>,
  )

const ListLocation = () => <span>实体列表页{useLocation().search}</span>

const renderFieldsPage = (query = '') =>
  render(
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <MemoryRouter initialEntries={['/admin/entities/1/fields' + query]}>
          <Routes>
            <Route path="/admin/entities/:id/fields" element={<EntityFields />} />
            <Route path="/admin/entities/:id" element={<EntityDesign />} />
            <Route path="/admin/entities" element={<ListLocation />} />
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
    useAuthStore.setState({ user: null })
    vi.clearAllMocks()
    localStorage.clear()
  })

  it('旧字段页返回列表时只保留原列表筛选和页码', async () => {
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(makeDetail())
    vi.mocked(fetchEntityReferences).mockResolvedValue({ entity_id: 1, references: [], counts: {}, blocking: {} })
    renderFieldsPage('?keyword=order&status=1&page=3&limit=10&fieldKeyword=remark')
    expect(await screen.findByText('显示 1 / 全部 2')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /取\s*消/ }))
    expect(await screen.findByText('实体列表页?keyword=order&status=1&page=3&limit=10')).toBeTruthy()
  })

  it('字段工作台按引用状态筛选，清除后恢复全部行', async () => {
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(makeDetail())
    vi.mocked(fetchEntityReferences).mockResolvedValue({ entity_id: 1, references: [], counts: { name: 1 }, blocking: {} })
    renderPage('/admin/entities/1?tab=fields&fieldUsage=used')
    expect(await screen.findByText('显示 1 / 全部 2')).toBeTruthy()
    expect(screen.queryByText('备注说明')).toBeNull()
    await chooseSelectOption(selectCombobox('筛选引用状态'), '未被引用')
    expect(await screen.findByText('备注说明')).toBeTruthy()
    expect(screen.queryByText('名称', { selector: 'strong' })).toBeNull()
    fireEvent.click(screen.getByText('清除筛选'))
    expect(await screen.findByText('显示 2 / 全部 2')).toBeTruthy()
  })

  it('版本模式旧字段链接按字段 ID 打开只读依赖并保留筛选', async () => {
    const detail = makeDetail()
    detail.entity.published_version_id = 7
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(detail)
    vi.mocked(fetchEntityReferences).mockResolvedValue({ entity_id: 1, references: [], counts: {}, blocking: {} })
    renderFieldsPage('?field_id=2&fieldKeyword=remark&edit=1')
    expect(await screen.findByText('备注说明 · remark_text')).toBeTruthy()
    expect(screen.getByText('显示 1 / 全部 2')).toBeTruthy()
    expect(screen.queryByText('新增字段')).toBeNull()
    expect(screen.queryByText('编辑字段')).toBeNull()
  })

  it('关系引用链接自动打开关系图并聚焦具体关系与字段', async () => {
    const detail = makeDetail()
    detail.relations = [{
      id: 9,
      entity_id: 1,
      type: 'lookup',
      field_id: 1,
      target_entity_id: 2,
      relation_name: '测试分类',
      inverse_relation_name: '测试实体',
      cascade_delete: false,
      title_field: 'name',
    }]
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(detail)
    vi.mocked(fetchEntityRelationGraph).mockResolvedValue({
      entity_id: 1,
      entity_name: '测试实体',
      outgoing_count: 1,
      incoming_count: 0,
      edges: [{
        relation_id: 9,
        source_entity_id: 1,
        source_entity_name: '测试实体',
        target_entity_id: 2,
        target_entity_name: '测试分类',
        type: 'lookup',
        field: 'target_ref',
        direction: 'outgoing',
        cardinality: 'many-to-one',
        relation_name: '测试分类',
        inverse_relation_name: '测试实体',
        title_field: 'name',
        cascade_delete: false,
        reference_count: 2,
      }],
    })

    renderPage('/admin/entities/1?tab=relations&relation=9&field=target_ref')

    const fieldLabel = await screen.findByText('target_ref', { selector: 'strong' })
    const card = fieldLabel.closest('button')
    expect(card).toBeTruthy()
    await waitFor(() => {
      expect(card?.className).toContain('is-focused')
      expect(card?.className).toContain('is-field-focused')
    })
    expect(card && document.activeElement).toBe(card)
    expect(screen.getByText('定位字段：target_ref')).toBeTruthy()
  })

  it('版本模式只展示线上结构和草稿入口，关闭旧字段写入入口', async () => {
    const detail = makeDetail()
    detail.entity.published_version_id = 7
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(detail)
    renderFieldsPage()
    expect(await screen.findByText('打开设计草稿')).toBeTruthy()
    expect(screen.queryByText('新增字段')).toBeNull()
    expect(screen.queryByText('批量新增')).toBeNull()
    expect(screen.queryByText('保存并退出')).toBeNull()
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

  it('基础信息按分区展示并保存可选功能与主属性配置', async () => {
    const detail = makeDetail()
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(detail)
    vi.mocked(updateEntity).mockResolvedValue(detail.entity)

    renderPage()
    expect(await screen.findByText('测试实体')).toBeTruthy()
    expect(screen.getByRole('button', { name: '实体基本信息' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '可选功能' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '主属性字段设置' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '字段' })).toBeNull()
    expect(screen.queryByRole('button', { name: '关联关系' })).toBeNull()
    expect(screen.queryByRole('button', { name: '权限' })).toBeNull()
    expect(screen.getByRole('button', { name: '下一步' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '保存并退出' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^取\s*消$/ })).toBeTruthy()

    fireEvent.change(screen.getByLabelText('名称'), {
      target: { value: '新测试实体' },
    })
    fireEvent.click(screen.getByLabelText('全局搜索'))
    fireEvent.change(screen.getByLabelText('字段名称'), {
      target: { value: '实体名称' },
    })
    fireEvent.click(screen.getByLabelText('允许重复'))

    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() => expect(updateEntity).toHaveBeenCalledTimes(1))

    const [entityId, payload] = vi.mocked(updateEntity).mock.calls[0]
    expect(entityId).toBe(1)
    expect(payload.name).toBe('新测试实体')
    expect(payload.labels_json).toMatchObject({
      features: expect.objectContaining({
        related_team: false,
        global_search: true,
      }),
      primary_field: expect.objectContaining({
        label: '实体名称',
        allow_duplicate: true,
      }),
    })
  })

  it('基础信息页右侧滚动时同步切换左侧导航', async () => {
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(makeDetail())

    renderPage()
    expect(await screen.findByText('测试实体')).toBeTruthy()

    const root = document.querySelector<HTMLElement>('.entity-basic-main')
    const basicSection = document.getElementById('entity-basic-basic')
    const featureSection = document.getElementById('entity-basic-features')
    const primarySection = document.getElementById('entity-basic-primary')
    expect(root && basicSection && featureSection && primarySection).toBeTruthy()
    if (!root || !basicSection || !featureSection || !primarySection) return
    expect(root.querySelector('.entity-basic-nav')).toBeNull()

    Object.defineProperty(root, 'clientHeight', { configurable: true, value: 600 })
    Object.defineProperty(root, 'scrollHeight', { configurable: true, value: 1800 })
    Object.defineProperty(root, 'scrollTop', {
      configurable: true,
      writable: true,
      value: 900,
    })
    const makeRect = (top: number, height = 300) =>
      ({
        x: 0,
        y: top,
        top,
        left: 0,
        right: 900,
        bottom: top + height,
        width: 900,
        height,
        toJSON: () => ({}),
      }) as DOMRect
    const rectSpy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        if (this === root) return makeRect(0, 600)
        if (this === basicSection) return makeRect(-900)
        if (this === featureSection) return makeRect(-400)
        if (this === primarySection) return makeRect(80)
        return makeRect(0, 0)
      })

    fireEvent.scroll(root)
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: '主属性字段设置' }).classList.contains('is-active'),
      ).toBe(true),
    )
    rectSpy.mockRestore()
  })

  it('基础配置问题通过路径展开主属性分区并聚焦具体输入项', async () => {
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(makeDetail())
    renderPage('/admin/entities/1?tab=base&path=entity.title_field')

    const target = await waitFor(() => {
      const element = document.querySelector<HTMLElement>(
        '[data-entity-focus="title_field"]',
      )
      expect(element?.classList.contains('is-reference-focus')).toBe(true)
      return element
    })
    expect(target?.closest('section')?.getAttribute('id')).toBe(
      'entity-basic-primary',
    )
  })

  it('检查面板点击权限问题后保留角色定位参数并聚焦角色行', async () => {
    const detail = makeDetail()
    const role = {
      role_id: 3,
      role_name: '复核角色',
      can_view: true,
      can_create: false,
      can_edit: false,
      can_delete: false,
    }
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(detail)
    vi.mocked(fetchEntityPermissions).mockResolvedValue({
      entity_id: 1,
      design_revision: 1,
      field_acl_enabled: false,
      roles: [role],
      acls: [role],
      fields: [{
        role_id: 0,
        field_id: 2,
        field: 'remark_text',
        access: 'hidden',
      }],
      field_permissions: [],
      impact: [],
    })
    vi.mocked(validateEntityDesign).mockResolvedValue({
      valid: false,
      counts: { error: 1, warning: 0, suggestion: 0 },
      issues: [{
        rule: 'permission.role_duplicate',
        severity: 'error',
        step: 'permissions',
        entity_id: 1,
        path: 'acls.3',
        message: '角色 3 存在重复配置',
      }],
    })
    renderPage(
      '/admin/entities/1?tab=base&path=field_permissions.2%3A2&role=2&field=remark_text&fieldId=2',
    )
    fireEvent.click(await screen.findByRole('button', { name: '检查' }))
    fireEvent.click(await screen.findByText('角色 3 存在重复配置'))
    await waitFor(() => {
      expect(
        document.querySelector(
          '.permission-role-table tr[data-row-key="3"].is-reference-focus',
        ),
      ).toBeTruthy()
      expect(
        document.querySelector(
          '.permission-field-table tr.is-reference-focus',
        ),
      ).toBeNull()
    })
  })

  it('检查载荷不会把未配置布局伪造成显式空字段数组', async () => {
    const detail = makeDetail()
    detail.layouts = (['new', 'detail', 'list'] as const).map(
      (layoutType, index) => ({
        id: index + 1,
        entity_id: 1,
        layout_type: layoutType,
        name: `${layoutType}布局`,
        schema_json: {},
      }),
    )
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(detail)
    vi.mocked(fetchAdminEntityLayout).mockResolvedValue({
      id: 1,
      entity_id: 1,
      layout_type: 'new',
      name: 'new布局',
      schema_json: {},
    })
    vi.mocked(validateEntityDesign).mockResolvedValue({
      valid: true,
      counts: { error: 0, warning: 0, suggestion: 0 },
      issues: [],
    })
    renderPage('/admin/entities/1')
    fireEvent.click(await screen.findByRole('button', { name: '检查' }))
    await waitFor(() => expect(validateEntityDesign).toHaveBeenCalled())
    const calls = vi.mocked(validateEntityDesign).mock.calls
    const payload = calls[calls.length - 1]?.[1]
    expect(payload?.layouts).toHaveLength(3)
    for (const layout of payload?.layouts || []) {
      expect(layout.schema_json).not.toHaveProperty('fields')
    }
  })

  it('未进入布局页时已配置布局的字段和页面设置不被空草稿覆盖', async () => {
    const detail = makeDetail()
    detail.layouts = [{
      id: 1,
      entity_id: 1,
      layout_type: 'new',
      name: '新建布局',
      schema_json: {
        fields: [
          { field: 'name', visible: true, width: 'half' },
          { field: 'remark_text', visible: false, width: 'full' },
        ],
        components: [{ id: 'summary-1', type: 'summary', title: '摘要' }],
        events: [{ id: 'event-1', category: 'page_load', trigger: 'page_load', action: 'refresh' }],
      },
    }]
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(detail)
    vi.mocked(validateEntityDesign).mockResolvedValue({
      valid: true,
      counts: { error: 0, warning: 0, suggestion: 0 },
      issues: [],
    })
    renderPage('/admin/entities/1')
    fireEvent.click(await screen.findByRole('button', { name: '检查' }))
    await waitFor(() => expect(validateEntityDesign).toHaveBeenCalled())
    const calls = vi.mocked(validateEntityDesign).mock.calls
    const payload = calls[calls.length - 1]?.[1]
    const layout = payload?.layouts?.find((item) => item.layout_type === 'new')
    expect(layout?.schema_json?.fields).toEqual(detail.layouts[0].schema_json?.fields)
    expect(layout?.schema_json?.components).toEqual(
      detail.layouts[0].schema_json?.components,
    )
    expect(layout?.schema_json?.events).toEqual(detail.layouts[0].schema_json?.events)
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
    expect(screen.getByText('显示该字段')).toBeTruthy()
    expect(screen.getByText('宽度')).toBeTruthy()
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

  it('默认布局缺少 fields 时保持从未配置并显示运行时默认口径', async () => {
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(makeDetail())
    vi.mocked(fetchAdminEntityLayout).mockResolvedValue({
      id: 1,
      entity_id: 1,
      layout_type: 'new',
      name: '默认新建布局',
      schema_json: {},
    })

    renderPage()
    expect(await screen.findByText('测试实体')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '布局配置' }))
    expect(await screen.findByText('可用字段')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '预览当前布局' }))

    expect(await screen.findByText(/当前布局从未配置/)).toBeTruthy()
    expect(screen.queryByText(/当前布局已主动隐藏全部字段/)).toBeNull()
  })

  it('列表布局按地址中的视图编号直达失效共享视图并编辑修复', async () => {
    vi.mocked(fetchRoles).mockResolvedValue({ list: [] })
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(makeDetail())
    vi.mocked(fetchAdminEntityLayout).mockResolvedValue({
      id: 2,
      entity_id: 1,
      layout_type: 'list',
      name: '列表布局',
      schema_json: {
        fields: [
          { field: 'title', visible: true, width: 'full' },
          { field: 'name', visible: true, width: 'half' },
        ],
      },
    })
    const catalog: EntityViewCatalogDTO = {
      entity_id: 1,
      preferred_view_id: 0,
      views: [
        {
          id: 41,
          entity_id: 1,
          name: '销售视图',
          scope: 'shared',
          owner_uid: 1,
          view_type: 'list',
          config_json: {
            fields: ['title', 'name'],
            filter_groups: [],
            sorts: [{ field: 'name', direction: 'asc' }],
            group_by: ['name'],
          },
          role_ids: [2],
          is_default: false,
          available: false,
          issues: ['筛选字段 name 不存在或已停用'],
          field_access: { title: 'read', name: 'read' },
          can_edit: true,
          can_delete: true,
          can_clone: true,
          create_uid: 1,
          update_uid: 1,
          create_time: '2026-12-16T10:00:00+08:00',
          update_time: '2026-12-16T10:00:00+08:00',
        },
      ],
      default_view: {
        id: 0,
        entity_id: 1,
        name: '默认视图',
        scope: 'default',
        owner_uid: 0,
        view_type: 'list',
        config_json: {
          fields: ['title', 'name'],
          filter_groups: [],
          sorts: [],
          group_by: [],
        },
        role_ids: [],
        is_default: true,
        available: true,
        issues: [],
        field_access: { title: 'edit', name: 'edit' },
        can_edit: false,
        can_delete: false,
        can_clone: false,
        create_uid: 1,
        update_uid: 1,
        create_time: '2026-12-16T10:00:00+08:00',
        update_time: '2026-12-16T10:00:00+08:00',
      },
    }
    vi.mocked(fetchAdminEntityViews).mockResolvedValue(catalog)

    renderPage('/admin/entities/1?tab=layout&layoutType=list&view=41')

    expect(await screen.findByText('自定义视图')).toBeTruthy()
    expect(fetchAdminEntityViews).toHaveBeenCalledWith(1)
    expect(await screen.findByText('筛选字段 name 不存在或已停用')).toBeTruthy()
    expect(screen.getByText('1 个授权角色')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '修复视图' }))
    expect((screen.getByLabelText('视图名称') as HTMLInputElement).value).toBe('销售视图')
    expect(screen.getByRole('button', { name: /复\s*制/ })).toBeTruthy()
  })

  it('浏览器刷新后仍按地址参数停留在布局配置', async () => {
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(makeDetail())
    vi.mocked(fetchAdminEntityLayout).mockResolvedValue({
      id: 1,
      entity_id: 1,
      layout_type: 'new',
      name: '默认新建布局',
      schema_json: { fields: [] },
    })

    renderPage('/admin/entities/1?tab=layout')

    expect(await screen.findByText('可用字段')).toBeTruthy()
    expect(fetchAdminEntityLayout).toHaveBeenCalledWith(1, 'new')
    expect(screen.getByRole('button', { name: '布局配置' }).getAttribute('aria-current')).toBe(
      'step',
    )
  })

  it('页面设置支持组件库、大纲树和 UI 事件并随布局保存', async () => {
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(makeDetail())
    vi.mocked(fetchAdminEntityLayout).mockResolvedValue({
      id: 1,
      entity_id: 1,
      layout_type: 'new',
      name: '默认新建布局',
      schema_json: { fields: [] },
    })
    vi.mocked(saveEntityLayout).mockResolvedValue({
      id: 1,
      entity_id: 1,
      layout_type: 'new',
      name: '默认新建布局',
      schema_json: { fields: [] },
    })

    renderPage()
    await screen.findByText('测试实体')
    fireEvent.click(screen.getByRole('button', { name: '布局配置' }))
    expect(await screen.findByText('可用字段')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '图表' }))
    expect(await screen.findByText('组件属性')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '大纲树' }))
    expect(await screen.findByText('布局容器')).toBeTruthy()
    expect(screen.getByText('页签容器')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '全局' }))
    fireEvent.click(screen.getByRole('button', { name: 'UI 事件' }))
    expect(screen.getByText('数据更新事件')).toBeTruthy()
    expect(screen.getByText('校验事件')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '添加数据更新事件' }))
    expect(await screen.findByText('事件-1')).toBeTruthy()
    expect(screen.getByText('执行动作不能为空')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('事件1执行动作'), {
      target: { value: '刷新摘要信息' },
    })
    expect(screen.getByText('旧页面事件映射清单')).toBeTruthy()
    expect(screen.getByText('无法转换，已保留原页面事件配置')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() => expect(saveEntityLayout).toHaveBeenCalled())
    const payload = vi.mocked(saveEntityLayout).mock.calls[0][2]
    expect(payload.schema_json.components).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'chart', label: '图表', tab: 'detail' }),
      ]),
    )
    expect(payload.schema_json.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ category: 'page_load', trigger: 'page_load', action: '刷新摘要信息' }),
      ]),
    )
  })

  it('旧页面事件映射清单区分可转换动作并完整保留无法转换的原始配置', async () => {
    const events = [
      {
        id: 'legacy-hint',
        category: 'page_load',
        trigger: 'page_load',
        action: '提示:name=请填写完整名称',
      },
      {
        id: 'legacy-custom',
        category: 'button_click',
        trigger: 'button_click',
        action: '刷新摘要信息',
      },
    ]
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(makeDetail())
    vi.mocked(fetchAdminEntityLayout).mockResolvedValue({
      id: 1,
      entity_id: 1,
      layout_type: 'new',
      name: '默认新建布局',
      schema_json: { fields: [], events },
    })
    vi.mocked(saveEntityLayout).mockResolvedValue({
      id: 1,
      entity_id: 1,
      layout_type: 'new',
      name: '默认新建布局',
      schema_json: { fields: [], events },
    })

    renderPage()
    await screen.findByText('测试实体')
    fireEvent.click(screen.getByRole('button', { name: '布局配置' }))
    expect(await screen.findByText('可用字段')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '全局' }))
    fireEvent.click(screen.getByRole('button', { name: 'UI 事件' }))

    expect(await screen.findByText('可映射到：页面加载')).toBeTruthy()
    expect(screen.getByText('字段 名称（name） 提示“请填写完整名称”')).toBeTruthy()
    expect(screen.getByText('无法转换，已保留原页面事件配置')).toBeTruthy()
    expect(screen.getByText('旧事件 1')).toBeTruthy()
    expect(screen.getByText('旧事件 2')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() => expect(saveEntityLayout).toHaveBeenCalled())
    expect(vi.mocked(saveEntityLayout).mock.calls[0][2].schema_json.events)
      .toEqual(events)
  })

  it('批量粘贴在预检响应前发生变化，旧结果不能解锁提交', async () => {
    const detail = makeDetail()
    detail.entity.status = 0
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(detail)
    let complete!: (value: Awaited<ReturnType<typeof previewFields>>) => void
    vi.mocked(previewFields).mockImplementationOnce(() => new Promise((resolve) => { complete = resolve }))
    renderFieldsPage()
    fireEvent.click(await screen.findByText('批量粘贴'))
    const area = await screen.findByLabelText('批量字段文本')
    fireEvent.change(area, { target: { value: 'note,备注,input' } })
    fireEvent.click(screen.getByRole('button', { name: /预\s*检/ }))
    fireEvent.change(area, { target: { value: 'owner,保留列,input' } })
    await act(async () => complete({
      entity_id: 1, valid: true, can_commit: true, mode: 'deferred_ddl', issues: [],
      rows: [{ row: 1, field: 'note', action: 'deferred_ddl', will_add_column: false, warnings: [] }],
    }))
    expect(screen.queryByText(/预检通过/)).toBeNull()
    expect((screen.getByRole('button', { name: '用这些字段创建' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('已发布实体复制字段可撤销和重做，取消预演不会执行加列', async () => {
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(makeDetail())
    vi.mocked(fetchEntities).mockResolvedValue({ total: 0, list: [] })
    vi.mocked(previewFields).mockResolvedValue({
      entity_id: 1, valid: true, can_commit: false, mode: 'immediate_add_column', issues: [],
      rows: [{ row: 1, field: 'name_copy', action: 'immediate_add_column', will_add_column: true, warnings: [] }],
    })
    renderFieldsPage()
    const row = (await screen.findByText('名称', { selector: 'strong' })).closest('tr')!
    fireEvent.click(within(row).getByRole('button', { name: /复\s*制/ }))
    const dialog = await screen.findByRole('dialog')
    const input = () => within(dialog).getByPlaceholderText('如：客户名称') as HTMLInputElement
    fireEvent.change(input(), { target: { value: '第二名称' } })
    fireEvent.click(within(dialog).getByText('撤销修改'))
    expect(input().value).toBe('名称 副本')
    fireEvent.click(within(dialog).getByText('重做修改'))
    expect(input().value).toBe('第二名称')
    fireEvent.click(within(dialog).getByRole('button', { name: /^确\s*定$/ }))
    expect(await screen.findByText('确认立即加列', { selector: '.ant-modal-confirm-title' })).toBeTruthy()
    expect(previewFields).toHaveBeenCalledWith(1, [expect.objectContaining({ field: 'name_copy', label: '第二名称' })])
    fireEvent.click(screen.getByText('返回编辑'))
    expect(addField).not.toHaveBeenCalled()
    expect(input().value).toBe('第二名称')
  })

  it('恢复当前用户和字段的未提交副本，保存成功清除本地副本', async () => {
    useAuthStore.setState({ user: { uid: 7, username: 'designer', nickname: '设计员', is_super: false } })
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(makeDetail())
    vi.mocked(fetchEntities).mockResolvedValue({ total: 0, list: [] })
    vi.mocked(updateField).mockResolvedValue({} as never)
    const page = renderFieldsPage('?field=name&edit=1')
    const input = await screen.findByPlaceholderText('如：客户名称')
    fireEvent.change(input, { target: { value: '尚未提交的名称' } })
    const key = 'modelorg:entity-field:7:1:live:1'
    expect(localStorage.getItem(key)).toContain('尚未提交的名称')
    page.unmount()
    renderFieldsPage('?field=name&edit=1')
    fireEvent.click(await screen.findByText('恢复副本'))
    expect((screen.getByPlaceholderText('如：客户名称') as HTMLInputElement).value).toBe('尚未提交的名称')
    expect(updateField).not.toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^确\s*定$/ }))
    await waitFor(() => expect(updateField).toHaveBeenCalledWith(1, expect.objectContaining({ label: '尚未提交的名称' })))
    expect(localStorage.getItem(key)).toBeNull()
  })

  it('编辑字段可配置固定默认值、文本格式并提交', async () => {
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(makeDetail())
    vi.mocked(fetchEntities).mockResolvedValue({ total: 0, list: [] })
    vi.mocked(updateField).mockResolvedValue({} as never)

    renderFieldsPage()
    expect(await screen.findByText('测试实体 / 字段管理')).toBeTruthy()

    const editButtons = await screen.findAllByRole('button', { name: /^编\s*辑$/ })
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

  it('停用字段前列出受影响视图并可跳转修复', async () => {
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(makeDetail())
    vi.mocked(fetchEntityReferences).mockResolvedValue({
      entity_id: 1,
      references: [
        {
          entity_id: 1,
          field_id: 1,
          field: 'name',
          source: 'view',
          source_id: 41,
          name: '销售视图',
          state: 'online',
          path: 'config_json: filter_groups[0].filters[0]',
          jump_url: '/admin/entities/1?tab=layout&layoutType=list&view=41',
          blocking: false,
          reason: '停用后该共享视图将不可用，可在视图设计中修复',
        },
      ],
      counts: { name: 1 },
      blocking: { name: false },
    })
    vi.mocked(fetchAdminEntityLayout).mockImplementation((_entityId, layoutType) =>
      Promise.resolve({
        id: 1,
        entity_id: 1,
        layout_type: layoutType,
        name: '布局',
        schema_json: { fields: [] },
      }),
    )
    vi.mocked(fetchAdminEntityViews).mockRejectedValue(new Error('忽略目录回读'))

    renderPage('/admin/entities/1?tab=fields')
    expect(await screen.findByText('字段信息（2）')).toBeTruthy()
    await waitFor(() => expect(fetchEntityReferences).toHaveBeenCalledWith(1))

    const nameRow = screen.getByText('名称', { selector: 'strong' }).closest('tr')
    expect(nameRow).toBeTruthy()
    fireEvent.click(within(nameRow!).getByRole('button', { name: /停\s*用/ }))

    expect(await screen.findByText(/以下 1 个视图将不可用/)).toBeTruthy()
    expect(screen.getByText('销售视图')).toBeTruthy()
    expect(screen.getByText('停用后该共享视图将不可用，可在视图设计中修复')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '去修复' }))
    await waitFor(() => expect(fetchAdminEntityLayout).toHaveBeenCalledWith(1, 'list'))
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

    renderFieldsPage()
    expect(await screen.findByText('测试实体 / 字段管理')).toBeTruthy()

    const editButtons = await screen.findAllByRole('button', { name: /^编\s*辑$/ })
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

  it('保留跨行统计绑定并禁止同时配置公式', async () => {
    const parent = makeDetail()
    const aggregate = { function: 'sum', relation_field: 'items', source_field: 'amount' }
    parent.fields[0] = { ...parent.fields[0], type: 'number', field: 'total', label: '订单合计', props_json: { aggregate } }
    parent.fields[1] = { ...parent.fields[1], type: 'masterDetail', field: 'items', label: '订单行' }
    parent.relations.push({
      id: 9, entity_id: 1, type: 'master_detail', field_id: 2, target_entity_id: 2,
      relation_name: '订单行', inverse_relation_name: '订单', cascade_delete: false, title_field: 'name',
    })
    const child = makeDetail()
    child.fields[0] = { ...child.fields[0], field: 'amount', type: 'number', label: '行金额' }
    vi.mocked(fetchAdminEntityDetail).mockImplementation(async (id) => Number(id) === 2 ? child : parent)
    vi.mocked(fetchEntities).mockResolvedValue({ total: 0, list: [] })
    vi.mocked(updateField).mockResolvedValue({} as never)
    renderFieldsPage()
    const row = (await screen.findByText('订单合计', { selector: 'strong' })).closest('tr')!
    fireEvent.click(within(row).getByRole('button', { name: /^编\s*辑$/ }))
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText('行金额')).toBeTruthy()
    expect(within(dialog).queryByText('计算来源（实体公式）')).toBeNull()
    fireEvent.click(within(dialog).getByRole('button', { name: /^确\s*定$/ }))
    await waitFor(() => expect(updateField).toHaveBeenCalledWith(1, expect.objectContaining({
      props_json: expect.objectContaining({ aggregate }), formula_json: null,
    })))
  })

  it('编辑主子表字段时保存行数、操作开关与列权限配置', async () => {
    const parent = makeDetail()
    parent.fields.push({
      id: 3,
      entity_id: 1,
      field: 'items',
      type: 'masterDetail',
      label: '明细行',
      default_source: '',
      sort: 3,
      status: 1,
      is_system: false,
    })
    parent.relations.push({
      id: 9,
      entity_id: 1,
      type: 'master_detail',
      field_id: 3,
      target_entity_id: 2,
      relation_name: '明细行',
      inverse_relation_name: '所属记录',
      cascade_delete: false,
      title_field: 'name',
      subtable_json: {
        min_rows: 0,
        max_rows: 5,
        allow_add: true,
        allow_delete: true,
        allow_copy: false,
        allow_sort: true,
        columns: [
          { field: 'name', permission: 'edit' },
          { field: 'amount', permission: 'read' },
        ],
        summary_position: 'top',
      },
    })
    const child = makeDetail()
    child.entity = {
      ...child.entity,
      id: 2,
      name: '采购明细',
      api_name: 'purchase_item',
      title_field: 'name',
    }
    child.fields = [
      {
        id: 11,
        entity_id: 2,
        field: 'name',
        type: 'input',
        label: '名称',
        default_source: '',
        sort: 1,
        status: 1,
        is_system: false,
      },
      {
        id: 12,
        entity_id: 2,
        field: 'amount',
        type: 'number',
        label: '金额',
        default_source: '',
        sort: 2,
        status: 1,
        is_system: false,
      },
    ]
    child.enabled_count = 2
    vi.mocked(fetchAdminEntityDetail).mockImplementation((entityId) =>
      Promise.resolve(Number(entityId) === 2 ? child : parent))
    vi.mocked(fetchEntities).mockResolvedValue({
      total: 1,
      list: [{ ...child.entity, field_count: 2 }],
    })
    vi.mocked(updateField).mockResolvedValue({} as never)

    renderFieldsPage()
    expect(await screen.findByText('测试实体 / 字段管理')).toBeTruthy()
    const row = screen.getByText('明细行', { selector: 'strong' }).closest('tr')
    expect(row).toBeTruthy()
    fireEvent.click(within(row!).getByRole('button', { name: /^编\s*辑$/ }))
    const dialog = await screen.findByRole('dialog')
    const minRows = await within(dialog).findByLabelText('子表最少行数')
    await waitFor(() => expect(fetchAdminEntityDetail).toHaveBeenCalledWith(2))
    expect(
      within(dialog).getByRole('combobox', { name: '子表列权限 amount' }),
    ).toBeTruthy()
    fireEvent.change(minRows, { target: { value: '2' } })
    fireEvent.click(within(dialog).getByLabelText('允许复制明细'))
    fireEvent.click(within(dialog).getByRole('button', { name: /^确\s*定$/ }))

    await waitFor(() => expect(updateField).toHaveBeenCalledTimes(1))
    const [fieldId, payload] = vi.mocked(updateField).mock.calls[0]
    expect(fieldId).toBe(3)
    expect(payload.relation?.subtable_json).toMatchObject({
      min_rows: 2,
      max_rows: 5,
      allow_copy: true,
      columns: [
        { field: 'name', permission: 'edit' },
        { field: 'amount', permission: 'read' },
      ],
      summary_position: 'top',
    })
  })
})
