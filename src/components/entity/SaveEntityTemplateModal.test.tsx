import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type {
  EntityDetailDTO,
  EntityViewCatalogDTO,
} from '../../api/entity'
import {
  fetchAdminEntityDetail,
  fetchAdminEntityViews,
  fetchEntityRules,
  fetchUniqueRules,
  saveEntityTemplate,
} from '../../api/entity'
import SaveEntityTemplateModal from './SaveEntityTemplateModal'

vi.mock('../../api/entity', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/entity')>()
  return {
    ...actual,
    fetchAdminEntityDetail: vi.fn(),
    fetchAdminEntityViews: vi.fn(),
    fetchEntityRules: vi.fn(),
    fetchUniqueRules: vi.fn(),
    saveEntityTemplate: vi.fn(),
  }
})

const DETAIL = {
  entity: {
    id: 1,
    name: '费用',
    api_name: 'expense',
    title_field: 'title',
    acl_mode: 'all',
    status: 0,
    version: 0,
    is_system: false,
    remark: '',
    create_uid: 1,
    update_uid: 1,
    create_time: '2026-12-16T10:00:00+08:00',
    update_time: '2026-12-16T10:00:00+08:00',
  },
  fields: [
    {
      id: 11,
      entity_id: 1,
      field: 'state',
      type: 'select',
      label: '状态',
      options_json: [
        { label: '打开', value: 'open' },
        { label: '关闭', value: 'closed' },
      ],
      default_source: '',
      sort: 1,
      status: 1,
      is_system: false,
    },
  ],
  relations: [],
  layouts: [],
  acls: [],
  enabled_count: 1,
} as EntityDetailDTO

const CATALOG = {
  entity_id: 1,
  preferred_view_id: 0,
  views: [],
  default_view: {
    id: 0,
    entity_id: 1,
    name: '默认视图',
    scope: 'default',
    owner_uid: 0,
    view_type: 'list',
    config_json: { fields: ['title'], filter_groups: [], sorts: [], group_by: [] },
    role_ids: [],
    is_default: true,
    available: true,
    issues: [],
    field_access: { title: 'edit', state: 'edit' },
    can_edit: false,
    can_delete: false,
    can_clone: false,
    create_uid: 1,
    update_uid: 1,
    create_time: '2026-12-16T10:00:00+08:00',
    update_time: '2026-12-16T10:00:00+08:00',
  },
} as EntityViewCatalogDTO

