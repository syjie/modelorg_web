import type { ReactNode } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type {
  EntityDetailDTO,
  EntityFieldDTO,
  MasterDetailChange,
  MasterDetailListDTO,
} from '../../api/entity'
import {
  fetchEntityDetail,
  fetchLookupCandidates,
} from '../../api/entity'
import { defaultMasterDetailSubtableConfig } from '../../utils/subtableConfig'
import MasterDetailEditor from './MasterDetailEditor'

vi.mock('../../api/entity', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/entity')>()
  return {
    ...actual,
    fetchEntityDetail: vi.fn(),
    fetchLookupCandidates: vi.fn(),
  }
})

function field(overrides: Partial<EntityFieldDTO>): EntityFieldDTO {
  return {
    id: 1,
    entity_id: 2,
    field: 'name',
    type: 'input',
    label: '名称',
    default_source: '',
    sort: 1,
    status: 1,
    is_system: false,
    ...overrides,
  }
}

function list(overrides: Partial<MasterDetailListDTO> = {}): MasterDetailListDTO {
  return {
    relation_id: 7,
    field: 'items',
    target_entity_id: 2,
    target_entity_name: '采购明细',
    title_field: 'name',
    fields: [
      field({ id: 11, field: 'name', label: '名称' }),
      field({ id: 12, field: 'locked', label: '只读列' }),
      field({
        id: 13,
        field: 'total',
        type: 'number',
        label: '合计',
        props_json: {
          aggregate: {
            relation_field: 'lines',
            source_field: 'amount',
            function: 'sum',
          },
        },
      }),
    ],
    field_access: {
      name: 'edit',
      locked: 'read',
      total: 'read',
    },
    rows: [{
      id: 21,
      update_time: '2026-12-24T10:00:00+08:00',
      name: '原始名称',
      locked: '不可编辑',
      total: '10.00',
    }],
    total: 1,
    page: 1,
    limit: 200,
    row_version_field: 'update_time',
    subtable: defaultMasterDetailSubtableConfig(),
    ...overrides,
  }
}

function targetDetail(
  fields: EntityFieldDTO[],
  relations: EntityDetailDTO['relations'] = [],
): EntityDetailDTO {
  return {
    entity: {
      id: 2,
      name: '采购明细',
      api_name: 'purchase_item',
      title_field: 'name',
      acl_mode: 'all',
      status: 1,
      version: 1,
      is_system: false,
      remark: '',
      create_uid: 1,
      update_uid: 1,
      create_time: '2026-12-24T09:00:00+08:00',
      update_time: '2026-12-24T09:00:00+08:00',
    },
    fields,
    relations,
    layouts: [],
    acls: [],
    enabled_count: fields.filter((item) => item.status === 1).length,
  }
}

function wrap(node: ReactNode) {
  return (
    <ConfigProvider locale={zhCN}>
      <AntdApp>{node}</AntdApp>
    </ConfigProvider>
  )
}

