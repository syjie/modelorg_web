import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type {
  EntityFieldDTO,
  EntityRelationDTO,
  MasterDetailListDTO,
} from '../../api/entity'
import { defaultMasterDetailSubtableConfig } from '../../utils/subtableConfig'
import { fetchRecordDetails } from '../../api/entity'
import { ApiError } from '../../api/http'
import type { FlowInstanceDetailDTO, FlowInstancePermissions } from '../../api/workflow'
import {
  approveFlowTask,
  fetchFlowInstanceDetail,
  resubmitFlowInstance,
} from '../../api/workflow'
import InstanceDetail from './Detail'

vi.mock('../../api/workflow', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/workflow')>()
  return {
    ...actual,
    fetchFlowInstanceDetail: vi.fn(),
    approveFlowTask: vi.fn(),
    resubmitFlowInstance: vi.fn(),
  }
})

vi.mock('../../api/entity', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/entity')>()
  return {
    ...actual,
    fetchRecordDetails: vi.fn(),
  }
})

const allPermissions: FlowInstancePermissions = {
  can_handle: true,
  can_approve: true,
  can_reject: true,
  can_withdraw: false,
  can_resubmit: false,
  can_pause: true,
  can_urge: true,
  can_close: true,
}

const masterDetailField: EntityFieldDTO = {
  id: 3,
  entity_id: 10,
  field: 'items',
  type: 'masterDetail',
  label: '费用明细',
  default_source: '',
  sort: 3,
  status: 1,
  is_system: false,
}

const masterDetailRelation: EntityRelationDTO = {
  id: 41,
  entity_id: 10,
  type: 'master_detail',
  field_id: 3,
  target_entity_id: 20,
  relation_name: '费用明细',
  inverse_relation_name: '报销单',
  cascade_delete: false,
  title_field: 'item',
}

function makeMasterDetailList(
  overrides: Partial<MasterDetailListDTO> = {},
): MasterDetailListDTO {
  return {
    relation_id: 41,
    field: 'items',
    target_entity_id: 20,
    target_entity_name: '费用明细',
    title_field: 'item',
    fields: [{
      id: 21,
      entity_id: 20,
      field: 'item',
      type: 'input',
      label: '项目',
      default_source: '',
      sort: 1,
      status: 1,
      is_system: false,
    }],
    field_access: { item: 'edit' },
    rows: [],
    total: 0,
    page: 1,
    limit: 200,
    row_version_field: 'update_time',
    subtable: defaultMasterDetailSubtableConfig(),
    ...overrides,
  }
}

function makeDetail(overrides: {
  status?: FlowInstanceDetailDTO['instance']['status']
  permissions?: Partial<FlowInstancePermissions>
} = {}): FlowInstanceDetailDTO {
  const status = overrides.status ?? 1
  return {
    instance: {
      id: 101,
      flow_id: 1,
      flow_name: '费用报销',
      entity_id: 10,
      record_id: 88,
      title: '差旅报销申请',
      status,
      current_node_key: 'approval_1',
      current_node_name: '部门审批',
      applicant_uid: 7,
      applicant_name: '张伟',
      applicant_dept_id: 3,
      paused: false,
      pause_reason: '',
      version: 1,
      create_time: '2026-12-16T10:00:00+08:00',
      update_time: '2026-12-16T10:05:00+08:00',
    },
    flow: {
      id: 1,
      name: '费用报销',
      api_name: 'expense_approval',
      form_mode: 'reference',
      entity_id: 10,
      status: 1,
      version: 1,
      icon: 'account_tree',
      description: '',
      create_uid: 1,
      update_uid: 1,
      create_time: '2026-12-16T09:00:00+08:00',
      update_time: '2026-12-16T09:00:00+08:00',
    },
    nodes: [
      { node_key: 'start', name: '发起', type: 'start', sort: 0 },
      { node_key: 'approval_1', name: '部门审批', type: 'approval', sort: 1 },
      { node_key: 'end', name: '结束', type: 'end', sort: 2 },
    ],
    entity: {
      id: 10,
      name: '报销单',
      api_name: 'expense_form',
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
    },
    fields: [
      {
        id: 1,
        entity_id: 10,
        field: 'amount',
        type: 'number',
        label: '金额',
        default_source: '',
        sort: 1,
        status: 1,
        is_system: false,
      },
      {
        id: 2,
        entity_id: 10,
        field: 'reason',
        type: 'input',
        label: '说明',
        default_source: '',
        sort: 2,
        status: 1,
        is_system: false,
      },
    ],
    relations: [],
    record: {
      id: 88,
      title: '差旅报销记录',
      amount: 1200,
      reason: '出差',
      create_time: '2026-12-16T10:00:00+08:00',
      update_time: '2026-12-16T10:05:00+08:00',
    },
    tasks: [
      {
        id: 501,
        instance_id: 101,
        node_key: 'approval_1',
        node_name: '部门审批',
        assignee_uid: 9,
        assignee_name: '李经理',
        status: 0,
        comment: '',
        urged_count: 0,
        is_current: true,
        create_time: '2026-12-16T10:00:00+08:00',
        update_time: '2026-12-16T10:00:00+08:00',
      },
    ],
    comments: [
      {
        id: 1,
        instance_id: 101,
        task_id: 0,
        node_key: 'start',
        uid: 7,
        user_name: '张伟',
        action: 'comment',
        content: '请尽快审批',
        create_time: '2026-12-16T10:01:00+08:00',
      },
    ],
    ccs: [
      {
        id: 1,
        instance_id: 101,
        node_key: 'start',
        uid: 12,
        user_name: '王芳',
        is_read: false,
        create_time: '2026-12-16T10:00:00+08:00',
      },
    ],
    logs: [
      {
        id: 1,
        instance_id: 101,
        action: 'submit',
        node_key: 'start',
        uid: 7,
        user_name: '张伟',
        content: '提交审批',
        create_time: '2026-12-16T10:00:00+08:00',
      },
    ],
    current_tasks: [
      {
        id: 501,
        instance_id: 101,
        node_key: 'approval_1',
        node_name: '部门审批',
        assignee_uid: 9,
        assignee_name: '李经理',
        status: 0,
        comment: '',
        urged_count: 0,
        is_current: true,
        create_time: '2026-12-16T10:00:00+08:00',
        update_time: '2026-12-16T10:00:00+08:00',
      },
    ],
    permissions: { ...allPermissions, ...overrides.permissions },
  }
}

