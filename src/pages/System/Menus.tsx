import { useCallback, useEffect, useState } from 'react'
import { App, Button, Popconfirm, Switch, Table } from 'antd'
import { useNavigate } from 'react-router-dom'
import type { ColumnsType } from 'antd/es/table'

import type { MenuDTO } from '../../api/system'
import { deleteMenu, fetchAdminMenuTree, updateMenu } from '../../api/system'
import { updateEntityNavigation } from '../../api/entity'
import { isEntityModule, isFlowModule, isNavigationMenu } from '../../utils/menu'
import Icon, { isIconName } from '../../components/icons'
import { useAuthStore } from '../../store/auth'
import { errorMessage } from '../../utils/error'
import MenuFormModal from './MenuFormModal'
import { collectMenuIds, normalizeMenuTree } from './helpers'
import { useMenuSort } from '../../hooks/useMenuSort'

// Menus 菜单管理页：树表展示菜单，超管可新增、编辑、删除。
export default function SystemMenus() {
  const navigate = useNavigate()
  const { message } = App.useApp()
  const isSuper = useAuthStore((s) => s.user?.is_super === true)
  const [list, setList] = useState<MenuDTO[]>([])
  const [expandedKeys, setExpandedKeys] = useState<number[]>([])
  const [loading, setLoading] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<MenuDTO | null>(null)
  const [parentId, setParentId] = useState<number>()
  const [changingId, setChangingId] = useState<number>()

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const tree = normalizeMenuTree(await fetchAdminMenuTree())
      setList(tree)
      setExpandedKeys(collectMenuIds(tree))
    } catch (error) {
      message.error(errorMessage(error, '加载菜单树失败'))
    } finally {
      setLoading(false)
    }
  }, [message])

  useEffect(() => {
    void load()
  }, [load])
  const menuSort = useMenuSort(list, load, isSuper)

  const isBusinessDirectory = (row: MenuDTO) => row.target_type === 'group' && list.some(module => isEntityModule(module) && module.id === row.parent_id)
  const entityMenus = list.flatMap(module => (module.children || []).flatMap(child => [child, ...(child.children || [])])).filter(child => child.target_type === 'entity')
  const entityButtonIds = new Set(entityMenus.flatMap(child => (child.children || []).map(button => button.id)))
  const visibleEntities = new Set(entityMenus.filter(menu => menu.status === 1).map(menu => menu.target_id))

  const handleDelete = async (row: MenuDTO) => {
    try {
      await deleteMenu(row.id)
      message.success('菜单已删除')
      await load()
    } catch (error) {
      message.error(errorMessage(error, '删除菜单失败'))
    }
  }

  const openForm = (row: MenuDTO | null, parent?: number) => {
    setEditing(row)
    setParentId(parent)
    setFormOpen(true)
  }

  const changeVisibility = async (row: MenuDTO, checked: boolean) => {
    setChangingId(row.id)
    try {
      if (row.target_type === 'entity') {
        await updateEntityNavigation(row.target_id, { menu_visible: checked })
      } else {
        await updateMenu(row.id, { status: checked ? 1 : 0 })
      }
      await load()
    } catch (error) {
      message.error(errorMessage(error, '更新显示状态失败'))
    } finally {
      setChangingId(undefined)
    }
  }

  const columns: ColumnsType<MenuDTO> = [
    {
      title: '菜单标题',
      dataIndex: 'title',
      render: (value: string, row) => {
        const handle = menuSort.handleProps(row.id)
        return <>{handle && <span {...handle}><Icon name="drag_indicator" size={16} /></span>}<span style={{ fontWeight: 500 }}>{value}</span></>
      },
    },
    {
      title: '菜单层级',
      width: 100,
      render: (_, row) => row.parent_id === 0 ? '模块' : row.target_type === 'group' ? '目录' : row.target_type === 'button' ? '按钮' : row.target_type === 'entity' ? '实体' : '菜单',
    },
    {
      title: '类型',
      dataIndex: 'target_type',
      width: 110,
      render: (value: MenuDTO['target_type'], row) =>
        ({
          group: row.parent_id === 0 ? '模块' : '目录',
          page: isFlowModule(row) ? '固定模块' : '内置页面',
          entity: '实体',
          flow: '流程',
          button: '按钮权限',
        })[value] || '目录',
    },
    {
      title: '路由路径',
      dataIndex: 'path',
      width: 190,
      render: (value: string) => (
        <span style={{ color: 'var(--c-text-2)', fontFamily: "'Inter','Roboto',monospace" }}>
          {value || '—'}
        </span>
      ),
    },
    {
      title: '权限标识',
      width: 130,
      render: (_, row) => row.target_type === 'button' ? row.target_key : '—',
    },
    {
      title: '图标',
      dataIndex: 'icon',
      width: 150,
      render: (value: string) => {
        if (!value) {
          return '—'
        }
        return (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            {isIconName(value) && <Icon name={value} size={15} />}
            <span style={{ color: 'var(--c-text-2)' }}>{value}</span>
          </span>
        )
      },
    },
    {
      title: '排序',
      dataIndex: 'sort',
      width: 80,
      align: 'right',
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 120,
      render: (value: MenuDTO['status'], row) => <Switch checked={row.target_type === 'entity' ? visibleEntities.has(row.target_id) : value === 1} disabled={!isSuper || entityButtonIds.has(row.id)} loading={changingId === row.id} aria-label={`${row.title}${row.target_type === 'button' ? '状态' : '显示'}`} checkedChildren={row.target_type === 'button' ? '启用' : '显示'} unCheckedChildren={row.target_type === 'button' ? '停用' : '隐藏'} onChange={checked => void changeVisibility(row, checked)} />,
    },
  ]

  if (isSuper) {
    columns.push({
      title: '操作',
      width: 300,
      align: 'right',
      render: (_, row) => {
        if (row.target_type === 'entity') return <Button size="small" type="link" onClick={() => navigate(`/admin/entities/${row.target_id}`)}>查看实体</Button>
        if (entityButtonIds.has(row.id)) return '—'
        if (isEntityModule(row) || isBusinessDirectory(row)) return <>
          <Button size="small" type="link" onClick={() => navigate(`/admin/entities?module_id=${isEntityModule(row) ? row.id : row.parent_id}`)}>实体管理</Button>
          <Button size="small" type="link" onClick={() => openForm(null, row.id)}>添加内置菜单</Button>
        </>
        return (
        <span style={{ whiteSpace: 'nowrap' }}>
          {row.target_type === 'group' && row.parent_id !== 0 && list.some(item => item.id === row.parent_id && isFlowModule(item)) &&
            <Button size="small" type="link" onClick={() => openForm(null, row.id)}>添加子菜单</Button>}
          {isFlowModule(row) && <Button size="small" type="link" onClick={() => openForm(null, row.id)}>添加流程菜单</Button>}
          {isNavigationMenu(row) && <Button size="small" type="link" onClick={() => openForm(null, row.id)}>添加按钮</Button>}
          <Button
            size="small"
            type="link"
            onClick={() => openForm(row)}
          >
            编辑
          </Button>
          {!isFlowModule(row) && <Popconfirm
            title={`确定删除菜单「${row.title}」？`}
            description="存在子菜单时将无法删除。"
            onConfirm={() => void handleDelete(row)}
          >
            <Button size="small" type="link" danger>
              删除
            </Button>
          </Popconfirm>}
        </span>
        )
      },
    })
  }

  return (
    <>
      <div className="list-head">
        <h2 className="page-title">菜单管理</h2>
        <span className="head-sep" />
        <span className="v-meta">
          {isSuper ? '实体入口由实体管理生成，拖拽可调整同级顺序' : '只读视图'}
        </span>
        {isSuper && (
          <div className="list-head-btns">
            <Button type="primary" icon={<Icon name="add" size={14} />} onClick={() => openForm(null)}>新建内置菜单</Button>
          </div>
        )}
      </div>
      <div className="toolbar">
        <span className="v-meta">共 {collectMenuIds(list).length} 个菜单</span>
        <span className="toolbar-right">
          <button type="button" className="icon-btn" title="刷新" onClick={() => void load()}>
            <Icon name="refresh" size={15} />
          </button>
        </span>
      </div>
      <Table
        rowKey="id"
        size="small"
        loading={loading || menuSort.saving}
        dataSource={list}
        columns={columns}
        pagination={false}
        onRow={row => menuSort.rowProps(row.id)}
        expandable={{
          expandedRowKeys: expandedKeys,
          onExpandedRowsChange: (keys) => setExpandedKeys(keys.map((key) => Number(key))),
        }}
      />
      <div className="table-foot">
        <span>共 {collectMenuIds(list).length} 条</span>
      </div>

      <MenuFormModal
        open={formOpen}
        menu={editing}
        menus={list}
        parentId={parentId}
        onCancel={() => setFormOpen(false)}
        onSaved={() => {
          setFormOpen(false)
          void load()
        }}
      />
    </>
  )
}
