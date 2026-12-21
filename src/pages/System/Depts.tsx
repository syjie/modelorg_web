import { useCallback, useEffect, useMemo, useState } from 'react'
import { App, Button, Popconfirm, Table } from 'antd'
import type { ColumnsType } from 'antd/es/table'

import type { DeptDTO, UserOption } from '../../api/system'
import { deleteDept, fetchDeptList, fetchUsers } from '../../api/system'
import Icon from '../../components/icons'
import { useAuthStore } from '../../store/auth'
import { errorMessage } from '../../utils/error'
import { formatDateTime } from '../../utils/format'
import { StatusTag } from './common'
import DeptFormModal from './DeptFormModal'

// Depts 部门管理页：平铺表格展示上级、负责人、排序与状态，超管可增删改。
export default function SystemDepts() {
  const { message } = App.useApp()
  const isSuper = useAuthStore((s) => s.user?.is_super === true)
  const [list, setList] = useState<DeptDTO[]>([])
  const [users, setUsers] = useState<UserOption[]>([])
  const [loading, setLoading] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<DeptDTO | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const deptList = await fetchDeptList()
      setList(
        deptList
          .slice()
          .sort((a, b) => a.sort - b.sort || a.id - b.id),
      )
    } catch (error) {
      message.error(errorMessage(error, '加载部门列表失败'))
    } finally {
      setLoading(false)
    }
  }, [message])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    let active = true
    fetchUsers()
      .then((result) => {
        if (active) {
          setUsers(result.list)
        }
      })
      .catch((error) => {
        if (active) {
          message.error(errorMessage(error, '加载负责人选项失败'))
        }
      })
    return () => {
      active = false
    }
  }, [message])

  const deptMap = useMemo(() => new Map(list.map((dept) => [dept.id, dept.name])), [list])
  const userNameMap = useMemo(
    () => new Map(users.map((user) => [user.id, user.nickname || user.username])),
    [users],
  )

  const handleDelete = async (row: DeptDTO) => {
    try {
      await deleteDept(row.id)
      message.success('部门已删除')
      await load()
    } catch (error) {
      message.error(errorMessage(error, '删除部门失败'))
    }
  }

  const columns: ColumnsType<DeptDTO> = [
    {
      title: '部门名称',
      dataIndex: 'name',
      render: (value: string) => <span style={{ fontWeight: 500 }}>{value}</span>,
    },
    {
      title: '上级部门',
      dataIndex: 'parent_id',
      width: 160,
      render: (value: number) => (value ? deptMap.get(value) || `部门 #${value}` : '—'),
    },
    {
      title: '负责人',
      dataIndex: 'leader_uid',
      width: 140,
      render: (value: number) => (value ? userNameMap.get(value) || `用户 #${value}` : '—'),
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
      render: (value: DeptDTO['status']) => <StatusTag status={value} />,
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
            title={`确定删除部门「${row.name}」？`}
            description="存在子部门或用户时将无法删除。"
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
        <h2 className="page-title">部门管理</h2>
        <span className="head-sep" />
        <span className="v-meta">
          {isSuper ? '维护组织架构、部门负责人与排序' : '只读视图'}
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
              新增部门
            </Button>
          </div>
        )}
      </div>
      <div className="toolbar">
        <span className="v-meta">共 {list.length} 个部门</span>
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

      <DeptFormModal
        open={formOpen}
        dept={editing}
        depts={list}
        users={users}
        onCancel={() => setFormOpen(false)}
        onSaved={() => {
          setFormOpen(false)
          void load()
        }}
      />
    </>
  )
}
