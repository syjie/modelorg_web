import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EntityListItem } from '../../api/entity'
import {
  downloadImportTemplate,
  exportEntity,
  fetchEntities,
  importEntity,
} from '../../api/entity'
import { saveBlob } from '../../utils/download'
import EntityList from './index'

vi.mock('../../api/entity', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/entity')>()
  return {
    ...actual,
    fetchEntities: vi.fn(),
    exportEntity: vi.fn(),
    downloadImportTemplate: vi.fn(),
    importEntity: vi.fn(),
  }
})

vi.mock('../../utils/download', () => ({
  saveBlob: vi.fn(),
}))

const entity: EntityListItem = {
  id: 1,
  name: '客户',
  api_name: 'customer',
  title_field: 'title',
  acl_mode: 'all',
  status: 1,
  version: 1,
  is_system: false,
  remark: '',
  create_uid: 1,
  update_uid: 1,
  create_time: '2026-12-16T09:00:00+08:00',
  update_time: '2026-12-16T09:00:00+08:00',
  field_count: 3,
}

function renderPage() {
  return render(
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <MemoryRouter initialEntries={['/entity']}>
          <Routes>
            <Route path="/entity" element={<EntityList />} />
            <Route path="/entity/:id" element={<div>实体设计页</div>} />
          </Routes>
        </MemoryRouter>
      </AntdApp>
    </ConfigProvider>,
  )
}

describe('实体列表导入导出入口', () => {
  beforeEach(() => {
    vi.mocked(fetchEntities).mockResolvedValue({ total: 1, list: [entity] })
    vi.mocked(exportEntity).mockResolvedValue(new Blob(['xlsx']))
    vi.mocked(downloadImportTemplate).mockResolvedValue(new Blob(['template']))
    vi.mocked(importEntity).mockResolvedValue({
      total: 2,
      success: 1,
      failed: [{ row: 2, error: '名称必填' }],
      record_ids: [5],
    })
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('导出实体数据并下载导入模板', async () => {
    renderPage()
    expect(await screen.findByText('客户')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '导出' }))
    await waitFor(() =>
      expect(exportEntity).toHaveBeenCalledWith(1, { keyword: undefined }),
    )
    expect(saveBlob).toHaveBeenCalledWith(
      expect.any(Blob),
      expect.stringMatching(/^客户-.*\.xlsx$/),
    )

    fireEvent.click(screen.getByRole('button', { name: '下载模板' }))
    await waitFor(() => expect(downloadImportTemplate).toHaveBeenCalledWith(1))
    expect(saveBlob).toHaveBeenCalledWith(expect.any(Blob), '客户-导入模板.xlsx')
  })

  it('导入 xlsx/csv 并展示成功与失败行', async () => {
    renderPage()
    await screen.findByText('客户')

    fireEvent.click(screen.getByRole('button', { name: '导入' }))
    expect(await screen.findByText('导入数据：客户')).toBeTruthy()

    const input = document.querySelector('input[type="file"]') as HTMLInputElement | null
    expect(input).toBeTruthy()
    const file = new File(['name,amount\n客户A,100'], 'customers.csv', { type: 'text/csv' })
    fireEvent.change(input!, { target: { files: [file] } })
    expect(await screen.findByText('customers.csv')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '开始导入' }))
    await waitFor(() =>
      expect(importEntity).toHaveBeenCalledWith(1, expect.any(File)),
    )
    expect(await screen.findByText('共处理 2 行，成功 1 行，失败 1 行')).toBeTruthy()
    expect(screen.getByText('名称必填')).toBeTruthy()
  })
})
