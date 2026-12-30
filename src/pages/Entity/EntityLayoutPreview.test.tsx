import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { App as AntdApp } from 'antd'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { EntityDetailDTO } from '../../api/entity'
import EntityLayoutPreview from './EntityLayoutPreview'

const detail: EntityDetailDTO = {
  entity: {
    id: 1,
    name: '测试实体',
    api_name: 'test_entity',
    title_field: 'title',
    acl_mode: 'all',
    status: 1,
    version: 1,
    is_system: false,
    remark: '',
    create_uid: 1,
    update_uid: 1,
    create_time: '2026-12-16T00:00:00+08:00',
    update_time: '2026-12-16T00:00:00+08:00',
  },
  fields: [],
  relations: [],
  layouts: [],
  acls: [],
  enabled_count: 0,
}

describe('EntityLayoutPreview copy result', () => {
  afterEach(cleanup)

  it('持久展示全部跳过项而不是截断提示', () => {
    const skipped = Array.from({ length: 8 }, (_, index) => `unsupported-${index + 1}`)
    render(
      <AntdApp>
        <EntityLayoutPreview
          open
          detail={detail}
          layoutType="new"
          configured
          name="新建布局"
          fields={[]}
          components={[]}
          events={[]}
          onClose={vi.fn()}
          onCopy={() => ({ skipped })}
          onReset={vi.fn()}
        />
      </AntdApp>,
    )
    const selector = screen.getByRole('combobox', { name: '复制到布局' })
      .closest('.ant-select')
      ?.querySelector('.ant-select-selector')
    fireEvent.mouseDown(selector || screen.getByRole('combobox', { name: '复制到布局' }))
    const option = screen.getByText('详情布局', {
      selector: '.ant-select-item-option-content',
    })
    fireEvent.click(option)
    fireEvent.click(screen.getByRole('button', { name: '复制布局' }))

    expect(screen.getByText(/跳过 8 项/)).toBeTruthy()
    for (const item of skipped) {
      expect(screen.getByText(item)).toBeTruthy()
    }
  })
})
