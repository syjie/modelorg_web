import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { fetchEntities } from '../../api/entity'
import type { CreateFlowDefinitionResult, FlowDefinitionListItem } from '../../api/workflow'
import {
  createFlowDefinition,
  fetchFlowDefinitions,
  publishFlowDefinition,
} from '../../api/workflow'
import FlowList from './index'

vi.mock('../../api/entity', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/entity')>()
  return {
    ...actual,
    fetchEntities: vi.fn(),
  }
})

vi.mock('../../api/workflow', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/workflow')>()
  return {
    ...actual,
    fetchFlowDefinitions: vi.fn(),
    createFlowDefinition: vi.fn(),
    publishFlowDefinition: vi.fn(),
    offlineFlowDefinition: vi.fn(),
  }
})

const flow: FlowDefinitionListItem = {
  id: 1,
  name: '费用报销',
  api_name: 'expense_approval',
  form_mode: 'reference',
  entity_id: 10,
  status: 0,
  version: 1,
  icon: 'account_tree',
  description: '费用报销审批流程',
  create_uid: 1,
  update_uid: 1,
  create_time: '2026-12-16T09:00:00+08:00',
  update_time: '2026-12-16T09:30:00+08:00',
  entity_name: '报销单',
  node_count: 3,
}

function renderPage() {
  return render(
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <MemoryRouter initialEntries={['/admin/flows']}>
          <Routes>
            <Route path="/admin/flows" element={<FlowList />} />
            <Route path="/admin/flows/:id" element={<div>流程设计页</div>} />
          </Routes>
        </MemoryRouter>
      </AntdApp>
    </ConfigProvider>,
  )
}

describe('流程定义列表 /admin/flows', () => {
  beforeEach(() => {
    vi.mocked(fetchFlowDefinitions).mockResolvedValue({ total: 1, list: [flow] })
    vi.mocked(fetchEntities).mockResolvedValue({ total: 0, list: [] })
    vi.mocked(publishFlowDefinition).mockResolvedValue({ version: 2, status: 1 })
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('加载列表并支持状态筛选、发布与进入设计', async () => {
    renderPage()
    expect(await screen.findByText('费用报销')).toBeTruthy()
    expect(screen.getByText('报销单')).toBeTruthy()
    expect(fetchFlowDefinitions).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1, limit: 20, status: undefined }),
    )

    fireEvent.click(screen.getByRole('button', { name: '发布' }))
    await waitFor(() => expect(publishFlowDefinition).toHaveBeenCalledWith(1))

    fireEvent.click(screen.getByRole('button', { name: '已发布' }))
    await waitFor(() =>
      expect(fetchFlowDefinitions).toHaveBeenCalledWith(
        expect.objectContaining({ status: 1, page: 1 }),
      ),
    )

    fireEvent.click(screen.getByRole('button', { name: '设计' }))
    expect(await screen.findByText('流程设计页')).toBeTruthy()
  })

  it('自建表单模式新建流程时提交初始字段配置', async () => {
    const createdResult: CreateFlowDefinitionResult = {
      definition: { ...flow, id: 2, name: '报销审批', form_mode: 'self' },
      entity: {
        id: 11,
        name: '报销审批',
        api_name: 'flow_private_expense_flow',
        title_field: 'title',
        acl_mode: 'all',
        status: 1,
        version: 1,
        is_system: true,
        remark: '',
        create_uid: 1,
        update_uid: 1,
        create_time: '2026-12-16T10:00:00+08:00',
        update_time: '2026-12-16T10:00:00+08:00',
      },
      fields: [],
      nodes: [],
    }
    vi.mocked(createFlowDefinition).mockResolvedValue(createdResult)

    renderPage()
    await screen.findByText('费用报销')
    fireEvent.click(screen.getByRole('button', { name: '新建流程' }))

    fireEvent.change(await screen.findByPlaceholderText('如：费用报销审批'), {
      target: { value: '报销审批' },
    })
    expect(screen.queryByLabelText('API 名称')).toBeNull()
    fireEvent.click(screen.getByText('自建表单（生成流程私有实体）'))
    await screen.findByRole('button', { name: '添加字段' })

    fireEvent.click(screen.getByRole('button', { name: '添加字段' }))
    fireEvent.change(await screen.findByPlaceholderText('中文名，如：报销金额'), {
      target: { value: '金额' },
    })
    fireEvent.change(screen.getByPlaceholderText('字段名，如：amount'), {
      target: { value: 'amount' },
    })

    fireEvent.click(screen.getByRole('button', { name: /确\s*定/ }))
    await waitFor(() =>
      expect(createFlowDefinition).toHaveBeenCalledWith(
        expect.objectContaining({
          name: '报销审批',
          form_mode: 'self',
          fields: [
            expect.objectContaining({
              field: 'amount',
              label: '金额',
              type: 'input',
            }),
          ],
        }),
      ),
    )
  })

  it('管理端流程列表不展示运行发起入口', async () => {
    vi.mocked(fetchFlowDefinitions).mockResolvedValue({
      total: 1,
      list: [{ ...flow, status: 1 }],
    })
    renderPage()

    expect(await screen.findByText('费用报销')).toBeTruthy()
    expect(screen.queryByRole('button', { name: '发起' })).toBeNull()
    expect(screen.queryByRole('button', { name: '发起流程' })).toBeNull()
    expect(screen.getByRole('button', { name: /^下\s*架$/ })).toBeTruthy()
  })

  it('新建流程弹窗遇到空实体列表时正常展示表单', async () => {
    vi.mocked(fetchEntities).mockResolvedValue({
      total: 0,
      list: null as unknown as [],
    })
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: '新建流程' }))

    expect(await screen.findByPlaceholderText('如：费用报销审批')).toBeTruthy()
    await waitFor(() => expect(document.getElementById('entity_id')).toBeTruthy())
  })
})
