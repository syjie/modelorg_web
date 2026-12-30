import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp } from 'antd'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EntityFieldDTO } from '../../api/entity'
import {
  fetchEntityAutomationActions,
  fetchEntityAutomationRuns,
  fetchEntityAutomations,
  retryEntityAutomationRun,
  saveEntityAutomation,
  simulateEntityAutomation,
  type EntityAutomationDTO,
} from '../../api/entityAutomation'
import { fetchUsers } from '../../api/system'
import EntityAutomationPanel from './EntityAutomationPanel'

vi.mock('../../api/entityAutomation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/entityAutomation')>()
  return {
    ...actual,
    fetchEntityAutomations: vi.fn(),
    saveEntityAutomation: vi.fn(),
    fetchEntityAutomationActions: vi.fn(),
    simulateEntityAutomation: vi.fn(),
    fetchEntityAutomationRuns: vi.fn(),
    retryEntityAutomationRun: vi.fn(),
    fetchExternalConnections: vi.fn().mockResolvedValue([]),
  }
})

vi.mock('../../api/system', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/system')>()
  return { ...actual, fetchUsers: vi.fn() }
})

vi.mock('../../api/entity', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/entity')>()
  return {
    ...actual,
    fetchEntities: vi.fn().mockResolvedValue({ total: 0, list: [] }),
    fetchAdminEntityDetail: vi.fn().mockResolvedValue({ entity: null, fields: [] }),
  }
})

vi.mock('../../api/workflow', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/workflow')>()
  return { ...actual, fetchFlowDefinitions: vi.fn().mockResolvedValue({ total: 0, list: [] }) }
})

const fields: EntityFieldDTO[] = [
  {
    id: 1,
    entity_id: 8,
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
    entity_id: 8,
    field: 'state',
    type: 'select',
    label: '状态',
    default_source: '',
    sort: 2,
    status: 1,
    is_system: false,
  },
  {
    id: 3,
    entity_id: 8,
    field: 'deadline',
    type: 'datetime',
    label: '截止时间',
    default_source: '',
    sort: 3,
    status: 1,
    is_system: false,
  },
]

const automation: EntityAutomationDTO = {
  id: 12,
  entity_id: 8,
  name: '大额提醒',
  trigger_type: 'field_change',
  trigger_json: { fields: ['amount'] },
  condition_json: { field: 'amount', op: 'gt', value: 100 },
  enabled: true,
  version: 3,
  run_as_uid: 2,
  failure_policy: 'pause',
  update_time: '2026-01-01 10:00:00',
  recent_run: {
    id: 40,
    automation_id: 12,
    automation_version: 3,
    entity_id: 8,
    record_id: 21,
    change_key: 'change-21',
    status: 'failed',
    condition_matched: true,
    error_summary: '执行身份已停用',
    attempts: 1,
    create_time: '2026-01-01 10:05:00',
  },
}

const chooseSelectOption = async (combobox: HTMLElement, text: string) => {
  const selector = combobox.closest('.ant-select')?.querySelector('.ant-select-selector')
  fireEvent.mouseDown(selector || combobox)
  await waitFor(() => {
    expect(document.querySelectorAll('.ant-select-item-option-content').length).toBeGreaterThan(0)
  })
  const options = Array.from(document.querySelectorAll('.ant-select-item-option-content'))
  const target = options.find((option) => option.textContent?.includes(text))
  if (!target) throw new Error('未找到选项：' + text)
  fireEvent.click(target)
}