describe('MasterDetailEditor', () => {
  beforeEach(() => {
    vi.mocked(fetchEntityDetail).mockResolvedValue(targetDetail([]))
    vi.mocked(fetchLookupCandidates).mockResolvedValue({
      relation_id: 71,
      target_entity_id: 3,
      target_entity_name: '供应商',
      title_field: 'name',
      title_field_label: '名称',
      filters: {},
      records: { total: 0, list: [] },
    })
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('shows saved full-table totals independently of the page', () => {
    render(wrap(
      <MasterDetailEditor relationId={7} targetEntityId={2} targetEntityName="采购明细"
        list={list({ total: 300, summaries: [{ field: 'sum', label: '采购合计', value: '2345.68' }] })}
        onChange={vi.fn()} />,
    ))
    expect(screen.getByText('采购合计：2345.68')).toBeTruthy()
  })

  it('preserves edits on separate pages and only submits the changed rows', async () => {
    const onChange = vi.fn<(change: MasterDetailChange | null) => void>()
    const rows = Array.from({ length: 26 }, (_, index) => ({
      id: index + 1, name: `明细-${index + 1}`, update_time: '2026-12-24T10:00:00+08:00',
    }))
    render(wrap(<MasterDetailEditor relationId={7} targetEntityId={2} targetEntityName="采购明细"
      list={list({ rows, total: rows.length })} onChange={onChange} />))
    fireEvent.change(screen.getByDisplayValue('明细-1'), { target: { value: '第一页修改' } })
    fireEvent.click(screen.getByTitle('2'))
    fireEvent.change(screen.getByDisplayValue('明细-26'), { target: { value: '第二页修改' } })
    fireEvent.click(screen.getByTitle('1'))
    expect(screen.getByDisplayValue('第一页修改')).toBeTruthy()
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith({ relation_id: 7, rows: [
      { op: 'update', id: 1, update_time: rows[0].update_time, fields: { name: '第一页修改' } },
      { op: 'update', id: 26, update_time: rows[25].update_time, fields: { name: '第二页修改' } },
    ] }))
  })

  it('does not restore hidden columns from target metadata', async () => {
    vi.mocked(fetchEntityDetail).mockResolvedValue(targetDetail(list().fields))
    const view = render(wrap(
      <MasterDetailEditor relationId={7} targetEntityId={2} targetEntityName="采购明细"
        list={list({ fields: [], field_access: {} })} onChange={vi.fn()} />,
    ))
    await waitFor(() => expect(fetchEntityDetail).toHaveBeenCalled())
    expect(screen.queryByDisplayValue('原始名称')).toBeNull()
    view.rerender(wrap(
      <MasterDetailEditor relationId={7} targetEntityId={2} targetEntityName="采购明细"
        mode="create" subtable={{ ...defaultMasterDetailSubtableConfig(), columns_restricted: true }}
        onChange={vi.fn()} />,
    ))
    expect(screen.queryByText('名称')).toBeNull()
  })

  it('keeps read-only and aggregate columns disabled, then emits an update with row version', async () => {
    const onChange = vi.fn<(change: MasterDetailChange | null) => void>()
    render(wrap(
      <MasterDetailEditor
        relationId={7}
        targetEntityId={2}
        targetEntityName="采购明细"
        list={list()}
        onChange={onChange}
      />,
    ))

    expect(screen.getByText('不可编辑')).toBeTruthy()
    expect(screen.getByText('10.00')).toBeTruthy()
    const input = screen.getByDisplayValue('原始名称')
    fireEvent.change(input, { target: { value: '更新名称' } })
    await waitFor(() => {
      expect(onChange).toHaveBeenLastCalledWith({
        relation_id: 7,
        rows: [{
          op: 'update',
          id: 21,
          update_time: '2026-12-24T10:00:00+08:00',
          fields: { name: '更新名称' },
        }],
      })
    })
  })

  it('adds and removes local rows without losing client_row_id', async () => {
    const onChange = vi.fn<(change: MasterDetailChange | null) => void>()
    render(wrap(
      <MasterDetailEditor
        relationId={7}
        targetEntityId={2}
        targetEntityName="采购明细"
        list={list({ rows: [] })}
        mode="create"
        onChange={onChange}
      />,
    ))

    fireEvent.click(screen.getByRole('button', { name: /添加明细/ }))
    const input = await screen.findByRole('textbox')
    fireEvent.change(input, { target: { value: '本地新行' } })
    await waitFor(() => {
      const last = onChange.mock.calls[onChange.mock.calls.length - 1]?.[0]
      expect(last?.rows[0]).toMatchObject({
        op: 'create',
        fields: { name: '本地新行' },
      })
      expect(last?.rows[0].client_row_id).toBeTruthy()
    })
    fireEvent.click(screen.getByRole('button', { name: '删除' }))
    fireEvent.click(await screen.findByRole('button', { name: /确\s*定/ }))
    await waitFor(() => {
      expect(onChange).toHaveBeenLastCalledWith(null)
    })
  })

  it('preserves local input when a newer server version causes a conflict', async () => {
    const onChange = vi.fn<(change: MasterDetailChange | null) => void>()
    const { rerender } = render(wrap(
      <MasterDetailEditor
        relationId={7}
        targetEntityId={2}
        targetEntityName="采购明细"
        list={list()}
        onChange={onChange}
      />,
    ))
    fireEvent.change(screen.getByDisplayValue('原始名称'), {
      target: { value: '本地未保存' },
    })
    rerender(wrap(
      <MasterDetailEditor
        relationId={7}
        targetEntityId={2}
        targetEntityName="采购明细"
        list={list({
          rows: [{
            id: 21,
            update_time: '2026-12-24T10:05:00+08:00',
            name: '服务端新值',
            locked: '不可编辑',
            total: '20.00',
          }],
        })}
        conflict={{
          scope: 'detail',
          relation_id: 7,
          row_id: 21,
          current_update_time: '2026-12-24T10:05:00+08:00',
        }}
        onChange={onChange}
      />,
    ))

    expect(screen.getByText('明细已被其他人修改，本地输入已保留')).toBeTruthy()
    expect(screen.getByDisplayValue('本地未保存')).toBeTruthy()
    expect(screen.getByText('服务端新值')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /采用服务端版本/ }))
    await waitFor(() => {
      expect(screen.getByDisplayValue('服务端新值')).toBeTruthy()
    })
  })

  it('loads child relations for list-mode lookup editing and keeps selected titles', async () => {
    const lookupField = field({
      id: 14,
      entity_id: 2,
      field: 'supplier',
      type: 'lookup',
      label: '供应商',
    })
    vi.mocked(fetchEntityDetail).mockResolvedValue(targetDetail(
      [lookupField],
      [{
        id: 71,
        entity_id: 2,
        type: 'lookup',
        field_id: 14,
        target_entity_id: 3,
        relation_name: '供应商',
        inverse_relation_name: '',
        cascade_delete: false,
        title_field: 'name',
      }],
    ))
    vi.mocked(fetchLookupCandidates).mockResolvedValue({
      relation_id: 71,
      target_entity_id: 3,
      target_entity_name: '供应商',
      title_field: 'name',
      title_field_label: '名称',
      filters: {},
      records: {
        total: 1,
        list: [{ id: 3, name: '乙供应商' }],
      },
    })
    const onChange = vi.fn<(change: MasterDetailChange | null) => void>()
    render(wrap(
      <MasterDetailEditor
        relationId={7}
        targetEntityId={2}
        targetEntityName="采购明细"
        list={list({
          fields: [lookupField],
          field_access: { supplier: 'edit' },
          rows: [{
            id: 21,
            update_time: '2026-12-24T10:00:00+08:00',
            supplier: 2,
            supplier_title: '甲供应商',
          }],
        })}
        onChange={onChange}
      />,
    ))

    await waitFor(() => {
      expect(fetchLookupCandidates).toHaveBeenCalledWith(2, 71, {
        page: 1,
        limit: 50,
      })
    })
    expect(screen.getByText('甲供应商')).toBeTruthy()
    fireEvent.mouseDown(screen.getByRole('combobox'))
    fireEvent.click(await screen.findByText('乙供应商'))
    await waitFor(() => {
      expect(onChange).toHaveBeenLastCalledWith({
        relation_id: 7,
        rows: [{
          op: 'update',
          id: 21,
          update_time: '2026-12-24T10:00:00+08:00',
          fields: { supplier: 3 },
        }],
      })
    })
  })

  it('waits for the refreshed list before resetting a stale draft', async () => {
    const onChange = vi.fn<(change: MasterDetailChange | null) => void>()
    const initialList = list()
    const { rerender } = render(wrap(
      <MasterDetailEditor
        relationId={7}
        targetEntityId={2}
        targetEntityName="采购明细"
        list={initialList}
        onChange={onChange}
      />,
    ))
    fireEvent.change(screen.getByDisplayValue('原始名称'), {
      target: { value: '旧列表上的本地输入' },
    })
    rerender(wrap(
      <MasterDetailEditor
        relationId={7}
        targetEntityId={2}
        targetEntityName="采购明细"
        list={initialList}
        resetVersion={1}
        onChange={onChange}
      />,
    ))
    await waitFor(() => {
      expect(screen.getByDisplayValue('旧列表上的本地输入')).toBeTruthy()
    })

    rerender(wrap(
      <MasterDetailEditor
        relationId={7}
        targetEntityId={2}
        targetEntityName="采购明细"
        list={list({
          rows: [{
            id: 21,
            update_time: '2026-12-24T10:05:00+08:00',
            name: '刷新后的服务端值',
            locked: '不可编辑',
            total: '20.00',
          }],
        })}
        resetVersion={1}
        onChange={onChange}
      />,
    ))
    await waitFor(() => {
      expect(screen.getByDisplayValue('刷新后的服务端值')).toBeTruthy()
    })
    rerender(wrap(
      <MasterDetailEditor
        relationId={7}
        targetEntityId={2}
        targetEntityName="采购明细"
        list={list({
          rows: [{
            id: 21,
            update_time: '2026-12-24T10:10:00+08:00',
            name: '同批刷新后的值',
            locked: '不可编辑',
            total: '30.00',
          }],
        })}
        resetVersion={2}
        onChange={onChange}
      />,
    ))
    await waitFor(() => {
      expect(screen.getByDisplayValue('同批刷新后的值')).toBeTruthy()
    })
  })

  it('reorders rows with sort_no and copies cells into a new client row', async () => {
    const onChange = vi.fn<(change: MasterDetailChange | null) => void>()
    const { rerender } = render(wrap(
      <MasterDetailEditor
        relationId={7}
        targetEntityId={2}
        targetEntityName="采购明细"
        list={list({
          rows: [
            {
              id: 21,
              update_time: '2026-12-24T10:00:00+08:00',
              sort_no: 0,
              name: '行一',
              locked: '只读一',
              total: '10.00',
            },
            {
              id: 22,
              update_time: '2026-12-24T10:01:00+08:00',
              sort_no: 5,
              name: '行二',
              locked: '只读二',
              total: '20.00',
            },
          ],
          total: 2,
        })}
        onChange={onChange}
      />,
    ))

    fireEvent.click(screen.getAllByRole('button', { name: '下移' })[0])
    await waitFor(() => {
      expect(onChange).toHaveBeenLastCalledWith({
        relation_id: 7,
        rows: [
          {
            op: 'update',
            id: 22,
            update_time: '2026-12-24T10:01:00+08:00',
            sort_no: 0,
          },
          {
            op: 'update',
            id: 21,
            update_time: '2026-12-24T10:00:00+08:00',
            sort_no: 1,
          },
        ],
      })
    })

    rerender(wrap(
      <MasterDetailEditor
        relationId={7}
        targetEntityId={2}
        targetEntityName="采购明细"
        list={list({
          rows: [{
            id: 21,
            update_time: '2026-12-24T10:00:00+08:00',
            sort_no: 0,
            name: '待复制',
            locked: '只读',
            total: '10.00',
          }],
          total: 1,
          subtable: {
            min_rows: 0,
            max_rows: 0,
            allow_add: true,
            allow_delete: true,
            allow_copy: true,
            allow_sort: false,
            columns: [],
            summary_position: 'none',
          },
        })}
        resetVersion={1}
        onChange={onChange}
      />,
    ))
    await waitFor(() => expect(screen.getByDisplayValue('待复制')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: '复制' }))
    await waitFor(() => {
      const last = onChange.mock.calls[onChange.mock.calls.length - 1]?.[0]
      expect(last?.rows[0]).toEqual({
        op: 'create',
        fields: { name: '待复制' },
        client_row_id: expect.any(String),
      })
      expect(last?.rows[0]?.client_row_id).toBeTruthy()
      expect(last?.rows[0]?.sort_no).toBeUndefined()
    })
  })

  it('enforces operation switches and row limits in the editor', () => {
    render(wrap(
      <MasterDetailEditor
        relationId={7}
        targetEntityId={2}
        targetEntityName="采购明细"
        list={list({
          total: 1,
          subtable: {
            min_rows: 1,
            max_rows: 1,
            allow_add: true,
            allow_delete: false,
            allow_copy: true,
            allow_sort: false,
            columns: [],
            summary_position: 'top',
          },
        })}
      />,
    ))

    expect(
      (screen.getByRole('button', { name: /添加明细/ }) as HTMLButtonElement).disabled,
    ).toBe(true)
    expect(
      (screen.getByRole('button', { name: '复制' }) as HTMLButtonElement).disabled,
    ).toBe(true)
    expect(screen.queryByRole('button', { name: '删除' })).toBeNull()
    expect(screen.getByRole('status').textContent).toContain('当前共 1 行明细')
  })

  it('shows inline cell validation and hides unconfigured columns on create', async () => {
    const requiredName = field({
      id: 11,
      field: 'name',
      label: '名称',
      validate_json: { required: true },
    })
    const amount = field({ id: 12, field: 'amount', label: '金额', type: 'number' })
    const secret = field({ id: 13, field: 'secret', label: '隐藏列' })
    vi.mocked(fetchEntityDetail).mockResolvedValue(
      targetDetail([requiredName, amount, secret]),
    )
    render(wrap(
      <MasterDetailEditor
        relationId={7}
        targetEntityId={2}
        targetEntityName="采购明细"
        mode="create"
        subtable={{
          min_rows: 0,
          max_rows: 1,
          allow_add: true,
          allow_delete: true,
          allow_copy: true,
          allow_sort: true,
          columns: [
            { field: 'amount', permission: 'read' },
            { field: 'name', permission: 'edit' },
          ],
          summary_position: 'bottom',
        }}
      />,
    ))

    await waitFor(() => expect(screen.getAllByText('金额').length).toBeGreaterThan(0))
    expect(screen.queryByText('隐藏列')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /添加明细/ }))
    const nameInput = await screen.findByRole('textbox')
    fireEvent.change(nameInput, { target: { value: '临时' } })
    fireEvent.change(nameInput, { target: { value: '' } })
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', '名称必填')
    expect(
      (screen.getByRole('button', { name: /添加明细/ }) as HTMLButtonElement).disabled,
    ).toBe(true)
  })
})
