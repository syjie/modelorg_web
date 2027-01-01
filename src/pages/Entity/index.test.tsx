import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EntityListItem } from '../../api/entity'
import { createEntity, fetchEntities } from '../../api/entity'
import EntityList from './index'
import * as designTranslation from '../../utils/designTranslation'

vi.mock('../../api/entity', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../api/entity')>(),
  fetchEntities: vi.fn(), createEntity: vi.fn(),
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
function renderPage(initialEntry = '/admin/entities') {
  return render(<ConfigProvider locale={zhCN}><AntdApp><MemoryRouter initialEntries={[initialEntry]}><Routes>
    <Route path="/admin/entities" element={<EntityList />} />
    <Route path="/admin/entities/:id" element={<DesignRoute />} />
    <Route path="/admin/entities/import" element={<div>从表格新建页面</div>} />
  </Routes></MemoryRouter></AntdApp></ConfigProvider>)
}

describe('实体管理所见即所得入口', () => {
  beforeEach(() => {
    vi.mocked(fetchEntities).mockResolvedValue({ total: 1, list: [entity] })
    vi.mocked(createEntity).mockResolvedValue({ ...entity, id: 2, status: 0 })
    window.sessionStorage.clear()
  })
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.clearAllMocks() })

  it('五列管理表仅请求当前筛选，并展示未发布修订', async () => {
    renderPage()
    await screen.findByText('客户')
    expect(screen.getAllByRole('columnheader').map(item => item.textContent)).toEqual(['实体名称', 'API Name', '状态', '最近修改', '操作'])
    expect(screen.getByText('有未发布修改')).toBeTruthy()
    expect(vi.mocked(fetchEntities)).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: '导出' })).toBeNull()
  })

  it('设计操作和名称链接进入同一画布并保留查询条件', async () => {
    renderPage('/admin/entities?keyword=客户&status=1&page=2&limit=10')
    await screen.findByText('客户')
    expect(vi.mocked(fetchEntities)).toHaveBeenCalledWith({ page: 2, limit: 10, keyword: '客户', status: 1 })
    fireEvent.click(screen.getByRole('button', { name: '设计' }))
    expect(await screen.findByText('实体设计页')).toBeTruthy()
    expect(screen.getByTestId('location-search').textContent).toBe('?keyword=%E5%AE%A2%E6%88%B7&status=1&page=2&limit=10')
    expect(JSON.parse(sessionStorage.getItem('modelorg:entity-list-return') || '{}').query).toContain('page=2')
  })

  it('两项新建字段按词表生成名称，手填后不自动覆盖', async () => {
    renderPage()
    await screen.findByText('客户')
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
  it('未知中文失焦后自动填充英文名称及编码，保存译文', async () => {
    vi.spyOn(designTranslation, 'translateDesignText').mockResolvedValue({ text: 'Inspection record', code: 'inspection_record' })
    renderPage()
    await screen.findByText('客户')
    fireEvent.click(screen.getByRole('button', { name: '新建实体' }))
    const name = await screen.findByLabelText('实体名称')
    fireEvent.change(name, { target: { value: '巡检记录' } })
    fireEvent.blur(name)
    await waitFor(() => expect((screen.getByLabelText('API Name') as HTMLInputElement).value).toBe('inspection_record'))
    expect((screen.getByLabelText('英文名称') as HTMLInputElement).value).toBe('Inspection record')
    fireEvent.click(screen.getByRole('button', { name: '创建并设计' }))
    await waitFor(() => expect(createEntity).toHaveBeenCalledWith({
      name: '巡检记录', api_name: 'inspection_record', labels_json: { en: 'Inspection record' },
    }))
  })

})
