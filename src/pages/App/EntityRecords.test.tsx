import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import type { AxiosResponse } from 'axios'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type {
  EntityDetailDTO,
  EntityFieldDTO,
  EntityLayoutDTO,
  EntityViewCatalogDTO,
  EntityViewDTO,
  RecordRow,
} from '../../api/entity'
import { defaultMasterDetailSubtableConfig } from '../../utils/subtableConfig'
import {
  createRecord,
  createRecordWithDetails,
  deleteRecord,
  exportEntity,
  fetchEntityDetail,
  fetchEntityLayout,
  fetchEntityViewRecords,
  fetchRecord,
  fetchRecordDetails,
  fetchEntityViews,
  fetchRecords,
  importEntity,
  updateRecord,
  updateRecordWithDetails,
} from '../../api/entity'
import type {
  EntityRelationDTO,
  MasterDetailListDTO,
} from '../../api/entity'
import { ApiError } from '../../api/http'
import { saveBlob } from '../../utils/download'
import EntityRecords from './EntityRecords'

vi.mock('../../api/entity', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/entity')>()
  return {
    ...actual,
    fetchEntityDetail: vi.fn(),
    fetchEntityLayout: vi.fn(),
    fetchRecords: vi.fn(),
    fetchEntityViews: vi.fn(),
    fetchEntityViewRecords: vi.fn(),
    createRecord: vi.fn(),
    createRecordWithDetails: vi.fn(),
    deleteRecord: vi.fn(),
    updateRecord: vi.fn(),
    updateRecordWithDetails: vi.fn(),
    fetchRecord: vi.fn(),
    fetchRecordDetails: vi.fn(),
    exportEntity: vi.fn(),
    importEntity: vi.fn(),
    downloadImportTemplate: vi.fn(),
  }
})

vi.mock('../../utils/download', () => ({
  saveBlob: vi.fn(),
}))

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
    field: 'amount',
    type: 'number',
    label: '金额',
    default_source: '',
    sort: 2,
    status: 1,
    is_system: false,
  },
  {
    id: 3,
    entity_id: 1,
    field: 'secret',
    type: 'input',
    label: '隐藏字段',
    default_source: '',
    sort: 3,
    status: 1,
    is_system: false,
  },
  {
    id: 4,
    entity_id: 1,
    field: 'disabled',
    type: 'input',
    label: '停用字段',
    default_source: '',
    sort: 4,
    status: 0,
    is_system: false,
  },
]

const STATUS_FIELD: EntityFieldDTO = {
  id: 5,
  entity_id: 1,
  field: 'status_text',
  type: 'select',
  label: '状态',
  options_json: [
    { label: '待处理', value: 'open' },
    { label: '已完成', value: 'done' },
  ],
  default_source: '',
  sort: 5,
  status: 1,
  is_system: false,
}

const DATE_FIELD: EntityFieldDTO = {
  id: 6,
  entity_id: 1,
  field: 'due_date',
  type: 'date',
  label: '到期日',
  default_source: '',
  sort: 6,
  status: 1,
  is_system: false,
}

const LIST_LAYOUT: EntityLayoutDTO = {
  id: 11,
  entity_id: 1,
  layout_type: 'list',
  name: '列表布局',
  schema_json: {
    fields: [
      { field: 'amount', visible: true, width: 'half' },
      { field: 'title', visible: true, width: 'full' },
      { field: 'secret', visible: false, width: 'full' },
      { field: 'name', visible: true, width: 'third' },
    ],
  },
}

const NEW_LAYOUT: EntityLayoutDTO = {
  id: 12,
  entity_id: 1,
  layout_type: 'new',
  name: '新建布局',
  schema_json: {
    fields: [
      { field: 'amount', visible: true, width: 'half' },
      { field: 'name', visible: true, width: 'full' },
      { field: 'secret', visible: false, width: 'full' },
    ],
  },
}

function makeDetail(status: 0 | 1 | 2 = 1): EntityDetailDTO {
  return {
    entity: {
      id: 1,
      name: '测试实体',
      api_name: 'test_entity',
      title_field: 'title',
      acl_mode: 'all',
      status,
      version: 1,
      is_system: false,
      remark: '测试实体备注',
      create_uid: 1,
      update_uid: 1,
      create_time: '2026-12-16T09:00:00+08:00',
      update_time: '2026-12-16T09:00:00+08:00',
    },
    fields: FIELDS,
    relations: [],
    layouts: [],
    acls: [],
    enabled_count: 3,
  }
}

