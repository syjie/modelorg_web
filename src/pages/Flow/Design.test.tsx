import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EntityDTO, EntityFieldDTO } from '../../api/entity'
import { fetchAdminEntityDetail, fetchEntities } from '../../api/entity'
import { ApiError } from '../../api/http'
import type { DeptOption, RoleDTO, UserOption } from '../../api/system'
import { fetchDepts, fetchRoles, fetchUsers } from '../../api/system'
import type {
  FlowDefinitionDetailDTO,
  FlowDesignVersionDTO,
  SaveFlowDesignPayload,
} from '../../api/workflow'
import {
  fetchFlowDefinitionDetail,
  fetchFlowDefinitionVersion,
  fetchFlowDefinitionVersions,
  offlineFlowDefinition,
  publishFlowDefinition,
  rollbackFlowDefinitionVersion,
  saveFlowDesign,
} from '../../api/workflow'
import type { FillConfig, ProcessFlowNode, ProcessFormJson } from '../../types/process'
import { defaultFillConfig } from '../../types/process'
import FlowDesign from './Design'

vi.mock('../../api/entity', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/entity')>()
  return {
    ...actual,
    fetchEntities: vi.fn(),
    fetchAdminEntityDetail: vi.fn(),
  }
})

vi.mock('../../api/system', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/system')>()
  return {
    ...actual,
    fetchUsers: vi.fn(),
    fetchDepts: vi.fn(),
    fetchRoles: vi.fn(),
  }
})

vi.mock('../../api/workflow', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/workflow')>()
  return {
    ...actual,
    fetchFlowDefinitionDetail: vi.fn(),
    fetchFlowDefinitionVersions: vi.fn(),
    fetchFlowDefinitionVersion: vi.fn(),
    saveFlowDesign: vi.fn(),
    saveFlowNodes: vi.fn(),
    publishFlowDefinition: vi.fn(),
    offlineFlowDefinition: vi.fn(),
    rollbackFlowDefinitionVersion: vi.fn(),
    updateFlowDefinition: vi.fn(),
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
    label: '事由',
    default_source: '',
    sort: 2,
    status: 1,
    is_system: false,
  },
]

const USERS: UserOption[] = [
  { id: 1, username: 'zhangsan', nickname: '张三' },
  { id: 2, username: 'lisi', nickname: '李四' },
]

const DEPTS: DeptOption[] = [{ id: 1, name: '研发部', parent_id: 0 }]

const ROLES: RoleDTO[] = [
  {
    id: 1,
    name: '财务审核',
    code: 'finance_audit',
    status: 1,
    create_time: '2026-12-16T09:00:00+08:00',
    update_time: '2026-12-16T09:00:00+08:00',
  },
]

const makeFormJson = (): ProcessFormJson => ({
  rule: [
    {
      type: 'number',
      field: 'amount',
      title: '金额',
      props: { formFieldType: 'number', placeholder: '请输入金额' },
      validate: [{ required: true, message: '请填写金额', trigger: 'blur' }],
    },
    {
      type: 'input',
      field: 'reason',
      title: '事由',
      props: { formFieldType: 'input', placeholder: '请输入事由' },
      validate: [],
    },
  ],
  options: {
    form: { labelWidth: 120, labelPosition: 'left' },
    formTitle: '费用报销单',
    description: '请如实填写报销信息',
  },
})

const makeFillJson = (): FillConfig => {
  const config = defaultFillConfig()
  config.fillSettings.totalCount = 4
  config.personnel.enableRelevant = true
  return config
}

