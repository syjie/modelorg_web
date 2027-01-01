import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { useAuthStore } from '../store/auth'
import ManagementLayout from './ManagementLayout'

function renderLayout(initialPath = '/admin/entities') {
  return render(
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <MemoryRouter initialEntries={[initialPath]}>
          <Routes>
            <Route element={<ManagementLayout />}>
              <Route path="/admin/entities" element={<div>实体配置内容</div>} />
              <Route path="/admin/entities/:id" element={<div>实体设计内容</div>} />
              <Route path="/admin/flows/:id" element={<div>流程设计内容</div>} />
              <Route path="/admin/system/menus" element={<div>菜单配置内容</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AntdApp>
    </ConfigProvider>,
  )
}

describe('ManagementLayout', () => {
  beforeEach(() => {
    useAuthStore.setState({
      token: 'test-token',
      user: { uid: 1, username: 'admin', nickname: '超级管理员', is_super: true },
    })
  })

  afterEach(() => {
    cleanup()
    useAuthStore.setState({ token: '', user: null })
  })

  it('提供固定配置导航，不混入应用运行能力', async () => {
    const { container } = renderLayout()

    expect(screen.getByText('ModelOrg · 管理端')).toBeTruthy()
    expect(container.querySelector('.brand-mark')).toBeNull()
    expect(screen.getByText('实体配置内容')).toBeTruthy()
    expect(screen.getByText('实体管理')).toBeTruthy()
    expect(screen.getByText('流程管理')).toBeTruthy()
    expect(screen.getByText('菜单管理')).toBeTruthy()
    expect(screen.queryByText('待办')).toBeNull()
    expect(screen.queryByText('发起流程')).toBeNull()

    fireEvent.click(screen.getByText('菜单管理'))
    expect(await screen.findByText('菜单配置内容')).toBeTruthy()
  })

  it('流程设计页进入专注工作区并隐藏管理导航', () => {
    renderLayout('/admin/flows/71')

    expect(screen.getByText('流程设计内容')).toBeTruthy()
    expect(screen.getByText('ModelOrg · 管理端')).toBeTruthy()
    expect(screen.queryByLabelText('管理端导航')).toBeNull()
    expect(screen.queryByText('实体管理')).toBeNull()
  })

  it('实体设计页进入专注工作区并隐藏最左侧管理导航', () => {
    renderLayout('/admin/entities/93')

    expect(screen.getByText('实体设计内容')).toBeTruthy()
    expect(screen.queryByText('ModelOrg · 管理端')).toBeNull()
    expect(screen.queryByLabelText('管理端导航')).toBeNull()
    expect(screen.queryByText('实体管理')).toBeNull()
  })
})
