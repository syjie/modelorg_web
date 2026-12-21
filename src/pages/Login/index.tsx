import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { App, Button, Form, Input } from 'antd'

import { fetchMe, login } from '../../api/auth'
import { useAuthStore } from '../../store/auth'
import Icon from '../../components/icons'

interface LoginForm {
  username: string
  password: string
}

export default function Login() {
  const navigate = useNavigate()
  const { message } = App.useApp()
  const setToken = useAuthStore((s) => s.setToken)
  const setUser = useAuthStore((s) => s.setUser)
  const [loading, setLoading] = useState(false)

  const onFinish = async (values: LoginForm) => {
    setLoading(true)
    try {
      const { token } = await login(values)
      setToken(token)
      const me = await fetchMe()
      setUser(me)
      message.success('登录成功')
      navigate('/app', { replace: true })
    } catch (err) {
      message.error(err instanceof Error ? err.message : '登录失败')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-brand">
          <span className="brand-mark">
            <Icon name="biotech" size={17} />
          </span>
          <span>南模生物</span>
        </div>
        <h1 className="login-title">欢迎登录</h1>
        <p className="login-sub">ModelOrg 后台管理系统</p>
        <Form<LoginForm> layout="vertical" onFinish={onFinish} requiredMark={false}>
          <Form.Item
            name="username"
            label="账号"
            rules={[{ required: true, message: '请输入账号' }]}
          >
            <Input placeholder="请输入账号" autoComplete="username" />
          </Form.Item>
          <Form.Item
            name="password"
            label="密码"
            rules={[{ required: true, message: '请输入密码' }]}
          >
            <Input.Password placeholder="请输入密码" autoComplete="current-password" />
          </Form.Item>
          <Form.Item style={{ marginBottom: 0 }}>
            <Button type="primary" htmlType="submit" block loading={loading} style={{ height: 34 }}>
              登 录
            </Button>
          </Form.Item>
        </Form>
      </div>
    </div>
  )
}
