import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type {
  FlowDefinitionDetailDTO,
  FlowDesignPreview,
  SaveFlowDesignPayload,
} from '../../../api/workflow'
import {
  fetchFlowPreviewLookupCandidates,
  previewFlowDesign,
} from '../../../api/workflow'
import FormPreviewDrawer from './FormPreviewDrawer'

vi.mock('../../../api/workflow', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api/workflow')>()
  return {
    ...actual,
    fetchFlowPreviewLookupCandidates: vi.fn(),
    previewFlowDesign: vi.fn(),
  }
})

const formJson = {
  options: {},
  rule: [
    { type: 'number', field: 'amount', title: '金额', props: { formFieldType: 'number' } },
    { type: 'divider', field: 'separator', title: '分隔说明', props: { formFieldType: 'divider' } },
    {
      type: 'desc',
      field: 'guide',
      title: '填写说明',
      props: { formFieldType: 'desc', content: '请如实填写' },
    },
    { type: 'input', field: 'reason', title: '说明', props: { formFieldType: 'input' } },
  ],
  designer: {
    schemaVersion: 1,
    layout: {
      version: 1,
      mobile: { columns: 2, gap: 8 },
      nodes: [{
        id: 'preview_group',
        type: 'group',
        title: '试填分组',
        children: [{
          id: 'preview_grid',
          type: 'grid',
          children: [
            { id: 'preview_amount', type: 'field', field: 'amount', span: 6 },
            { id: 'preview_separator', type: 'field', field: 'separator', span: 6 },
            { id: 'preview_guide', type: 'field', field: 'guide', span: 6 },
            { id: 'preview_reason', type: 'field', field: 'reason', span: 6 },
          ],
        }],
      }],
    },
  },
}

const detail = {
  definition: {
    id: 1,
    name: '费用报销',
    api_name: 'expense',
    form_mode: 'reference',
    entity_id: 10,
    status: 1,
    version: 1,
    icon: 'account_tree',
    description: '',
    create_uid: 1,
    update_uid: 1,
    create_time: '',
    update_time: '',
    flow_json: [],
  },
  form_json: formJson,
  fill_json: {} as any,
  flow_json: [],
  entity: {} as any,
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
  nodes: [],
  layouts: [],
} as unknown as FlowDefinitionDetailDTO

const preview = {
  client_revision: 1,
  device: 'desktop',
  identity_uid: 7,
  node_id: '',
  flow_type: 2,
  expected_outcome: 'approval',
  business_time: '',
  timezone: 'Asia/Shanghai',
  fields: [
    {
      field: 'amount',
      title: '金额',
      type: 'number',
      state: 'edit',
      visible: true,
      editable: true,
      required: false,
      reasons: [],
    },
    {
      field: 'reason',
      title: '说明',
      type: 'input',
      state: 'read',
      visible: true,
      editable: false,
      required: false,
      reasons: [],
    },
  ],
  validation: {
    valid: true,
    issues: [],
    counts: { error: 0, warning: 0, suggestion: 0 },
  },
} as FlowDesignPreview

const defaultUsers = [
  { id: 7, uid: 7, username: 'tester', nickname: '测试人' },
  { id: 8, uid: 8, username: 'reviewer', nickname: '审批人' },
] as any[]

function mountPreview(options: {
  detail?: FlowDefinitionDetailDTO
  payload?: SaveFlowDesignPayload
  users?: any[]
} = {}) {
  return render(
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <FormPreviewDrawer
          open
          onClose={() => undefined}
          flowId={1}
          detail={options.detail || detail}
          payload={options.payload || { form_json: formJson, flow_json: [] }}
          clientRevision={1}
          users={options.users || defaultUsers}
          onLocate={() => undefined}
        />
      </AntdApp>
    </ConfigProvider>,
  )
}

