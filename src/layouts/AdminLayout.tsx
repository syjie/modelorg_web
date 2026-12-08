import { useEffect } from 'react'
import { Outlet, useNavigate } from 'react-router-dom'
import { App, Avatar, Dropdown, Layout, Menu, Space, Typography } from 'antd'
import { DashboardOutlined, DatabaseOutlined, LogoutOutlined, PartitionOutlined } from '@ant-design/icons'

import { fetchMe } from '../api/auth'
import { useAuthStore } from '../store/auth'

const { Sider, Header, Content } = Layout

export default function AdminLayout() {
  const navigate = useNavigate()
  const { message } = App.useApp()
  const user = useAuthStore((s) => s.user)
  const setUser = useAuthStore((s) => s.setUser)
  const logout = useAuthStore((s) => s.logout)

  useEffect(() => {
    fetchMe()
      .then(setUser)
      .catch(() => {
        logout()
        navigate('/login', { replace: true })
      })
  }, [fetchMe, navigate, setUser, logout])

  const menuItems = [
    { key: '/', icon: <DashboardOutlined />, label: '工作台' },
    { key: '/entity', icon: <DatabaseOutlined />, label: '实体' },
    { key: '/flow', icon: <PartitionOutlined />, label: '流程', disabled: true },
  ]

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider theme="dark">
        <Typography.Title level={4} style={{ color: '#fff', padding: '16px', margin: 0 }}>
          ModelOrg
        </Typography.Title>
        <Menu
          theme="dark"
          mode="inline"
          defaultSelectedKeys={['/']}
          items={menuItems}
          onClick={({ key }) => navigate(key)}
        />
      </Sider>
      <Layout>
        <Header
          style={{
            background: '#fff',
            display: 'flex',
            justifyContent: 'flex-end',
            alignItems: 'center',
            paddingInline: 24,
          }}
        >
          <Dropdown
            menu={{
              items: [{ key: 'logout', icon: <LogoutOutlined />, label: '退出登录' }],
              onClick: ({ key }) => {
                if (key === 'logout') {
                  logout()
                  message.success('已退出登录')
                  navigate('/login', { replace: true })
                }
              },
            }}
          >
            <Space style={{ cursor: 'pointer' }}>
              <Avatar size="small">{user?.nickname?.[0] || 'U'}</Avatar>
              <span>{user?.nickname || user?.username || '加载中…'}</span>
            </Space>
          </Dropdown>
        </Header>
        <Content style={{ margin: 24 }}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  )
}
