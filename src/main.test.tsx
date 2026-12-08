import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp, Button, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import ReactDOM from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { fetchMe, login } from './api/auth'

vi.mock('./api/auth', () => ({
  login: vi.fn(),
  fetchMe: vi.fn(),
}))

// 回归点：登录跳转修复 = 根组件用 antd <App> 包裹，
// 使页面里 App.useApp() 拿到的 message 上下文真实可用（修复前是缺失回退）。
function UseAppProbe() {
  const { message } = AntdApp.useApp()
  return <Button onClick={() => message.success('登录成功')}>触发</Button>
}

describe('根组件 antd App 上下文', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('与 src/main.tsx 相同的 ConfigProvider + <App> 包裹下，App.useApp() 的 message 能真实渲染 toast', async () => {
    render(
      <ConfigProvider locale={zhCN}>
        <AntdApp>
          <UseAppProbe />
        </AntdApp>
      </ConfigProvider>,
    )
    fireEvent.click(screen.getByRole('button'))
    expect(await screen.findByText('登录成功')).toBeTruthy()
  })

  it('真实渲染 src/main.tsx 根组件：登录提交后 message 可用且自动跳转首页', async () => {
    vi.mocked(login).mockResolvedValue({ token: 'test-token' })
    vi.mocked(fetchMe).mockResolvedValue({
      uid: 1,
      username: 'admin',
      nickname: '超级管理员',
      is_super: true,
    })
    // main.tsx 内部 createRoot(...).render(...)，测试结束后需要同一句柄卸载，
    // 避免 antd 组件的定时器在 jsdom 环境销毁后触发。
    const realCreateRoot = ReactDOM.createRoot
    let rootInstance: ReturnType<typeof ReactDOM.createRoot> | undefined
    vi.spyOn(ReactDOM, 'createRoot').mockImplementation((...args) => {
      rootInstance = realCreateRoot(...args)
      return rootInstance
    })
    document.body.innerHTML = '<div id="root"></div>'
    await import('./main')
    expect(await screen.findByRole('heading', { name: 'ModelOrg 登录' })).toBeTruthy()

    fireEvent.change(screen.getByPlaceholderText('用户名'), { target: { value: 'admin' } })
    fireEvent.change(screen.getByPlaceholderText('密码'), { target: { value: 'admin123' } })
    fireEvent.click(screen.getByRole('button', { name: /登\s*录/ }))

    // message.success 能真正执行（缺上下文时这里是 TypeError，导航被阻断）
    expect(await screen.findByText('登录成功', undefined, { timeout: 2000 })).toBeTruthy()
    await waitFor(() => expect(window.location.pathname).toBe('/'), { timeout: 2000 })
    expect(await screen.findByText(/欢迎，超级管理员/)).toBeTruthy()
    rootInstance?.unmount()
  })
})
