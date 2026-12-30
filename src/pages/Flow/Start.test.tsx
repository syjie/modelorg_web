import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type {
  EntityDTO,
  EntityFieldDTO,
  EntityRelationDTO,
} from '../../api/entity'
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

  it('正式发起表单展示页面加载提示并执行字段变更跳转', async () => {
    const detail = makeDetail()
    detail.form_json = {
      rule: [],
      options: {},
      designer: {
        rules: [
          {
            id: 'start_hint',
            name: '发起提示',
            enabled: true,
            priority: 1,
            trigger: 'page_load',
            when: { field: 'reason', op: 'empty' },
            then: [{ target: 'reason', action: 'hint', value: '请填写完整事由' }],
          },
          {
            id: 'start_jump',
            name: '事由跳转',
            enabled: true,
            priority: 2,
            trigger: 'field_change',
            when: { field: 'reason', op: 'eq', value: '跳转' },
            then: [{ target: '', action: 'jump', value: '/app/tasks' }],
          },
        ],
      },
    } as never
    vi.mocked(fetchFlowStartDetail).mockResolvedValue(detail)
    renderPage()

    expect(await screen.findByText('发起流程：费用报销')).toBeTruthy()
    expect((await screen.findByRole('status')).textContent).toContain('请填写完整事由')
    fireEvent.change(inputForLabel('事由'), { target: { value: '跳转' } })
    expect(await screen.findByText('应用任务页')).toBeTruthy()
    expect(createFlowInstance).not.toHaveBeenCalled()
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

  it('关系加载失败时禁止提交并可重试', async () => {
    vi.mocked(fetchFlowStartDetail).mockResolvedValue(makeDetail())
    vi.mocked(fetchEntityDetail).mockRejectedValueOnce(new Error('关系加载失败'))
    renderPage()
    expect(await screen.findByText('关系加载失败')).toBeTruthy()
    expect(screen.queryByText('提交审批')).toBeNull()
    fireEvent.click(screen.getByText('重新加载'))
    expect(await screen.findByText('提交审批')).toBeTruthy()
  })

  it.each(['single', 'empty', 'collapsed'])('子表编辑器使用主从协议提交，明细模式 %s', async (mode) => {
    const masterField: EntityFieldDTO = {
      id: 2,
      entity_id: 10,
      field: 'items',
      type: 'masterDetail',
      label: '费用明细',
      default_source: '',
      sort: 2,
      status: 1,
      is_system: false,
    }
    const childField: EntityFieldDTO = {
      id: 21,
      entity_id: 20,
      field: 'name',
      type: 'input',
      label: '项目',
      validate_json: { required: true },
      default_source: '',
      sort: 1,
      status: 1,
      is_system: false,
    }
    const relation: EntityRelationDTO = {
      id: 31,
      entity_id: 10,
      type: 'master_detail',
      field_id: 2,
      target_entity_id: 20,
      relation_name: '费用明细',
      inverse_relation_name: '主表',
      cascade_delete: false,
      title_field: 'name',
    }
    vi.mocked(fetchFlowStartDetail).mockResolvedValue({
      ...makeDetail(),
      fields: [...FIELDS, masterField],
      ...(mode === 'collapsed' ? { form_json: {
        rule: [
          { type: 'input', field: 'reason', title: '事由', props: {} },
          { type: 'subform', field: 'items', title: '费用明细', props: { related_entity_id: 20 } },
        ],
        options: {},
        designer: { schemaVersion: 1, layout: { version: 1, nodes: [
          { id: 'reason', type: 'field', field: 'reason' },
          { id: 'detail_group', type: 'collapse', title: '费用分组', defaultOpen: true,
            children: [{ id: 'items', type: 'field', field: 'items' }] },
        ] } },
      } as never } : {}),
    })
    vi.mocked(fetchEntityDetail).mockImplementation(async (entityId) => ({
      entity: entityId === 20
        ? { ...ENTITY, id: 20, name: '费用明细', api_name: 'expense_item' }
        : ENTITY,
      fields: entityId === 20 ? [childField] : [...FIELDS, masterField],
      relations: entityId === 10 ? [relation] : [],
      layouts: [],
      acls: [],
      enabled_count: 1,
    }))
    renderPage()
    await screen.findByText('发起流程：费用报销')
    fireEvent.change(inputForLabel('事由'), { target: { value: '出差' } })
    const editor = (await screen.findByText('费用明细')).closest('.master-detail-editor')
    if (!(editor instanceof HTMLElement)) throw new Error('未找到子表编辑器')
    if (mode === 'empty') {
      fireEvent.click(screen.getByRole('button', { name: '提交审批' }))
      await waitFor(() => expect(createFlowInstance).toHaveBeenCalled())
      expect(vi.mocked(createFlowInstance).mock.calls[0][1]).toMatchObject({
        request_id: expect.stringMatching(/.+/), details: [],
      })
      return
    }
    fireEvent.click(within(editor).getByRole('button', { name: /添加明细/ }))
    const rowInput = await within(editor).findByRole('textbox')
    fireEvent.change(rowInput, { target: { value: '交通费' } })
    if (mode === 'collapsed') {
      expect(editor.closest('[data-layout-node="detail_group"]')).toBeTruthy()
      const add = within(editor).getByRole('button', { name: /添加明细/ })
      fireEvent.click(add)
      fireEvent.change(within(editor).getAllByRole('textbox')[1], { target: { value: '住宿费' } })
      fireEvent.click(add)
      const third = within(editor).getAllByRole('textbox')[2]
      fireEvent.click(screen.getByText('费用分组'))
      fireEvent.click(screen.getByRole('button', { name: '提交审批' }))
      await waitFor(() => expect(document.activeElement).toBe(third))
      expect(createFlowInstance).not.toHaveBeenCalled()
      return
    }
    fireEvent.click(screen.getByRole('button', { name: '提交审批' }))

    await waitFor(() => expect(createFlowInstance).toHaveBeenCalled())
    const payload = vi.mocked(createFlowInstance).mock.calls[0][1]
    expect(payload.data).toEqual({ reason: '出差' })
    expect(payload.draft).toBe(false)
    expect(payload.request_id).toEqual(expect.any(String))
    expect(payload.details).toEqual([{
      relation_id: 31,
      rows: [{
        op: 'create',
        client_row_id: expect.any(String),
        fields: { name: '交通费' },
      }],
    }])
  })

  it('按容器布局顺序递归渲染字段，并保持扁平字段定义只绑定一次', async () => {
    const noteField: EntityFieldDTO = {
      id: 3,
      entity_id: 10,
      field: 'note',
      type: 'input',
      label: '补充说明',
      default_source: '',
      sort: 2,
      status: 1,
      is_system: false,
    }
    vi.mocked(fetchFlowStartDetail).mockResolvedValue({
      ...makeDetail(),
      fields: [...FIELDS, noteField],
      form_json: {
        rule: [
          { type: 'input', field: 'reason', title: '事由', props: {} },
          { type: 'input', field: 'note', title: '补充说明', props: {} },
        ],
        options: {},
        designer: {
          schemaVersion: 1,
          layout: {
            version: 1,
            nodes: [{
              id: 'layout_group',
              type: 'group',
              title: '容器分组',
              children: [{
                id: 'layout_grid',
                type: 'grid',
                children: [
                  { id: 'layout_note', type: 'field', field: 'note', span: 12 },
                  { id: 'layout_reason', type: 'field', field: 'reason', span: 12 },
                ],
              }],
            }],
          },
        },
      } as never,
    })
    renderPage()

    await screen.findByText('发起流程：费用报销')
    const noteLabel = screen.getByText('补充说明')
    const reasonLabel = screen.getByText('事由')
    expect(screen.getByText('容器分组')).toBeTruthy()
    expect(
      noteLabel.compareDocumentPosition(reasonLabel) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(screen.getAllByText('事由')).toHaveLength(1)
  })

  it('非法布局元数据回退为原始字段顺序', async () => {
    const noteField: EntityFieldDTO = {
      id: 3,
      entity_id: 10,
      field: 'note',
      type: 'input',
      label: '补充说明',
      default_source: '',
      sort: 2,
      status: 1,
      is_system: false,
    }
    vi.mocked(fetchFlowStartDetail).mockResolvedValue({
      ...makeDetail(),
      fields: [...FIELDS, noteField],
      form_json: {
        rule: [
          { type: 'input', field: 'reason', title: '事由', props: {} },
          { type: 'input', field: 'note', title: '补充说明', props: {} },
        ],
        options: {},
        designer: {
          schemaVersion: 1,
          layout: {
            version: 1,
            nodes: [{ id: 'invalid', type: 'unknown' }],
          },
        },
      } as never,
    })
    renderPage()

    await screen.findByText('发起流程：费用报销')
    expect(document.querySelector('.form-layout-root')).toBeNull()
    const note = screen.getByText('补充说明')
    const reason = screen.getByText('事由')
    expect(
      reason.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('发起校验失败时展开折叠错误并支持重复提交重新定位', async () => {
    const noteField: EntityFieldDTO = {
      id: 3,
      entity_id: 10,
      field: 'note',
      type: 'input',
      label: '补充说明',
      default_source: '',
      sort: 2,
      status: 1,
      is_system: false,
      validate_json: { required: true },
    }
    vi.mocked(fetchFlowStartDetail).mockResolvedValue({
      ...makeDetail(),
      fields: [...FIELDS, noteField],
      form_json: {
        rule: [
          { type: 'input', field: 'reason', title: '事由', props: {} },
          { type: 'input', field: 'note', title: '补充说明', props: {} },
        ],
        options: {},
        designer: {
          schemaVersion: 1,
          layout: {
            version: 1,
            nodes: [
              { id: 'field_reason', type: 'field', field: 'reason' },
              {
                id: 'required_collapse',
                type: 'collapse',
                title: '补充信息',
                defaultOpen: false,
                children: [{ id: 'field_note', type: 'field', field: 'note' }],
              },
            ],
          },
        },
      } as never,
    })
    renderPage()
    await screen.findByText('发起流程：费用报销')

    fireEvent.click(screen.getByRole('button', { name: '提交审批' }))
    await waitFor(() => {
      expect(document.querySelector(
        '[data-layout-node="required_collapse"] .ant-collapse-item-active',
      )?.textContent).toContain('补充信息')
    })
    const noteInput = document.querySelector<HTMLInputElement>(
      '[data-form-field="note"] input',
    )
    expect(noteInput).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(noteInput))
    expect(createFlowInstance).not.toHaveBeenCalled()

    fireEvent.click(screen.getByText('补充信息'))
    await waitFor(() => {
      expect(document.querySelector(
        '[data-layout-node="required_collapse"] .ant-collapse-item-active',
      )).toBeNull()
    })
    fireEvent.click(screen.getByRole('button', { name: '提交审批' }))
    await waitFor(() => {
      expect(document.querySelector(
        '[data-layout-node="required_collapse"] .ant-collapse-item-active',
      )?.textContent).toContain('补充信息')
    })
    expect(createFlowInstance).not.toHaveBeenCalled()
  })
})
