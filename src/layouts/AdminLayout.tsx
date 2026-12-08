import { useEffect, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { App, Dropdown } from 'antd'

import { fetchMe } from '../api/auth'
import { useAuthStore } from '../store/auth'
import Icon, { type IconName } from '../components/icons'

interface MenuNode {
  key: string
  label: string
  icon: IconName
  href?: string
  badge?: string
  children?: MenuNode[]
}

interface RailItem {
  key: string
  label: string
  icon: IconName
  badge?: string
  href?: string
}

const RAIL_ITEMS: RailItem[] = [
  { key: 'todo', label: '待办', icon: 'task_alt' },
  { key: 'crm', label: 'CRM', icon: 'sell', href: '/' },
  { key: 'im', label: '企信', icon: 'chat', badge: '2' },
  { key: 'work', label: '工作', icon: 'space_dashboard' },
  { key: 'mail', label: '邮箱', icon: 'mail', badge: '99+' },
  { key: 'disk', label: '网盘', icon: 'cloud_upload' },
  { key: 'ext', label: '外部', icon: 'groups' },
]

const MENU_ITEMS: MenuNode[] = [
  { key: 'home', label: '首页', icon: 'home', href: '/' },
  { key: 'recent', label: '最近使用', icon: 'history', badge: 'New' },
  { key: 'remind', label: 'CRM提醒', icon: 'notifications' },
  { key: 'crm-todo', label: 'CRM待办', icon: 'check_circle' },
  { key: 'record', label: '销售记录', icon: 'insert_chart' },
  { key: 'marketing', label: '营销管理', icon: 'campaign' },
  { key: 'customer', label: '客户管理', icon: 'sell' },
  { key: 'presale', label: '售前管理', icon: 'handshake' },
  { key: 'contract', label: '合同管理', icon: 'receipt_long' },
  {
    key: 'project',
    label: '项目管理',
    icon: 'folder',
    children: [
      { key: 'project-list', label: '项目', icon: 'folder_open', href: '/entity' },
      { key: 'project-adjust', label: '项目调整额', icon: 'flag' },
      { key: 'project-item', label: '项目明细', icon: 'label' },
      { key: 'project-sub', label: '子项目', icon: 'account_tree' },
      { key: 'project-doc', label: '项目文档', icon: 'description' },
      { key: 'project-report', label: '项目结题报告', icon: 'assignment' },
      { key: 'project-fee', label: '月度费用登记', icon: 'payments' },
      { key: 'animal', label: '动物采购', icon: 'pets' },
      { key: 'cage', label: '笼位信息', icon: 'biotech' },
      { key: 'mouse-order', label: '小鼠订单生产情况', icon: 'science' },
    ],
  },
]

export default function AdminLayout() {
  const navigate = useNavigate()
  const location = useLocation()
  const { message } = App.useApp()
  const user = useAuthStore((s) => s.user)
  const setUser = useAuthStore((s) => s.setUser)
  const logout = useAuthStore((s) => s.logout)
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({ project: true })

  useEffect(() => {
    fetchMe()
      .then(setUser)
      .catch(() => {
        logout()
        navigate('/login', { replace: true })
      })
  }, [fetchMe, navigate, setUser, logout])

  const isActiveHref = (href?: string) => {
    if (!href) return false
    if (href === '/') return location.pathname === '/'
    return location.pathname.startsWith(href)
  }

  const renderMenuNode = (item: MenuNode) => {
    if (item.children) {
      const open = openGroups[item.key] !== false
      return (
        <div key={item.key}>
          <button
            type="button"
            className="menu-item menu-group"
            onClick={() => setOpenGroups((prev) => ({ ...prev, [item.key]: !(prev[item.key] !== false) }))}
          >
            <span className="mi-caret">
              <Icon name={open ? 'arrow_drop_down' : 'chevron_right'} size={14} />
            </span>
            <span className="mi-icon">
              <Icon name={item.icon} size={15} />
            </span>
            <span className="mi-label">{item.label}</span>
          </button>
          {open && item.children.map((child) => renderMenuNode(child))}
        </div>
      )
    }
    const active = isActiveHref(item.href)
    return (
      <button
        key={item.key}
        type="button"
        className={`menu-item${active ? ' is-active' : ''}`}
        onClick={() => {
          if (item.href) navigate(item.href)
        }}
      >
        <span className="mi-icon">
          <Icon name={item.icon} size={15} />
        </span>
        <span className="mi-label">{item.label}</span>
        {item.badge && <em className="mi-new">{item.badge}</em>}
      </button>
    )
  }

  return (
    <div className="v3-app">
      <header className="topbar">
        <div className="topbar-brand">
          <span className="brand-mark">
            <Icon name="biotech" size={22} />
          </span>
          <span className="brand-name">南模生物</span>
        </div>
        <div className="topbar-right">
          <span className="tb-scope">
            全部 <Icon name="keyboard_arrow_down" size={14} />
          </span>
          <span className="tb-search">
            <Icon name="search" size={14} />
            <input placeholder="搜索" />
          </span>
          <button type="button" className="tb-ico" title="最近使用">
            <Icon name="history" size={16} />
          </button>
          <button type="button" className="tb-ico" title="文档">
            <Icon name="description" size={16} />
          </button>
          <button type="button" className="tb-ico" title="通讯录">
            <Icon name="groups" size={16} />
          </button>
          <button type="button" className="tb-ico tb-badge" title="邮箱">
            <Icon name="mail" size={16} />
            <i>99+</i>
          </button>
          <button type="button" className="tb-ico" title="应用">
            <Icon name="space_dashboard" size={16} />
          </button>
          <Dropdown
            menu={{
              items: [{ key: 'logout', icon: <Icon name="logout" size={14} />, label: '退出登录' }],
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
              <span>{user?.nickname || user?.username || '加载中…'}</span>
              <Icon name="keyboard_arrow_down" size={14} />
            </span>
          </Dropdown>
        </div>
      </header>
      <div className="frame">
        <nav className="rail">
          {RAIL_ITEMS.map((item) => (
            <button
              key={item.key}
              type="button"
              className={`rail-item${item.key === 'crm' ? ' is-active' : ''}`}
              onClick={() => {
                if (item.href) navigate(item.href)
              }}
            >
              <span className="rail-ico">
                <Icon name={item.icon} size={17} />
                {item.badge && <i className="rail-badge">{item.badge}</i>}
              </span>
              <span className="rail-label">{item.label}</span>
            </button>
          ))}
          <button type="button" className="rail-item rail-setting" title="设置" onClick={() => navigate('/settings')}>
            <span className="rail-ico">
              <Icon name="settings" size={17} />
            </span>
          </button>
        </nav>
        <aside className="sidebar">
          <div className="sb-head">
            <span className="sb-title">CRM</span>
          </div>
          <div className="sb-search">
            <Icon name="search" size={13} />
            <input placeholder="搜索" />
            <button type="button" className="sb-add" aria-label="新建">
              <Icon name="add" size={15} />
            </button>
          </div>
          <div className="sb-menu">{MENU_ITEMS.map((item) => renderMenuNode(item))}</div>
          <div className="sb-foot">
            <Icon name="menu_open" size={15} />
            <Icon name="chevron_left" size={15} />
          </div>
        </aside>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