describe('SaveEntityTemplateModal', () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('保存所选字段和选项，不提交个人视图或角色授权', async () => {
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(DETAIL)
    vi.mocked(fetchEntityRules).mockResolvedValue({
      entity_id: 1,
      design_revision: 0,
      rules: [],
      validation: { valid: true, counts: {}, issues: [] },
    } as never)
    vi.mocked(fetchUniqueRules).mockResolvedValue([])
    vi.mocked(fetchAdminEntityViews).mockResolvedValue(CATALOG)
    vi.mocked(saveEntityTemplate).mockResolvedValue({} as never)

    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <SaveEntityTemplateModal
            open
            entityId={1}
            entityName="费用"
            onClose={vi.fn()}
            onSaved={vi.fn()}
          />
        </AntdApp>
      </ConfigProvider>,
    )

    await waitFor(() => expect(fetchAdminEntityDetail).toHaveBeenCalledWith(1))
    fireEvent.change(screen.getByLabelText('模板名称'), {
      target: { value: '费用基础模板' },
    })
    const optionSelect = screen.getByRole('combobox', { name: '状态模板选项' })
    fireEvent.mouseDown(optionSelect)
    const closed = await screen.findByText('closed', {
      selector: '.ant-select-item-option-content',
    })
    fireEvent.click(closed)
    fireEvent.click(screen.getByRole('button', { name: '保存模板' }))

    await waitFor(() => expect(saveEntityTemplate).toHaveBeenCalledTimes(1))
    expect(saveEntityTemplate).toHaveBeenCalledWith(
      1,
      expect.objectContaining({
        name: '费用基础模板',
        selection: expect.objectContaining({
          field_ids: [11],
          options: [{ field_id: 11, values: ['open'] }],
          view_ids: [],
          relation_ids: [],
          layout_ids: [],
          rule_keys: [],
          unique_rule_ids: [],
        }),
      }),
    )
  })

  it('选择项加载失败时展示错误并可重试恢复', async () => {
    vi.mocked(fetchAdminEntityDetail)
      .mockRejectedValueOnce(new Error('网络失败'))
      .mockResolvedValueOnce(DETAIL)
    vi.mocked(fetchEntityRules).mockResolvedValue({
      entity_id: 1,
      design_revision: 0,
      rules: [],
      validation: { valid: true, counts: {}, issues: [] },
    } as never)
    vi.mocked(fetchUniqueRules).mockResolvedValue([])
    vi.mocked(fetchAdminEntityViews).mockResolvedValue(CATALOG)

    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <SaveEntityTemplateModal
            open
            entityId={1}
            entityName="费用"
            onClose={vi.fn()}
            onSaved={vi.fn()}
          />
        </AntdApp>
      </ConfigProvider>,
    )

    expect(await screen.findByText('模板选择项加载失败')).toBeTruthy()
    const retry = screen.getByRole('button', { name: /重\s*试/ })
    expect(retry).toBeTruthy()
    fireEvent.click(retry)
    await waitFor(() => expect(fetchAdminEntityDetail).toHaveBeenCalledTimes(2))
    expect(await screen.findByText('字段与选项')).toBeTruthy()
    expect(screen.queryByText('模板选择项加载失败')).toBeNull()
  })

  it('保存请求期间禁用编辑并拦截连续提交', async () => {
    let resolveSave:
      | ((value: Awaited<ReturnType<typeof saveEntityTemplate>>) => void)
      | undefined
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(DETAIL)
    vi.mocked(fetchEntityRules).mockResolvedValue({
      entity_id: 1,
      design_revision: 0,
      rules: [],
      validation: { valid: true, counts: {}, issues: [] },
    } as never)
    vi.mocked(fetchUniqueRules).mockResolvedValue([])
    vi.mocked(fetchAdminEntityViews).mockResolvedValue(CATALOG)
    vi.mocked(saveEntityTemplate).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSave = resolve
        }),
    )

    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <SaveEntityTemplateModal
            open
            entityId={1}
            entityName="费用"
            onClose={vi.fn()}
            onSaved={vi.fn()}
          />
        </AntdApp>
      </ConfigProvider>,
    )

    expect(await screen.findByText('字段与选项')).toBeTruthy()
    const saveButton = screen.getByRole('button', { name: '保存模板' })
    fireEvent.click(saveButton)
    fireEvent.click(saveButton)
    await waitFor(() => expect(saveEntityTemplate).toHaveBeenCalledTimes(1))

    const nameInput = screen.getByLabelText('模板名称') as HTMLInputElement
    const fieldCheckbox = screen.getByRole('checkbox', {
      name: /状态/,
    }) as HTMLInputElement
    await waitFor(() => expect(nameInput.disabled).toBe(true))
    expect(fieldCheckbox.disabled).toBe(true)
    fireEvent.click(saveButton)
    expect(saveEntityTemplate).toHaveBeenCalledTimes(1)
    await act(async () => {
      resolveSave?.({} as never)
    })
  })

  it('保存请求返回前卸载时忽略迟到响应，不关闭后续弹窗', async () => {
    let resolveSave:
      | ((value: Awaited<ReturnType<typeof saveEntityTemplate>>) => void)
      | undefined
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(DETAIL)
    vi.mocked(fetchEntityRules).mockResolvedValue({
      entity_id: 1,
      design_revision: 0,
      rules: [],
      validation: { valid: true, counts: {}, issues: [] },
    } as never)
    vi.mocked(fetchUniqueRules).mockResolvedValue([])
    vi.mocked(fetchAdminEntityViews).mockResolvedValue(CATALOG)
    vi.mocked(saveEntityTemplate).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSave = resolve
        }),
    )
    const onClose = vi.fn()
    const onSaved = vi.fn()

    const view = render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <SaveEntityTemplateModal
            open
            entityId={1}
            entityName="费用"
            onClose={onClose}
            onSaved={onSaved}
          />
        </AntdApp>
      </ConfigProvider>,
    )

    expect(await screen.findByText('字段与选项')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '保存模板' }))
    await waitFor(() => expect(saveEntityTemplate).toHaveBeenCalledTimes(1))
    view.unmount()
    await act(async () => {
      resolveSave?.({} as never)
    })

    expect(onSaved).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('保存挂起期间仍可取消，取消后的迟到响应不再关闭或保存', async () => {
    let resolveSave:
      | ((value: Awaited<ReturnType<typeof saveEntityTemplate>>) => void)
      | undefined
    vi.mocked(fetchAdminEntityDetail).mockResolvedValue(DETAIL)
    vi.mocked(fetchEntityRules).mockResolvedValue({
      entity_id: 1,
      design_revision: 0,
      rules: [],
      validation: { valid: true, counts: {}, issues: [] },
    } as never)
    vi.mocked(fetchUniqueRules).mockResolvedValue([])
    vi.mocked(fetchAdminEntityViews).mockResolvedValue(CATALOG)
    vi.mocked(saveEntityTemplate).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSave = resolve
        }),
    )
    const onClose = vi.fn()
    const onSaved = vi.fn()

    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <SaveEntityTemplateModal
            open
            entityId={1}
            entityName="费用"
            onClose={onClose}
            onSaved={onSaved}
          />
        </AntdApp>
      </ConfigProvider>,
    )

    expect(await screen.findByText('字段与选项')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '保存模板' }))
    await waitFor(() => expect(saveEntityTemplate).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByRole('button', { name: /取\s*消/ }))
    expect(onClose).toHaveBeenCalledTimes(1)
    await act(async () => {
      resolveSave?.({} as never)
    })

    expect(onSaved).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
