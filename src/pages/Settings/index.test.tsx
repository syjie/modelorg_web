import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { fetchMe } from '../../api/auth'
import { useAuthStore } from '../../store/auth'
import Settings from './index'

vi.mock('../../api/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/auth')>()
  return {
    ...actual,
    fetchMe: vi.fn(),
    changePassword: vi.fn(),
  }
})

function renderPage() {
  return render(
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <MemoryRouter initialEntries={['/app/settings']}>
          <Routes>
            <Route path="/app/settings" element={<Settings />} />
            <Route path="/admin" element={<div>管理端首页</div>} />
            <Route path="/login" element={<div>登录页</div>} />
          </Routes>
        </MemoryRouter>
      </AntdApp>
    </ConfigProvider>,
  )
}

describe('个人设置 /app/settings', () => {
  beforeEach(() => {
    useAuthStore.setState({
      token: 'test-token',
      user: {
        uid: 3,
        username: 'newuser',
        nickname: '新用户',
        is_super: true,
        must_change_password: true,
      },
    })
    vi.mocked(fetchMe).mockResolvedValue({
      uid: 3,
      username: 'newuser',
      nickname: '新用户',
      is_super: true,
      must_change_password: true,
    })
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
    useAuthStore.setState({ token: '', user: null })
  })

  it('首次登录提示修改密码，超管可从设置进入管理端', async () => {
    renderPage()

    expect(await screen.findByText('newuser')).toBeTruthy()
    expect(
      screen.getByText('首次登录需先修改登录密码，修改后需重新登录'),
    ).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /进入管理端/ }))
    expect(await screen.findByText('管理端首页')).toBeTruthy()
  })
})
