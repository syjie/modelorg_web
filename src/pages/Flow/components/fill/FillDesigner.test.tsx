import { cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { defaultFillConfig } from '../../../../types/process'
import FillDesigner from './FillDesigner'

describe('填单设置问题定位', () => {
  afterEach(cleanup)

  it('按问题路径切到对应面板并聚焦具体输入项', async () => {
    const value = defaultFillConfig()
    value.fillSettings.totalCount = -1
    render(
      <FillDesigner
        value={value}
        onChange={vi.fn()}
        users={[]}
        depts={[]}
        focusPath="fill_json.fillSettings.totalCount"
      />,
    )
    await waitFor(() => {
      const target = document.querySelector<HTMLElement>(
        '[data-fill-field="fill_json.fillSettings.totalCount"]',
      )
      expect(target?.classList.contains('is-focus-target')).toBe(true)
      expect(target?.contains(document.activeElement)).toBe(true)
    })
  })
})
