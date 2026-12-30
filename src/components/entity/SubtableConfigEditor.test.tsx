import { useState } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type {
  EntityFieldDTO,
  MasterDetailSubtableConfigDTO,
} from '../../api/entity'
import SubtableConfigEditor from './SubtableConfigEditor'

function field(fieldName: string, label: string): EntityFieldDTO {
  return {
    id: fieldName.length,
    entity_id: 2,
    field: fieldName,
    type: 'input',
    label,
    default_source: '',
    sort: 1,
    status: 1,
    is_system: false,
  }
}

const fields = [field('name', '名称'), field('amount', '金额'), field('secret', '隐藏列')]
const initialConfig: MasterDetailSubtableConfigDTO = {
  min_rows: 1,
  max_rows: 5,
  allow_add: true,
  allow_delete: true,
  allow_copy: true,
  allow_sort: true,
  columns: [
    { field: 'name', permission: 'edit' },
    { field: 'amount', permission: 'read' },
  ],
  summary_position: 'bottom',
}

function Harness({ onChange }: { onChange?: (value: MasterDetailSubtableConfigDTO) => void }) {
  const [value, setValue] = useState(initialConfig)
  return (
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <SubtableConfigEditor
          value={value}
          fields={fields}
          onChange={(next) => {
            setValue(next)
            onChange?.(next)
          }}
        />
      </AntdApp>
    </ConfigProvider>
  )
}

describe('SubtableConfigEditor', () => {
  afterEach(cleanup)

  it('omits runtime restrictions when editing a design', () => {
    const onChange = vi.fn<(value: MasterDetailSubtableConfigDTO) => void>()
    render(<SubtableConfigEditor value={{ ...initialConfig, columns_restricted: true }} fields={fields} onChange={onChange} />)
    fireEvent.click(screen.getByRole('switch', { name: '允许新增明细' }))
    expect(onChange.mock.calls[0][0]).not.toHaveProperty('columns_restricted')
  })

  it('edits row limits, operation switches and summary position', () => {
    const onChange = vi.fn<(value: MasterDetailSubtableConfigDTO) => void>()
    render(<Harness onChange={onChange} />)

    fireEvent.change(screen.getByLabelText('子表最少行数'), { target: { value: '2' } })
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ min_rows: 2 }),
    )
    fireEvent.click(screen.getByRole('switch', { name: '允许新增明细' }))
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ allow_add: false }),
    )

    const summary = screen.getByRole('combobox', { name: '子表汇总位置' })
    fireEvent.mouseDown(summary)
    fireEvent.click(screen.getByText('表格上方', {
      selector: '.ant-select-item-option-content',
    }))
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ summary_position: 'top' }),
    )
  })

  it('reorders columns and emits a complete permission whitelist', async () => {
    const onChange = vi.fn<(value: MasterDetailSubtableConfigDTO) => void>()
    render(<Harness onChange={onChange} />)

    fireEvent.click(screen.getAllByRole('button', { name: '下移' })[0])
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        columns: [
          { field: 'amount', permission: 'read' },
          { field: 'name', permission: 'edit' },
          { field: 'secret', permission: 'hidden' },
        ],
      }),
    )

    const permission = screen.getByRole('combobox', { name: '子表列权限 secret' })
    fireEvent.mouseDown(permission)
    fireEvent.click(screen.getByText('只读', {
      selector: '.ant-select-item-option-content',
    }))
    await waitFor(() => {
      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          columns: expect.arrayContaining([
            { field: 'secret', permission: 'read' },
          ]),
        }),
      )
    })
  })
})
