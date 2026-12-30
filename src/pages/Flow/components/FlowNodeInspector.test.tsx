import { useState } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EntityListItem } from '../../../api/entity'
import { fetchEntityDetail } from '../../../api/entity'
import { fetchExternalConnections } from '../../../api/entityAutomation'
import {
  fetchFlowDefinitionDetail,
  fetchFlowDefinitions,
  fetchFlowDefinitionVersions,
} from '../../../api/workflow'
import { PROCESS_NODE_TYPE, type ProcessFormJson } from '../../../types/process'
import type {
  FlowGraphNode,
  FlowReferenceFocus,
} from '../../../utils/process/flowDesign'
import FlowNodeInspector from './FlowNodeInspector'

vi.mock('../../../api/entity', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api/entity')>()
  return {
    ...actual,
    fetchEntityDetail: vi.fn(),
  }
})

vi.mock('../../../api/entityAutomation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api/entityAutomation')>()
  return {
    ...actual,
    fetchExternalConnections: vi.fn(),
  }
})

vi.mock('../../../api/workflow', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api/workflow')>()
  return {
    ...actual,
    fetchFlowDefinitions: vi.fn(),
    fetchFlowDefinitionVersions: vi.fn(),
    fetchFlowDefinitionDetail: vi.fn(),
  }
})

const formJson: ProcessFormJson = {
  rule: [
    { type: 'input', field: 'memo', title: '说明', props: { formFieldType: 'input' } },
    { type: 'lookup', field: 'target_id', title: '目标记录', props: { formFieldType: 'lookup' } },
  ],
  options: {},
}

const entities: EntityListItem[] = [
  {
    id: 12,
    name: '目标实体',
    api_name: 'target_entity',
    title_field: 'memo',
    acl_mode: 'all',
    status: 1,
    version: 1,
    is_system: false,
    remark: '',
    create_uid: 1,
    update_uid: 1,
    create_time: '2026-12-20T10:00:00+08:00',
    update_time: '2026-12-20T10:00:00+08:00',
    field_count: 2,
  },
]

const makeEndNode = (node: FlowGraphNode): FlowGraphNode => {
  return {
    nodeId: 'end',
    nodeType: 99,
    type: 'end',
    nodeName: '结束',
    nodeDisplayName: '结束',
    nodeFrom: node.nodeId,
    nodeTo: [],
    nodeProperty: {},
    extra: {},
  }
}

function InspectorHarness({
  initial,
  onChange,
  additionalNodes = [],
  computedFields,
  currentFlowId,
  referenceFocus,
}: {
  computedFields?: ReadonlySet<string>
  initial: FlowGraphNode
  onChange: (nodes: FlowGraphNode[]) => void
  additionalNodes?: FlowGraphNode[]
  currentFlowId?: number
  referenceFocus?: FlowReferenceFocus
}) {
  const [nodes, setNodes] = useState<FlowGraphNode[]>([
    initial,
    ...additionalNodes,
    makeEndNode(initial),
  ])
  return (
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <FlowNodeInspector
          computedFields={computedFields}
          node={nodes[0]}
          nodes={nodes}
          formJson={formJson}
          currentFlowId={currentFlowId}
          users={[]}
          depts={[]}
          roles={[]}
          entities={entities}
          referenceFocus={referenceFocus}
          onNodesChange={(next) => {
            setNodes(next)
            onChange(next)
          }}
          onDeleteNode={() => undefined}
          onAddNodeAfter={() => undefined}
        />
      </AntdApp>
    </ConfigProvider>
  )
}

const chooseSelectOption = async (combobox: HTMLElement, optionText: string) => {
  fireEvent.mouseDown(combobox)
  const options = await screen.findAllByText(optionText, {
    selector: '.ant-select-item-option-content',
  })
  const visible = options.filter((option) => {
    const dropdown = option.closest('.ant-select-dropdown')
    return dropdown && !dropdown.classList.contains('ant-select-dropdown-hidden')
  })
  fireEvent.click(visible[visible.length - 1] || options[options.length - 1])
}

