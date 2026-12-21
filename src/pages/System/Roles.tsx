import { useCallback, useEffect, useState } from 'react'
import { App, Button, Popconfirm, Table } from 'antd'
import type { ColumnsType } from 'antd/es/table'

import type { MenuDTO, RoleDTO } from '../../api/system'
import { deleteRole, fetchAdminMenuTree, fetchRoles } from '../../api/system'
import Icon from '../../components/icons'
import { useAuthStore } from '../../store/auth'
import { errorMessage } from '../../utils/error'
import { formatDateTime } from '../../utils/format'
import RoleFormModal from './RoleFormModal'
import RoleMenuModal from './RoleMenuModal'
import { StatusTag } from './common'

// Roles 角色管理页：角色列表（含用户数）、增删改与菜单授权。
export default function SystemRoles() {
  const { message } = App.useApp()
  const isSuper = useAuthStore((s) => s.user?.is_super === true)
  const [list, setList] = useState<RoleDTO[]>([])
  const [loading, setLoading] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<RoleDTO | null>(null)
  const [grantTarget, setGrantTarget] = useState<RoleDTO | null>(null)
  const [grantOpen, setGrantOpen] = useState(false)
  const [menus, setMenus] = useState<MenuDTO[]>([])
  const [loadingMenus, setLoadingMenus] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await fetchRoles()
      setList(result.list)
    } catch (error) {
      message.error(errorMessage(error, '加载角色列表失败'))
    } finally {
      setLoading(false)
    }
  }, [message])

  useEffect(() => {
    void load()
  }, [load])

  const handleDelete = async (row: RoleDTO) => {
    try {
      await deleteRole(row.id)
      message.success('角色已删除')
      await load()
    } catch (error) {
      message.error(errorMessage(error, '删除角色失败'))
    }
  }

  const openGrant = (row: RoleDTO) => {
    setGrantTarget(row)
    setGrantOpen(true)
    setLoadingMenus(true)
    fetchAdminMenuTree()
      .then(setMenus)
      .catch((error) => message.error(errorMessage(error, '加载菜单树失败')))
      .finally(() => setLoadingMenus(false))
  }

  const columns: ColumnsType<RoleDTO> = [
    {
      title: '角色名称',
      dataIndex: 'name',
      render: (value: string) => <span style={{ fontWeight: 500 }}>{value}</span>,
    },
    {
      title: '角色编码',
      dataIndex: 'code',
      width: 180,
      render: (value: string) => (
        <span style={{ color: 'var(--c-text-2)', fontFamily: "'Inter','Roboto',monospace" }}>
          {value}
        </span>
      ),
    },
    {
      title: '用户数',
      dataIndex: 'user_count',
      width: 90,
      align: 'right',
      render: (value?: number) => value ?? 0,
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 80,
      render: (value: RoleDTO['status']) => <StatusTag status={value} />,
    },
    {
      title: '创建时间',
      dataIndex: 'create_time',
      width: 150,
      render: (value: string) => formatDateTime(value),
    },
  ]

  if (isSuper) {
    columns.push({
      title: '操作',
      width: 210,
      align: 'right',
      render: (_, row) => (
        <span style={{ whiteSpace: 'nowrap' }}>
          <Button size="small" type="link" onClick={() => openGrant(row)}>
            菜单授权
          </Button>
          <Button
            size="small"
            type="link"
            onClick={() => {
              setEditing(row)
              setFormOpen(true)
            }}
          >
            编辑
          </Button>
          <Popconfirm
            title={`确定删除角色「${row.name}」？`}
            description={
              (row.user_count ?? 0) > 0 ? '该角色已绑定用户，需先解绑后再删除。' : '删除后不可恢复。'
            }
            onConfirm={() => void handleDelete(row)}
          >
            <Button size="small" type="link" danger>
              删除
            </Button>
          </Popconfirm>
        </span>
      ),
    })
  }

  return (
    <>
      <div className="list-head">
        <h2 className="page-title">角色管理</h2>
        <span className="head-sep" />
        <span className="v-meta">
          {isSuper ? '维护角色与菜单授权' : '只读视图'}
        </span>
        {isSuper && (
          <div className="list-head-btns">
            <Button
              type="primary"
              icon={<Icon name="add" size={14} />}
              onClick={() => {
                setEditing(null)
                setFormOpen(true)
              }}
            >
              新建角色
            </Button>
          </div>
        )}
      </div>
      <div className="toolbar">
        <span className="v-meta">共 {list.length} 个角色</span>
        <span className="toolbar-right">
          <button type="button" className="icon-btn" title="刷新" onClick={() => void load()}>
            <Icon name="refresh" size={15} />
          </button>
        </span>
      </div>
      <Table
        rowKey="id"
        size="small"
        loading={loading}
        dataSource={list}
        columns={columns}
        pagination={false}
      />
      <div className="table-foot">
        <span>共 {list.length} 条</span>
      </div>

      <RoleFormModal
        open={formOpen}
        role={editing}
        onCancel={() => setFormOpen(false)}
        onSaved={() => {
          setFormOpen(false)
          void load()
        }}
      />
      <RoleMenuModal
        open={grantOpen}
        role={grantTarget}
        menus={menus}
        loadingMenus={loadingMenus}
        onCancel={() => setGrantOpen(false)}
        onSaved={() => {
          setGrantOpen(false)
          void load()
        }}
      />
    </>
  )
}