const makeFlowJson = (options: { withCondition?: boolean } = {}): ProcessFlowNode[] => {
  const base: ProcessFlowNode[] = [
    {
      nodeId: 'start',
      nodeType: 1,
      nodeName: '发起人',
      nodeTo: [options.withCondition ? 'condition_1' : 'approval_1'],
      nodeX: 80,
      nodeY: 240,
      nodeProperty: {
        allowWithdrawOneNode: true,
        allowWithdrawMultipleNodes: false,
        allowPromoterUrge: true,
        fieldPrems: [
          { fieldId: 'amount', fieldName: '金额', perm: 'E' },
          { fieldId: 'reason', fieldName: '事由', perm: 'E' },
        ],
      },
    },
  ]
  if (options.withCondition) {
    base.push({
      nodeId: 'condition_1',
      nodeType: 3,
      nodeName: '条件分支',
      nodeFrom: 'start',
      nodeTo: ['approval_1', 'end'],
      nodeX: 320,
      nodeY: 240,
      nodeProperty: {
        groupRelation: true,
        defaultTransitionNodeId: 'end',
        groupConditions: [
          {
            groupId: 'group_1',
            groupName: '条件组1',
            weight: 1,
            condRelation: true,
            targetNodeId: '',
            conditionList: [],
          },
        ],
      },
    })
  }
  base.push(
    {
      nodeId: 'approval_1',
      nodeType: 4,
      nodeName: '部门审批',
      nodeFrom: options.withCondition ? 'condition_1' : 'start',
      nodeTo: ['end'],
      nodeX: options.withCondition ? 560 : 320,
      nodeY: 240,
      nodeProperty: {
        handlerType: 4,
        assigneeList: [{ type: 1, targetId: 1, name: '张三' }],
        enableCountersign: false,
        allowReject: true,
        fieldPrems: [
          { fieldId: 'amount', fieldName: '金额', perm: 'R' },
          { fieldId: 'reason', fieldName: '事由', perm: 'R' },
        ],
      },
    },
    {
      nodeId: 'end',
      nodeType: 99,
      nodeName: '结束',
      nodeFrom: 'approval_1',
      nodeTo: [],
      nodeX: options.withCondition ? 800 : 560,
      nodeY: 240,
      nodeProperty: {},
    },
  )
  return base
}

const makeDetail = (
  options: {
    status?: 0 | 1 | 2
    type?: 1 | 2
    withCondition?: boolean
    topLevelForm?: boolean
  } = {},
): FlowDefinitionDetailDTO => {
  const formJson = makeFormJson()
  const fillJson = makeFillJson()
  const flowJson = makeFlowJson({ withCondition: options.withCondition })
  const status = options.status ?? 0
  const type = options.type ?? 2
  return {
    definition: {
      id: 1,
      name: '费用报销',
      api_name: 'expense_approval',
      form_mode: 'reference',
      entity_id: 10,
      status,
      version: 1,
      group_id: 3,
      type,
      bg_color: '#ff684a',
      icon: 'account_tree',
      description: '费用报销审批',
      create_uid: 1,
      update_uid: 1,
      create_time: '2026-12-16T09:00:00+08:00',
      update_time: '2026-12-16T09:00:00+08:00',
      ...(options.topLevelForm ? {} : { form_json: formJson }),
      fill_json: fillJson,
      flow_json: flowJson,
    },
    ...(options.topLevelForm ? { form_json: formJson } : {}),
    entity: ENTITY,
    fields: FIELDS,
    nodes: [],
    layouts: [],
  }
}

const VERSION: FlowDesignVersionDTO = {
  id: 101,
  flow_id: 1,
  version_no: 2,
  source: 'save',
  source_version_no: 0,
  name: '费用报销',
  icon: 'account_tree',
  description: '费用报销审批',
  group_id: 3,
  type: 2,
  bg_color: '#ff684a',
  create_uid: 1,
  creator_name: '张三',
  create_time: '2026-12-17T09:30:00+08:00',
}

const makeVersion = (versionNo: number): FlowDesignVersionDTO => ({
  ...VERSION,
  id: 100 + versionNo,
  version_no: versionNo,
  description: `版本 ${versionNo}`,
})

const mergeSavedDetail = (
  base: FlowDefinitionDetailDTO,
  payload: SaveFlowDesignPayload,
): FlowDefinitionDetailDTO => {
  const definition = {
    ...base.definition,
    ...(payload.name !== undefined ? { name: payload.name } : {}),
    ...(payload.icon !== undefined ? { icon: payload.icon } : {}),
    ...(payload.description !== undefined ? { description: payload.description } : {}),
    ...(payload.group_id !== undefined ? { group_id: payload.group_id } : {}),
    ...(payload.type !== undefined ? { type: payload.type } : {}),
    ...(payload.bg_color !== undefined ? { bg_color: payload.bg_color } : {}),
    ...(payload.form_json !== undefined ? { form_json: payload.form_json } : {}),
    ...(payload.fill_json !== undefined ? { fill_json: payload.fill_json } : {}),
    ...(payload.flow_json !== undefined ? { flow_json: payload.flow_json } : {}),
  }
  return {
    ...base,
    definition,
    ...(payload.form_json !== undefined ? { form_json: payload.form_json } : {}),
    ...(payload.fill_json !== undefined ? { fill_json: payload.fill_json } : {}),
    ...(payload.flow_json !== undefined ? { flow_json: payload.flow_json } : {}),
  }
}

const renderPage = () =>
  render(
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <MemoryRouter initialEntries={['/admin/flows/1']}>
          <Routes>
            <Route path="/admin/flows/:id" element={<FlowDesign />} />
            <Route path="/admin/flows" element={<div>流程列表页</div>} />
          </Routes>
        </MemoryRouter>
      </AntdApp>
    </ConfigProvider>,
  )