function renderPage() {
  return render(
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <MemoryRouter initialEntries={['/app/instances/101']}>
          <Routes>
            <Route path="/app/instances/:id" element={<InstanceDetail />} />
            <Route path="/app/tasks" element={<div>任务列表页</div>} />
          </Routes>
        </MemoryRouter>
      </AntdApp>
    </ConfigProvider>,
  )
}

function detailWithRequiredCollapse(
  status: FlowInstanceDetailDTO['instance']['status'] = 1,
): FlowInstanceDetailDTO {
  const detail = makeDetail({
    status,
    permissions: status === 3 ? { can_resubmit: true } : {},
  })
  const noteField: EntityFieldDTO = {
    id: 3,
    entity_id: 10,
    field: 'note',
    type: 'input',
    label: '补充说明',
    default_source: '',
    sort: 3,
    status: 1,
    is_system: false,
    validate_json: { required: true },
  }
  return {
    ...detail,
    fields: [...detail.fields, noteField],
    flow: {
      ...detail.flow,
      form_json: {
        rule: [
          { type: 'number', field: 'amount', title: '金额', props: {} },
          { type: 'input', field: 'reason', title: '说明', props: {} },
          { type: 'input', field: 'note', title: '补充说明', props: {} },
        ],
        options: {},
        designer: {
          schemaVersion: 1,
          layout: {
            version: 1,
            nodes: [
              { id: 'field_amount', type: 'field', field: 'amount' },
              { id: 'field_reason', type: 'field', field: 'reason' },
              {
                id: 'required_collapse',
                type: 'collapse',
                title: '审批补充信息',
                defaultOpen: false,
                children: [{ id: 'field_note', type: 'field', field: 'note' }],
              },
            ],
          },
        },
      } as never,
    },
  }
}

