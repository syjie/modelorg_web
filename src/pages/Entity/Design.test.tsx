import { cleanup, render, screen } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { fetchEntityDetail } from '../../api/entity'
import EntityDesign from './Design'

vi.mock('../../api/entity', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/entity')>()
  return {
    ...actual,
    fetchEntityDetail: vi.fn(),
    fetchEntities: vi.fn(),
    fetchRecords: vi.fn(),
  }
})

// 回归点：/entity/999999 不再永久「正在加载」，直接访问不存在实体应展示错误态与返回列表入口。
describe('实体设计器 /entity/:id', () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
    localStorage.clear()
  })

  it('实体不存在（接口报错）时展示错误态而非永久加载', async () => {
    vi.mocked(fetchEntityDetail).mockRejectedValue(new Error('实体不存在'))
    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <MemoryRouter initialEntries={['/entity/999999']}>
            <Routes>
              <Route path="/entity/:id" element={<EntityDesign />} />
              <Route path="/entity" element={<div>实体列表页</div>} />
            </Routes>
          </MemoryRouter>
        </AntdApp>
      </ConfigProvider>,
    )
    expect(await screen.findByText('实体不存在或已被删除')).toBeTruthy()
    expect(screen.getByRole('button', { name: '返回实体列表' })).toBeTruthy()
  })

  it('路径参数非数字时同样进入错误态', async () => {
    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <MemoryRouter initialEntries={['/entity/abc']}>
            <Routes>
              <Route path="/entity/:id" element={<EntityDesign />} />
              <Route path="/entity" element={<div>实体列表页</div>} />
            </Routes>
          </MemoryRouter>
        </AntdApp>
      </ConfigProvider>,
    )
    expect(await screen.findByText('实体不存在或已被删除')).toBeTruthy()
    expect(screen.getByRole('button', { name: '返回实体列表' })).toBeTruthy()
  })
})