const chooseSelectOption = async (combobox: HTMLElement, optionText: string) => {
  fireEvent.mouseDown(combobox)
  const options = await screen.findAllByText(optionText, {
    selector: '.ant-select-item-option-content',
  })
  const visibleOptions = options.filter((option) => {
    const dropdown = option.closest('.ant-select-dropdown')
    return dropdown && !dropdown.classList.contains('ant-select-dropdown-hidden')
  })
  const target = visibleOptions[visibleOptions.length - 1] || options[options.length - 1]
  fireEvent.click(target)
}

const selectCombobox = (label: string): HTMLElement => {
  const input = screen.getByRole('combobox', { name: label })
  return input.closest('.ant-select')?.querySelector('.ant-select-selector') || input
}

describe('流程设计器 /admin/flows/:id', () => {
  beforeEach(() => {
    vi.mocked(fetchFlowDefinitionDetail).mockResolvedValue(makeDetail())
    vi.mocked(fetchFlowDefinitionVersions).mockResolvedValue({
      total: 1,
      list: [VERSION],
    })
    vi.mocked(fetchFlowDefinitionVersion).mockResolvedValue({
      ...VERSION,
      settings_json: { allow_withdraw: true },
      form_json: makeFormJson(),
      fill_json: makeFillJson(),
      flow_json: makeFlowJson(),
    })
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue({
      entity: ENTITY,
      fields: FIELDS,
      relations: [],
      layouts: [],
      acls: [],
      enabled_count: FIELDS.length,
    })
    vi.mocked(fetchEntities).mockResolvedValue({
      total: 1,
      list: [{ ...ENTITY, field_count: FIELDS.length }],
    })
    vi.mocked(fetchUsers).mockResolvedValue({ total: USERS.length, list: USERS })
    vi.mocked(fetchDepts).mockResolvedValue(DEPTS)
    vi.mocked(fetchRoles).mockResolvedValue({ list: ROLES })
    vi.mocked(saveFlowDesign).mockImplementation(async (_id, payload) =>
      mergeSavedDetail(makeDetail(), payload),
    )
    vi.mocked(publishFlowDefinition).mockResolvedValue({ version: 2, status: 1 })
    vi.mocked(offlineFlowDefinition).mockResolvedValue({ status: 2 })
    vi.mocked(rollbackFlowDefinitionVersion).mockResolvedValue(makeDetail())
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('展示三步式设计器并回显三份设计 JSON', async () => {
    vi.mocked(fetchFlowDefinitionDetail).mockResolvedValue(
      makeDetail({ topLevelForm: true }),
    )
    renderPage()

    expect(await screen.findByText('费用报销单')).toBeTruthy()
    expect(screen.getByText('金额', { selector: '.fd-field-label' })).toBeTruthy()
    expect(screen.getByText('事由', { selector: '.fd-field-label' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /表单设计/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /填单设置/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /流程设定/ })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /填单设置/ }))
    expect(await screen.findByRole('heading', { name: '人员权限' })).toBeTruthy()
    expect(screen.getByText('填写设置', { selector: '.fill-menu-label' })).toBeTruthy()
    expect(screen.getByText('数据提交', { selector: '.fill-menu-label' })).toBeTruthy()
    expect(screen.getByText('打印设置', { selector: '.fill-menu-label' })).toBeTruthy()
    expect(screen.getByText('提醒设置', { selector: '.fill-menu-label' })).toBeTruthy()
    expect(screen.getByText('高级设置', { selector: '.fill-menu-label' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /填写设置/ }))
    expect((screen.getByLabelText('总次数') as HTMLInputElement).value).toBe('4')

    fireEvent.click(screen.getByRole('button', { name: /流程设定/ }))
    expect(await screen.findByText(/3 个节点 · 2 条连线/)).toBeTruthy()
    expect(screen.getAllByText('部门审批').length).toBeGreaterThan(0)
    expect(screen.queryByText('节点列表')).toBeNull()
    expect(screen.queryByRole('button', { name: '添加抄送人节点' })).toBeNull()
  })

  it('流程设定可把节点连线切换为曲线并随设计保存', async () => {
    renderPage()
    expect(await screen.findByText('费用报销单')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /流程设定/ }))
    fireEvent.click(await screen.findByRole('button', { name: '选择节点部门审批' }))
    fireEvent.click(screen.getByRole('radio', { name: '曲线' }))
    await waitFor(() =>
      expect(screen.getByText('曲线').closest('label')?.className).toContain(
        'ant-radio-button-wrapper-checked',
      ),
    )

    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() => expect(saveFlowDesign).toHaveBeenCalledTimes(1))

    const [, payload] = vi.mocked(saveFlowDesign).mock.calls[0]
    expect(
      payload.flow_json?.find((node) => node.nodeId === 'approval_1')?.nodeProperty
        ?.transitionLineShape,
    ).toBe('curve')
  })

  it('拖动第二个节点到发起节点下方后整条流程切换为纵向布局', async () => {
    renderPage()
    expect(await screen.findByText('费用报销单')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /流程设定/ }))
    const approval = await screen.findByRole('button', { name: '选择节点部门审批' })
    fireEvent.pointerDown(approval, { clientX: 100, clientY: 100 })
    fireEvent.pointerMove(window, { clientX: -140, clientY: 340 })
    fireEvent.pointerUp(window)

    await waitFor(() => expect(approval.style.left).toBe('38px'))
    expect(approval.style.top).toBe('480px')
    const end = screen.getByRole('button', { name: '选择节点结束' })
    expect(end.style.left).toBe('80px')
    expect(end.style.top).toBe('612px')

    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() => expect(saveFlowDesign).toHaveBeenCalledTimes(1))
    const [, payload] = vi.mocked(saveFlowDesign).mock.calls[0]
    expect(
      payload.flow_json?.find((node) => node.nodeId === 'approval_1'),
    ).toMatchObject({ nodeX: 38, nodeY: 480 })
    expect(
      payload.flow_json?.find((node) => node.nodeId === 'end'),
    ).toMatchObject({ nodeX: 80, nodeY: 612 })
  })

  it('删除中间节点会同时移除前后连线，不自动桥接', async () => {
    renderPage()
    expect(await screen.findByText('费用报销单')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /流程设定/ }))
    fireEvent.click(await screen.findByRole('button', { name: '选择节点部门审批' }))
    fireEvent.keyDown(window, { key: 'Delete' })
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: '选择节点部门审批' })).toBeNull(),
    )
    expect(document.querySelectorAll('.fc-edge')).toHaveLength(0)
  })

  it('选中连线后按键盘 Backspace 删除', async () => {
    renderPage()
    expect(await screen.findByText('费用报销单')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /流程设定/ }))
    expect(document.querySelectorAll('.fc-edge')).toHaveLength(2)
    const edgeHit = document.querySelector('.fc-edge-hit') as SVGPathElement
    expect(edgeHit).toBeTruthy()
    fireEvent.click(edgeHit)
    fireEvent.keyDown(window, { key: 'Backspace' })
    await waitFor(() => expect(document.querySelectorAll('.fc-edge')).toHaveLength(1))
  })

  it('草稿中编辑表单字段并通过统一接口保存完整设计载荷', async () => {
    renderPage()
    expect(await screen.findByText('费用报销单')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '添加单行文字' }))
    expect(await screen.findByText('共 3 个字段')).toBeTruthy()

    const titleInput = screen.getByDisplayValue('单行文字')
    fireEvent.change(titleInput, { target: { value: '备注说明' } })
    expect(screen.getByDisplayValue('备注说明')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() => expect(saveFlowDesign).toHaveBeenCalledTimes(1))

    const [flowId, payload] = vi.mocked(saveFlowDesign).mock.calls[0]
    expect(flowId).toBe(1)
    expect(payload.form_json?.rule).toHaveLength(3)
    expect(payload.form_json?.rule[2]).toMatchObject({
      field: 'text',
      title: '备注说明',
      type: 'input',
    })
    expect(Object.keys(payload.fill_json || {}).sort()).toEqual([
      'advancedSettings',
      'fillSettings',
      'personnel',
      'printSettings',
      'remindSettings',
      'submitSettings',
    ])
    expect(payload.flow_json).toHaveLength(3)
    const approval = payload.flow_json?.find((node) => node.nodeId === 'approval_1')
    expect(approval?.nodeProperty?.fieldPrems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ fieldId: 'text', perm: 'R' }),
      ]),
    )
    expect(payload.group_id).toBe(3)
    expect(payload.type).toBe(2)
    expect(payload.bg_color).toBe('#ff684a')
    expect(payload.name).toBe('费用报销')
  })

  it('表单字段可配置文本格式、校验范围与固定默认值并随设计保存', async () => {
    renderPage()
    expect(await screen.findByText('费用报销单')).toBeTruthy()

    fireEvent.click(screen.getByText('事由', { selector: '.fd-field-label' }))
    await chooseSelectOption(selectCombobox('文本格式'), '邮箱')

    const minLengthInput = screen.getByLabelText('最小长度')
    fireEvent.change(minLengthInput, { target: { value: '2' } })
    fireEvent.blur(minLengthInput)
    const maxLengthInput = screen.getByLabelText('最大长度')
    fireEvent.change(maxLengthInput, { target: { value: '20' } })
    fireEvent.blur(maxLengthInput)
    fireEvent.change(screen.getByLabelText('格式正则'), {
      target: { value: '^[a-z]+$' },
    })

    await chooseSelectOption(selectCombobox('默认值来源'), '固定值')
    const fixedValueInput = await screen.findByLabelText('固定默认值')
    fireEvent.change(fixedValueInput, { target: { value: '默认事由' } })

    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() => expect(saveFlowDesign).toHaveBeenCalledTimes(1))

    const [, payload] = vi.mocked(saveFlowDesign).mock.calls[0]
    const reasonRule = payload.form_json?.rule.find((rule) => rule.field === 'reason')
    expect(reasonRule?.props).toMatchObject({
      defaultValueSource: 'fixed',
      customDefaultValue: '默认事由',
      default_value: '默认事由',
    })
    expect(reasonRule?.value).toBe('默认事由')
    expect(reasonRule?.validate).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ format: 'email' }),
        expect.objectContaining({ min_length: 2 }),
        expect.objectContaining({ max_length: 20 }),
        expect.objectContaining({ pattern: '^[a-z]+$' }),
      ]),
    )
  })

  it('表单字段可配置填单人部门及日期来源并随设计保存', async () => {
    renderPage()
    expect(await screen.findByText('费用报销单')).toBeTruthy()

    fireEvent.click(screen.getByText('事由', { selector: '.fd-field-label' }))
    await chooseSelectOption(selectCombobox('默认值来源'), '填单人部门')
    expect(screen.queryByLabelText('固定默认值')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '添加日期' }))
    expect(await screen.findByText('共 3 个字段')).toBeTruthy()
    await chooseSelectOption(selectCombobox('默认值来源'), '填写前一天')

    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() => expect(saveFlowDesign).toHaveBeenCalledTimes(1))

    const [, payload] = vi.mocked(saveFlowDesign).mock.calls[0]
    const reasonRule = payload.form_json?.rule.find((rule) => rule.field === 'reason')
    const dateRule = payload.form_json?.rule.find((rule) => rule.field === 'date')
    expect(reasonRule?.props?.defaultValueSource).toBe('filler_dept')
    expect(reasonRule?.props?.customDefaultValue).toBeUndefined()
    expect(dateRule?.props?.defaultValueSource).toBe('date_prev')
  })

  it('已有填单人部门默认值改为无后保存显式清空且不残留固定值', async () => {
    const detail = makeDetail()
    const reason = detail.definition.form_json?.rule.find((rule) => rule.field === 'reason')
    if (!reason) throw new Error('测试数据缺少事由字段')
    reason.value = '历史固定值'
    reason.props = {
      ...(reason.props || {}),
      defaultValueSource: 'filler_dept',
      customDefaultValue: '历史固定值',
      default_value: '历史固定值',
      defaultValue: '历史固定值',
    }
    vi.mocked(fetchFlowDefinitionDetail).mockResolvedValue(detail)

    renderPage()
    expect(await screen.findByText('费用报销单')).toBeTruthy()

    fireEvent.click(screen.getByText('事由', { selector: '.fd-field-label' }))
    const defaultSelect = selectCombobox('默认值来源')
    const selectContainer = defaultSelect.closest('.ant-select')
    const clearButton = selectContainer?.querySelector('.ant-select-clear')
    if (!clearButton) throw new Error('默认值来源清空按钮未渲染')
    fireEvent.mouseDown(clearButton)

    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() => expect(saveFlowDesign).toHaveBeenCalledTimes(1))

    const [, payload] = vi.mocked(saveFlowDesign).mock.calls[0]
    const reasonRule = payload.form_json?.rule.find((rule) => rule.field === 'reason')
    expect(reasonRule?.props).toHaveProperty('defaultValueSource', '')
    expect(reasonRule?.props).not.toHaveProperty('customDefaultValue')
    expect(reasonRule?.props).not.toHaveProperty('default_value')
    expect(reasonRule?.props).not.toHaveProperty('defaultValue')
    expect(reasonRule?.value).toBe('')
  })

  it('填单设置六区修改后保存并携带完整 fill_json', async () => {
    renderPage()
    expect(await screen.findByText('费用报销单')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /填单设置/ }))
    fireEvent.click(screen.getByRole('button', { name: /填写设置/ }))

    const totalCount = screen.getByLabelText('总次数')
    fireEvent.change(totalCount, { target: { value: '6' } })
    fireEvent.blur(totalCount)

    fireEvent.click(screen.getByRole('button', { name: /数据提交/ }))
    expect(await screen.findByText('提交后提示页面')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /打印设置/ }))
    expect(await screen.findByRole('heading', { name: '应用端明细打印' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /提醒设置/ }))
    expect(await screen.findByText('通知方式')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /高级设置/ }))
    expect(await screen.findByText('流程协作控制')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() => expect(saveFlowDesign).toHaveBeenCalledTimes(1))

    const [, payload] = vi.mocked(saveFlowDesign).mock.calls[0]
    expect(payload.fill_json?.fillSettings.totalCount).toBe(6)
    expect(payload.fill_json?.fillSettings.restrictions).toMatchObject({
      allowDraft: true,
      allowAlbumUpload: true,
      imageWatermark: false,
      allowDeleteSubmitted: false,
      allowAnonymous: false,
    })
    expect(payload.fill_json?.submitSettings).toMatchObject({
      redirectType: 'system',
      systemPage: 'submitted',
      redirectUrl: '',
    })
    expect(payload.fill_json?.printSettings.enableAppDetailPrint).toBe(true)
    expect(payload.fill_json?.remindSettings.notificationMethods).toEqual(['site', 'wecom'])
    expect(payload.fill_json?.advancedSettings).toMatchObject({
      allowMentionToAddRelevant: true,
      showReadRecords: false,
      allowSubmitterClosePending: true,
      allowSubmitterCopyForm: true,
    })
  })

  it('审批节点可配置部门负责人策略并保存 E/R/H 字段权限', async () => {
    renderPage()
    expect(await screen.findByText('费用报销单')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /流程设定/ }))
    expect(await screen.findByText('审批人配置')).toBeTruthy()

    await chooseSelectOption(selectCombobox('审批人类型'), '部门负责人')
    expect(await screen.findByText('发起人所在部门负责人')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: '指定部门的负责人' }))
    expect(await screen.findByRole('combobox', { name: '指定部门' })).toBeTruthy()
    await chooseSelectOption(selectCombobox('指定部门'), '研发部')

    const amountPermItem = screen
      .getByText('金额', { selector: '.fi-perm-label' })
      .closest('.fi-perm-item') as HTMLElement
    fireEvent.click(within(amountPermItem).getByRole('radio', { name: '可编辑' }))
    const reasonPermItem = screen
      .getByText('事由', { selector: '.fi-perm-label' })
      .closest('.fi-perm-item') as HTMLElement
    fireEvent.click(within(reasonPermItem).getByRole('radio', { name: '隐藏' }))

    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() => expect(saveFlowDesign).toHaveBeenCalledTimes(1))

    const [, payload] = vi.mocked(saveFlowDesign).mock.calls[0]
    const approval = payload.flow_json?.find((node) => node.nodeId === 'approval_1')
    expect(approval?.nodeProperty).toMatchObject({
      handlerType: 2,
      deptSourceType: 2,
      customDepts: [{ deptId: 1, name: '研发部' }],
    })
    expect(approval?.nodeProperty?.fieldPrems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ fieldId: 'amount', perm: 'E' }),
        expect.objectContaining({ fieldId: 'reason', perm: 'H' }),
      ]),
    )
  })

  it('条件节点可配置条件组字段、操作符、比较值与流转目标', async () => {
    vi.mocked(fetchFlowDefinitionDetail).mockResolvedValue(
      makeDetail({ withCondition: true }),
    )
    renderPage()
    expect(await screen.findByText('费用报销单')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /流程设定/ }))
    fireEvent.click(await screen.findByRole('button', { name: '选择节点条件分支' }))
    expect(await screen.findByText('条件分支配置')).toBeTruthy()

    fireEvent.click(screen.getByText('+ 添加条件'))
    expect(await screen.findByRole('combobox', { name: '条件字段1' })).toBeTruthy()

    await chooseSelectOption(selectCombobox('条件字段1'), '金额')
    await chooseSelectOption(selectCombobox('条件运算符1'), '大于等于')
    const valueInput = screen.getByLabelText('条件比较值')
    fireEvent.change(valueInput, { target: { value: '100' } })
    fireEvent.blur(valueInput)
    await chooseSelectOption(selectCombobox('条件组1流转目标'), '部门审批（审批）')

    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() => expect(saveFlowDesign).toHaveBeenCalledTimes(1))

    const [, payload] = vi.mocked(saveFlowDesign).mock.calls[0]
    const conditionNode = payload.flow_json?.find((node) => node.nodeId === 'condition_1')
    expect(conditionNode?.nodeType).toBe(3)
    expect(conditionNode?.nodeProperty?.defaultTransitionNodeId).toBe('end')
    expect(conditionNode?.nodeProperty?.groupConditions).toEqual([
      expect.objectContaining({
        groupId: 'group_1',
        weight: 1,
        condRelation: true,
        targetNodeId: 'approval_1',
        conditionList: [
          expect.objectContaining({
            field: 'amount',
            op: 'gte',
            value: 100,
          }),
        ],
      }),
    ])
    expect(conditionNode?.nodeTo).toEqual(['approval_1', 'end'])
  })

  it('字段标识改名后同步流程条件与字段权限引用', async () => {
    vi.mocked(fetchFlowDefinitionDetail).mockResolvedValue(
      makeDetail({ withCondition: true }),
    )
    renderPage()
    expect(await screen.findByText('费用报销单')).toBeTruthy()

    fireEvent.click(screen.getByText('金额', { selector: '.fd-field-label' }))
    expect(await screen.findByText('已被 2 处引用')).toBeTruthy()
    const fieldKeyInput = await screen.findByDisplayValue('amount')
    fireEvent.change(fieldKeyInput, { target: { value: 'total_amount' } })
    fireEvent.blur(fieldKeyInput)
    const confirmDialog = await screen.findByRole('dialog')
    expect(within(confirmDialog).getAllByText('修改字段标识').length).toBeGreaterThan(0)
    fireEvent.click(within(confirmDialog).getByRole('button', { name: '修改并同步' }))

    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() => expect(saveFlowDesign).toHaveBeenCalledTimes(1))

    const [, payload] = vi.mocked(saveFlowDesign).mock.calls[0]
    expect(payload.form_json?.rule[0].field).toBe('total_amount')
    const conditionNode = payload.flow_json?.find((node) => node.nodeId === 'condition_1')
    expect(conditionNode?.nodeProperty?.groupConditions?.[0].conditionList).toEqual([])
    const approval = payload.flow_json?.find((node) => node.nodeId === 'approval_1')
    expect(approval?.nodeProperty?.fieldPrems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ fieldId: 'total_amount', perm: 'R' }),
      ]),
    )
    expect(
      approval?.nodeProperty?.fieldPrems?.some((item) => item.fieldId === 'amount'),
    ).toBe(false)
  })

  it('发布流程先保存设计，再调用发布接口并刷新为只读状态', async () => {
    const draft = makeDetail()
    const published = makeDetail({ status: 1 })
    const order: string[] = []
    vi.mocked(fetchFlowDefinitionDetail)
      .mockResolvedValueOnce(draft)
      .mockResolvedValue(published)
    vi.mocked(saveFlowDesign).mockImplementation(async (_id, payload) => {
      order.push('save')
      return mergeSavedDetail(draft, payload)
    })
    vi.mocked(publishFlowDefinition).mockImplementation(async () => {
      order.push('publish')
      return { version: 2, status: 1 }
    })

    renderPage()
    expect(await screen.findByText('费用报销单')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '发布流程' }))
    await waitFor(() => expect(publishFlowDefinition).toHaveBeenCalledWith(1))

    expect(order).toEqual(['save', 'publish'])
    expect(saveFlowDesign).toHaveBeenCalledTimes(1)
    expect(publishFlowDefinition).toHaveBeenCalledTimes(1)
    expect(await screen.findByText(/流程已发布，设计内容只读/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: '发起流程' })).toBeNull()
    expect(screen.queryByRole('button', { name: '发布流程' })).toBeNull()
  })

  it('保存失败返回 error_nodes 时自动切到流程设定并高亮错误节点', async () => {
    vi.mocked(saveFlowDesign).mockRejectedValue(
      new ApiError(400, '节点配置有误', { error_nodes: [{ node_id: 'approval_1' }] }),
    )
    renderPage()
    expect(await screen.findByText('费用报销单')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/ }))
    await waitFor(() => expect(saveFlowDesign).toHaveBeenCalledTimes(1))

    expect(await screen.findByText('审批人配置')).toBeTruthy()
    await waitFor(() => {
      expect(document.querySelector('.fc-node.is-error')).toBeTruthy()
    })
  })

  it('已发布流程保持只读且不触发保存与发布请求', async () => {
    vi.mocked(fetchFlowDefinitionDetail).mockResolvedValue(makeDetail({ status: 1 }))
    renderPage()

    expect(await screen.findByText(/流程已发布，设计内容只读/)).toBeTruthy()
    const saveButton = screen.getByRole('button', {
      name: /^保\s*存$/,
    }) as HTMLButtonElement
    const saveExitButton = screen.getByRole('button', {
      name: '保存并退出',
    }) as HTMLButtonElement
    const basicButton = screen.getByRole('button', {
      name: '基础设置',
    }) as HTMLButtonElement

    expect(saveButton.disabled).toBe(true)
    expect(saveExitButton.disabled).toBe(true)
    expect(basicButton.disabled).toBe(true)
    expect(screen.queryByRole('button', { name: '发布流程' })).toBeNull()
    expect(screen.queryByRole('button', { name: '发起流程' })).toBeNull()
    expect(screen.getByRole('button', { name: /下\s*架/ })).toBeTruthy()
    expect(saveFlowDesign).not.toHaveBeenCalled()
    expect(publishFlowDefinition).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: /流程设定/ }))
    expect(await screen.findByText('流程已发布，节点配置只读')).toBeTruthy()
  })

  it('打开版本历史并查看完整设计快照', async () => {
    renderPage()
    expect(await screen.findByText('费用报销单')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '版本历史' }))
    expect(await screen.findByText('v2')).toBeTruthy()
    expect(screen.getByText('张三')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /^查\s*看$/ }))
    expect(await screen.findByText('版本 v2 快照')).toBeTruthy()
    expect(await screen.findByText('表单设计 JSON')).toBeTruthy()
    expect(screen.getByText('填单设置 JSON')).toBeTruthy()
    expect(screen.getByText('流程设定 JSON')).toBeTruthy()
    expect(screen.getByText('基础设置 JSON')).toBeTruthy()
    fireEvent.click(screen.getByText('基础设置 JSON'))
    expect(await screen.findByText(/"allow_withdraw": true/)).toBeTruthy()
    expect(fetchFlowDefinitionVersion).toHaveBeenCalledWith(1, 101)
  })

  it('版本历史支持分页加载更早版本', async () => {
    const firstPage = Array.from({ length: 20 }, (_, index) => makeVersion(25 - index))
    const secondPage = Array.from({ length: 5 }, (_, index) => makeVersion(5 - index))
    vi.mocked(fetchFlowDefinitionVersions).mockImplementation(async (_flowId, params) => ({
      total: 25,
      list: (params?.page ?? 1) === 1 ? firstPage : secondPage,
    }))

    renderPage()
    expect(await screen.findByText('费用报销单')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '版本历史' }))
    expect(await screen.findByText('加载更多（已显示 20/25）')).toBeTruthy()
    expect(fetchFlowDefinitionVersions).toHaveBeenCalledWith(1, { page: 1, limit: 20 })

    fireEvent.click(screen.getByRole('button', { name: /加载更多/ }))
    expect(await screen.findByText('v1')).toBeTruthy()
    await waitFor(() =>
      expect(fetchFlowDefinitionVersions).toHaveBeenLastCalledWith(1, { page: 2, limit: 20 }),
    )
    expect(screen.queryByRole('button', { name: /加载更多/ })).toBeNull()
  })

  it('恢复历史版本会覆盖当前设计并生成新的恢复记录', async () => {
    const restored = makeDetail()
    restored.definition.name = '历史版本报销'
    vi.mocked(rollbackFlowDefinitionVersion).mockResolvedValue(restored)

    renderPage()
    expect(await screen.findByText('费用报销单')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '版本历史' }))
    fireEvent.click(await screen.findByRole('button', { name: '恢复此版本' }))
    fireEvent.click(await screen.findByRole('button', { name: /^恢\s*复$/ }))

    await waitFor(() =>
      expect(rollbackFlowDefinitionVersion).toHaveBeenCalledWith(1, 101),
    )
    await waitFor(() =>
      expect(
        (document.querySelector('.flow-title-input') as HTMLInputElement | null)?.value,
      ).toBe('历史版本报销'),
    )
    expect(saveFlowDesign).not.toHaveBeenCalled()
  })

  it('已发布流程可查看但不可恢复历史版本', async () => {
    vi.mocked(fetchFlowDefinitionDetail).mockResolvedValue(makeDetail({ status: 1 }))
    renderPage()
    expect(await screen.findByText(/流程已发布，设计内容只读/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '版本历史' }))
    const restoreButton = (await screen.findByRole('button', {
      name: '恢复此版本',
    })) as HTMLButtonElement
    expect(restoreButton.disabled).toBe(true)
    expect(screen.getByText('流程已发布，当前只能查看历史版本；下架后可恢复。')).toBeTruthy()
  })

  it('普通单在流程设定步骤提示不支持流程设定', async () => {
    vi.mocked(fetchFlowDefinitionDetail).mockResolvedValue(makeDetail({ type: 1 }))
    renderPage()
    expect(await screen.findByText('费用报销单')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /流程设定/ }))
    expect(await screen.findByText('普通单不支持流程设定')).toBeTruthy()
    expect(document.querySelector('.flow-designer-shell')).toBeNull()
  })
})
