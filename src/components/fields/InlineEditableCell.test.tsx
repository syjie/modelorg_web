import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { EntityFieldDTO } from '../../api/entity'
import { updateRecord } from '../../api/entity'
import InlineEditableCell from './InlineEditableCell'

vi.mock('../../api/entity', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/entity')>()
  return {
    ...actual,
    updateRecord: vi.fn(),
  }
})

const FIELD: EntityFieldDTO = {
  id: 1,
  entity_id: 1,
  field: 'remark',
  type: 'input',
  label: '备注',
  default_source: '',
  sort: 1,
  status: 1,
  is_system: false,
}

describe('InlineEditableCell', () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('允许显式清空字段并提交空字符串', async () => {
    const onSaved = vi.fn()

    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <InlineEditableCell
            entityId={1}
            field={FIELD}
            record={{ id: 9, remark: '旧内容', update_time: '2026-12-17T10:00:00+08:00' }}
            onSaved={onSaved}
          />
        </AntdApp>
      </ConfigProvider>,
    )

    fireEvent.click(screen.getByText('旧内容'))
    fireEvent.change(screen.getByDisplayValue('旧内容'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: '保存编辑' }))

    await waitFor(() =>
      expect(updateRecord).toHaveBeenCalledWith(
        1,
        9,
        { remark: '' },
        '2026-12-17T10:00:00+08:00',
      ),
    )
    expect(onSaved).toHaveBeenCalled()
  })

  it('实体计算字段在列表中保持只读', () => {
    const computed: EntityFieldDTO = {
      ...FIELD,
      field: 'amount',
      label: '金额',
      type: 'number',
      formula_json: {
        expression: 'price * qty',
        result_type: 'number',
      },
    }
    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <InlineEditableCell
            entityId={1}
            field={computed}
            record={{ id: 9, amount: 20, update_time: '2026-12-17T10:00:00+08:00' }}
          />
        </AntdApp>
      </ConfigProvider>,
    )
    fireEvent.click(screen.getByText('20'))
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(updateRecord).not.toHaveBeenCalled()
  })

  it('只读单元格不可进入编辑', () => {
    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <InlineEditableCell
            entityId={1}
            field={FIELD}
            record={{ id: 9, remark: '只读内容', update_time: '2026-12-17T10:00:00+08:00' }}
            readOnly
          />
        </AntdApp>
      </ConfigProvider>,
    )
    fireEvent.click(screen.getByText('只读内容'))
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('编辑过程中变为只读会关闭编辑框且不提交保存', async () => {
    const { rerender } = render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <InlineEditableCell
            entityId={1}
            field={FIELD}
            record={{ id: 9, remark: '原值', update_time: '2026-12-17T10:00:00+08:00' }}
            readOnly={false}
          />
        </AntdApp>
      </ConfigProvider>,
    )
    fireEvent.click(screen.getByText('原值'))
    const input = screen.getByDisplayValue('原值')
    fireEvent.change(input, { target: { value: '新值' } })
    expect(screen.getByRole('button', { name: '保存编辑' })).toBeTruthy()

    rerender(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <InlineEditableCell
            entityId={1}
            field={FIELD}
            record={{ id: 9, remark: '原值', update_time: '2026-12-17T10:00:00+08:00' }}
            readOnly
          />
        </AntdApp>
      </ConfigProvider>,
    )
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull())
    expect(updateRecord).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('原值'))
    expect(screen.queryByRole('textbox')).toBeNull()
  })
})
