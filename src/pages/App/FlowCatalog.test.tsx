import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'

import { fetchRuntimeFlowDefinitions, type FlowDefinitionListItem } from '../../api/workflow'
import FlowCatalog from './FlowCatalog'

vi.mock('../../api/workflow', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../api/workflow')>(),
  fetchRuntimeFlowDefinitions: vi.fn(),
}))

afterEach(() => { cleanup(); vi.clearAllMocks() })

it('固定流程目录请求应用端流程，并可进入发起页', async () => {
  const flow: FlowDefinitionListItem = {
    id: 8, name: '采购申请', api_name: 'purchase', form_mode: 'reference', entity_id: 1,
    status: 1, version: 1, icon: 'account_tree', description: '采购审批', create_uid: 1, update_uid: 1,
    create_time: '', update_time: '', entity_name: '采购单', node_count: 3,
  }
  vi.mocked(fetchRuntimeFlowDefinitions).mockResolvedValue({ total: 1, list: [flow] })
  render(<ConfigProvider locale={zhCN}><AntdApp><MemoryRouter initialEntries={['/app/flows']}><Routes>
    <Route path="/app/flows" element={<FlowCatalog />} />
    <Route path="/app/flows/:id/start" element={<div>流程发起页</div>} />
  </Routes></MemoryRouter></AntdApp></ConfigProvider>)
  expect(await screen.findByText('采购申请')).toBeTruthy()
  await waitFor(() => expect(fetchRuntimeFlowDefinitions).toHaveBeenCalledWith({ page: 1, limit: 20, keyword: '' }))
  fireEvent.click(screen.getByRole('button', { name: /发\s*起/ }))
  expect(await screen.findByText('流程发起页')).toBeTruthy()
})