describe('实体自动化配置', () => {
  beforeEach(() => {
    vi.mocked(fetchUsers).mockResolvedValue({
      total: 1,
      list: [{ id: 2, username: 'runner', nickname: '执行人' }],
    })
    vi.mocked(fetchEntityAutomations).mockResolvedValue([automation])
    vi.mocked(saveEntityAutomation).mockResolvedValue(automation)
    vi.mocked(fetchEntityAutomationActions).mockResolvedValue([])
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('从引用定位到指定自动化，只打开对应动作', async () => {
    render(<AntdApp><EntityAutomationPanel entityId={8} fields={fields} focusId={12} /></AntdApp>)
    expect(await screen.findByText('编辑自动化')).toBeTruthy()
    expect(fetchEntityAutomationActions).toHaveBeenCalledWith(8, 12)
    expect(fetchEntityAutomationActions).toHaveBeenCalledTimes(1)
  })

  it('展示自动化列表、版本、最近运行状态和业务变更触发说明', async () => {
    render(
      <AntdApp>
        <EntityAutomationPanel entityId={8} fields={fields} />
      </AntdApp>,
    )

    await waitFor(() => expect(screen.getByText('大额提醒')).toBeTruthy())
    expect(screen.getByText('指定字段变化后')).toBeTruthy()
    expect(screen.getByText('v3')).toBeTruthy()
    expect(screen.getByText('执行人')).toBeTruthy()
    expect(screen.getByText('failed')).toBeTruthy()
    expect(screen.getByText('执行身份已停用')).toBeTruthy()
    expect(screen.getByText(/自动化由已提交的业务变更触发/)).toBeTruthy()
    expect(screen.getByText(/页面事件只影响当前交互/)).toBeTruthy()
  })

  it('切换启停时携带当前版本并翻转启用状态', async () => {
    render(
      <AntdApp>
        <EntityAutomationPanel entityId={8} fields={fields} />
      </AntdApp>,
    )

    await waitFor(() => expect(screen.getByText('大额提醒')).toBeTruthy())
    fireEvent.click(screen.getByRole('switch'))

    await waitFor(() => expect(saveEntityAutomation).toHaveBeenCalled())
    expect(saveEntityAutomation).toHaveBeenCalledWith(8, 12, {
      name: '大额提醒',
      trigger_type: 'field_change',
      trigger_json: { fields: ['amount'] },
      condition_json: { field: 'amount', op: 'gt', value: 100 },
      enabled: false,
      run_as_uid: 2,
      failure_policy: 'pause',
      expected_version: 3,
    })
  })

  it('新增自动化时按触发类型组装配置并以版本 0 保存', async () => {
    vi.mocked(saveEntityAutomation).mockResolvedValue({ ...automation, id: 13, version: 1 })
    render(
      <AntdApp>
        <EntityAutomationPanel entityId={8} fields={fields} />
      </AntdApp>,
    )

    await waitFor(() => expect(screen.getByText('大额提醒')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: '新增自动化' }))
    fireEvent.change(screen.getByLabelText('名称'), { target: { value: '新增后通知' } })
    await chooseSelectOption(screen.getByRole('combobox', { name: '执行身份' }), '执行人')
    fireEvent.click(screen.getByRole('button', { name: 'OK' }))

    await waitFor(() => expect(saveEntityAutomation).toHaveBeenCalled())
    expect(saveEntityAutomation).toHaveBeenCalledWith(8, undefined, {
      name: '新增后通知',
      trigger_type: 'after_create',
      trigger_json: {},
      condition_json: {},
      enabled: false,
      run_as_uid: 2,
      failure_policy: 'pause',
      expected_version: 0,
      actions: [],
    })
  })

  it('条件不是 JSON 对象时阻止保存并提示', async () => {
    render(
      <AntdApp>
        <EntityAutomationPanel entityId={8} fields={fields} />
      </AntdApp>,
    )

    await waitFor(() => expect(screen.getByText('大额提醒')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: '配置' }))
    await waitFor(() => expect((screen.getByRole('button', { name: 'OK' }) as HTMLButtonElement).disabled).toBe(false))
    fireEvent.change(screen.getByLabelText('触发条件（JSON）'), { target: { value: '[1,2]' } })
    fireEvent.click(screen.getByRole('button', { name: 'OK' }))

    await waitFor(() => expect(screen.getByText(/条件不是有效的 JSON 对象/)).toBeTruthy())
    expect(saveEntityAutomation).not.toHaveBeenCalled()
  })

  it('编辑自动化时在同一事务请求中提交配置与动作', async () => {
    vi.mocked(fetchEntityAutomationActions).mockResolvedValue([
      {
        id: 1,
        automation_id: 12,
        entity_id: 8,
        seq: 1,
        action_type: 'send_message',
        enabled: true,
        config_json: {
          mapping: [{ source: { kind: 'literal', value: 2 }, target: 'receiver', missing: 'error' }],
        },
      },
    ])
    vi.mocked(saveEntityAutomation).mockResolvedValue({ ...automation, version: 4 })
    render(
      <AntdApp>
        <EntityAutomationPanel entityId={8} fields={fields} />
      </AntdApp>,
    )

    await waitFor(() => expect(screen.getByText('大额提醒')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: '配置' }))
    await waitFor(() => expect(screen.getByText('动作 1')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'OK' }))

    await waitFor(() => expect(saveEntityAutomation).toHaveBeenCalled())
    expect(saveEntityAutomation).toHaveBeenCalledWith(8, 12, expect.objectContaining({
      expected_version: 3,
      actions: [{
        action_type: 'send_message',
        enabled: true,
        config: { mapping: [{ source: { kind: 'literal', value: 2 }, target: 'receiver', missing: 'error' }] },
      }],
    }))
  })

  it('动作尚未加载完成时禁止保存，避免用空列表覆盖既有动作', async () => {
    let resolveActions: (value: Awaited<ReturnType<typeof fetchEntityAutomationActions>>) => void = () => undefined
    vi.mocked(fetchEntityAutomationActions).mockImplementationOnce(() => new Promise((resolve) => {
      resolveActions = resolve
    }))
    render(
      <AntdApp>
        <EntityAutomationPanel entityId={8} fields={fields} />
      </AntdApp>,
    )

    await waitFor(() => expect(screen.getByText('大额提醒')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: '配置' }))
    const ok = screen.getByRole('button', { name: 'OK' })
    expect((ok as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(ok)
    expect(saveEntityAutomation).not.toHaveBeenCalled()

    resolveActions([{
      id: 1,
      automation_id: 12,
      entity_id: 8,
      seq: 1,
      action_type: 'send_message',
      enabled: true,
      config_json: { mapping: [] },
    }])
    await waitFor(() => expect(screen.getByText('动作 1')).toBeTruthy())
    expect((screen.getByRole('button', { name: 'OK' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('只读试运行展示命中结果与拟执行动作', async () => {
    vi.mocked(simulateEntityAutomation).mockResolvedValue({
      entity_id: 8,
      automation_id: 12,
      automation_version: 3,
      record_id: 0,
      matched: true,
      changed_fields: ['amount'],
      condition_json: {},
      actions: [
        {
          seq: 1,
          action_type: 'send_message',
          enabled: true,
          config: { mapping: [] },
          mappings: [{ target: 'receiver', source: 'literal', value: 2, present: true, missing: 'error' }],
          summary: '发送站内消息',
        },
      ],
    })
    render(
      <AntdApp>
        <EntityAutomationPanel entityId={8} fields={fields} />
      </AntdApp>,
    )

    await waitFor(() => expect(screen.getByText('大额提醒')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: '试运行' }))
    fireEvent.click(screen.getByRole('button', { name: '开始试运行' }))

    await waitFor(() => expect(simulateEntityAutomation).toHaveBeenCalledWith(8, 12, {
      record_id: undefined,
      sample: {},
      changed_fields: ['amount'],
    }))
    await waitFor(() => expect(screen.getByText('条件命中')).toBeTruthy())
    expect(screen.getAllByText('发送站内消息').length).toBeGreaterThan(0)
    expect(screen.getByText(/receiver ← literal/)).toBeTruthy()
  })

  it('运行记录展示时间线与动作状态，并可重试暂停的运行', async () => {
    vi.mocked(fetchEntityAutomationRuns).mockResolvedValue([
      {
        ...automation.recent_run!,
        status: 'paused',
        error_summary: '执行身份已停用，请启用后重试',
        changed_fields: ['amount'],
        actions: [
          {
            id: 5,
            run_id: 40,
            automation_id: 12,
            seq: 1,
            action_type: 'create_record',
            status: 'failed',
            target_entity_id: 99,
            target_record_id: 0,
            result_summary: '',
            error_summary: '目标实体尚未发布',
            attempts: 1,
            create_time: '2026-01-01 10:05:00',
          },
        ],
      },
    ])
    vi.mocked(retryEntityAutomationRun).mockResolvedValue({ ...automation.recent_run!, status: 'pending' })
    render(
      <AntdApp>
        <EntityAutomationPanel entityId={8} fields={fields} />
      </AntdApp>,
    )

    await waitFor(() => expect(screen.getByText('大额提醒')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: '运行记录' }))
    await waitFor(() => expect(screen.getByText('执行身份已停用，请启用后重试')).toBeTruthy())
    expect(screen.getByText(/动作 1 · 创建记录 · failed.*目标实体 #99/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    await waitFor(() => expect(retryEntityAutomationRun).toHaveBeenCalledWith(8, 12, 40))
  })

  it('试运行展示权限裁剪后的映射值', async () => {
    vi.mocked(simulateEntityAutomation).mockResolvedValue({
      entity_id: 8,
      automation_id: 12,
      automation_version: 3,
      record_id: 21,
      matched: true,
      changed_fields: ['amount'],
      condition_json: {},
      actions: [{
        seq: 1,
        action_type: 'update_record',
        enabled: true,
        config: { mapping: [] },
        mappings: [{
          target: 'amount', source: 'field:amount', source_kind: 'field', source_field: 'amount',
          present: true, missing: 'error', redacted: true,
        }],
        summary: '更新实体 #8 的单条记录',
      }],
    })
    render(
      <AntdApp>
        <EntityAutomationPanel entityId={8} fields={fields} />
      </AntdApp>,
    )

    await waitFor(() => expect(screen.getByText('大额提醒')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: '试运行' }))
    fireEvent.click(screen.getByRole('button', { name: '开始试运行' }))

    await waitFor(() => expect(screen.getByText(/amount ← field:amount：无权限查看/)).toBeTruthy())
  })

  it('不确定动作必须填写对账说明后才能重试', async () => {
    vi.mocked(fetchEntityAutomationRuns).mockResolvedValue([{
      ...automation.recent_run!,
      status: 'paused',
      error_summary: '外部结果不确定，请对账后人工确认',
      actions: [{
        id: 5,
        run_id: 40,
        automation_id: 12,
        seq: 1,
        action_type: 'call_connection',
        status: 'uncertain',
        target_entity_id: 0,
        target_record_id: 0,
        result_summary: '',
        error_summary: '外部结果不确定',
        attempts: 1,
        create_time: '2026-01-01 10:05:00',
      }],
    }])
    vi.mocked(retryEntityAutomationRun).mockResolvedValue({ ...automation.recent_run!, status: 'pending' })
    render(
      <AntdApp>
        <EntityAutomationPanel entityId={8} fields={fields} />
      </AntdApp>,
    )

    await waitFor(() => expect(screen.getByText('大额提醒')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: '运行记录' }))
    await waitFor(() => expect(screen.getByText('待对账')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: '对账后重试' }))

    expect(retryEntityAutomationRun).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '确认并重试' }))
    await waitFor(() => expect(screen.getByText('请填写对账说明')).toBeTruthy())
    expect(retryEntityAutomationRun).not.toHaveBeenCalled()

    fireEvent.change(screen.getByPlaceholderText('填写已核对的系统、结果及处理结论'), {
      target: { value: '已核对外部系统无成功记录，确认补执行一次' },
    })
    fireEvent.click(screen.getByRole('button', { name: '确认并重试' }))

    await waitFor(() => expect(retryEntityAutomationRun).toHaveBeenCalledWith(8, 12, 40, {
      confirm_uncertain: true,
      reconciliation_note: '已核对外部系统无成功记录，确认补执行一次',
      resolution: 'retry',
    }))
  })

  it('失效计划仍可记录不确定外部动作的对账结果', async () => {
    vi.mocked(fetchEntityAutomationRuns).mockResolvedValue([{
      ...automation.recent_run!,
      id: 41,
      status: 'canceled',
      error_summary: '自动化已停用，计划已取消',
      actions: [{
        id: 6,
        run_id: 41,
        automation_id: 12,
        seq: 1,
        action_type: 'call_connection',
        status: 'uncertain',
        target_entity_id: 0,
        target_record_id: 0,
        result_summary: '',
        error_summary: '外部结果不确定',
        attempts: 1,
        create_time: '2026-01-01 10:05:00',
      }],
    }])
    vi.mocked(retryEntityAutomationRun).mockResolvedValue({
      ...automation.recent_run!, status: 'canceled',
    })
    render(
      <AntdApp>
        <EntityAutomationPanel entityId={8} fields={fields} />
      </AntdApp>,
    )

    await waitFor(() => expect(screen.getByText('大额提醒')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: '运行记录' }))
    await waitFor(() => expect(screen.getByText('待对账')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: '对账处理' }))
    expect(screen.getByText(/失效计划不会再次执行/)).toBeTruthy()
    expect(screen.getByText('外部动作未生效：记录为未执行')).toBeTruthy()
    expect(screen.queryByText('外部动作未生效：确认后重新排队执行一次')).toBeNull()
    fireEvent.change(screen.getByPlaceholderText('填写已核对的系统、结果及处理结论'), {
      target: { value: '已核对，外部系统没有执行记录' },
    })
    fireEvent.click(screen.getByRole('button', { name: '保存对账结果' }))

    await waitFor(() => expect(retryEntityAutomationRun).toHaveBeenCalledWith(8, 12, 41, {
      confirm_uncertain: true,
      reconciliation_note: '已核对，外部系统没有执行记录',
      resolution: 'retry',
    }))
  })
})
