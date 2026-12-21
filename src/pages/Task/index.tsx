import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { App, Button, Select, Table, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'

import type {
  FlowInstanceDTO,
  FlowInstanceStatus,
  FlowScope,
} from '../../api/workflow'
import { fetchFlowInstances } from '../../api/workflow'
import Icon from '../../components/icons'
import { errorMessage } from '../../utils/error'
import { FLOW_INSTANCE_STATUS_META } from '../../utils/flowStatus'
import { formatDateTime } from '../../utils/format'

const SCOPE_TABS: Array<{ key: FlowScope; label: string }> = [
  { key: 'todo', label: '待办' },
  { key: 'done', label: '已办' },
  { key: 'started', label: '我发起' },
  { key: 'cc', label: '抄送' },
]

const STATUS_OPTIONS: Array<{ value: 'all' | FlowInstanceStatus; label: string }> = [
  { value: 'all', label: '全部状态' },
  { value: 0, label: '草稿' },
  { value: 1, label: '审批中' },
  { value: 2, label: '已通过' },
  { value: 3, label: '已退审' },
  { value: 4, label: '已关闭' },
]

export default function TaskWorkbench() {
  const navigate = useNavigate()
  const { message } = App.useApp()
  const [scope, setScope] = useState<FlowScope>('todo')
  const [status, setStatus] = useState<'all' | FlowInstanceStatus>('all')
  const [keyword, setKeyword] = useState('')
  const [keywordInput, setKeywordInput] = useState('')
  const [list, setList] = useState<FlowInstanceDTO[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [loading, setLoading] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await fetchFlowInstances({
        page,
        limit,
        scope,
        status: status === 'all' ? undefined : status,
        keyword,
      })
      setList(result.list)
      setTotal(result.total)
    } catch (error) {
      message.error(errorMessage(error, '加载任务列表失败'))
    } finally {
      setLoading(false)
    }
  }, [page, limit, scope, status, keyword, message])

  useEffect(() => {
    void load()
  }, [load])

  const columns: ColumnsType<FlowInstanceDTO> = [
    {
      title: '标题',
      dataIndex: 'title',
      ellipsis: true,
      render: (value: string, row) => (
        <span className="v-link" onClick={() => navigate(`/app/instances/${row.id}`)}>
          {value || `实例 #${row.id}`}
        </span>
      ),
    },
    {
      title: '流程',
      dataIndex: 'flow_name',
      width: 180,
      render: (value?: string) => value || '—',
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      render: (value: FlowInstanceStatus, row) => {
        const meta = FLOW_INSTANCE_STATUS_META[value] || FLOW_INSTANCE_STATUS_META[0]
        return (
          <span>
            <Tag className={`v-tag ${meta.tagClass}`}>{meta.text}</Tag>
            {row.paused && (
              <Tag className="v-tag v-tag-orange" style={{ marginLeft: 4 }}>
                已暂停
              </Tag>
            )}
          </span>
        )
      },
    },
    {
      title: '当前节点',
      dataIndex: 'current_node_name',
      width: 130,
      render: (value: string | undefined, row) => value || row.current_node_key || '—',
    },
    {
      title: '发起人',
      dataIndex: 'applicant_name',
      width: 110,
      render: (value: string | undefined, row) => value || `#${row.applicant_uid}`,
    },
    {
      title: '发起时间',
      dataIndex: 'create_time',
      width: 150,
      render: (value: string) => formatDateTime(value),
    },
    {
      title: '更新时间',
      dataIndex: 'update_time',
      width: 150,
      render: (value: string) => formatDateTime(value),
    },
    {
      title: '操作',
      width: 80,
      align: 'right',
      render: (_, row) => (
        <Button size="small" type="link" onClick={() => navigate(`/app/instances/${row.id}`)}>
          查看
        </Button>
      ),
    },
  ]

  return (
    <>
      <div className="list-head">
        <h2 className="page-title">任务</h2>
        <span className="head-sep" />
        <div className="tabs-line">
          {SCOPE_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              className={`v-tabbtn${scope === tab.key ? ' is-active' : ''}`}
              onClick={() => {
                setScope(tab.key)
                setPage(1)
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="list-head-btns">
          <Button
            type="primary"
            icon={<Icon name="play_arrow" size={14} />}
            onClick={() => navigate('/app')}
          >
            发起流程
          </Button>
        </div>
      </div>
      <div className="toolbar">
        <span className="tb-search-inline">
          <Icon name="search" size={13} />
          <input
            placeholder="搜索标题"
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
          style={{ width: 120 }}
          value={status}
          options={STATUS_OPTIONS}
          onChange={(value: 'all' | FlowInstanceStatus) => {
            setStatus(value)
            setPage(1)
          }}
        />
        <button type="button" className="icon-btn" title="刷新" onClick={() => void load()}>
          <Icon name="refresh" size={15} />
        </button>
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
    </>
  )
}
