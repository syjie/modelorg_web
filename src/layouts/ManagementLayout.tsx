import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { App, Dropdown } from 'antd'

import Icon, { type IconName } from '../components/icons'
import { useAuthStore } from '../store/auth'
import { APP_BRAND } from '../theme/brand'

interface ManagementLink {
  path: string
  label: string
  icon: IconName
}

const MANAGEMENT_GROUPS: Array<{ title: string; links: ManagementLink[] }> = [
  {
    title: '业务配置',
    links: [
      { path: '/admin/entities', label: '实体管理', icon: 'folder_open' },
      { path: '/admin/flows', label: '流程管理', icon: 'account_tree' },
    ],
  },
  {
    title: '系统管理',
    links: [
      { path: '/admin/system/menus', label: '菜单管理', icon: 'menu_open' },
      { path: '/admin/system/users', label: '用户管理', icon: 'person' },
      { path: '/admin/system/depts', label: '部门管理', icon: 'groups' },
      { path: '/admin/system/roles', label: '角色管理', icon: 'lock' },
      { path: '/admin/system/logs', label: '日志管理', icon: 'history' },
    ],
  },
]

function isActive(pathname: string, path: string) {
  return pathname === path || pathname.startsWith(`${path}/`)
}

/** 管理端独立外壳，只承载配置与系统治理。 */
export default function ManagementLayout() {
  const location = useLocation()
  const navigate = useNavigate()
  const { message } = App.useApp()
  const user = useAuthStore((state) => state.user)
  const logout = useAuthStore((state) => state.logout)
  const isFlowDesigner = /^\/admin\/flows\/[^/]+$/.test(location.pathname)
  const isEntityDesigner = /^\/admin\/entities\/[^/]+$/.test(location.pathname)
  const isDesigner = isFlowDesigner || isEntityDesigner

  return (
    <div className={`v3-app management-shell${isDesigner ? ' management-shell--designer' : ''}`}>
      {!isEntityDesigner && (
        <header className="topbar management-topbar">
          <div className="topbar-brand">
            <span className="brand-name" title={APP_BRAND}>{APP_BRAND} · 管理端</span>
          </div>
          <div className="topbar-right management-topbar-actions">
            <button type="button" className="tb-icon-link" onClick={() => navigate('/app')}>
              <Icon name="arrow_back" size={15} />
              返回应用端
            </button>
            <Dropdown
              menu={{
                items: [
                  { key: 'logout', icon: <Icon name="logout" size={14} />, label: '退出登录' },
                ],
                onClick: ({ key }) => {
                  if (key === 'logout') {
                    logout()
                    message.success('已退出登录')
                    navigate('/login', { replace: true })
                  }
                },
              }}
            >
              <span className="tb-user">
                <Icon name="account_circle" size={22} className="tb-user-ico" />
                <span>{user?.nickname || user?.username || '超级管理员'}</span>
                <Icon name="keyboard_arrow_down" size={14} />
              </span>
            </Dropdown>
          </div>
        </header>
      )}
      <div className="management-body">
        {!isDesigner && (
          <nav className="management-nav" aria-label="管理端导航">
            {MANAGEMENT_GROUPS.map((group) => (
              <section key={group.title} className="management-nav-group">
                <div className="management-nav-title">{group.title}</div>
                {group.links.map((link) => (
                  <button
                    key={link.path}
                    type="button"
                    className={`management-nav-item${isActive(location.pathname, link.path) ? ' is-active' : ''}`}
                    onClick={() => navigate(link.path)}
                  >
                    <Icon name={link.icon} size={16} />
                    <span>{link.label}</span>
                  </button>
                ))}
              </section>
            ))}
          </nav>
        )}
        <main className="content management-content">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
