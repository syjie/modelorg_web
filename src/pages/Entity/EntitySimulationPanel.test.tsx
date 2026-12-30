import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp } from 'antd'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type {
  EntityDetailDTO,
  EntityFlowSimulationMappingResult,
  EntitySimulationResult,
} from '../../api/entity'
import {
  fetchEntityFlowSimulationCandidates,
  mapEntitySimulationToFlow,
  simulateEntity,
} from '../../api/entity'
import { fetchDepts, fetchUsers } from '../../api/system'
import type { FlowDefinitionDetailDTO } from '../../api/workflow'
import { fetchFlowDefinitionDetail } from '../../api/workflow'
import EntitySimulationPanel from './EntitySimulationPanel'

vi.mock('../../api/entity', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/entity')>()
  return {
    ...actual,
    simulateEntity: vi.fn(),
    fetchEntityFlowSimulationCandidates: vi.fn(),
    mapEntitySimulationToFlow: vi.fn(),
  }
})

vi.mock('../../api/system', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/system')>()
  return { ...actual, fetchUsers: vi.fn(), fetchDepts: vi.fn() }
})

vi.mock('../../api/workflow', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/workflow')>()
  return { ...actual, fetchFlowDefinitionDetail: vi.fn() }
})

const detail: EntityDetailDTO = {
  entity: {
    id: 8,
    name: '订单',
    api_name: 'orders',
    title_field: 'name',
    acl_mode: 'all',
    field_acl_enabled: true,
    design_revision: 3,
    status: 1,
    version: 1,
    is_system: false,
    remark: '',
    create_uid: 1,
    update_uid: 1,
    create_time: '',
    update_time: '',
  },
  fields: [
    {
      id: 1,
      entity_id: 8,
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
      entity_id: 8,
      field: 'amount',
      type: 'number',
      label: '金额',
      default_source: '',
      sort: 2,
      status: 1,
      is_system: false,
    },
  ],
  relations: [],
  layouts: [],
  acls: [],
  enabled_count: 2,
}

const editResult: EntitySimulationResult = {
  entity_id: 8,
  operation: 'edit',
  identity: { uid: 2, name: '测试用户', dept_id: 4, is_super: false },
  allowed: true,
  fixed_time: '2026-02-04T08:00:00+08:00',
  record_scope: {
    configured: 'all',
    requested: 'all',
    allowed: true,
    message: '记录归属满足实体、身份和范围',
  },
  generated_title: '新名称',
  checks: [
    { kind: 'menu', code: 'menu.entity_target', allowed: true, message: '菜单允许' },
    { kind: 'relation', code: 'relation.valid', allowed: true, message: '关联有效' },
  ],
  fields: [
    {
      field: 'amount',
      title: '金额',
      type: 'number',
      visible: true,
      editable: true,
      required: false,
      reasons: ['字段策略允许查看'],
      has_input: true,
      input: '10',
      default: '1',
      rule_value: '12',
      formula_value: '24',
      final: '24',
      diff: { before: '8', after: '24' },
      validation: ['金额必须大于 0'],
    },
  ],
  relations: [],
  validation: {
    valid: false,
    issues: [
      {
        rule: 'field.validation_failed',
        severity: 'error',
        step: 'runtime',
        field: 'amount',
        message: '金额必须大于 0',
      },
    ],
    counts: { error: 1, warning: 0, suggestion: 0 },
  },
  preview_only: true,
}

const flowDetail: FlowDefinitionDetailDTO = {
  definition: {
    id: 31,
    name: '订单审批',
    api_name: 'order_approval',
    form_mode: 'reference',
    entity_id: 8,
    status: 1,
    version: 2,
    icon: 'account_tree',
    description: '金额审批',
    create_uid: 1,
    update_uid: 1,
    create_time: '',
    update_time: '',
  },
  form_json: {
    rule: [
      {
        type: 'number',
        field: 'amount',
        title: '金额',
        props: { formFieldType: 'number' },
      },
    ],
    options: {},
  },
  fill_json: undefined,
  flow_json: [
    {
      nodeId: 'start',
      nodeType: 1,
      nodeName: '开始',
      nodeTo: ['condition'],
    },
    {
      nodeId: 'condition',
      nodeType: 3,
      nodeName: '金额判断',
      nodeProperty: {},
    },
  ],
  entity: detail.entity,
  fields: detail.fields,
  nodes: [],
  layouts: [],
}

const mappingResult: EntityFlowSimulationMappingResult = {
  entity_id: 8,
  flow_id: 31,
  flow_name: '订单审批',
  flow_status: 1,
  flow_version: 2,
  form_mode: 'reference',
  identity: editResult.identity,
  fixed_time: editResult.fixed_time,
  focus_field: 'amount',
  entity_allowed: true,
  form_data: { amount: '5000.01' },
  mapped_fields: [
    {
      entity_field: 'amount',
      entity_title: '金额',
      flow_field: 'amount',
      flow_title: '金额',
    },
  ],
  missing_mappings: [
    {
      flow_field: 'private_note',
      flow_title: '内部说明',
      entity_field: 'private_note',
      reason: 'hidden_by_field_policy',
      message: '实体字段受字段策略保护，未将样例带入流程模拟',
    },
  ],
  unmapped_entity_fields: [],
  affected_paths: [
    {
      field: 'amount',
      kind: 'condition',
      node_id: 'condition',
      node_name: '金额判断',
      node_type: 'condition',
      branch_targets: ['high', 'fallback'],
      path_node_ids: ['start', 'condition'],
    },
  ],
  preview_only: true,
}