function makeKanbanCatalog(access: 'read' | 'edit'): EntityViewCatalogDTO {
  return {
    entity_id: 1,
    preferred_view_id: 31,
    views: [
      {
        id: 31,
        entity_id: 1,
        name: '按状态看板',
        scope: 'personal' as const,
        owner_uid: 1,
        view_type: 'kanban' as const,
        config_json: {
          fields: ['title', 'name', 'status_text'],
          filter_groups: [],
          sorts: [],
          group_by: [],
          kanban: { field: 'status_text' },
        },
        role_ids: [],
        is_default: true,
        available: true,
        issues: [],
        field_access: { title: 'edit', name: 'edit', status_text: access },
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
      scope: 'default' as const,
      owner_uid: 0,
      view_type: 'list' as const,
      config_json: {
        fields: ['title', 'name', 'status_text'],
        filter_groups: [],
        sorts: [],
        group_by: [],
      },
      role_ids: [],
      is_default: true,
      available: true,
      issues: [],
      field_access: { title: 'edit', name: 'edit', status_text: access },
      can_edit: false,
      can_delete: false,
      can_clone: false,
      create_uid: 1,
      update_uid: 1,
      create_time: '2026-12-16T10:00:00+08:00',
      update_time: '2026-12-16T10:00:00+08:00',
    },
  }
}

function makeSavedView(
  id: number,
  name: string,
  overrides: Partial<EntityViewDTO> = {},
): EntityViewDTO {
  const base = makeKanbanCatalog('edit')
  return {
    ...base.views[0],
    id,
    name,
    scope: 'personal',
    view_type: 'list',
    is_default: false,
    config_json: {
      fields: ['title', 'name', 'amount'],
      filter_groups: [],
      sorts: [],
      group_by: [],
    },
    field_access: { title: 'edit', name: 'edit', amount: 'edit' },
    ...overrides,
  }
}

const CHILD_FIELD: EntityFieldDTO = {
  id: 31,
  entity_id: 2,
  field: 'item',
  type: 'input',
  label: '项目',
  default_source: '',
  sort: 1,
  status: 1,
  is_system: false,
}

const MASTER_FIELD: EntityFieldDTO = {
  id: 30,
  entity_id: 1,
  field: 'items',
  type: 'masterDetail',
  label: '费用明细',
  default_source: '',
  sort: 10,
  status: 1,
  is_system: false,
}

const MASTER_RELATION: EntityRelationDTO = {
  id: 40,
  entity_id: 1,
  type: 'master_detail',
  field_id: 30,
  target_entity_id: 2,
  relation_name: '费用明细',
  inverse_relation_name: '报销单',
  cascade_delete: false,
  title_field: 'item',
}

function makeMasterList(
  overrides: Partial<MasterDetailListDTO> = {},
): MasterDetailListDTO {
  return {
    relation_id: 40,
    field: 'items',
    target_entity_id: 2,
    target_entity_name: '费用明细',
    title_field: 'item',
    fields: [CHILD_FIELD],
    field_access: { item: 'edit' },
    rows: [{
      id: 201,
      update_time: '2026-12-16T10:05:00+08:00',
      item: '原明细',
    }],
    total: 1,
    page: 1,
    limit: 200,
    row_version_field: 'update_time',
    subtable: defaultMasterDetailSubtableConfig(),
    ...overrides,
  }
}

function masterEntityDetail(): EntityDetailDTO {
  return {
    ...makeDetail(),
    fields: [...FIELDS, MASTER_FIELD],
    relations: [MASTER_RELATION],
  }
}

function childEntityDetail(): EntityDetailDTO {
  return {
    ...makeDetail(),
    entity: {
      ...makeDetail().entity,
      id: 2,
      name: '费用明细',
      api_name: 'expense_item',
      title_field: 'item',
    },
    fields: [CHILD_FIELD],
    relations: [],
  }
}

function renderPage(initialEntry = '/app/entities/1') {
  return render(
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/app/entities/:id" element={<EntityRecords />} />
            <Route path="/app" element={<div>应用工作台</div>} />
          </Routes>
        </MemoryRouter>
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

function inputForLabel(labelText: string): HTMLInputElement {
  const label = screen.getByText(labelText)
  const input = label.closest('.ant-form-item')?.querySelector('input')
  if (!(input instanceof HTMLInputElement)) {
    throw new Error(`未找到字段 ${labelText} 的输入框`)
  }
  return input
}

describe('应用端实体记录页 /app/entities/:id', () => {
  beforeEach(() => {
    vi.mocked(fetchEntityDetail).mockResolvedValue(makeDetail())
    vi.mocked(fetchEntityLayout).mockImplementation((_entityId, layoutType) =>
      Promise.resolve(layoutType === 'list' ? LIST_LAYOUT : NEW_LAYOUT),
    )
    vi.mocked(fetchRecords).mockResolvedValue({
      total: 1,
      list: [
        {
          id: 10,
          title: '测试记录',
          name: '名称A',
          amount: 100,
          secret: '隐藏值',
          create_uid: 1,
          update_time: '2026-12-16T10:00:00+08:00',
        },
      ],
    })
    vi.mocked(fetchEntityViews).mockResolvedValue({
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
          fields: ['title', 'name', 'amount', 'secret'],
          filter_groups: [],
          sorts: [],
          group_by: [],
        },
        role_ids: [],
        is_default: true,
        available: true,
        issues: [],
        field_access: { title: 'edit', name: 'edit', amount: 'edit', secret: 'edit' },
        can_edit: false,
        can_delete: false,
        can_clone: false,
        create_uid: 1,
        update_uid: 1,
        create_time: '2026-12-16T10:00:00+08:00',
        update_time: '2026-12-16T10:00:00+08:00',
      },
    })
    vi.mocked(fetchEntityViewRecords).mockResolvedValue({
      total: 0,
      list: [],
    })
    vi.mocked(createRecord).mockResolvedValue({ id: 11 })
    vi.mocked(createRecordWithDetails).mockResolvedValue({
      id: 11,
      update_time: '2026-12-16T10:30:00+08:00',
      details: [],
    })
    vi.mocked(deleteRecord).mockResolvedValue({} as AxiosResponse)
    vi.mocked(updateRecord).mockResolvedValue({} as AxiosResponse)
    vi.mocked(updateRecordWithDetails).mockResolvedValue({
      id: 10,
      update_time: '2026-12-16T10:30:00+08:00',
      details: [],
    })
    vi.mocked(fetchRecord).mockResolvedValue({
      id: 10,
      title: '测试记录',
      name: '名称A',
      amount: 100,
      update_time: '2026-12-16T10:30:00+08:00',
    })
    vi.mocked(fetchRecordDetails).mockResolvedValue({ details: [] })
    vi.mocked(exportEntity).mockResolvedValue(new Blob(['xlsx']))
    vi.mocked(importEntity).mockResolvedValue({
      total: 1,
      success: 1,
      failed: [],
      record_ids: [11],
    })
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
    localStorage.clear()
  })

  it('已发布实体读取布局并按列表布局顺序和显隐渲染记录', async () => {
    renderPage()
    expect(
      await screen.findByText('测试记录', {}, { timeout: 3000 }),
    ).toBeTruthy()

    expect(fetchEntityLayout).toHaveBeenCalledWith(1, 'list')
    expect(fetchEntityLayout).toHaveBeenCalledWith(1, 'new')
    expect(fetchRecords).toHaveBeenCalledWith(1, { page: 1, limit: 20, keyword: '' })

    const headers = screen
      .getAllByRole('columnheader')
      .map((header) => (header.textContent || '').replace(/\s+/g, ''))
    expect(headers.slice(0, 4)).toEqual(['ID', '金额', '标题', '名称'])
    expect(headers.join('|')).not.toContain('隐藏字段')
    expect(headers.join('|')).not.toContain('停用字段')
    expect(screen.queryByRole('button', { name: '设计' })).toBeNull()
  })

  it('看板拖动使用记录版本更新，字段只读时不发送写请求', async () => {
    vi.mocked(fetchEntityDetail).mockResolvedValue({
      ...makeDetail(),
      fields: [...FIELDS, STATUS_FIELD],
    })
    vi.mocked(fetchEntityViews).mockResolvedValue(makeKanbanCatalog('edit'))
    vi.mocked(fetchEntityViewRecords).mockResolvedValue({
      total: 1,
      list: [
        {
          id: 10,
          title: '测试记录',
          status_text: 'open',
          update_time: '2026-12-16T10:00:00+08:00',
        },
      ],
    })
    renderPage()
    expect(await screen.findByText('测试记录')).toBeTruthy()
    fireEvent.drop(screen.getByLabelText('看板列 已完成'), {
      dataTransfer: { getData: () => '10' },
    })
    await waitFor(() =>
      expect(updateRecord).toHaveBeenCalledWith(
        1,
        10,
        { status_text: 'done' },
        '2026-12-16T10:00:00+08:00',
      ),
    )

    cleanup()
    vi.clearAllMocks()
    vi.mocked(fetchEntityViews).mockResolvedValue(makeKanbanCatalog('read'))
    renderPage()
    expect(await screen.findByText('测试记录')).toBeTruthy()
    expect(screen.getByText(/当前账号对该分列字段只读/)).toBeTruthy()
    expect(
      screen.getByText('测试记录').closest('article')?.getAttribute('draggable'),
    ).toBe('false')
    fireEvent.drop(screen.getByLabelText('看板列 已完成'), {
      dataTransfer: { getData: () => '10' },
    })
    expect(updateRecord).not.toHaveBeenCalled()
  })

  it.each(['read', 'edit'] as const)('日历视图按日期展示，按权限和行版本移动记录 %s', async (access) => {
    const board = makeKanbanCatalog('edit')
    const today = new Date().toISOString().slice(0, 10)
    vi.mocked(fetchEntityDetail).mockResolvedValue({
      ...makeDetail(),
      fields: [...FIELDS, DATE_FIELD],
    })
    vi.mocked(fetchEntityViews).mockResolvedValue({
      ...board,
      views: [
        {
          ...board.views[0],
          id: 32,
          name: '到期日历',
          field_access: { due_date: access },
          view_type: 'calendar',
          config_json: {
            fields: ['title', 'name'],
            filter_groups: [],
            sorts: [],
            group_by: [],
            calendar: { date_field: 'due_date' },
          },
        },
      ],
      preferred_view_id: 32,
    })
    vi.mocked(fetchEntityViewRecords).mockResolvedValue({
      total: 1,
      list: [
        {
          id: 10,
          title: '测试记录',
          due_date: today,
          update_time: '2026-12-16T10:00:00+08:00',
        },
      ],
    })
    renderPage()
    expect(await screen.findByLabelText('日历视图')).toBeTruthy()
    const record = await screen.findByText('测试记录')
    expect(record.closest('button')?.draggable).toBe(access === 'edit')
    const target = Array.from(document.querySelectorAll<HTMLElement>('[data-calendar-date]'))
      .find(cell => cell.dataset.calendarDate !== today)!
    fireEvent.drop(target, { dataTransfer: { getData: () => '10' } })
    if (access === 'edit') {
      await waitFor(() => expect(updateRecord).toHaveBeenCalledWith(
        1, 10, { due_date: target.dataset.calendarDate }, '2026-12-16T10:00:00+08:00',
      ))
    } else {
      expect(updateRecord).not.toHaveBeenCalled()
    }
  })

  it('新建记录抽屉按新建布局排序和隐藏字段，并提交记录', async () => {
    renderPage()
    await screen.findByText('测试记录')

    fireEvent.click(screen.getByRole('button', { name: '新增记录' }))
    expect(await screen.findByText('新增记录：测试实体')).toBeTruthy()

    const labels = Array.from(
      document.querySelectorAll('.ant-drawer .ant-form-item-label label'),
    ).map((label) => label.textContent)
    expect(labels).toEqual(['金额（amount）', '名称（name）'])
    expect(screen.queryByText('隐藏字段（secret）')).toBeNull()

    fireEvent.change(inputForLabel('名称（name）'), {
      target: { value: '新记录' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() => expect(createRecord).toHaveBeenCalledWith(1, { name: '新记录' }))
  })

  it('正式新增表单消费页面规则提示与必填，并在字段变更时跳转', async () => {
    const detail = makeDetail()
    detail.rules = [
      {
        id: 'create_hint',
        name: '填写提示',
        enabled: true,
        priority: 1,
        trigger: 'page_load',
        when: { field: 'name', op: 'empty' },
        then: [
          { target: 'name', action: 'hint', value: '请填写完整名称' },
          { target: 'name', action: 'required', value: true },
        ],
      },
      {
        id: 'create_clear_hint',
        name: '清除提示',
        enabled: true,
        priority: 2,
        trigger: 'field_change',
        when: { field: 'name', op: 'not_empty' },
        then: [{ target: 'name', action: 'hint', value: '' }],
      },
      {
        id: 'create_jump',
        name: '名称跳转',
        enabled: true,
        priority: 3,
        trigger: 'field_change',
        when: { field: 'name', op: 'eq', value: '跳转' },
        then: [{ target: '', action: 'jump', value: '/app' }],
      },
    ]
    vi.mocked(fetchEntityDetail).mockResolvedValue(detail)
    renderPage()
    await screen.findByText('测试记录')

    fireEvent.click(screen.getByRole('button', { name: '新增记录' }))
    expect(await screen.findByText('新增记录：测试实体')).toBeTruthy()
    expect((await screen.findByRole('status')).textContent).toContain('请填写完整名称')
    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
    expect(await screen.findByText('名称必填')).toBeTruthy()
    expect(createRecord).not.toHaveBeenCalled()

    fireEvent.change(inputForLabel('名称（name）'), { target: { value: '普通' } })
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
    fireEvent.change(inputForLabel('名称（name）'), { target: { value: '跳转' } })
    expect(await screen.findByText('应用工作台')).toBeTruthy()
    expect(createRecord).not.toHaveBeenCalled()
  })

  it('正式编辑表单渲染页面规则提示并在字段变更后跳转', async () => {
    const detail = makeDetail()
    detail.rules = [
      {
        id: 'edit_hint',
        name: '编辑提示',
        enabled: true,
        priority: 1,
        trigger: 'page_load',
        when: { field: 'name', op: 'not_empty' },
        then: [{ target: 'name', action: 'hint', value: '当前名称已填写' }],
      },
      {
        id: 'edit_jump',
        name: '编辑跳转',
        enabled: true,
        priority: 2,
        trigger: 'field_change',
        when: { field: 'name', op: 'eq', value: '跳转' },
        then: [{ target: '', action: 'jump', value: '/app' }],
      },
    ]
    vi.mocked(fetchEntityDetail).mockResolvedValue(detail)
    renderPage()
    await screen.findByText('测试记录')

    fireEvent.click(screen.getByRole('button', { name: '编辑' }))
    expect(await screen.findByText('编辑记录：测试记录')).toBeTruthy()
    expect((await screen.findByRole('status')).textContent).toContain('当前名称已填写')
    fireEvent.change(inputForLabel('名称（name）'), { target: { value: '跳转' } })
    expect(await screen.findByText('应用工作台')).toBeTruthy()
    expect(updateRecord).not.toHaveBeenCalled()
  })

  it('正式编辑遵守字段权限、动态必填，并只提交已变更的可写字段', async () => {
    const detail = makeDetail()
    detail.rules = [
      {
        id: 'edit_required',
        name: '名称必填',
        enabled: true,
        priority: 1,
        trigger: 'field_change',
        when: { field: 'name', op: 'empty' },
        then: [
          { target: 'name', action: 'required', value: true },
          { target: 'name', action: 'hint', value: '名称不能为空' },
        ],
      },
    ]
    vi.mocked(fetchEntityDetail).mockResolvedValue(detail)
    vi.mocked(fetchEntityViews).mockResolvedValue({
      entity_id: 1,
      preferred_view_id: 0,
      views: [],
      default_view: {
        ...makeKanbanCatalog('edit').default_view,
        field_access: { title: 'edit', name: 'edit', amount: 'read' },
      },
    })
    renderPage()
    await screen.findByText('测试记录')

    fireEvent.click(screen.getByRole('button', { name: '编辑' }))
    expect(await screen.findByText('编辑记录：测试记录')).toBeTruthy()
    expect(inputForLabel('金额（amount）').disabled).toBe(true)

    fireEvent.change(inputForLabel('名称（name）'), { target: { value: '' } })
    expect((await screen.findByRole('status')).textContent).toContain('名称不能为空')
    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
    expect(await screen.findByText('名称必填')).toBeTruthy()
    expect(updateRecord).not.toHaveBeenCalled()

    fireEvent.change(inputForLabel('名称（name）'), { target: { value: '名称B' } })
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() =>
      expect(updateRecord).toHaveBeenCalledWith(
        1,
        10,
        { name: '名称B' },
        '2026-12-16T10:30:00+08:00',
      ),
    )
  })

  it.each([true, false])('新建记录时通过统一协议提交幂等标识，新增明细 %s', async (addRow) => {
    vi.mocked(fetchEntityDetail).mockImplementation(async (entityId) =>
      entityId === 2 ? childEntityDetail() : masterEntityDetail(),
    )
    const masterNewLayout: EntityLayoutDTO = {
      ...NEW_LAYOUT,
      schema_json: {
        fields: [
          ...(NEW_LAYOUT.schema_json?.fields || []),
          { field: 'items', visible: true, width: 'full' },
        ],
      },
    }
    vi.mocked(fetchEntityLayout).mockImplementation((_entityId, layoutType) =>
      Promise.resolve(layoutType === 'list' ? LIST_LAYOUT : masterNewLayout),
    )
    renderPage()
    await screen.findByText('测试记录')

    fireEvent.click(screen.getByRole('button', { name: '新增记录' }))
    await screen.findByText('新增记录：测试实体')
    fireEvent.change(inputForLabel('名称（name）'), {
      target: { value: '新主记录' },
    })
    const addButton = await screen.findByRole('button', { name: /添加明细/ })
    const editor = addButton.closest('.master-detail-editor')
    if (!(editor instanceof HTMLElement)) throw new Error('未找到新建明细编辑器')
    if (!addRow) {
      fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
      await waitFor(() => expect(createRecordWithDetails).toHaveBeenCalledWith(
        1, { name: '新主记录' }, expect.stringMatching(/.+/), [],
      ))
      return
    }
    fireEvent.click(addButton)
    fireEvent.change(await within(editor).findByRole('textbox'), {
      target: { value: '交通费' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))

    await waitFor(() => {
      expect(createRecordWithDetails).toHaveBeenCalledWith(
        1,
        { name: '新主记录' },
        expect.any(String),
        [{
          relation_id: 40,
          rows: [{
            op: 'create',
            client_row_id: expect.any(String),
            fields: { item: '交通费' },
          }],
        }],
      )
    })
  })

  it('详情页按标签页布局展示主从明细，不在首个标签页外重复渲染', async () => {
    vi.mocked(fetchEntityDetail).mockImplementation(async (entityId) =>
      entityId === 2 ? childEntityDetail() : masterEntityDetail(),
    )
    const tabLayout: EntityLayoutDTO = {
      ...NEW_LAYOUT,
      layout_type: 'detail',
      schema_json: {
        fields: [{ field: 'name', visible: true, width: 'full' }, { field: 'items', visible: true, width: 'full' }],
        form_layout: { version: 1, nodes: [{ id: 'tabs', type: 'tabs', span: 24, sections: [
          { id: 'basic', title: '项目基础信息', children: [{ id: 'name', type: 'field', field: 'name', span: 24 }] },
          { id: 'children', title: '子项目列表', children: [{ id: 'items', type: 'field', field: 'items', span: 24 }] },
        ] }] },
      },
    }
    vi.mocked(fetchEntityLayout).mockImplementation((_entityId, layoutType) =>
      Promise.resolve(layoutType === 'list' ? LIST_LAYOUT : tabLayout),
    )
    vi.mocked(fetchRecordDetails).mockResolvedValue({ details: [makeMasterList()] })
    renderPage()
    await screen.findByText('测试记录')
    fireEvent.click(screen.getByRole('button', { name: '详情' }))
    expect(await screen.findByRole('tab', { name: '项目基础信息' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '进入子表' })).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: '子项目列表' }))
    const panel = await screen.findByRole('tabpanel', { name: '子项目列表' })
    expect(await within(panel).findByDisplayValue('原明细')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: '进入子表' })).toHaveLength(1)
    expect(within(panel).getByRole('button', { name: '进入子表' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '保存明细' })).toBeTruthy()
  })

  it('主记录 409 后刷新版本并保留本地明细输入，可再次保存', async () => {
    vi.mocked(fetchEntityDetail).mockImplementation(async (entityId) =>
      entityId === 2 ? childEntityDetail() : masterEntityDetail(),
    )
    vi.mocked(fetchEntityLayout).mockImplementation((_entityId, layoutType) => {
      if (layoutType === 'list') return Promise.resolve(LIST_LAYOUT)
      return Promise.resolve({
        ...NEW_LAYOUT,
        schema_json: {
          fields: [{ field: 'items', visible: true, width: 'full' }],
        },
      })
    })
    vi.mocked(fetchRecordDetails).mockResolvedValue({
      details: [makeMasterList()],
    })
    vi.mocked(updateRecordWithDetails)
      .mockRejectedValueOnce(new ApiError(409, '版本冲突', {
        scope: 'master',
        current_update_time: '2026-12-16T10:20:00+08:00',
      }))
      .mockResolvedValue({
        id: 10,
        update_time: '2026-12-16T10:40:00+08:00',
        details: [],
      })
    vi.mocked(fetchRecord).mockResolvedValue({
      id: 10,
      title: '测试记录',
      name: '名称A',
      amount: 100,
      update_time: '2026-12-16T10:20:00+08:00',
    })
    renderPage()
    await screen.findByText('测试记录')

    fireEvent.click(screen.getByRole('button', { name: '详情' }))
    const input = await screen.findByDisplayValue('原明细')
    fireEvent.change(input, { target: { value: '本地修改' } })
    fireEvent.click(screen.getByRole('button', { name: /保存明细/ }))
    expect(await screen.findByText('明细已被其他人修改，本地输入已保留')).toBeTruthy()
    expect(screen.getByDisplayValue('本地修改')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /采用服务端版本/ }))
    await waitFor(() => {
      expect(screen.queryByText('明细已被其他人修改，本地输入已保留')).toBeNull()
    })
    expect(screen.getByDisplayValue('本地修改')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /保存明细/ }))

    await waitFor(() => {
      expect(updateRecordWithDetails).toHaveBeenCalledTimes(2)
      expect(vi.mocked(updateRecordWithDetails).mock.calls[1]?.[3]).toBe(
        '2026-12-16T10:20:00+08:00',
      )
    })
  })

  it('真实 detail 冲突载荷保留本地输入，并可显式采用服务端行', async () => {
    vi.mocked(fetchEntityDetail).mockImplementation(async (entityId) =>
      entityId === 2 ? childEntityDetail() : masterEntityDetail(),
    )
    vi.mocked(fetchEntityLayout).mockImplementation((_entityId, layoutType) => {
      if (layoutType === 'list') return Promise.resolve(LIST_LAYOUT)
      return Promise.resolve({
        ...NEW_LAYOUT,
        schema_json: {
          fields: [{ field: 'items', visible: true, width: 'full' }],
        },
      })
    })
    let serverItem = '原明细'
    vi.mocked(fetchRecordDetails).mockImplementation(async () => ({
      details: [makeMasterList({
        rows: [{
          id: 201,
          update_time: '2026-12-16T10:20:00+08:00',
          item: serverItem,
        }],
      })],
    }))
    vi.mocked(updateRecordWithDetails).mockImplementationOnce(async () => {
      serverItem = '服务端新值'
      throw new ApiError(409, '版本冲突', {
        scope: 'detail',
        relation_id: 40,
        row_id: 201,
        current_update_time: '2026-12-16T10:20:00+08:00',
      })
    })
    renderPage()
    await screen.findByText('测试记录')

    fireEvent.click(screen.getByRole('button', { name: '详情' }))
    fireEvent.change(await screen.findByDisplayValue('原明细'), {
      target: { value: '本地未保存' },
    })
    fireEvent.click(screen.getByRole('button', { name: '保存明细' }))
    expect(await screen.findByText('明细已被其他人修改，本地输入已保留')).toBeTruthy()
    expect(screen.getByDisplayValue('本地未保存')).toBeTruthy()
    expect(screen.getByText('服务端新值')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /采用服务端版本/ }))
    expect(await screen.findByDisplayValue('服务端新值')).toBeTruthy()
  })

  it('进入子表按 relation_id 分页加载并保留编辑保存能力', async () => {
    vi.mocked(fetchEntityDetail).mockImplementation(async (entityId) =>
      entityId === 2 ? childEntityDetail() : masterEntityDetail(),
    )
    vi.mocked(fetchEntityLayout).mockImplementation((_entityId, layoutType) => {
      if (layoutType === 'list') return Promise.resolve(LIST_LAYOUT)
      return Promise.resolve({
        ...NEW_LAYOUT,
        schema_json: {
          fields: [{ field: 'items', visible: true, width: 'full' }],
        },
      })
    })
    vi.mocked(fetchRecordDetails).mockImplementation(async (_entityId, _recordId, params) => {
      if (params?.relation_id === 40) {
        const page = params.page || 1
        return {
          details: [makeMasterList({
            page,
            limit: 50,
            total: 120,
            rows: [{
              id: 200 + page,
              update_time: '2026-12-16T10:20:00+08:00',
              item: page === 2 ? '第二页明细' : '第一页明细',
            }],
          })],
        }
      }
      return { details: [makeMasterList()] }
    })
    renderPage()
    await screen.findByText('测试记录')

    fireEvent.click(screen.getByRole('button', { name: '详情' }))
    const enterButton = await screen.findByRole('button', { name: '进入子表' })
    await waitFor(() => expect(enterButton).toHaveProperty('disabled', false))
    fireEvent.click(enterButton)
    await waitFor(() => {
      expect(fetchRecordDetails).toHaveBeenCalledWith(1, 10, {
        relation_id: 40,
        page: 1,
        limit: 50,
      })
    })
    expect(await screen.findByRole('button', { name: '保存当前页明细' })).toBeTruthy()
    expect(
      screen.getAllByRole('button', { name: '刷新最新版本' }).length,
    ).toBeGreaterThanOrEqual(2)

    fireEvent.click(screen.getByTitle('2'))
    await waitFor(() => {
      expect(fetchRecordDetails).toHaveBeenCalledWith(1, 10, {
        relation_id: 40,
        page: 2,
        limit: 50,
      })
    })
    const input = await screen.findByDisplayValue('第二页明细')
    fireEvent.change(input, { target: { value: '第二页修改' } })
    fireEvent.click(screen.getByRole('button', { name: '保存当前页明细' }))
    await waitFor(() => {
      expect(updateRecordWithDetails).toHaveBeenCalledWith(
        1,
        10,
        {},
        '2026-12-16T10:00:00+08:00',
        expect.any(String),
        [{
          relation_id: 40,
          rows: [{
            op: 'update',
            id: 202,
            update_time: '2026-12-16T10:20:00+08:00',
            fields: { item: '第二页修改' },
          }],
        }],
      )
    })
  })

  it('写入成功但回读失败时保留幂等标识，重试复用同一请求号', async () => {
    vi.mocked(fetchEntityDetail).mockImplementation(async (entityId) =>
      entityId === 2 ? childEntityDetail() : masterEntityDetail(),
    )
    vi.mocked(fetchEntityLayout).mockImplementation((_entityId, layoutType) => {
      if (layoutType === 'list') return Promise.resolve(LIST_LAYOUT)
      return Promise.resolve({
        ...NEW_LAYOUT,
        schema_json: {
          fields: [{ field: 'items', visible: true, width: 'full' }],
        },
      })
    })
    vi.mocked(fetchRecordDetails).mockResolvedValue({
      details: [makeMasterList()],
    })
    vi.mocked(fetchRecord)
      .mockRejectedValueOnce(new Error('回读失败'))
      .mockResolvedValue({
        id: 10,
        title: '测试记录',
        name: '名称A',
        amount: 100,
        update_time: '2026-12-16T10:30:00+08:00',
      })
    renderPage()
    await screen.findByText('测试记录')

    fireEvent.click(screen.getByRole('button', { name: '详情' }))
    fireEvent.change(await screen.findByDisplayValue('原明细'), {
      target: { value: '重试修改' },
    })
    fireEvent.click(screen.getByRole('button', { name: /保存明细/ }))
    await waitFor(() => expect(updateRecordWithDetails).toHaveBeenCalledTimes(1))
    expect(await screen.findByText('回读失败')).toBeTruthy()
    expect(screen.getByDisplayValue('重试修改')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /保存明细/ }))
    await waitFor(() => expect(updateRecordWithDetails).toHaveBeenCalledTimes(2))
    const calls = vi.mocked(updateRecordWithDetails).mock.calls
    expect(calls[0]?.[4]).toBe(calls[1]?.[4])
  })

  it('支持关键字搜索，普通字段点击不打开详情，记录编辑通过独立入口', async () => {
    renderPage()
    await screen.findByText('测试记录')

    const search = screen.getByPlaceholderText('搜索标题关键字')
    fireEvent.change(search, { target: { value: '测试' } })
    fireEvent.keyDown(search, { key: 'Enter' })
    await waitFor(() =>
      expect(fetchRecords).toHaveBeenLastCalledWith(1, {
        page: 1,
        limit: 20,
        keyword: '测试',
      }),
    )

    fireEvent.click(screen.getByText('测试记录'))
    expect(screen.queryByText('记录详情：测试记录')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '详情' }))
    expect(await screen.findByText('记录详情：测试记录')).toBeTruthy()
    expect(screen.queryByDisplayValue('测试记录')).toBeNull()
    expect(screen.queryByRole('button', { name: '保存编辑' })).toBeNull()
    expect(updateRecord).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '编辑记录' }))
    expect(await screen.findByText('编辑记录：测试记录')).toBeTruthy()
    fireEvent.change(await screen.findByDisplayValue('名称A'), { target: { value: '名称B' } })
    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() =>
      expect(updateRecord).toHaveBeenCalledWith(
        1, 10, { name: '名称B' }, '2026-12-16T10:30:00+08:00',
      ),
    )
  })

  it.each(['名称A', '待处理', '100'])('列表字段 %s 不再提供行内编辑', async (value) => {
    const catalog = makeKanbanCatalog('edit')
    vi.mocked(fetchEntityDetail).mockResolvedValue({
      ...makeDetail(),
      fields: [...FIELDS, STATUS_FIELD],
    })
    vi.mocked(fetchEntityViews).mockResolvedValue({
      ...catalog,
      preferred_view_id: 0,
      views: [],
      default_view: {
        ...catalog.default_view,
        config_json: {
          ...catalog.default_view.config_json,
          fields: ['title', 'name', 'amount', 'status_text'],
        },
        field_access: { title: 'edit', name: 'edit', amount: 'edit', status_text: 'edit' },
      },
    })
    vi.mocked(fetchEntityLayout).mockImplementation((_id, layoutType) =>
      Promise.resolve(layoutType === 'list' ? {
        ...LIST_LAYOUT,
        schema_json: {
          fields: [...(LIST_LAYOUT.schema_json?.fields || []), { field: 'status_text', visible: true, width: 'third' }],
        },
      } : NEW_LAYOUT),
    )
    vi.mocked(fetchRecords).mockResolvedValue({
      total: 1,
      list: [{ id: 10, title: '测试记录', name: '名称A', amount: 100, status_text: 'open', update_time: '2026-12-16T10:00:00+08:00' }],
    })
    renderPage()
    await screen.findByText('测试记录')
    fireEvent.click(screen.getByText(value))
    expect(screen.queryByText('记录详情：测试记录')).toBeNull()
    expect(screen.queryByRole('button', { name: '保存编辑' })).toBeNull()
    expect(screen.queryByRole('button', { name: '取消编辑' })).toBeNull()
    expect(screen.queryByDisplayValue(value)).toBeNull()
    expect(updateRecord).not.toHaveBeenCalled()
  })

  it('仅管理端配置的列表字段可打开详情，拖选文字复制时不打开', async () => {
    vi.mocked(fetchEntityLayout).mockImplementation((_id, type) => Promise.resolve(type === 'list' ? {
      ...LIST_LAYOUT,
      schema_json: { fields: (LIST_LAYOUT.schema_json?.fields || []).map(item => ({
        ...item, openDetail: item.field === 'name' || item.field === 'amount',
      })) },
    } : NEW_LAYOUT))
    renderPage()
    const name = await screen.findByText('名称A')
    const cell = name.closest('td')
    if (!cell) throw new Error('缺少名称单元格')
    expect(cell).toHaveProperty('tabIndex', 0)
    const selection = window.getSelection()
    if (!selection) throw new Error('缺少文字选择')
    const range = document.createRange()
    range.selectNodeContents(name)
    selection.removeAllRanges()
    selection.addRange(range)
    try {
      fireEvent.click(name)
      expect(screen.queryByText('记录详情：测试记录')).toBeNull()
      expect(selection.toString()).toBe('名称A')
    } finally {
      selection.removeAllRanges()
    }
    fireEvent.click(screen.getByText('测试记录'))
    expect(screen.queryByText('记录详情：测试记录')).toBeNull()
    fireEvent.click(name)
    expect(await screen.findByText('记录详情：测试记录')).toBeTruthy()
  })

  it('配置详情字段可通过键盘打开，未配置字段不会触发', async () => {
    vi.mocked(fetchEntityLayout).mockImplementation((_id, type) => Promise.resolve(type === 'list' ? {
      ...LIST_LAYOUT,
      schema_json: { fields: (LIST_LAYOUT.schema_json?.fields || []).map(item => ({
        ...item, openDetail: item.field === 'amount',
      })) },
    } : NEW_LAYOUT))
    renderPage()
    await screen.findByText('测试记录')
    fireEvent.click(screen.getByText('名称A'))
    expect(screen.queryByText('记录详情：测试记录')).toBeNull()
    const cell = screen.getByText('100').closest('td')
    if (!cell) throw new Error('缺少金额单元格')
    fireEvent.keyDown(cell, { key: 'Enter' })
    expect(await screen.findByText('记录详情：测试记录')).toBeTruthy()
  })

  it('系统字段按布局显隐排序，在详情和编辑中只读且不提交', async () => {
    const record = { id: 10, title: '测试记录', name: '名称A', amount: 100, create_uid: 7, update_uid: 8,
      create_time: '2026-12-16T10:00:00+08:00', update_time: '2026-12-16T10:30:00+08:00',
      __record_system_labels: { create_uid: '测试创建人', update_uid: '测试更新人' } }
    vi.mocked(fetchRecords).mockResolvedValue({ total: 1, list: [record] })
    vi.mocked(fetchRecord).mockResolvedValue(record)
    const displayFields = [
      { field: 'update_uid', visible: true, width: 'full' as const, defaultSort: 'desc' as const },
      { field: 'name', visible: true, width: 'full' as const },
      { field: 'create_uid', visible: true, width: 'full' as const },
      { field: 'id', visible: false, width: 'full' as const },
    ]
    vi.mocked(fetchEntityLayout).mockImplementation((_id, layoutType) => Promise.resolve(layoutType === 'list' ? {
      ...LIST_LAYOUT, schema_json: { system_fields_configured: true, fields: displayFields },
    } : {
      ...NEW_LAYOUT, schema_json: { fields: displayFields },
    }))
    renderPage()
    await screen.findByText('测试更新人')
    const headers = screen.getAllByRole('columnheader').map(el => el.textContent)
    expect(headers).toEqual(['更新人', '名称', '创建人', '操作'])
    await waitFor(() => expect(fetchRecords).toHaveBeenCalledWith(1, { page: 1, limit: 20, keyword: '', sort: '-update_uid' }))
    fireEvent.click(screen.getByRole('button', { name: '详情' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('测试创建人')).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: '编辑记录' }))
    await screen.findByText('编辑记录：测试记录')
    expect(await screen.findAllByText('测试更新人')).toHaveLength(2)
    expect(screen.queryByDisplayValue('测试更新人')).toBeNull()
    fireEvent.change(await screen.findByDisplayValue('名称A'), { target: { value: '名称B' } })
    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() => expect(updateRecord).toHaveBeenCalledWith(1, 10, { name: '名称B' }, record.update_time))
  })

  it('支持删除记录、导出当前筛选数据与导入文件', async () => {
    renderPage()
    await screen.findByText('测试记录')

    fireEvent.click(screen.getByRole('button', { name: '删除' }))
    fireEvent.click(await screen.findByRole('button', { name: /^取\s*消$/ }))
    expect(deleteRecord).not.toHaveBeenCalled()
    expect(screen.queryByText('记录详情：测试记录')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '删除' }))
    fireEvent.click(await screen.findByRole('button', { name: /^确\s*定$/ }))
    await waitFor(() => expect(deleteRecord).toHaveBeenCalledWith(1, 10))

    fireEvent.click(screen.getByRole('button', { name: '导出' }))
    await waitFor(() =>
      expect(exportEntity).toHaveBeenCalledWith(1, { keyword: undefined }),
    )
    expect(saveBlob).toHaveBeenCalledWith(
      expect.any(Blob),
      expect.stringMatching(/^测试实体-.*\.xlsx$/),
    )

    fireEvent.click(screen.getByRole('button', { name: '导入' }))
    expect(await screen.findByText('导入数据：测试实体')).toBeTruthy()
    const input = document.querySelector('input[type="file"]') as HTMLInputElement | null
    expect(input).toBeTruthy()
    const file = new File(['name,amount\n客户A,100'], 'records.csv', { type: 'text/csv' })
    fireEvent.change(input!, { target: { files: [file] } })
    expect(await screen.findByText('records.csv')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '开始导入' }))
    await waitFor(() => expect(importEntity).toHaveBeenCalledWith(1, expect.any(File)))
    expect(await screen.findByText('共处理 1 行，成功 1 行，失败 0 行')).toBeTruthy()
  })

  it('优先打开默认保存视图，读取失败时清空旧数据并展示错误态', async () => {
    const base = makeKanbanCatalog('edit')
    vi.mocked(fetchEntityViews).mockResolvedValue({
      ...base,
      preferred_view_id: 41,
      views: [
        makeSavedView(41, '可用视图'),
        makeSavedView(42, '不可用视图', {
          field_access: { title: 'read', name: 'read', amount: 'read' },
        }),
      ],
    })
    vi.mocked(fetchEntityViewRecords).mockImplementation(async (_entityId, viewId) => {
      if (viewId === 42) throw new Error('视图当前不可用')
      return {
        total: 1,
        list: [
          {
            id: 10,
            title: '可用视图记录',
            name: '名称A',
            create_uid: 1,
            update_time: '2026-12-16T10:00:00+08:00',
          },
        ],
      }
    })
    renderPage()

    expect(await screen.findByText('可用视图记录')).toBeTruthy()
    expect(fetchEntityViewRecords).toHaveBeenCalledWith(1, 41, {
      page: 1,
      limit: 20,
      keyword: '',
    })

    await chooseSelectOption(
      screen.getByRole('combobox', { name: '切换视图' }),
      '不可用视图',
    )
    expect(await screen.findByText('记录加载失败')).toBeTruthy()
    expect(screen.getAllByText('视图当前不可用').length).toBeGreaterThan(0)
    expect(screen.queryByText('可用视图记录')).toBeNull()
  })

  it('默认视图编号失效时回退默认列表且不请求不存在的视图', async () => {
    const base = makeKanbanCatalog('edit')
    vi.mocked(fetchEntityViews).mockResolvedValue({
      ...base,
      preferred_view_id: 9999,
      views: [],
    })
    renderPage()

    expect(await screen.findByText('测试记录')).toBeTruthy()
    expect(fetchRecords).toHaveBeenCalledWith(1, {
      page: 1,
      limit: 20,
      keyword: '',
    })
    expect(fetchEntityViewRecords).not.toHaveBeenCalled()
  })

  it('失效的默认保存视图保持选中，明确选择后才切回默认列表', async () => {
    const base = makeKanbanCatalog('edit')
    vi.mocked(fetchEntityViews).mockResolvedValue({
      ...base,
      preferred_view_id: 42,
      views: [
        makeSavedView(42, '失效默认视图', {
          available: false,
          issues: ['筛选字段 amount 不存在或已停用'],
        }),
      ],
    })
    vi.mocked(fetchEntityViewRecords).mockRejectedValue(new Error('视图当前不可用'))

    renderPage()

    expect(await screen.findByText('记录加载失败')).toBeTruthy()
    expect(fetchEntityViewRecords).toHaveBeenCalledWith(1, 42, {
      page: 1,
      limit: 20,
      keyword: '',
    })
    expect(fetchRecords).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '选择默认视图' }))
    await waitFor(() =>
      expect(fetchRecords).toHaveBeenCalledWith(1, {
        page: 1,
        limit: 20,
        keyword: '',
      }),
    )
  })

  it('视图目录失败或字段只读时列表保持 fail-closed 不可编辑', async () => {
    vi.mocked(fetchEntityViews).mockRejectedValue(new Error('目录不可用'))
    renderPage()
    expect(await screen.findByText('测试记录')).toBeTruthy()
    fireEvent.click(screen.getByText('名称A'))
    expect(screen.queryByDisplayValue('名称A')).toBeNull()
    expect(screen.queryByRole('button', { name: '保存编辑' })).toBeNull()
    expect(updateRecord).not.toHaveBeenCalled()

    cleanup()
    vi.clearAllMocks()
    vi.mocked(fetchEntityDetail).mockResolvedValue(makeDetail())
    vi.mocked(fetchEntityLayout).mockImplementation((_entityId, layoutType) =>
      Promise.resolve(layoutType === 'list' ? LIST_LAYOUT : NEW_LAYOUT),
    )
    vi.mocked(fetchRecords).mockResolvedValue({
      total: 1,
      list: [
        {
          id: 10,
          title: '测试记录',
          name: '名称A',
          amount: 100,
          create_uid: 1,
          update_time: '2026-12-16T10:00:00+08:00',
        },
      ],
    })
    const base = makeKanbanCatalog('edit')
    vi.mocked(fetchEntityViews).mockResolvedValue({
      ...base,
      preferred_view_id: 0,
      views: [],
      default_view: {
        ...base.default_view,
        field_access: { title: 'read', name: 'read', amount: 'read' },
      },
    })
    renderPage()
    expect(await screen.findByText('测试记录')).toBeTruthy()
    fireEvent.click(screen.getByText('名称A'))
    expect(screen.queryByDisplayValue('名称A')).toBeNull()
    expect(screen.queryByRole('button', { name: '保存编辑' })).toBeNull()
    expect(updateRecord).not.toHaveBeenCalled()
  })

  it('看板视图跨页加载全部记录并完整计数', async () => {
    vi.mocked(fetchEntityDetail).mockResolvedValue({
      ...makeDetail(),
      fields: [...FIELDS, STATUS_FIELD],
    })
    vi.mocked(fetchEntityViews).mockResolvedValue(makeKanbanCatalog('edit'))
    const allRows: RecordRow[] = Array.from({ length: 205 }, (_, index) => ({
      id: index + 1,
      title: `看板记录${index + 1}`,
      name: `名称${index + 1}`,
      status_text: 'open',
      update_time: '2026-12-16T10:00:00+08:00',
    }))
    vi.mocked(fetchEntityViewRecords).mockImplementation(async (_entityId, _viewId, params) => {
      const pageNumber = params?.page || 1
      const pageSize = params?.limit || 200
      const start = (pageNumber - 1) * pageSize
      return { total: allRows.length, list: allRows.slice(start, start + pageSize) }
    })
    renderPage()

    const board = await screen.findByLabelText('看板视图', {}, { timeout: 3000 })
    expect(await within(board).findByText('看板记录205', {}, { timeout: 3000 })).toBeTruthy()
    expect(
      within(screen.getByLabelText('看板列 待处理')).getByText('205'),
    ).toBeTruthy()
    expect(fetchEntityViewRecords).toHaveBeenCalledWith(1, 31, {
      page: 1,
      limit: 200,
      keyword: '',
    })
    expect(fetchEntityViewRecords).toHaveBeenCalledWith(1, 31, {
      page: 2,
      limit: 200,
      keyword: '',
    })
  })

  it('日历视图跨页加载全部记录', async () => {
    const board = makeKanbanCatalog('edit')
    const today = new Date().toISOString().slice(0, 10)
    vi.mocked(fetchEntityDetail).mockResolvedValue({
      ...makeDetail(),
      fields: [...FIELDS, DATE_FIELD],
    })
    vi.mocked(fetchEntityViews).mockResolvedValue({
      ...board,
      preferred_view_id: 32,
      views: [
        {
          ...board.views[0],
          id: 32,
          name: '到期日历',
          view_type: 'calendar',
          config_json: {
            fields: ['title', 'name'],
            filter_groups: [],
            sorts: [],
            group_by: [],
            calendar: { date_field: 'due_date' },
          },
          field_access: { title: 'edit', name: 'edit', due_date: 'edit' },
        },
      ],
    })
    const allRows: RecordRow[] = Array.from({ length: 205 }, (_, index) => ({
      id: index + 1,
      title: `日历记录${index + 1}`,
      name: `名称${index + 1}`,
      due_date: today,
      update_time: '2026-12-16T10:00:00+08:00',
    }))
    vi.mocked(fetchEntityViewRecords).mockImplementation(async (_entityId, _viewId, params) => {
      const pageNumber = params?.page || 1
      const pageSize = params?.limit || 200
      const start = (pageNumber - 1) * pageSize
      return { total: allRows.length, list: allRows.slice(start, start + pageSize) }
    })
    renderPage()

    const calendar = await screen.findByLabelText('日历视图', {}, { timeout: 3000 })
    expect(
      await within(calendar).findByText('日历记录205', {}, { timeout: 3000 }),
    ).toBeTruthy()
    expect(fetchEntityViewRecords).toHaveBeenCalledWith(1, 32, {
      page: 2,
      limit: 200,
      keyword: '',
    })
  })

  it('快速切换视图时忽略迟到的旧视图响应', async () => {
    const base = makeKanbanCatalog('edit')
    vi.mocked(fetchEntityViews).mockResolvedValue({
      ...base,
      preferred_view_id: 51,
      views: [makeSavedView(51, '视图甲'), makeSavedView(52, '视图乙')],
    })
    let resolveSlow:
      | ((value: { total: number; list: RecordRow[] }) => void)
      | undefined
    vi.mocked(fetchEntityViewRecords).mockImplementation((_entityId, viewId) => {
      if (viewId === 52) {
        return new Promise((resolve) => {
          resolveSlow = resolve
        })
      }
      return Promise.resolve({
        total: 1,
        list: [
          {
            id: 1,
            title: '视图甲记录',
            update_time: '2026-12-16T10:00:00+08:00',
          },
        ],
      })
    })
    renderPage()

    expect(await screen.findByText('视图甲记录')).toBeTruthy()
    await chooseSelectOption(
      screen.getByRole('combobox', { name: '切换视图' }),
      '视图乙',
    )
    expect(resolveSlow).toBeTruthy()

    await chooseSelectOption(
      screen.getByRole('combobox', { name: '切换视图' }),
      '默认视图',
    )
    expect(await screen.findByText('测试记录')).toBeTruthy()
    resolveSlow?.({
      total: 1,
      list: [
        {
          id: 99,
          title: '迟到的旧视图记录',
          update_time: '2026-12-16T10:00:00+08:00',
        },
      ],
    })
    await waitFor(() => expect(screen.queryByText('迟到的旧视图记录')).toBeNull())
    expect(screen.getByText('测试记录')).toBeTruthy()
  })

  it.each([
    { status: 0 as const, title: '实体尚未发布' },
    { status: 2 as const, title: '实体已下架' },
  ])('状态为 $title 时不加载记录且不展示设计或新增入口', async ({ status, title }) => {
    vi.mocked(fetchEntityDetail).mockResolvedValue(makeDetail(status))
    renderPage()

    expect(await screen.findByText(title)).toBeTruthy()
    expect(fetchEntityLayout).not.toHaveBeenCalled()
    expect(fetchRecords).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: '新增记录' })).toBeNull()
    expect(screen.queryByRole('button', { name: '设计' })).toBeNull()
  })

  it('加载失败展示错误态并可返回应用工作台', async () => {
    vi.mocked(fetchEntityDetail).mockRejectedValue(new Error('实体不存在'))
    renderPage()

    expect(await screen.findByText('实体不存在或暂不可访问')).toBeTruthy()
    expect(screen.queryByRole('button', { name: '设计' })).toBeNull()
    fireEvent.click(screen.getAllByRole('button', { name: '返回工作台' })[0])
    expect(await screen.findByText('应用工作台')).toBeTruthy()
  })

  it('非法实体地址直接展示无效地址状态且不发起详情请求', async () => {
    renderPage('/app/entities/abc')

    expect(await screen.findByText('访问地址无效')).toBeTruthy()
    expect(fetchEntityDetail).not.toHaveBeenCalled()
    expect(fetchRecords).not.toHaveBeenCalled()
  })
})
