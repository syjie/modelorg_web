import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { fetchEntityTemplates } from '../../api/entity'
import EntityTemplates from './Templates'

vi.mock('../../api/entity', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/entity')>()
  return {
    ...actual,
    deleteEntityTemplate: vi.fn(),
    fetchEntityTemplates: vi.fn(),
  }
})

vi.mock('../../components/entity/EntityTemplateInstantiateModal', () => ({
  default: () => null,
}))

describe('EntityTemplates', () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('加载失败时不误显示空表并提供重试', async () => {
    vi.mocked(fetchEntityTemplates)
      .mockRejectedValueOnce(new Error('网络失败'))
      .mockResolvedValueOnce([])

    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <MemoryRouter>
            <EntityTemplates />
          </MemoryRouter>
        </AntdApp>
      </ConfigProvider>,
    )

    expect(await screen.findByText('实体模板加载失败')).toBeTruthy()
    expect(screen.queryByRole('table')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /重\s*试/ }))
    await waitFor(() => expect(fetchEntityTemplates).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByText('实体模板加载失败')).toBeNull())
    expect(screen.getByRole('table')).toBeTruthy()
  })
})
