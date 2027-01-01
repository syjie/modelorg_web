import { useCallback, useEffect, useMemo, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { App, AutoComplete, Dropdown } from 'antd'

import { fetchMe } from '../api/auth'
import { fetchUnreadMessageCount } from '../api/support'
import { fetchMenuTree, type MenuDTO } from '../api/system'
import { useAuthStore } from '../store/auth'
import Icon, { resolveIconName } from '../components/icons'
import { MESSAGE_CHANGED_EVENT } from '../utils/messageEvents'
import { APP_BRAND } from '../theme/brand'

interface FlatMenu {
  title: string
  path: string
  group: string
}

const WORKBENCH_MENU: MenuDTO = {
  id: 0,
  parent_id: 0,
  title: '工作台',
  path: '/app',
  icon: 'home',
  sort: -1,
  status: 1,
  target_type: 'page',
  target_key: 'workbench',
  target_id: 0,
}

function flattenMenus(nodes: MenuDTO[], group = ''): FlatMenu[] {
  const out: FlatMenu[] = []
  for (const node of nodes) {
    if (node.children?.length) {
      const nextGroup = group ? `${group} / ${node.title}` : node.title
      out.push(...flattenMenus(node.children, nextGroup))
    } else if (node.path) {
      out.push({ title: node.title, path: node.path, group })
    }
  }
  return out
}

function filterMenus(nodes: MenuDTO[], keyword: string): MenuDTO[] {
  const kw = keyword.trim().toLowerCase()
  if (!kw) {
    return nodes
  }
  const out: MenuDTO[] = []
  for (const node of nodes) {
    const children = node.children ? filterMenus(node.children, kw) : []
    const selfMatch =
      node.title.toLowerCase().includes(kw) || (node.path || '').toLowerCase().includes(kw)
    if (selfMatch) {
      out.push(node)
    } else if (children.length) {
      out.push({ ...node, children })
    }
  }
  return out
}

function isActivePath(pathname: string, path?: string): boolean {
  if (!path) {
    return false
  }
  if (path === '/app') {
    return pathname === '/app'
  }
  if (path === '/app/tasks' && pathname.startsWith('/app/instances')) {
    return true
  }
  return pathname === path || pathname.startsWith(`${path}/`)
}

// menuContainsPath 判断菜单节点（含后代）是否命中当前路径。
function menuContainsPath(node: MenuDTO, pathname: string): boolean {
  if (node.path && isActivePath(pathname, node.path)) {
    return true
  }
  return (node.children || []).some((child) => menuContainsPath(child, pathname))
}

// firstMenuPath 返回菜单子树中第一个可跳转的叶子路径。
function firstMenuPath(nodes: MenuDTO[]): string {
  for (const node of nodes) {
    if (node.children?.length) {
      const childPath = firstMenuPath(node.children)
      if (childPath) {
        return childPath
      }
    }
    if (node.path) {
      return node.path
    }
  }
  return ''
}

// ensureWorkbenchModule 保证工作台始终作为左侧轨道的一级入口存在。
function ensureWorkbenchModule(nodes: MenuDTO[]): MenuDTO[] {
  const available = nodes.filter((node) => firstMenuPath([node]) !== '')
  if (available.some((node) => menuContainsPath(node, '/app'))) {
    return available
  }
  return [WORKBENCH_MENU, ...available]
}

export default function AppLayout() {
  const navigate = useNavigate()
  const location = useLocation()
  const { message } = App.useApp()
  const user = useAuthStore((s) => s.user)
  const setUser = useAuthStore((s) => s.setUser)
  const logout = useAuthStore((s) => s.logout)
  const [menus, setMenus] = useState<MenuDTO[]>([])
  const [menuLoading, setMenuLoading] = useState(true)
  const [menuFailed, setMenuFailed] = useState(false)
  const [menuKeyword, setMenuKeyword] = useState('')
  const [searchText, setSearchText] = useState('')
  const [openGroups, setOpenGroups] = useState<Record<number, boolean>>({})
  const [collapsed, setCollapsed] = useState(() => typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 600px)').matches)
  const [unreadCount, setUnreadCount] = useState(0)

  useEffect(() => {
    fetchMe()
      .then(setUser)
      .catch(() => {
        logout()
        navigate('/login', { replace: true })
      })
  }, [fetchMe, navigate, setUser, logout])

  useEffect(() => {
    if (user?.must_change_password && location.pathname !== '/app/settings') {
      navigate('/app/settings', { replace: true })
    }
  }, [user?.must_change_password, location.pathname, navigate])

  const loadMenus = useCallback(() => {
    setMenuLoading(true)
    setMenuFailed(false)
    fetchMenuTree()
      .then((list) => setMenus(Array.isArray(list) ? list : []))
      .catch(() => setMenuFailed(true))
      .finally(() => setMenuLoading(false))
  }, [])

  useEffect(() => {
    loadMenus()
  }, [loadMenus])

  useEffect(() => {
    let active = true
    const refreshUnread = () => {
      fetchUnreadMessageCount()
        .then((result) => {
          if (active) {
            setUnreadCount(Number(result.count) || 0)
          }
        })
        .catch(() => {
          if (active) {
            setUnreadCount(0)
          }
        })
    }
    refreshUnread()
    window.addEventListener(MESSAGE_CHANGED_EVENT, refreshUnread)
    return () => {
      active = false
      window.removeEventListener(MESSAGE_CHANGED_EVENT, refreshUnread)
    }
  }, [location.pathname])

  const unreadBadge = unreadCount > 99 ? '99+' : unreadCount > 0 ? String(unreadCount) : ''
  const modules = useMemo(() => ensureWorkbenchModule(menus), [menus])
  const activeModule = useMemo(
    () => modules.find((item) => menuContainsPath(item, location.pathname)) ?? null,
    [modules, location.pathname],
  )
  const hasSubMenu = Boolean(activeModule?.children?.length)
  const filteredSubMenus = useMemo(
    () => (activeModule?.children ? filterMenus(activeModule.children, menuKeyword) : []),
    [activeModule, menuKeyword],
  )
  const showSidebar = hasSubMenu || menuFailed
  const railSettingTarget =
    user?.is_super === true && user.must_change_password !== true ? '/admin' : '/app/settings'
  const railSettingLabel = railSettingTarget === '/admin' ? '管理端' : '个人设置'

  const flatMenus = useMemo(() => {
    const merged = new Map<string, FlatMenu>()
    const quick: FlatMenu[] = [
      { title: '工作台', path: '/app', group: '' },
      { title: '个人设置', path: '/app/settings', group: '' },
    ]
    for (const item of [...quick, ...flattenMenus(menus)]) {
      if (!merged.has(item.path)) {
        merged.set(item.path, item)
      }
    }
    return Array.from(merged.values())
  }, [menus])

  const searchOptions = useMemo(() => {
    const kw = searchText.trim().toLowerCase()
    const matched = kw
      ? flatMenus.filter((item) => `${item.title} ${item.group}`.toLowerCase().includes(kw))
      : flatMenus
    return matched.slice(0, 12).map((item) => ({
      value: item.path,
      label: item.group ? `${item.title}（${item.group}）` : item.title,
    }))
  }, [flatMenus, searchText])

  const selectModule = (item: MenuDTO) => {
    const targetPath = item.children?.length ? firstMenuPath(item.children) : item.path
    if (!targetPath) {
      return
    }
    setMenuKeyword('')
    setCollapsed(false)
    navigate(targetPath)
  }

  const renderMenuNode = (item: MenuDTO, depth = 0) => {
    const hasChildren = Boolean(item.children && item.children.length > 0)
    const active = isActivePath(location.pathname, item.path)
    const iconName = resolveIconName(item.icon, depth > 0 ? 'label' : 'folder')
    if (hasChildren) {
      const open = menuKeyword.trim() ? true : openGroups[item.id] !== false
      return (
        <div key={item.id}>
          <button
            type="button"
            className="menu-item menu-group"
            onClick={() => setOpenGroups((prev) => ({ ...prev, [item.id]: !(prev[item.id] !== false) }))}
          >
            <span className="mi-caret">
              <Icon name={open ? 'arrow_drop_down' : 'chevron_right'} size={14} />
            </span>
            <span className="mi-icon">
              <Icon name={iconName} size={15} />
            </span>
            <span className="mi-label">{item.title}</span>
          </button>
          {open && (
            <div className="menu-sub">
              {(item.children || []).map((child) => renderMenuNode(child, depth + 1))}
            </div>
          )}
        </div>
      )
    }
    return (
      <button
        key={item.id}
        type="button"
        className={`menu-item${active ? ' is-active' : ''}`}
        title={item.title}
        onClick={() => {
          if (item.path) {
            navigate(item.path)
            if (typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 600px)').matches) setCollapsed(true)
          }
        }}
      >
        <span className="mi-icon">
          <Icon name={iconName} size={15} />
        </span>
        <span className="mi-label">{item.title}</span>
        {item.path === '/app/messages' && unreadBadge ? <em className="mi-new">{unreadBadge}</em> : null}
      </button>
    )
  }

  return (
    <div className="v3-app">
      <header className="topbar">
        <div className="topbar-brand">
          {showSidebar && collapsed && (
            <button
              type="button"
              className="tb-toggle"
              title="展开侧栏"
              aria-label="展开侧栏"
              onClick={() => setCollapsed(false)}
            >
              <Icon name="menu_open" size={18} />
            </button>
          )}
          <span className="brand-name" title={APP_BRAND}>{APP_BRAND}</span>
        </div>
        <div className="topbar-right">
          <div className="tb-search">
            <Icon name="search" size={14} />
            <AutoComplete
              value={searchText}
              options={searchOptions}
              onChange={setSearchText}
              onSelect={(path) => {
                navigate(String(path))
                setSearchText('')
              }}
              placeholder="搜索功能菜单"
              popupMatchSelectWidth={280}
              allowClear
            />
          </div>
          <button
            type="button"
            className={`tb-ico${unreadBadge ? ' tb-badge' : ''}`}
            title="消息"
            onClick={() => navigate('/app/messages')}
          >
            <Icon name="notifications" size={16} />
            {unreadBadge && <i>{unreadBadge}</i>}
          </button>
          <Dropdown
            menu={{
              items: [
                { key: 'settings', icon: <Icon name="settings" size={14} />, label: '个人设置' },
                { type: 'divider' },
                { key: 'logout', icon: <Icon name="logout" size={14} />, label: '退出登录' },
              ],
              onClick: ({ key }) => {
                if (key === 'settings') {
                  navigate('/app/settings')
                  return
                }
                if (key === 'logout') {
                  logout()
                  message.success('已退出登录')
                  navigate('/login', { replace: true })
                }
              },
            }}
          >
            <span className="tb-user" title={user?.nickname || user?.username}>
              <Icon name="account_circle" size={22} className="tb-user-ico" />
              <span>{user?.nickname || user?.username || '加载中…'}</span>
              <Icon name="keyboard_arrow_down" size={14} />
            </span>
          </Dropdown>
        </div>
      </header>
      <div className="frame">
        <nav className="rail" aria-label="大模块导航">
          {modules.map((item) => {
            const active = activeModule?.id === item.id
            return (
              <button
                key={item.id}
                type="button"
                className={`rail-item${active ? ' is-active' : ''}`}
                title={item.title}
                aria-current={active ? 'page' : undefined}
                onClick={() => selectModule(item)}
              >
                <span className="rail-ico">
                  <Icon name={resolveIconName(item.icon, 'folder')} size={17} />
                  {menuContainsPath(item, '/app/messages') && unreadBadge ? (
                    <i className="rail-badge">{unreadBadge}</i>
                  ) : null}
                </span>
                <span className="rail-label">{item.title}</span>
              </button>
            )
          })}
          <button
            type="button"
            className={`rail-item rail-setting${isActivePath(location.pathname, railSettingTarget) ? ' is-active' : ''}`}
            title={railSettingLabel}
            aria-label={railSettingLabel}
            onClick={() => navigate(railSettingTarget)}
          >
            <span className="rail-ico">
              <Icon name="settings" size={17} />
            </span>
            <span className="rail-label">设置</span>
          </button>
        </nav>
        {showSidebar && (
          <aside className={`sidebar${collapsed ? ' is-collapsed' : ''}`} aria-label="子模块导航">
            <div className="sb-head">
              <span className="sb-title" title={activeModule?.title}>
                {menuFailed && !hasSubMenu ? '功能导航' : activeModule?.title || '功能导航'}
              </span>
            </div>
            <div className="sb-search">
              <Icon name="search" size={13} />
              <input
                placeholder="筛选子菜单"
                value={menuKeyword}
                onChange={(event) => setMenuKeyword(event.target.value)}
              />
            </div>
            <div className="sb-menu">
              {menuLoading ? (
                <div className="sb-empty">菜单加载中…</div>
              ) : menuFailed ? (
                <div className="sb-empty">
                  菜单加载失败
                  <button type="button" className="v-link" onClick={loadMenus}>
                    重试
                  </button>
                </div>
              ) : filteredSubMenus.length === 0 ? (
                <div className="sb-empty">{menuKeyword ? '没有匹配的子菜单' : '暂无子菜单'}</div>
              ) : (
                filteredSubMenus.map((item) => renderMenuNode(item))
              )}
            </div>
            <div className="sb-foot">
              <button
                type="button"
                className="sb-collapse"
                title="收起侧栏"
                aria-label="收起侧栏"
                onClick={() => setCollapsed(true)}
              >
                <Icon name="chevron_left" size={15} />
              </button>
            </div>
          </aside>
        )}
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
