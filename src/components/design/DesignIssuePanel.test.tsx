import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { DesignIssue } from '../../api/design'
import DesignIssuePanel from './DesignIssuePanel'

const issues: DesignIssue[] = [
  {
    rule: 'local.form.invalid',
    severity: 'error',
    step: 'form',
    field: 'amount',
    message: '金额字段不合法',
    status: 'open',
  },
  {
    rule: 'condition.overlap',
    severity: 'warning',
    step: 'flow',
    node_id: 'review',
    message: '条件可能重叠',
    status: 'stale',
  },
  {
    rule: 'condition.field_invalid',
    severity: 'error',
    step: 'flow',
    field: 'old',
    message: '旧字段问题已修复',
    status: 'fixed',
  },
]

describe('DesignIssuePanel', () => {
  afterEach(cleanup)

  it('保留未处理和待复核问题，并可按状态切换到已修复项', () => {
    const onLocate = vi.fn()
    render(<DesignIssuePanel issues={issues} onLocate={onLocate} />)
    expect(screen.getByText('金额字段不合法')).toBeTruthy()
    expect(screen.getByText('条件可能重叠')).toBeTruthy()
    expect(screen.queryByText('旧字段问题已修复')).toBeNull()
    expect(screen.getAllByText('待复核').length).toBeGreaterThan(0)

    fireEvent.mouseDown(screen.getByRole('combobox', { name: '问题状态筛选' }))
    fireEvent.click(document.querySelectorAll('.ant-select-item-option-content')[4])
    expect(screen.getByText('旧字段问题已修复')).toBeTruthy()
    fireEvent.click(screen.getByText('旧字段问题已修复').closest('button')!)
    expect(onLocate).toHaveBeenCalledWith(issues[2])
  })

  it('直接传入的重复问题只展示和计数一次', () => {
    const duplicate: DesignIssue = {
      rule: 'local.layout.field_duplicate',
      severity: 'error',
      step: 'layout',
      entity_id: 1,
      layout_type: 'detail',
      field: 'amount',
      path: 'layouts.detail.fields.amount',
      message: '布局重复绑定字段 amount',
      status: 'open',
    }
    render(<DesignIssuePanel issues={[duplicate, { ...duplicate }]} />)
    expect(screen.getAllByText('布局重复绑定字段 amount')).toHaveLength(1)
    expect(screen.getByText('1 错误 · 0 警告 · 0 建议')).toBeTruthy()
  })
})
