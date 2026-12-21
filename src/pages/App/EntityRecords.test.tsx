import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import type { AxiosResponse } from 'axios'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EntityDetailDTO, EntityFieldDTO, EntityLayoutDTO } from '../../api/entity'
import {
  createRecord,
  deleteRecord,
  exportEntity,
  fetchEntityDetail,
  fetchEntityLayout,
  fetchRecords,
  importEntity,
  updateRecord,
} from '../../api/entity'
import { saveBlob } from '../../utils/download'
import EntityRecords from './EntityRecords'

vi.mock('../../api/entity', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/entity')>()
  return {
    ...actual,
    fetchEntityDetail: vi.fn(),
    fetchEntityLayout: vi.fn(),
    fetchRecords: vi.fn(),
    createRecord: vi.fn(),
    deleteRecord: vi.fn(),
    updateRecord: vi.fn(),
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
    vi.mocked(createRecord).mockResolvedValue({ id: 11 })
    vi.mocked(deleteRecord).mockResolvedValue({} as AxiosResponse)
    vi.mocked(updateRecord).mockResolvedValue({} as AxiosResponse)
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
    expect(await screen.findByText('测试记录')).toBeTruthy()

    expect(fetchEntityLayout).toHaveBeenCalledWith(1, 'list')
    expect(fetchEntityLayout).toHaveBeenCalledWith(1, 'new')
    expect(fetchRecords).toHaveBeenCalledWith(1, { page: 1, limit: 20, keyword: '' })

    const headers = screen
      .getAllByRole('columnheader')
      .map((header) => (header.textContent || '').replace(/\s+/g, ''))
    expect(headers.slice(0, 4)).toEqual(['ID', '金额amount', '标题', '名称name'])
    expect(headers.join('|')).not.toContain('隐藏字段')
    expect(headers.join('|')).not.toContain('停用字段')
    expect(screen.queryByRole('button', { name: '设计' })).toBeNull()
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

  it('支持关键字搜索和行内编辑记录', async () => {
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
    const titleInput = await screen.findByDisplayValue('测试记录')
    fireEvent.change(titleInput, { target: { value: '更新标题' } })
    fireEvent.keyDown(titleInput, { key: 'Enter' })
    await waitFor(() =>
      expect(updateRecord).toHaveBeenCalledWith(
        1,
        10,
        { title: '更新标题' },
        '2026-12-16T10:00:00+08:00',
      ),
    )
  })

  it('支持删除记录、导出当前筛选数据与导入文件', async () => {
    renderPage()
    await screen.findByText('测试记录')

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
