import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EntityDTO, EntityFieldDTO } from '../../api/entity'
import { fetchEntityDetail } from '../../api/entity'
import type { FlowDefinitionDetailDTO, FlowInstanceDetailDTO } from '../../api/workflow'
import {
  createFlowInstance,
  fetchFlowDefinitionDetail,
  fetchFlowStartDetail,
} from '../../api/workflow'
import FlowStart from './Start'

vi.mock('../../api/entity', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/entity')>()
  return {
    ...actual,
    fetchEntityDetail: vi.fn(),
  }
})

vi.mock('../../api/workflow', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/workflow')>()
  return {
    ...actual,
    fetchFlowStartDetail: vi.fn(),
    fetchFlowDefinitionDetail: vi.fn(),
    createFlowInstance: vi.fn(),
  }
})

const ENTITY: EntityDTO = {
  id: 10,
  name: '报销单',
  api_name: 'expense_form',
  title_field: 'reason',
  acl_mode: 'all',
  status: 1,
  version: 1,
  is_system: false,
  remark: '',
  create_uid: 1,
  update_uid: 1,
  create_time: '2026-12-16T09:00:00+08:00',
  update_time: '2026-12-16T09:00:00+08:00',
}

const FIELDS: EntityFieldDTO[] = [
  {
    id: 1,
    entity_id: 10,
    field: 'reason',
    type: 'input',
    label: '事由',
    default_source: '',
    sort: 1,
    status: 1,
    is_system: false,
  },
]

function makeDetail(status: 0 | 1 | 2 = 1): FlowDefinitionDetailDTO {
  return {
    definition: {
      id: 1,
      name: '费用报销',
      api_name: 'expense_approval',
      form_mode: 'reference',
      entity_id: 10,
      status,
      version: 1,
      icon: 'account_tree',
      description: '费用报销审批',
      create_uid: 1,
      update_uid: 1,
      create_time: '2026-12-16T09:00:00+08:00',
      update_time: '2026-12-16T09:00:00+08:00',
    },
    entity: ENTITY,
    fields: FIELDS,
    nodes: [],
    layouts: [],
  }
}

function makeInstanceDetail(detail: FlowDefinitionDetailDTO, instanceId: number): FlowInstanceDetailDTO {
  return {
    instance: {
      id: instanceId,
      flow_id: detail.definition.id,
      flow_name: detail.definition.name,
      entity_id: ENTITY.id,
      record_id: 1,
      title: '费用报销',
      status: 1,
      current_node_key: 'start',
      current_node_name: '发起',
      applicant_uid: 1,
      applicant_dept_id: 1,
      paused: false,
      pause_reason: '',
      version: 1,
      create_time: '2026-12-16T10:00:00+08:00',
      update_time: '2026-12-16T10:00:00+08:00',
    },
    flow: detail.definition,
    nodes: [],
    entity: ENTITY,
    fields: FIELDS,
    relations: [],
    record: null,
    tasks: [],
    comments: [],
    ccs: [],
    logs: [],
    current_tasks: [],
    permissions: {
      can_handle: false,
      can_approve: false,
      can_reject: false,
      can_withdraw: false,
      can_resubmit: false,
      can_pause: false,
      can_urge: false,
      can_close: false,
    },
  }
}

function renderPage(initialEntry = '/app/flows/1/start') {
  return render(
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/app/flows/:id/start" element={<FlowStart />} />
            <Route path="/app/tasks" element={<div>应用任务页</div>} />
            <Route path="/app/instances/:id" element={<div>应用实例详情页</div>} />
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

describe('应用端流程发起页 /app/flows/:id/start', () => {
  beforeEach(() => {
    vi.mocked(fetchFlowStartDetail).mockResolvedValue(makeDetail())
    vi.mocked(fetchEntityDetail).mockResolvedValue({
      entity: ENTITY,
      fields: FIELDS,
      relations: [],
      layouts: [],
      acls: [],
      enabled_count: 1,
    })
    vi.mocked(createFlowInstance).mockResolvedValue(makeInstanceDetail(makeDetail(), 99))
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('使用运行态详情接口发起流程并跳转应用端实例详情', async () => {
    renderPage()
    expect(await screen.findByText('发起流程：费用报销')).toBeTruthy()
    expect(fetchFlowStartDetail).toHaveBeenCalledWith(1)
    expect(fetchFlowDefinitionDetail).not.toHaveBeenCalled()

    fireEvent.change(inputForLabel('事由'), {
      target: { value: '出差' },
    })
    fireEvent.click(screen.getByRole('button', { name: '提交审批' }))

    await waitFor(() =>
      expect(createFlowInstance).toHaveBeenCalledWith(1, {
        data: { reason: '出差' },
        draft: false,
      }),
    )
    expect(await screen.findByText('应用实例详情页')).toBeTruthy()
  })

  it('返回任务跳转应用端任务页而非流程设计页', async () => {
    renderPage()
    expect(await screen.findByText('发起流程：费用报销')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '返回任务' }))
    expect(await screen.findByText('应用任务页')).toBeTruthy()
  })

  it('未发布流程展示不可发起状态且不提供设计入口', async () => {
    vi.mocked(fetchFlowStartDetail).mockResolvedValue(makeDetail(0))
    renderPage()

    expect(await screen.findByText('流程当前状态为「草稿」，暂不可发起')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /设计/ })).toBeNull()
    expect(screen.queryByText(/前往流程设计/)).toBeNull()
  })

  it('加载失败时仅提供应用端返回入口', async () => {
    vi.mocked(fetchFlowStartDetail).mockRejectedValue(new Error('流程未发布'))
    renderPage()

    expect(await screen.findByText('流程加载失败')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /设计/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '返回任务列表' }))
    expect(await screen.findByText('应用任务页')).toBeTruthy()
  })

  it('非法流程地址不请求运行态详情', async () => {
    renderPage('/app/flows/abc/start')

    expect(await screen.findByText('访问地址无效')).toBeTruthy()
    expect(fetchFlowStartDetail).not.toHaveBeenCalled()
  })
})
