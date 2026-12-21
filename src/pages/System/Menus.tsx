import { useCallback, useEffect, useState } from 'react'
import { App, Button, Popconfirm, Table } from 'antd'
import type { ColumnsType } from 'antd/es/table'

import type { MenuDTO } from '../../api/system'
import { deleteMenu, fetchAdminMenuTree } from '../../api/system'
import Icon, { isIconName } from '../../components/icons'
import { useAuthStore } from '../../store/auth'
import { errorMessage } from '../../utils/error'
import MenuFormModal from './MenuFormModal'
import { StatusTag } from './common'
import { collectMenuIds, normalizeMenuTree } from './helpers'

// Menus 菜单管理页：树表展示菜单，超管可新增、编辑、删除。
export default function SystemMenus() {
  const { message } = App.useApp()
  const isSuper = useAuthStore((s) => s.user?.is_super === true)
  const [list, setList] = useState<MenuDTO[]>([])
  const [expandedKeys, setExpandedKeys] = useState<number[]>([])
  const [loading, setLoading] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<MenuDTO | null>(null)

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

  const handleDelete = async (row: MenuDTO) => {
    try {
      await deleteMenu(row.id)
      message.success('菜单已删除')
      await load()
    } catch (error) {
      message.error(errorMessage(error, '删除菜单失败'))
    }
  }

  const columns: ColumnsType<MenuDTO> = [
    {
      title: '菜单标题',
      dataIndex: 'title',
      render: (value: string) => <span style={{ fontWeight: 500 }}>{value}</span>,
    },
    {
      title: '类型',
      dataIndex: 'target_type',
      width: 110,
      render: (value: MenuDTO['target_type']) =>
        ({
          group: '分组',
          page: '内置页面',
          entity: '实体',
          flow: '流程',
        })[value] || '分组',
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
      width: 80,
      render: (value: MenuDTO['status']) => <StatusTag status={value} />,
    },
  ]

  if (isSuper) {
    columns.push({
      title: '操作',
      width: 130,
      align: 'right',
      render: (_, row) => (
        <span style={{ whiteSpace: 'nowrap' }}>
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
            title={`确定删除菜单「${row.title}」？`}
            description="存在子菜单时将无法删除。"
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
        <h2 className="page-title">菜单管理</h2>
        <span className="head-sep" />
        <span className="v-meta">
          {isSuper ? '维护应用端导航；实体和流程只可选择已发布目标' : '只读视图'}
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
              新建菜单
            </Button>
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
        loading={loading}
        dataSource={list}
        columns={columns}
        pagination={false}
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
        onCancel={() => setFormOpen(false)}
        onSaved={() => {
          setFormOpen(false)
          void load()
        }}
      />
    </>
  )
}