describe('FormPreviewDrawer container layout', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(previewFlowDesign).mockResolvedValue(preview)
    vi.mocked(fetchFlowPreviewLookupCandidates).mockResolvedValue({
      relation_id: 11,
      target_entity_id: 99,
      target_entity_name: '客户',
      title_field: 'title',
      title_field_label: '名称',
      filters: {},
      records: { total: 0, list: [] },
    })
  })

  afterEach(cleanup)

  it('renders the current form container layout in trial filling', async () => {
    const payload: SaveFlowDesignPayload = { form_json: formJson, flow_json: [] }
    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <FormPreviewDrawer
            open
            onClose={() => undefined}
            flowId={1}
            detail={detail}
            payload={payload}
            clientRevision={1}
            users={[{ id: 7, uid: 7, username: 'tester', nickname: '测试人' }] as any}
            onLocate={() => undefined}
          />
        </AntdApp>
      </ConfigProvider>,
    )

    expect(await screen.findByText('试填分组')).toBeTruthy()
    expect(screen.getAllByText('金额').length).toBeGreaterThan(0)
    expect(screen.getAllByText('分隔说明').length).toBeGreaterThan(0)
    expect(screen.getAllByText('请如实填写').length).toBeGreaterThan(0)
    expect(screen.getAllByText('说明').length).toBeGreaterThan(0)
  })

  it('renders divider and description in legacy flat preview order', async () => {
    const flatForm = {
      ...formJson,
      designer: { schemaVersion: 1 },
    }
    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <FormPreviewDrawer
            open
            onClose={() => undefined}
            flowId={1}
            detail={detail}
            payload={{ form_json: flatForm, flow_json: [] }}
            clientRevision={1}
            users={[{ id: 7, uid: 7, username: 'tester', nickname: '测试人' }] as any}
            onLocate={() => undefined}
          />
        </AntdApp>
      </ConfigProvider>,
    )

    await screen.findByText('请如实填写')
    expect(screen.getAllByText('分隔说明').length).toBeGreaterThan(0)
    expect(screen.getAllByText('填写说明').length).toBeGreaterThan(0)
    const labels = Array.from(document.querySelectorAll('.form-preview-form label'))
      .map((element) => element.getAttribute('title') || element.textContent)
    expect(labels.indexOf('金额')).toBeLessThan(labels.indexOf('分隔说明'))
    expect(labels.indexOf('分隔说明')).toBeLessThan(labels.indexOf('填写说明'))
    expect(labels.indexOf('填写说明')).toBeLessThan(labels.indexOf('说明'))
  })

  it('switches preview devices without resetting shared form values', async () => {
    const payload: SaveFlowDesignPayload = { form_json: formJson, flow_json: [] }
    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <FormPreviewDrawer
            open
            onClose={() => undefined}
            flowId={1}
            detail={detail}
            payload={payload}
            clientRevision={1}
            users={[{ id: 7, uid: 7, username: 'tester', nickname: '测试人' }] as any}
            onLocate={() => undefined}
          />
        </AntdApp>
      </ConfigProvider>,
    )

    await screen.findByText('试填分组')
    const amount = document.querySelector<HTMLInputElement>(
      '[data-form-field="amount"] input',
    )
    if (!amount) throw new Error('missing amount preview input')
    fireEvent.change(amount, { target: { value: '12' } })
    const readOnlyReason = document.querySelector<HTMLInputElement>(
      '[data-form-field="reason"] input',
    )
    if (!readOnlyReason) throw new Error('missing reason preview input')
    expect(readOnlyReason.disabled).toBe(true)
    fireEvent.click(screen.getByText('手机'))

    await waitFor(() => {
      expect(document.querySelector<HTMLElement>('.form-layout-root')?.dataset.device)
        .toBe('mobile')
    })
    expect(document.querySelector<HTMLInputElement>(
      '[data-form-field="amount"] input',
    )?.value).toBe('12')
    expect(document.querySelector<HTMLInputElement>(
      '[data-form-field="amount"] input',
    )?.disabled).toBe(false)
    expect(document.querySelector<HTMLInputElement>(
      '[data-form-field="reason"] input',
    )?.disabled).toBe(true)
    expect(vi.mocked(previewFlowDesign)).toHaveBeenLastCalledWith(
      1,
      expect.objectContaining({ device: 'mobile' }),
    )
  })

  it('回填预览结果中的默认值与公式值', async () => {
    vi.mocked(previewFlowDesign).mockResolvedValue({
      ...preview,
      fields: [
        { ...preview.fields[0], value: '4200.50' },
        preview.fields[1],
      ],
    })
    mountPreview()

    await waitFor(() => {
      expect(document.querySelector<HTMLInputElement>(
        '[data-form-field="amount"] input',
      )?.value).toBe('4200.50')
    })
  })

  it('普通单明确展示提交后直接办结的预期', async () => {
    vi.mocked(previewFlowDesign).mockResolvedValue({
      ...preview,
      flow_type: 1,
      expected_outcome: 'direct_complete',
    })
    mountPreview()

    expect(
      await screen.findByText('提交后直接办结，不进入审批节点'),
    ).toBeTruthy()
  })

  it('切换身份立即清空旧结果并丢弃迟到响应', async () => {
    let resolveOld: ((value: FlowDesignPreview) => void) | undefined
    const oldPreview = {
      ...preview,
      fields: [
        { ...preview.fields[0], title: '旧身份金额' },
        preview.fields[1],
      ],
    }
    const nextPreview = {
      ...preview,
      identity_uid: 8,
      fields: [
        { ...preview.fields[0], title: '新身份金额' },
        preview.fields[1],
      ],
    }
    vi.mocked(previewFlowDesign)
      .mockImplementationOnce(
        () => new Promise<FlowDesignPreview>((resolve) => {
          resolveOld = resolve
        }),
      )
      .mockResolvedValueOnce(nextPreview)
    mountPreview()

    await waitFor(() =>
      expect(previewFlowDesign).toHaveBeenCalledTimes(1),
    )
    fireEvent.mouseDown(
      screen.getByRole('combobox', { name: '预览身份' }),
    )
    fireEvent.click(
      await screen.findByText('审批人', {
        selector: '.ant-select-item-option-content',
      }),
    )
    expect((await screen.findAllByText('新身份金额')).length).toBeGreaterThan(0)
    await act(async () => {
      resolveOld?.(oldPreview)
    })
    expect(screen.queryAllByText('旧身份金额')).toHaveLength(0)
  })

  it('查找字段使用预览身份交集接口，并在失败时允许重试', async () => {
    const lookupDetail = {
      ...detail,
      fields: [
        ...detail.fields,
        {
          id: 3,
          entity_id: 10,
          field: 'customer',
          type: 'lookup',
          label: '客户',
          default_source: '',
          sort: 3,
          status: 1,
          is_system: false,
        },
      ],
      relations: [{
        id: 11,
        entity_id: 10,
        type: 'lookup',
        field_id: 3,
        target_entity_id: 99,
        relation_name: '客户',
        inverse_relation_name: '',
        cascade_delete: false,
        title_field: 'title',
        reference_count: 0,
      }],
    } as unknown as FlowDefinitionDetailDTO
    const lookupPayload: SaveFlowDesignPayload = {
      form_json: {
        ...formJson,
        rule: [
          ...formJson.rule,
          {
            type: 'lookup',
            field: 'customer',
            title: '客户',
            props: { formFieldType: 'lookup' },
          },
        ],
      },
      flow_json: [],
    }
    vi.mocked(previewFlowDesign).mockResolvedValue({
      ...preview,
      fields: [
        ...preview.fields,
        {
          field: 'customer',
          title: '客户',
          type: 'lookup',
          state: 'edit',
          visible: true,
          editable: true,
          required: false,
          reasons: [],
        },
      ],
    })
    vi.mocked(fetchFlowPreviewLookupCandidates)
      .mockRejectedValueOnce(new Error('候选服务暂时不可用'))
      .mockResolvedValueOnce({
        relation_id: 11,
        target_entity_id: 99,
        target_entity_name: '客户',
        title_field: 'title',
        title_field_label: '名称',
        filters: {},
        records: { total: 1, list: [{ id: 55, title: '客户甲' }] },
      })
    mountPreview({ detail: lookupDetail, payload: lookupPayload })

    expect(await screen.findByText('关联候选加载失败')).toBeTruthy()
    expect(fetchFlowPreviewLookupCandidates).toHaveBeenCalledWith(
      1,
      expect.objectContaining({
        identity_uid: 7,
        relation_id: 11,
        page: 1,
        limit: 50,
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: /重\s*试/ }))
    await waitFor(() =>
      expect(fetchFlowPreviewLookupCandidates).toHaveBeenCalledTimes(2),
    )
    await waitFor(() =>
      expect(screen.queryByText('关联候选加载失败')).toBeNull(),
    )
  })
})
