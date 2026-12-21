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
})
