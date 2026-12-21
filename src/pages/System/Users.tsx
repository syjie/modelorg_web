import { useCallback, useEffect, useMemo, useState } from 'react'
import { App, Button, Popconfirm, Select, Table, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'

import type { DeptDTO, RoleDTO, SystemStatus, UserDTO } from '../../api/system'
import {
  disableUser,
  fetchDeptList,
  fetchRoles,
  fetchUserList,
} from '../../api/system'
import Icon from '../../components/icons'
import { useAuthStore } from '../../store/auth'
import { errorMessage } from '../../utils/error'
import { formatDateTime } from '../../utils/format'
import { StatusTag } from './common'
import { buildDeptSelectOptions } from './helpers'
import ResetPasswordModal from './ResetPasswordModal'
import UserFormModal from './UserFormModal'
import UserImportModal from './UserImportModal'

const STATUS_FILTER_OPTIONS: Array<{ value: 'all' | SystemStatus; label: string }> = [
  { value: 'all', label: '全部状态' },
  { value: 1, label: '启用' },
  { value: 0, label: '停用' },
]

// Users 用户管理页：支持搜索、部门/状态筛选、分页与超管写操作。
export default function SystemUsers() {
  const { message } = App.useApp()
  const isSuper = useAuthStore((s) => s.user?.is_super === true)
  const currentUid = useAuthStore((s) => s.user?.uid)
  const [list, setList] = useState<UserDTO[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [keyword, setKeyword] = useState('')
  const [keywordInput, setKeywordInput] = useState('')
  const [deptId, setDeptId] = useState<number | undefined>()
  const [status, setStatus] = useState<'all' | SystemStatus>('all')
  const [depts, setDepts] = useState<DeptDTO[]>([])
  const [roles, setRoles] = useState<RoleDTO[]>([])
  const [loading, setLoading] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [editing, setEditing] = useState<UserDTO | null>(null)
  const [resetTarget, setResetTarget] = useState<UserDTO | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await fetchUserList({
        page,
        limit,
        keyword: keyword || undefined,
        dept_id: deptId,
        status: status === 'all' ? undefined : status,
      })
      setList(result.list)
      setTotal(result.total)
    } catch (error) {
      message.error(errorMessage(error, '加载用户列表失败'))
    } finally {
      setLoading(false)
    }
  }, [page, limit, keyword, deptId, status, message])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    let active = true
    Promise.all([fetchDeptList(), fetchRoles()])
      .then(([deptList, roleResult]) => {
        if (!active) {
          return
        }
        setDepts(deptList)
        setRoles(roleResult.list)
      })
      .catch((error) => {
        if (active) {
          message.error(errorMessage(error, '加载部门或角色选项失败'))
        }
      })
    return () => {
      active = false
    }
  }, [message])

  const deptMap = useMemo(() => new Map(depts.map((dept) => [dept.id, dept.name])), [depts])
  const roleMap = useMemo(() => new Map(roles.map((role) => [role.id, role.name])), [roles])
  const deptOptions = useMemo(() => buildDeptSelectOptions(depts), [depts])

  const handleDisable = async (row: UserDTO) => {
    try {
      await disableUser(row.id)
      message.success('用户已停用')
      await load()
    } catch (error) {
      message.error(errorMessage(error, '停用用户失败'))
    }
  }

  const columns: ColumnsType<UserDTO> = [
    {
      title: '用户名',
      dataIndex: 'username',
      width: 180,
      render: (value: string, row) => (
        <span>
          <span style={{ fontWeight: 500 }}>{value}</span>
          {row.is_super && (
            <Tag className="v-tag v-tag-blue" style={{ marginLeft: 6 }}>
              超管
            </Tag>
          )}
        </span>
      ),
    },
    {
      title: '昵称',
      dataIndex: 'nickname',
      width: 140,
      render: (value: string) => value || '—',
    },
    {
      title: '部门',
      dataIndex: 'dept_id',
      width: 150,
      render: (value: number) => (value ? deptMap.get(value) || `部门 #${value}` : '—'),
    },
    {
      title: '角色',
      dataIndex: 'role_ids',
      render: (value?: number[]) => {
        if (!value || value.length === 0) {
          return '—'
        }
        return (
          <span>
            {value.map((roleId) => (
              <Tag key={roleId} className="v-tag" style={{ marginRight: 4 }}>
                {roleMap.get(roleId) || `角色 #${roleId}`}
              </Tag>
            ))}
          </span>
        )
      },
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 80,
      render: (value: SystemStatus) => <StatusTag status={value} />,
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
      width: 200,
      align: 'right',
      render: (_, row) => {
        const self = row.id === currentUid
        return (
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
            <Button size="small" type="link" onClick={() => setResetTarget(row)}>
              重置密码
            </Button>
            <Popconfirm
              title={`确定停用用户「${row.nickname || row.username}」？`}
              description="停用后该用户将无法登录。"
              onConfirm={() => void handleDisable(row)}
              disabled={self}
            >
              <Button size="small" type="link" danger disabled={self}>
                停用
              </Button>
            </Popconfirm>
          </span>
        )
      },
    })
  }

  return (
    <>
      <div className="list-head">
        <h2 className="page-title">用户管理</h2>
        <span className="head-sep" />
        <span className="v-meta">
          {isSuper ? '维护系统账号、部门归属与角色授权' : '只读视图'}
        </span>
        {isSuper && (
          <div className="list-head-btns">
            <Button
              icon={<Icon name="upload" size={14} />}
              onClick={() => setImportOpen(true)}
            >
              导入用户
            </Button>
            <Button
              type="primary"
              icon={<Icon name="add" size={14} />}
              onClick={() => {
                setEditing(null)
                setFormOpen(true)
              }}
            >
              新建用户
            </Button>
          </div>
        )}
      </div>
      <div className="toolbar">
        <span className="tb-search-inline">
          <Icon name="search" size={13} />
          <input
            placeholder="搜索用户名/昵称"
            value={keywordInput}
            onChange={(event) => setKeywordInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                setKeyword(keywordInput.trim())
                setPage(1)
              }
            }}
          />
        </span>
        <Select
          size="small"
          allowClear
          style={{ width: 160 }}
          placeholder="全部部门"
          value={deptId}
          options={deptOptions}
          onChange={(value?: number) => {
            setDeptId(value)
            setPage(1)
          }}
        />
        <Select
          size="small"
          style={{ width: 110 }}
          value={status}
          options={STATUS_FILTER_OPTIONS}
          onChange={(value: 'all' | SystemStatus) => {
            setStatus(value)
            setPage(1)
          }}
        />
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
        pagination={{
          current: page,
          pageSize: limit,
          total,
          showSizeChanger: true,
          onChange: (nextPage, nextLimit) => {
            setPage(nextPage)
            setLimit(nextLimit)
          },
        }}
      />
      <div className="table-foot">
        <span>共 {total} 条</span>
      </div>

      <UserFormModal
        open={formOpen}
        user={editing}
        depts={depts}
        roles={roles}
        onCancel={() => setFormOpen(false)}
        onSaved={() => {
          setFormOpen(false)
          void load()
        }}
      />
      <ResetPasswordModal
        open={resetTarget !== null}
        user={resetTarget}
        onCancel={() => setResetTarget(null)}
        onSaved={() => setResetTarget(null)}
      />
      <UserImportModal
        open={importOpen}
        onCancel={() => setImportOpen(false)}
        onImported={() => void load()}
      />
    </>
  )
}