describe('FlowNodeInspector 办理与数据更新', () => {
  it.each([
    ['approver', { nodeId: 'approval', nodeType: PROCESS_NODE_TYPE.approval, type: 'approval' }, 'approver'],
    ['required', { nodeId: 'handle', nodeType: PROCESS_NODE_TYPE.handle, type: 'handle' }, 'required'],
    ['condition', { nodeId: 'condition', nodeType: PROCESS_NODE_TYPE.condition, type: 'condition' }, 'condition'],
    ['mapping', { nodeId: 'update', nodeType: PROCESS_NODE_TYPE.update_data, type: 'update_data' }, 'mapping'],
  ] as const)(
    '引用跳转定位到%s属性并聚焦具体配置',
    async (property, node, sectionName) => {
      render(
        <InspectorHarness
          initial={{
            ...node,
            nodeName: node.nodeId,
            nodeDisplayName: node.nodeId,
            nodeFrom: 'start',
            nodeTo: ['end'],
            nodeProperty: node.type === 'condition'
              ? { groupConditions: [], defaultTransitionNodeId: '' }
              : node.type === 'update_data'
                ? { updateConfig: { record_ref: 'current', mapping: [] } }
                : {},
            extra: {},
          }}
          referenceFocus={{
            nodeId: node.nodeId,
            path: 'reference-path',
            property,
            nonce: 1,
          }}
          onChange={vi.fn()}
        />,
      )
      const section = document.querySelector<HTMLElement>(
        `[data-flow-reference-section="${sectionName}"]`,
      )
      expect(section).toBeTruthy()
      await waitFor(() => {
        expect(section?.contains(document.activeElement)).toBe(true)
      })
    },
  )

  it('单节点全选可编辑时保留计算字段只读', async () => {
    const change = vi.fn<(next: FlowGraphNode[]) => void>()
    render(<InspectorHarness computedFields={new Set(['memo'])} onChange={change} initial={{
      nodeId: 'approval', nodeType: 4, type: 'approval',
      nodeName: '初审', nodeDisplayName: '初审', nodeFrom: 'start', nodeTo: ['end'],
      nodeProperty: {}, extra: {},
    }} />)
    fireEvent.click(screen.getByText('字段权限'))
    const computed = await screen.findByLabelText<HTMLInputElement>('说明可编辑')
    expect(computed.disabled).toBe(true)
    fireEvent.click(screen.getByText('可编辑'))
    expect(change.mock.calls[0][0][0].nodeProperty.fieldPrems).toContainEqual(
      expect.objectContaining({ fieldId: 'memo', perm: 'R' }),
    )
  })
  beforeEach(() => {
    vi.mocked(fetchEntityDetail).mockResolvedValue({
      entity: entities[0] as never,
      fields: [
        {
          id: 1,
          entity_id: 12,
          field: 'memo',
          type: 'input',
          label: '说明',
          default_source: '',
          sort: 1,
          status: 1,
          is_system: false,
        },
        {
          id: 2,
          entity_id: 12,
          field: 'result',
          type: 'input',
          label: '结果',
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
    })
    vi.mocked(fetchFlowDefinitions).mockResolvedValue({
      total: 2,
      list: [{
        id: 22,
        name: '子流程',
        api_name: 'child_flow',
        form_mode: 'reference',
        entity_id: 12,
        status: 1,
        version: 1,
        type: 2,
        icon: '',
        description: '',
        create_uid: 1,
        update_uid: 1,
        create_time: '',
        update_time: '',
        entity_name: '目标实体',
        node_count: 3,
      }, {
        id: 23,
        name: '普通流程',
        api_name: 'normal_flow',
        form_mode: 'reference',
        entity_id: 12,
        status: 1,
        version: 1,
        type: 1,
        icon: '',
        description: '',
        create_uid: 1,
        update_uid: 1,
        create_time: '',
        update_time: '',
        entity_name: '目标实体',
        node_count: 0,
      }],
    })
    vi.mocked(fetchFlowDefinitionVersions).mockResolvedValue({
      total: 1,
      list: [{
        id: 201,
        flow_id: 22,
        version_no: 1,
        source: 'publish',
        source_version_no: 0,
        name: '子流程',
        icon: '',
        description: '',
        group_id: 0,
        type: 2,
        bg_color: '',
        create_uid: 1,
        create_time: '',
      }],
    })
    vi.mocked(fetchFlowDefinitionDetail).mockResolvedValue({
      definition: { id: 22, name: '子流程' },
      fields: [
        {
          id: 1,
          entity_id: 12,
          field: 'memo',
          type: 'input',
          label: '子流程说明',
          default_source: '',
          sort: 1,
          status: 1,
          is_system: false,
        },
      ],
    } as never)
    vi.mocked(fetchExternalConnections).mockResolvedValue([
      {
        id: 3,
        name: '发票系统',
        base_url: 'https://invoice.example.com',
        allowed_hosts: ['invoice.example.com'],
        credential_ref: 'env:INVOICE_TOKEN',
        auth_header: 'Authorization',
        enabled: true,
        remark: '',
        operations: [
          {
            id: 31,
            connection_id: 3,
            name: '开票',
            method: 'POST',
            path: '/invoices',
            timeout_ms: 5000,
            idempotent: true,
            sample_response: { result: { invoice_no: 'SAMPLE' } },
            enabled: true,
          },
          {
            id: 32,
            connection_id: 3,
            name: '停用操作',
            method: 'POST',
            path: '/disabled',
            timeout_ms: 5000,
            idempotent: false,
            sample_response: {},
            enabled: false,
          },
        ],
      },
      {
        id: 4,
        name: '停用连接',
        base_url: 'https://off.example.com',
        allowed_hosts: ['off.example.com'],
        credential_ref: '',
        auth_header: 'Authorization',
        enabled: false,
        remark: '',
        operations: [],
      },
    ])
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('办理节点配置处理人、必填字段和逾期提醒，不提供驳回动作', async () => {
    const onChange = vi.fn()
    const node: FlowGraphNode = {
      nodeId: 'handle',
      nodeType: 8,
      type: 'handle',
      nodeName: '人工办理',
      nodeDisplayName: '人工办理',
      nodeFrom: 'start',
      nodeTo: ['end'],
      nodeProperty: {
        handlerType: 1,
        requiredFields: [],
        timeoutHours: 2,
      },
      extra: {},
    }
    render(<InspectorHarness initial={node} onChange={onChange} />)

    expect(screen.getByText('办理人配置')).toBeTruthy()
    expect(screen.getByText('完成前必须填写')).toBeTruthy()
    expect(screen.getByLabelText('逾期提醒（小时）')).toBeTruthy()
    expect(screen.queryByText('允许驳回')).toBeNull()

    await chooseSelectOption(
      screen.getByRole('combobox', { name: '办理必填字段' }),
      '说明（memo）',
    )
    await waitFor(() => expect(onChange).toHaveBeenCalled())
    const lastCall = onChange.mock.calls[onChange.mock.calls.length - 1]?.[0]
    expect(lastCall[0].nodeProperty.requiredFields).toEqual(['memo'])
  })

  it('数据更新节点加载目标字段并保存目标记录定位和映射', async () => {
    const onChange = vi.fn()
    const node: FlowGraphNode = {
      nodeId: 'update',
      nodeType: 9,
      type: 'update_data',
      nodeName: '更新目标',
      nodeDisplayName: '更新目标',
      nodeFrom: 'start',
      nodeTo: ['end'],
      nodeProperty: {
        updateConfig: {
          target_entity_id: 12,
          record_ref: 'current',
          mapping: [
            {
              target: 'memo',
              source: { kind: 'field', field: 'memo' },
              missing: 'error',
            },
          ],
        },
      },
      extra: {},
    }
    render(<InspectorHarness initial={node} onChange={onChange} />)

    expect(screen.getByText('数据更新配置')).toBeTruthy()
    await waitFor(() => expect(fetchEntityDetail).toHaveBeenCalledWith(12))
    expect((await screen.findAllByText('说明（memo）')).length).toBeGreaterThan(0)
    fireEvent.mouseDown(screen.getByRole('combobox', { name: '映射 1 目标字段' }))
    expect(await screen.findByText('结果（result）')).toBeTruthy()
    fireEvent.keyDown(screen.getByRole('combobox', { name: '映射 1 目标字段' }), {
      key: 'Escape',
    })

    fireEvent.click(screen.getByRole('radio', { name: '来源字段' }))
    await chooseSelectOption(
      screen.getByRole('combobox', { name: '目标记录定位字段' }),
      '目标记录（target_id）',
    )
    await waitFor(() => {
      const lastCall = onChange.mock.calls[onChange.mock.calls.length - 1]?.[0]
      expect(lastCall[0].nodeProperty.updateConfig).toMatchObject({
        record_ref: 'field:target_id',
      })
    })

    fireEvent.click(screen.getByRole('button', { name: /添加字段映射/ }))
    await waitFor(() => {
      const lastCall = onChange.mock.calls[onChange.mock.calls.length - 1]?.[0]
      expect(lastCall[0].nodeProperty.updateConfig.mapping).toHaveLength(2)
    })
  })

  it('并行分叉支持选择多个分支入口和约定汇合节点', async () => {
    const onChange = vi.fn()
    const fork: FlowGraphNode = {
      nodeId: 'fork',
      nodeType: 10,
      type: 'parallel_fork',
      nodeName: '并行分叉',
      nodeDisplayName: '并行分叉',
      nodeFrom: 'start',
      nodeTo: ['branch_a'],
      nodeProperty: {
        joinMode: 'all',
        requiredCount: 2,
      },
      extra: {},
    }
    const branchNode = (
      nodeId: string,
      nodeName: string,
      nodeTo: string[],
    ): FlowGraphNode => ({
      nodeId,
      nodeType: 4,
      type: 'approval',
      nodeName,
      nodeDisplayName: nodeName,
      nodeFrom: 'fork',
      nodeTo,
      nodeProperty: { handlerType: 1 },
      extra: {},
    })
    const join: FlowGraphNode = {
      nodeId: 'join',
      nodeType: 11,
      type: 'parallel_join',
      nodeName: '全部汇合',
      nodeDisplayName: '全部汇合',
      nodeFrom: 'branch_a',
      nodeTo: ['end'],
      nodeProperty: { joinMode: 'all', requiredCount: 2 },
      extra: {},
    }
    render(
      <InspectorHarness
        initial={fork}
        onChange={onChange}
        additionalNodes={[
          branchNode('branch_a', '分支 A', ['join']),
          branchNode('branch_b', '分支 B', ['join']),
          join,
        ]}
      />,
    )

    expect(screen.getByText('全部完成才继续 · 1 个分支')).toBeTruthy()
    await chooseSelectOption(
      screen.getByRole('combobox', { name: '并行分支入口' }),
      '分支 B（审批）',
    )
    await waitFor(() => {
      const lastCall = onChange.mock.calls[onChange.mock.calls.length - 1]?.[0]
      expect(lastCall[0].nodeTo).toEqual(['branch_a', 'branch_b'])
    })
    await chooseSelectOption(
      screen.getByRole('combobox', { name: '约定汇合节点' }),
      '全部汇合',
    )
    await waitFor(() => {
      const lastCall = onChange.mock.calls[onChange.mock.calls.length - 1]?.[0]
      expect(lastCall[0].nodeProperty.joinNodeId).toBe('join')
    })
  })

  it('延时节点支持切换相对时长和指定时刻', async () => {
    const onChange = vi.fn()
    const delay: FlowGraphNode = {
      ...makeEndNode({
        nodeId: 'delay',
        nodeType: 12,
        type: 'delay',
        nodeName: '等待',
        nodeDisplayName: '等待',
        nodeFrom: 'start',
        nodeTo: ['end'],
        nodeProperty: {
          delayConfig: {
            timingMode: 'duration',
            durationSeconds: 30,
            dueAt: '',
          },
        },
        extra: {},
      }),
      nodeId: 'delay',
      nodeType: 12,
      type: 'delay',
      nodeName: '等待',
      nodeDisplayName: '等待',
      nodeFrom: 'start',
      nodeTo: ['end'],
      nodeProperty: {
        delayConfig: {
          timingMode: 'duration',
          durationSeconds: 30,
          dueAt: '',
        },
      },
      extra: {},
    }
    render(<InspectorHarness initial={delay} onChange={onChange} />)
    fireEvent.change(screen.getByLabelText('延时等待秒数'), {
      target: { value: '45' },
    })
    await waitFor(() =>
      expect(
        onChange.mock.calls[onChange.mock.calls.length - 1]?.[0][0]
          .nodeProperty.delayConfig,
      )
        .toMatchObject({ durationSeconds: 45 }),
    )
    fireEvent.click(screen.getByRole('radio', { name: '指定时刻' }))
    fireEvent.change(screen.getByLabelText('指定到期时刻'), {
      target: { value: '2027-01-01T09:00:00+08:00' },
    })
    await waitFor(() =>
      expect(
        onChange.mock.calls[onChange.mock.calls.length - 1]?.[0][0]
          .nodeProperty.delayConfig,
      )
        .toMatchObject({
          timingMode: 'absolute',
          dueAt: '2027-01-01T09:00:00+08:00',
        }),
    )
  })

  it('子流程节点只使用发布版本并可增加输入和输出映射', async () => {
    const onChange = vi.fn()
    const subflow: FlowGraphNode = {
      nodeId: 'subflow',
      nodeType: 13,
      type: 'subflow',
      nodeName: '子流程',
      nodeDisplayName: '子流程',
      nodeFrom: 'start',
      nodeTo: ['end'],
      nodeProperty: {
        subflowConfig: {
          flowId: 22,
          flowVersionId: 201,
          inputMapping: [],
          outputMapping: [],
          rejectNextNodeId: '',
          closeNextNodeId: '',
          timeoutNextNodeId: '',
          timeoutSeconds: 0,
        },
      },
      extra: {},
    }
    render(
      <InspectorHarness
        initial={subflow}
        onChange={onChange}
        currentFlowId={11}
      />,
    )
    expect(screen.getByText('子流程设置')).toBeTruthy()
    expect(screen.getAllByLabelText('子流程固定发布版本').length).toBeGreaterThan(0)
    fireEvent.mouseDown(screen.getByRole('combobox', { name: '子流程目标流程' }))
    expect((await screen.findAllByText('子流程（#22）')).length).toBeGreaterThan(0)
    expect(screen.queryByText('普通流程（#23）')).toBeNull()
    await waitFor(() => expect(fetchFlowDefinitionVersions).toHaveBeenCalledWith(
      22,
      { page: 1, limit: 100 },
    ))
    fireEvent.click(screen.getByRole('button', { name: '添加输入映射' }))
    fireEvent.click(screen.getByRole('button', { name: '添加输出映射' }))
    await waitFor(() => {
      const config =
        onChange.mock.calls[onChange.mock.calls.length - 1]?.[0][0]
          .nodeProperty.subflowConfig
      expect(config.inputMapping).toHaveLength(1)
      expect(config.outputMapping).toHaveLength(1)
    })
    expect(screen.getByText(/禁止直接调用当前流程/)).toBeTruthy()
  })

  it('外部请求节点只选择启用连接操作并保存超时、映射和失败策略', async () => {
    const onChange = vi.fn()
    const external: FlowGraphNode = {
      nodeId: 'external',
      nodeType: 14,
      type: 'external_request',
      nodeName: '外部请求',
      nodeDisplayName: '外部请求',
      nodeFrom: 'start',
      nodeTo: ['end'],
      nodeProperty: {
        externalRequestConfig: {
          timeoutSeconds: 5,
          requestMapping: [],
          responseMapping: [],
          failureMode: 'pause',
          failureNextNodeId: '',
        },
      },
      extra: {},
    }
    render(<InspectorHarness initial={external} onChange={onChange} />)
    expect(screen.getByText('外部请求设置')).toBeTruthy()
    await waitFor(() => expect(fetchExternalConnections).toHaveBeenCalled())

    fireEvent.mouseDown(
      screen.getByRole('combobox', { name: '外部请求连接' }),
    )
    expect(
      (await screen.findAllByText('发票系统 · #3')).length,
    ).toBeGreaterThan(0)
    expect(screen.queryByText('停用连接 · #4')).toBeNull()
    const connectionOptions = await screen.findAllByText('发票系统 · #3', {
      selector: '.ant-select-item-option-content',
    })
    fireEvent.click(connectionOptions[connectionOptions.length - 1])

    await waitFor(() => {
      const config =
        onChange.mock.calls[onChange.mock.calls.length - 1]?.[0][0]
          .nodeProperty.externalRequestConfig
      expect(config.connectionId).toBe(3)
    })

    fireEvent.mouseDown(
      screen.getByRole('combobox', { name: '外部请求操作' }),
    )
    expect(
      (await screen.findAllByText('POST /invoices · 开票')).length,
    ).toBeGreaterThan(0)
    expect(screen.queryByText('POST /disabled · 停用操作')).toBeNull()
    const operationOptions = await screen.findAllByText(
      'POST /invoices · 开票',
      { selector: '.ant-select-item-option-content' },
    )
    fireEvent.click(operationOptions[operationOptions.length - 1])

    await waitFor(() => {
      const config =
        onChange.mock.calls[onChange.mock.calls.length - 1]?.[0][0]
          .nodeProperty.externalRequestConfig
      expect(config.operationId).toBe(31)
    })

    fireEvent.change(screen.getByLabelText('外部请求超时秒数'), {
      target: { value: '9' },
    })
    fireEvent.click(screen.getByRole('button', { name: '添加请求映射' }))
    fireEvent.click(screen.getByRole('button', { name: '添加响应映射' }))

    await waitFor(() => {
      const config =
        onChange.mock.calls[onChange.mock.calls.length - 1]?.[0][0]
          .nodeProperty.externalRequestConfig
      expect(config.timeoutSeconds).toBe(9)
      expect(config.requestMapping).toHaveLength(1)
      expect(config.responseMapping).toHaveLength(1)
    })

    fireEvent.click(screen.getByRole('radio', { name: '按失败走向继续' }))
    await waitFor(() => {
      const config =
        onChange.mock.calls[onChange.mock.calls.length - 1]?.[0][0]
          .nodeProperty.externalRequestConfig
      expect(config.failureMode).toBe('route')
    })
    expect(screen.getByText('外部结果先对账再重试')).toBeTruthy()
    expect(screen.getByText(/凭证仅由服务端凭证引用注入/)).toBeTruthy()
  })
})
