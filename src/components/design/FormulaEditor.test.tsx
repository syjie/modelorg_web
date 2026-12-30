import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import FormulaEditor from './FormulaEditor'

describe('FormulaEditor', () => {
  afterEach(cleanup)

  it('parses typed test values without losing decimal precision', () => {
    render(
      <FormulaEditor
        value={{
          expression: 'IF(enabled, amount * 2, 0)',
          result_type: 'number',
          scale: 2,
        }}
        fields={[
          { field: 'amount', label: '金额', type: 'number' },
          { field: 'enabled', label: '启用', type: 'switch' },
        ]}
        onChange={vi.fn()}
        now={new Date('2026-03-01T16:30:00Z')}
        location="Asia/Shanghai"
      />,
    )
    fireEvent.change(screen.getByPlaceholderText('金额 测试值'), {
      target: { value: '99999999999999.99' },
    })
    fireEvent.change(screen.getByPlaceholderText('启用 测试值'), {
      target: { value: 'true' },
    })
    expect(screen.getByText('199999999999999.98')).toBeTruthy()
  })

  it('shows and selects the exact error character range', async () => {
    render(
      <FormulaEditor
        value={{ expression: 'ROUND("abc", 2)', result_type: 'number' }}
        fields={[]}
        onChange={vi.fn()}
      />,
    )
    const highlight = screen.getByLabelText('公式错误位置')
    expect(highlight.querySelector('mark')?.textContent).toBe('"abc"')
    fireEvent.click(screen.getByText(/位置 7-11/))
    const textarea = screen.getByPlaceholderText(
      '例如：ROUND(price * qty * (1 - discount), 2)',
    ) as HTMLTextAreaElement
    await waitFor(() => expect(textarea.selectionStart).toBe(6))
    expect(textarea.selectionEnd).toBe(11)
  })

  it('treats lookup, member and department identifiers as numeric', () => {
    render(
      <FormulaEditor
        value={{ expression: 'customer + 1', result_type: 'number', scale: 0 }}
        fields={[{ field: 'customer', label: '客户', type: 'lookup' }]}
        onChange={vi.fn()}
      />,
    )
    expect(screen.queryByText('公式存在问题')).toBeNull()
    fireEvent.change(screen.getByPlaceholderText('客户 测试值'), {
      target: { value: '2' },
    })
    expect(document.body.textContent).toMatch(/试算结果：\s*3/)
  })
})