describe('流程实例详情 /app/instances/:id', () => {
  beforeEach(() => {
    vi.mocked(fetchFlowInstanceDetail).mockResolvedValue(makeDetail())
    vi.mocked(approveFlowTask).mockResolvedValue(makeDetail())
    vi.mocked(resubmitFlowInstance).mockResolvedValue(makeDetail())
    vi.mocked(fetchRecordDetails).mockResolvedValue({ details: [makeMasterDetailList()] })
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('展示表单、进度与评论日志，并按权限提交审批意见', async () => {
    renderPage()
    expect(await screen.findByText('差旅报销申请')).toBeTruthy()
    expect(screen.getByText('差旅报销记录')).toBeTruthy()
    expect(screen.getByText('1200')).toBeTruthy()
    expect(screen.getByText('李经理')).toBeTruthy()
    expect(screen.getByText('请尽快审批')).toBeTruthy()
    expect(screen.getByText('提交审批')).toBeTruthy()

    fireEvent.change(screen.getByPlaceholderText('审批意见（可选，同意/驳回/撤回时一并记录）'), {
      target: { value: '同意报销' },
    })
    fireEvent.click(screen.getByRole('button', { name: /同\s*意/ }))

    await waitFor(() =>
      expect(approveFlowTask).toHaveBeenCalledWith(101, 501, { comment: '同意报销' }),
    )
  })

  it('审批表单展示页面加载提示并在字段变更后跳转', async () => {
    const detail = makeDetail()
    detail.flow.form_json = {
      rule: [],
      options: {},
      designer: {
        rules: [
          {
            id: 'approval_hint',
            name: '审批提示',
            enabled: true,
            priority: 1,
            trigger: 'page_load',
            when: { field: 'amount', op: 'gt', value: 1000 },
            then: [{ target: 'reason', action: 'hint', value: '大额需补充说明' }],
          },
          {
            id: 'approval_jump',
            name: '审批跳转',
            enabled: true,
            priority: 2,
            trigger: 'field_change',
            when: { field: 'reason', op: 'eq', value: '跳转' },
            then: [{ target: '', action: 'jump', value: '/app/tasks' }],
          },
        ],
      },
    } as never
    vi.mocked(fetchFlowInstanceDetail).mockResolvedValue(detail)
    renderPage()

    await screen.findByText('差旅报销申请')
    expect((await screen.findByRole('status')).textContent).toContain('大额需补充说明')
    fireEvent.change(screen.getByDisplayValue('出差'), { target: { value: '跳转' } })
    expect(await screen.findByText('任务列表页')).toBeTruthy()
    expect(approveFlowTask).not.toHaveBeenCalled()
  })

  it('退审重提表单展示提示并在字段变更后跳转', async () => {
    const detail = makeDetail({
      status: 3,
      permissions: { can_resubmit: true },
    })
    detail.flow.form_json = {
      rule: [],
      options: {},
      designer: {
        rules: [
          {
            id: 'resubmit_hint',
            name: '重提提示',
            enabled: true,
            priority: 1,
            trigger: 'page_load',
            when: { field: 'amount', op: 'gt', value: 1000 },
            then: [{ target: 'reason', action: 'hint', value: '重提前请核对金额' }],
          },
          {
            id: 'resubmit_jump',
            name: '重提跳转',
            enabled: true,
            priority: 2,
            trigger: 'field_change',
            when: { field: 'reason', op: 'eq', value: '跳转' },
            then: [{ target: '', action: 'jump', value: '/app/tasks' }],
          },
        ],
      },
    } as never
    vi.mocked(fetchFlowInstanceDetail).mockResolvedValue(detail)
    renderPage()

    await screen.findByText('差旅报销申请')
    fireEvent.click(screen.getByRole('button', { name: /重\s*提/ }))
    await screen.findByText('重新提交')
    const modal = screen.getByText('重新提交').closest('.ant-modal') as HTMLElement
    expect(within(modal).getByRole('status').textContent).toContain('重提前请核对金额')
    fireEvent.change(within(modal).getByDisplayValue('出差'), { target: { value: '跳转' } })
    expect(await screen.findByText('任务列表页')).toBeTruthy()
    expect(resubmitFlowInstance).not.toHaveBeenCalled()
  })

  it('无当前节点权限时不展示按钮动作也不执行页面加载跳转', async () => {
    const detail = makeDetail({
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
    })
    detail.flow.form_json = {
      rule: [],
      options: {},
      designer: {
        rules: [
          {
            id: 'denied_jump',
            name: '越权跳转',
            enabled: true,
            priority: 1,
            trigger: 'page_load',
            when: { field: 'amount', op: 'gt', value: 1000 },
            then: [{ target: '', action: 'jump', value: '/app/tasks' }],
          },
          {
            id: 'denied_button',
            name: '越权按钮',
            enabled: true,
            priority: 2,
            trigger: 'button_click',
            when: { field: 'amount', op: 'gt', value: 1000 },
            then: [{ target: 'reason', action: 'set', value: '篡改' }],
          },
        ],
      },
    } as never
    vi.mocked(fetchFlowInstanceDetail).mockResolvedValue(detail)
    renderPage()

    expect(await screen.findByText('差旅报销申请')).toBeTruthy()
    expect(screen.queryByRole('button', { name: '越权按钮' })).toBeNull()
    expect(screen.queryByText('任务列表页')).toBeNull()
  })

  it('展示固定发布版本和父实例关联', async () => {
    const detail = makeDetail()
    detail.instance = {
      ...detail.instance,
      flow_version_id: 301,
      parent_instance_id: 88,
      parent_branch_id: 7,
      parent_execution_id: 9,
      nesting_depth: 2,
    }
    vi.mocked(fetchFlowInstanceDetail).mockResolvedValue(detail)
    renderPage()
    expect(await screen.findByText('#301')).toBeTruthy()
    expect(screen.getByText('#88（嵌套 2 层）')).toBeTruthy()
  })

  it('审批时提交新增明细、幂等请求号与行级临时 ID', async () => {
    vi.mocked(fetchFlowInstanceDetail).mockResolvedValue({
      ...makeDetail(),
      fields: [...makeDetail().fields, masterDetailField],
      relations: [masterDetailRelation],
    })
    renderPage()
    await screen.findByText('差旅报销申请')

    const addButton = await screen.findByRole('button', { name: /添加明细/ })
    const editor = addButton.closest('.master-detail-editor')
    if (!(editor instanceof HTMLElement)) throw new Error('未找到审批明细编辑器')
    fireEvent.click(addButton)
    fireEvent.change(await within(editor).findByRole('textbox'), {
      target: { value: '交通费' },
    })
    fireEvent.click(screen.getByRole('button', { name: /同\s*意/ }))

    await waitFor(() => {
      expect(approveFlowTask).toHaveBeenCalledWith(
        101,
        501,
        expect.objectContaining({
          request_id: expect.any(String),
          details: [{
            relation_id: 41,
            rows: [{
              op: 'create',
              client_row_id: expect.any(String),
              fields: { item: '交通费' },
            }],
          }],
        }),
      )
    })
  })

  it('节点字段策略未列出子表字段时按只读渲染，不提供添加入口', async () => {
    const base = makeDetail()
    vi.mocked(fetchFlowInstanceDetail).mockResolvedValue({
      ...base,
      fields: [...base.fields, masterDetailField],
      relations: [masterDetailRelation],
      nodes: base.nodes.map((node) => node.node_key === 'approval_1'
        ? {
            ...node,
            node_property_json: {
              fieldPrems: [{ fieldId: 'amount', perm: 'E' }],
            },
          }
        : node),
    })
    vi.mocked(fetchRecordDetails).mockResolvedValue({
      details: [makeMasterDetailList()],
    })
    renderPage()
    await screen.findByText('差旅报销申请')

    expect(screen.queryByRole('button', { name: /添加明细/ })).toBeNull()
    expect((screen.getByDisplayValue('出差') as HTMLInputElement).disabled).toBe(true)
  })

  it('审批成功后等待明细重载完成再重置草稿，不保留旧行版本', async () => {
    const base = makeDetail()
    const detail = {
      ...base,
      fields: [...base.fields, masterDetailField],
      relations: [masterDetailRelation],
      nodes: base.nodes.map((node) => node.node_key === 'approval_1'
        ? {
            ...node,
            node_property_json: {
              fieldPrems: [
                { fieldId: 'amount', perm: 'E' },
                { fieldId: 'reason', perm: 'E' },
                { fieldId: 'items', perm: 'E' },
              ],
            },
          }
        : node),
    }
    let submitted = false
    vi.mocked(fetchFlowInstanceDetail).mockResolvedValue(detail)
    vi.mocked(fetchRecordDetails).mockImplementation(async () => ({
      details: [makeMasterDetailList({
        rows: [{
          id: 301,
          update_time: submitted
            ? '2026-12-16T10:30:00+08:00'
            : '2026-12-16T10:00:00+08:00',
          item: submitted ? '最新服务端' : '旧服务端',
        }],
      })],
    }))
    vi.mocked(approveFlowTask).mockImplementation(async () => {
      submitted = true
      return {
        ...detail,
        record: {
          ...detail.record,
          update_time: '2026-12-16T10:30:00+08:00',
        },
      }
    })
    renderPage()
    await screen.findByText('差旅报销申请')
    expect(await screen.findByDisplayValue('旧服务端')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /同\s*意/ }))
    expect(await screen.findByDisplayValue('最新服务端')).toBeTruthy()
    expect(screen.queryByDisplayValue('旧服务端')).toBeNull()
  })

  it('审批主记录冲突采用服务端版本后保留表单、意见与明细草稿并可重试', async () => {
    const base = makeDetail()
    const detail = {
      ...base,
      fields: [...base.fields, masterDetailField],
      relations: [masterDetailRelation],
      nodes: base.nodes.map((node) => node.node_key === 'approval_1'
        ? {
            ...node,
            node_property_json: {
              fieldPrems: [
                { fieldId: 'reason', perm: 'E' },
                { fieldId: 'items', perm: 'E' },
              ],
            },
          }
        : node),
    }
    const conflictTime = '2026-12-16T10:09:00+08:00'
    vi.mocked(fetchFlowInstanceDetail).mockResolvedValue(detail)
    vi.mocked(approveFlowTask)
      .mockRejectedValueOnce(new ApiError(409, '主记录版本冲突', {
        scope: 'master',
        current_update_time: conflictTime,
      }))
      .mockResolvedValueOnce({
        ...detail,
        record: {
          ...detail.record,
          update_time: conflictTime,
        },
      })
    renderPage()
    await screen.findByText('差旅报销申请')

    const reasonInput = await screen.findByDisplayValue('出差')
    fireEvent.change(reasonInput, { target: { value: '保留的审批修改' } })
    fireEvent.change(
      screen.getByPlaceholderText('审批意见（可选，同意/驳回/撤回时一并记录）'),
      { target: { value: '保留审批意见' } },
    )
    const addButton = await screen.findByRole('button', { name: /添加明细/ })
    const editor = addButton.closest('.master-detail-editor')
    if (!(editor instanceof HTMLElement)) throw new Error('未找到审批明细编辑器')
    fireEvent.click(addButton)
    fireEvent.change(await within(editor).findByRole('textbox'), {
      target: { value: '保留明细草稿' },
    })
    fireEvent.click(screen.getByRole('button', { name: /同\s*意/ }))

    expect(await screen.findByText('主记录版本冲突')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '采用服务端版本' }))

    expect((screen.getByDisplayValue('保留的审批修改') as HTMLInputElement).value)
      .toBe('保留的审批修改')
    expect((screen.getByPlaceholderText(
      '审批意见（可选，同意/驳回/撤回时一并记录）',
    ) as HTMLTextAreaElement).value).toBe('保留审批意见')
    expect(screen.getByDisplayValue('保留明细草稿')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /同\s*意/ }))
    await waitFor(() => {
      expect(approveFlowTask).toHaveBeenLastCalledWith(
        101,
        501,
        expect.objectContaining({
          comment: '保留审批意见',
          fields: { reason: '保留的审批修改' },
          record_update_time: conflictTime,
          details: [{
            relation_id: 41,
            rows: [{
              op: 'create',
              client_row_id: expect.any(String),
              fields: { item: '保留明细草稿' },
            }],
          }],
        }),
      )
    })
  })

  it('退审后重提可编辑业务字段并仅提交变更项', async () => {
    vi.mocked(fetchFlowInstanceDetail).mockResolvedValue(
      makeDetail({
        status: 3,
        permissions: {
          can_handle: false,
          can_approve: false,
          can_reject: false,
          can_withdraw: false,
          can_resubmit: true,
          can_pause: false,
          can_urge: false,
          can_close: false,
        },
      }),
    )
    renderPage()
    await screen.findByText('差旅报销申请')

    fireEvent.click(screen.getByRole('button', { name: /重\s*提/ }))
    expect(await screen.findByText('重新提交')).toBeTruthy()
    const reasonInput = await screen.findByDisplayValue('出差')
    fireEvent.change(reasonInput, { target: { value: '修改后的说明' } })
    fireEvent.click(screen.getByRole('button', { name: /确\s*定/ }))

    await waitFor(() =>
      expect(resubmitFlowInstance).toHaveBeenCalledWith(101, {
        fields: { reason: '修改后的说明' },
        comment: undefined,
        record_update_time: '2026-12-16T10:05:00+08:00',
      }),
    )
  })

  it('记录、审批和重提统一按容器布局展示字段', async () => {
    const detail = makeDetail({
      status: 3,
      permissions: {
        can_resubmit: true,
      },
    })
    detail.flow.form_json = {
      options: {},
      rule: [
        { type: 'number', field: 'amount', title: '金额', props: { formFieldType: 'number' } },
        {
          type: 'divider',
          field: 'separator',
          title: '分节标题',
          props: { formFieldType: 'divider' },
        },
        {
          type: 'desc',
          field: 'guide',
          title: '记录说明',
          props: { formFieldType: 'desc', content: '请核对以下说明' },
        },
        { type: 'input', field: 'reason', title: '说明', props: { formFieldType: 'input' } },
      ],
      designer: {
        schemaVersion: 1,
        layout: {
          version: 1,
          nodes: [{
            id: 'approval_group',
            type: 'group',
            title: '审批分组',
            children: [{
              id: 'approval_grid',
              type: 'grid',
              children: [
                { id: 'field_amount', type: 'field', field: 'amount', span: 6 },
                { id: 'field_separator', type: 'field', field: 'separator', span: 6 },
                { id: 'field_guide', type: 'field', field: 'guide', span: 6 },
                { id: 'field_reason', type: 'field', field: 'reason', span: 6 },
              ],
            }],
          }],
        },
      },
    }
    vi.mocked(fetchFlowInstanceDetail).mockResolvedValue(detail)
    renderPage()
    await screen.findByText('差旅报销申请')

    const record = document.querySelector('.flow-record-panel')
    const approval = document.querySelector('.flow-approval-fields')
    if (!(record instanceof HTMLElement) || !(approval instanceof HTMLElement)) {
      throw new Error('未找到记录或审批区域')
    }
    expect(within(record).getByText('审批分组')).toBeTruthy()
    expect(within(record).getByText('分节标题')).toBeTruthy()
    expect(within(record).getByText('请核对以下说明')).toBeTruthy()
    expect(within(approval).getByText('审批分组')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /重\s*提/ }))
    const modal = (await screen.findByText('重新提交')).closest('.ant-modal')
    if (!(modal instanceof HTMLElement)) throw new Error('未找到重提弹窗')
    expect(within(modal).getByText('审批分组')).toBeTruthy()
  })

  it('退审重提时提交主从明细变更', async () => {
    vi.mocked(fetchFlowInstanceDetail).mockResolvedValue({
      ...makeDetail({
        status: 3,
        permissions: {
          can_handle: false,
          can_approve: false,
          can_reject: false,
          can_withdraw: false,
          can_resubmit: true,
          can_pause: false,
          can_urge: false,
          can_close: false,
        },
      }),
      fields: [...makeDetail().fields, masterDetailField],
      relations: [masterDetailRelation],
    })
    renderPage()
    await screen.findByText('差旅报销申请')

    fireEvent.click(screen.getByRole('button', { name: /重\s*提/ }))
    expect(await screen.findByText('重新提交')).toBeTruthy()
    const addButton = await screen.findByRole('button', { name: /添加明细/ })
    const editor = addButton.closest('.master-detail-editor')
    if (!(editor instanceof HTMLElement)) throw new Error('未找到重提明细编辑器')
    fireEvent.click(addButton)
    fireEvent.change(await within(editor).findByRole('textbox'), {
      target: { value: '住宿费' },
    })
    fireEvent.click(screen.getByRole('button', { name: /确\s*定/ }))

    await waitFor(() => {
      expect(resubmitFlowInstance).toHaveBeenCalledWith(
        101,
        expect.objectContaining({
          request_id: expect.any(String),
          details: [{
            relation_id: 41,
            rows: [{
              op: 'create',
              client_row_id: expect.any(String),
              fields: { item: '住宿费' },
            }],
          }],
        }),
      )
    })
  })

  it('重提成功后再次打开弹窗时加载最新明细与行版本', async () => {
    const base = makeDetail({
      status: 3,
      permissions: {
        can_handle: false,
        can_approve: false,
        can_reject: false,
        can_withdraw: false,
        can_resubmit: true,
        can_pause: false,
        can_urge: false,
        can_close: false,
      },
    })
    const detail = {
      ...base,
      fields: [...base.fields, masterDetailField],
      relations: [masterDetailRelation],
      nodes: base.nodes.map((node) => node.node_key === 'start'
        ? {
            ...node,
            node_property_json: {
              fieldPrems: [
                { fieldId: 'amount', perm: 'E' },
                { fieldId: 'reason', perm: 'E' },
                { fieldId: 'items', perm: 'E' },
              ],
            },
          }
        : node),
    }
    let submitted = false
    vi.mocked(fetchFlowInstanceDetail).mockResolvedValue(detail)
    vi.mocked(fetchRecordDetails).mockImplementation(async () => ({
      details: [makeMasterDetailList({
        rows: [{
          id: 301,
          update_time: submitted
            ? '2026-12-16T10:40:00+08:00'
            : '2026-12-16T10:00:00+08:00',
          item: submitted ? '重提后最新行' : '重提前旧行',
        }],
      })],
    }))
    vi.mocked(resubmitFlowInstance).mockImplementation(async () => {
      submitted = true
      return {
        ...detail,
        record: {
          ...detail.record,
          update_time: '2026-12-16T10:40:00+08:00',
        },
      }
    })
    renderPage()
    await screen.findByText('差旅报销申请')

    fireEvent.click(screen.getByRole('button', { name: /重\s*提/ }))
    expect(await screen.findByDisplayValue('重提前旧行')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /确\s*定/ }))
    await waitFor(() => expect(resubmitFlowInstance).toHaveBeenCalled())
    expect(await screen.findByText('已重新提交')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /重\s*提/ }))
    expect(await screen.findByDisplayValue('重提后最新行')).toBeTruthy()
    expect(screen.queryByDisplayValue('重提前旧行')).toBeNull()
  })

  it('重提主记录冲突采用服务端版本后保留表单、说明与明细草稿并可重试', async () => {
    const base = makeDetail({
      status: 3,
      permissions: {
        can_handle: false,
        can_approve: false,
        can_reject: false,
        can_withdraw: false,
        can_resubmit: true,
        can_pause: false,
        can_urge: false,
        can_close: false,
      },
    })
    const detail = {
      ...base,
      fields: [...base.fields, masterDetailField],
      relations: [masterDetailRelation],
      nodes: base.nodes.map((node) => node.node_key === 'start'
        ? {
            ...node,
            node_property_json: {
              fieldPrems: [
                { fieldId: 'reason', perm: 'E' },
                { fieldId: 'items', perm: 'E' },
              ],
            },
          }
        : node),
    }
    const conflictTime = '2026-12-16T10:49:00+08:00'
    vi.mocked(fetchFlowInstanceDetail).mockResolvedValue(detail)
    vi.mocked(resubmitFlowInstance)
      .mockRejectedValueOnce(new ApiError(409, '主记录版本冲突', {
        scope: 'master',
        current_update_time: conflictTime,
      }))
      .mockResolvedValueOnce({
        ...detail,
        record: {
          ...detail.record,
          update_time: conflictTime,
        },
      })
    renderPage()
    await screen.findByText('差旅报销申请')

    fireEvent.click(screen.getByRole('button', { name: /重\s*提/ }))
    const reasonInput = await screen.findByDisplayValue('出差')
    fireEvent.change(reasonInput, { target: { value: '保留的重提修改' } })
    fireEvent.change(
      screen.getByPlaceholderText('说明修改内容或重提原因（可选）'),
      { target: { value: '保留重提说明' } },
    )
    const addButton = await screen.findByRole('button', { name: /添加明细/ })
    const editor = addButton.closest('.master-detail-editor')
    if (!(editor instanceof HTMLElement)) throw new Error('未找到重提明细编辑器')
    fireEvent.click(addButton)
    fireEvent.change(await within(editor).findByRole('textbox'), {
      target: { value: '保留重提明细' },
    })
    fireEvent.click(screen.getByRole('button', { name: /确\s*定/ }))

    expect(await screen.findByText('主记录版本冲突')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '采用服务端版本' }))

    expect((screen.getByDisplayValue('保留的重提修改') as HTMLInputElement).value)
      .toBe('保留的重提修改')
    expect((screen.getByPlaceholderText(
      '说明修改内容或重提原因（可选）',
    ) as HTMLTextAreaElement).value).toBe('保留重提说明')
    expect(screen.getByDisplayValue('保留重提明细')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /确\s*定/ }))
    await waitFor(() => {
      expect(resubmitFlowInstance).toHaveBeenLastCalledWith(
        101,
        expect.objectContaining({
          fields: { reason: '保留的重提修改' },
          comment: '保留重提说明',
          record_update_time: conflictTime,
          details: [{
            relation_id: 41,
            rows: [{
              op: 'create',
              client_row_id: expect.any(String),
              fields: { item: '保留重提明细' },
            }],
          }],
        }),
      )
    })
  })

  it('审批校验失败时展开折叠错误并支持重复提交重新定位', async () => {
    vi.mocked(fetchFlowInstanceDetail).mockResolvedValue(detailWithRequiredCollapse())
    renderPage()
    await screen.findByText('差旅报销申请')
    const approval = document.querySelector<HTMLElement>('.flow-approval-fields')
    if (!approval) throw new Error('未找到审批表单')

    fireEvent.click(screen.getByRole('button', { name: /同\s*意/ }))
    await waitFor(() => {
      expect(approval.querySelector('.ant-collapse-item-active')?.textContent)
        .toContain('审批补充信息')
    })
    const noteInput = approval.querySelector<HTMLInputElement>(
      '[data-form-field="note"] input',
    )
    expect(noteInput).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(noteInput))
    expect(approveFlowTask).not.toHaveBeenCalled()

    fireEvent.click(within(approval).getByText('审批补充信息'))
    await waitFor(() => {
      expect(approval.querySelector('.ant-collapse-item-active')).toBeNull()
    })
    fireEvent.click(screen.getByRole('button', { name: /同\s*意/ }))
    await waitFor(() => {
      expect(approval.querySelector('.ant-collapse-item-active')?.textContent)
        .toContain('审批补充信息')
    })
    expect(approveFlowTask).not.toHaveBeenCalled()
  })

  it('重提校验失败时展开折叠错误并支持重复提交重新定位', async () => {
    vi.mocked(fetchFlowInstanceDetail).mockResolvedValue(detailWithRequiredCollapse(3))
    renderPage()
    await screen.findByText('差旅报销申请')

    fireEvent.click(screen.getByRole('button', { name: /重\s*提/ }))
    const modal = (await screen.findByText('重新提交')).closest<HTMLElement>('.ant-modal')
    if (!modal) throw new Error('未找到重提弹窗')
    const confirm = () => fireEvent.click(within(modal).getByRole('button', { name: /确\s*定/ }))
    confirm()
    await waitFor(() => {
      expect(modal.querySelector('.ant-collapse-item-active')?.textContent)
        .toContain('审批补充信息')
    })
    const noteInput = modal.querySelector<HTMLInputElement>('[data-form-field="note"] input')
    expect(noteInput).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(noteInput))
    expect(resubmitFlowInstance).not.toHaveBeenCalled()

    fireEvent.click(within(modal).getByText('审批补充信息'))
    await waitFor(() => {
      expect(modal.querySelector('.ant-collapse-item-active')).toBeNull()
    })
    confirm()
    await waitFor(() => {
      expect(modal.querySelector('.ant-collapse-item-active')?.textContent)
        .toContain('审批补充信息')
    })
    expect(resubmitFlowInstance).not.toHaveBeenCalled()
  })

  it('办理节点显示完成语义并隐藏审批与驳回', async () => {
    const detail = makeDetail({
      permissions: {
        can_handle: true,
        can_approve: false,
        can_reject: false,
      },
    })
    detail.instance.current_node_key = 'handle'
    detail.instance.current_node_name = '财务办理'
    detail.nodes = [
      detail.nodes[0],
      { node_key: 'handle', name: '财务办理', type: 'handle', sort: 1 },
      detail.nodes[2],
    ]
    const completedTask = {
      ...detail.tasks[0],
      id: 500,
      node_key: 'handle',
      node_name: '财务办理',
      status: 2 as const,
      is_current: false,
    }
    const currentTask = {
      ...detail.tasks[0],
      id: 501,
      node_key: 'handle',
      node_name: '财务办理',
      status: 0 as const,
      is_current: true,
    }
    detail.tasks = [completedTask, currentTask]
    detail.current_tasks = [currentTask]
    detail.comments = [
      ...detail.comments,
      {
        id: 2,
        instance_id: 101,
        task_id: 500,
        node_key: 'handle',
        uid: 9,
        user_name: '李经理',
        action: 'approve',
        content: '凭证已核对',
        create_time: '2026-12-16T10:02:00+08:00',
      },
    ]
    detail.logs = [
      ...detail.logs,
      {
        id: 2,
        instance_id: 101,
        action: 'approve',
        node_key: 'handle',
        uid: 9,
        user_name: '李经理',
        content: '办理完成',
        create_time: '2026-12-16T10:02:00+08:00',
      },
    ]
    vi.mocked(fetchFlowInstanceDetail).mockResolvedValue(detail)

    renderPage()
    expect(
      await screen.findByRole('button', { name: '完成办理' }),
    ).toBeTruthy()
    const approval = document.querySelector<HTMLElement>('.flow-approval-fields')
    if (!approval) throw new Error('未找到办理表单')
    await waitFor(() => {
      const values = Array.from(
        approval.querySelectorAll<HTMLInputElement>('input'),
      ).map((input) => input.value)
      expect(values).toContain('出差')
      expect(values).toContain('1200')
    })
    expect(screen.queryByRole('button', { name: /同\s*意/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /^驳\s*回$/ })).toBeNull()
    expect(screen.getAllByText('已完成').length).toBeGreaterThan(0)
    expect(screen.getAllByText('办理完成').length).toBeGreaterThan(0)
  })

  it('返回按钮跳转应用端任务列表', async () => {
    renderPage()
    await screen.findByText('差旅报销申请')

    fireEvent.click(screen.getByRole('button', { name: '任务列表' }))
    expect(await screen.findByText('任务列表页')).toBeTruthy()
  })
})