const chooseSelectOption = async (combobox: HTMLElement, optionText: string) => {
  fireEvent.mouseDown(combobox)
  const options = await screen.findAllByText(optionText, {
    selector: '.ant-select-item-option-content',
  })
  fireEvent.click(options[options.length - 1])
}

const selectCombobox = (label: string): HTMLElement => {
  const input = screen.getByRole('combobox', { name: label })
  return input.closest('.ant-select')?.querySelector('.ant-select-selector') || input
}

describe('实体只读模拟', () => {
  beforeEach(() => {
    vi.mocked(fetchUsers).mockResolvedValue({
      total: 1,
      list: [{ id: 2, username: 'tester', nickname: '测试用户' }],
    })
    vi.mocked(fetchDepts).mockResolvedValue([
      { id: 4, name: '研发部', parent_id: 0 },
    ])
    vi.mocked(simulateEntity).mockResolvedValue(editResult)
    vi.mocked(fetchEntityFlowSimulationCandidates).mockResolvedValue({
      entity_id: 8,
      total: 0,
      list: [],
    })
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('提交身份、编辑样例和记录 ID，并展开字段写入阶段', async () => {
    const { container } = render(
      <AntdApp>
        <EntitySimulationPanel detail={detail} />
      </AntdApp>,
    )
    await chooseSelectOption(selectCombobox('测试身份'), '测试用户（tester）')
    await chooseSelectOption(selectCombobox('模拟操作'), '编辑')
    fireEvent.change(screen.getByLabelText('记录 ID'), { target: { value: '21' } })
    fireEvent.change(screen.getByTestId('entity-simulation-sample'), {
      target: { value: '{"name":"新名称","amount":"10"}' },
    })
    fireEvent.click(screen.getByRole('button', { name: '开始模拟' }))

    await waitFor(() =>
      expect(simulateEntity).toHaveBeenCalledWith(8, {
        identity_uid: 2,
        operation: 'edit',
        record_scope: 'all',
        record_id: 21,
        sample: { name: '新名称', amount: '10' },
        fixed_time: undefined,
      }),
    )
    expect(await screen.findByText('写入预览（展开字段查看输入、默认值、规则、公式、差异及原因）')).toBeTruthy()
    const expand = container.querySelector('.ant-table-row-expand-icon') as HTMLElement
    fireEvent.click(expand)
    expect(await screen.findByText('规则赋值')).toBeTruthy()
    expect(screen.getByText('公式计算')).toBeTruthy()
    expect(screen.getByText('最终差异')).toBeTruthy()
    expect(screen.getAllByText('金额必须大于 0').length).toBeGreaterThan(0)
  })

  it('条件变化后丢弃延迟返回的旧模拟结果', async () => {
    vi.mocked(fetchUsers).mockResolvedValue({
      total: 2,
      list: [
        { id: 2, username: 'tester', nickname: '测试用户' },
        { id: 3, username: 'other', nickname: '另一用户' },
      ],
    })
    let resolveResponse: (value: EntitySimulationResult) => void = () => undefined
    vi.mocked(simulateEntity).mockImplementationOnce(
      () =>
        new Promise<EntitySimulationResult>((resolve) => {
          resolveResponse = resolve
        }),
    )
    render(
      <AntdApp>
        <EntitySimulationPanel detail={detail} />
      </AntdApp>,
    )
    await chooseSelectOption(selectCombobox('测试身份'), '测试用户（tester）')
    await chooseSelectOption(selectCombobox('模拟操作'), '编辑')
    fireEvent.change(screen.getByLabelText('记录 ID'), { target: { value: '21' } })
    fireEvent.click(screen.getByRole('button', { name: '开始模拟' }))
    await waitFor(() => expect(simulateEntity).toHaveBeenCalledTimes(1))

    await chooseSelectOption(selectCombobox('测试身份'), '另一用户（other）')
    fireEvent.change(screen.getByTestId('entity-simulation-sample'), {
      target: { value: '{"name":"新条件"}' },
    })
    await act(async () => {
      resolveResponse(editResult)
      await Promise.resolve()
    })

    expect(screen.queryByText('测试身份：测试用户')).toBeNull()
    expect(
      screen.queryByText('写入预览（展开字段查看输入、默认值、规则、公式、差异及原因）'),
    ).toBeNull()
  })

  it('删除模拟展示受影响关系与记录数', async () => {
    vi.mocked(simulateEntity).mockResolvedValue({
      ...editResult,
      operation: 'delete',
      allowed: false,
      generated_title: '不应展示的拟写标题',
      fields: [],
      validation: {
        valid: false,
        issues: [],
        counts: { error: 0, warning: 0, suggestion: 0 },
      },
      delete_impact: {
        relation_count: 1,
        record_count: 2,
        relations: [
          {
            relation_id: 9,
            parent_record_id: 21,
            type: 'master_detail',
            name: '订单明细',
            direction: 'outgoing',
            count: 2,
            cascade: false,
            message: '未启用级联删除，真实提交会被阻断',
          },
        ],
      },
    })
    render(
      <AntdApp>
        <EntitySimulationPanel detail={detail} />
      </AntdApp>,
    )
    await chooseSelectOption(selectCombobox('测试身份'), '测试用户（tester）')
    await chooseSelectOption(selectCombobox('模拟操作'), '删除')
    fireEvent.change(screen.getByLabelText('记录 ID'), { target: { value: '21' } })
    fireEvent.click(screen.getByRole('button', { name: '开始模拟' }))

    expect(await screen.findByText('删除影响：1 项关系、2 条记录')).toBeTruthy()
    expect(screen.getAllByText('订单明细').length).toBeGreaterThan(0)
    expect(screen.getByText('未启用级联删除，真实提交会被阻断')).toBeTruthy()
    expect(screen.queryByText('拟生成标题')).toBeNull()
    expect(screen.queryByText('不应展示的拟写标题')).toBeNull()
  })

  it('从字段映射到关联流程并预填流程模拟上下文', async () => {
    vi.mocked(fetchEntityFlowSimulationCandidates).mockResolvedValue({
      entity_id: 8,
      total: 1,
      list: [
        {
          flow_id: 31,
          name: '订单审批',
          api_name: 'order_approval',
          form_mode: 'reference',
          status: 1,
          version: 2,
          type: 2,
          description: '金额审批',
          update_time: '',
        },
      ],
    })
    vi.mocked(fetchFlowDefinitionDetail).mockResolvedValue(flowDetail)
    vi.mocked(mapEntitySimulationToFlow).mockResolvedValue(mappingResult)
    render(
      <AntdApp>
        <EntitySimulationPanel detail={detail} />
      </AntdApp>,
    )
    await chooseSelectOption(selectCombobox('测试身份'), '测试用户（tester）')
    await chooseSelectOption(selectCombobox('模拟操作'), '编辑')
    fireEvent.change(screen.getByLabelText('记录 ID'), { target: { value: '21' } })
    fireEvent.change(screen.getByTestId('entity-simulation-sample'), {
      target: { value: '{"amount":"10"}' },
    })
    fireEvent.click(screen.getByRole('button', { name: '开始模拟' }))
    await screen.findByText('写入预览（展开字段查看输入、默认值、规则、公式、差异及原因）')
    fireEvent.click(screen.getByRole('button', { name: '验证关联流程' }))

    await waitFor(() =>
      expect(fetchEntityFlowSimulationCandidates).toHaveBeenCalledWith(8),
    )
    await chooseSelectOption(selectCombobox('关联流程'), '订单审批（已发布）')
    await waitFor(() =>
      expect(mapEntitySimulationToFlow).toHaveBeenCalledWith(8, 31, {
        identity_uid: 2,
        operation: 'edit',
        record_scope: 'all',
        record_id: 21,
        sample: { amount: '10' },
        fixed_time: undefined,
        field: 'amount',
      }),
    )
    expect(await screen.findByText('发现 1 项缺失映射')).toBeTruthy()
    expect(screen.getByText('字段策略隐藏')).toBeTruthy()
    expect(screen.getAllByText('分支条件').length).toBeGreaterThan(0)
    expect(screen.getByText('start → condition')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '带入流程模拟' }))
    expect(await screen.findByText('流程只读模拟')).toBeTruthy()
    expect(screen.getByDisplayValue('5000.01')).toBeTruthy()
    expect(screen.getByDisplayValue('2026-02-04T08:00:00+08:00')).toBeTruthy()
  })

  it('实体未绑定流程时保留实体模拟并给出提示', async () => {
    render(
      <AntdApp>
        <EntitySimulationPanel detail={detail} />
      </AntdApp>,
    )
    await chooseSelectOption(selectCombobox('测试身份'), '测试用户（tester）')
    await chooseSelectOption(selectCombobox('模拟操作'), '编辑')
    fireEvent.change(screen.getByLabelText('记录 ID'), { target: { value: '21' } })
    fireEvent.click(screen.getByRole('button', { name: '开始模拟' }))
    await screen.findByText('写入预览（展开字段查看输入、默认值、规则、公式、差异及原因）')
    fireEvent.click(screen.getByRole('button', { name: '验证关联流程' }))

    expect(
      await screen.findByText('当前实体未绑定任何流程，可直接完成实体试验'),
    ).toBeTruthy()
    expect(
      screen.getByText('写入预览（展开字段查看输入、默认值、规则、公式、差异及原因）'),
    ).toBeTruthy()
  })
})
