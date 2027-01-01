import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { App, Button, Input, Table } from 'antd'
import type { ColumnsType } from 'antd/es/table'

import { fetchRuntimeFlowDefinitions, type FlowDefinitionListItem } from '../../api/workflow'
import { errorMessage } from '../../utils/error'

export default function FlowCatalog() {
  const navigate = useNavigate()
  const { message } = App.useApp()
  const [keyword, setKeyword] = useState('')
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [list, setList] = useState<FlowDefinitionListItem[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    let active = true
    setLoading(true)
    fetchRuntimeFlowDefinitions({ page, limit, keyword })
      .then(result => {
        if (!active) return
        setList(result.list)
        setTotal(result.total)
      })
      .catch(error => {
        if (active) message.error(errorMessage(error, '加载流程列表失败'))
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [page, limit, keyword, message])

  const columns: ColumnsType<FlowDefinitionListItem> = [
    { title: '流程名称', dataIndex: 'name', render: (name: string, row) => <Button type="link" onClick={() => navigate(`/app/flows/${row.id}/start`)}>{name}</Button> },
    { title: '说明', dataIndex: 'description', render: (value: string) => value || '—' },
    { title: '操作', width: 100, render: (_, row) => <Button type="primary" size="small" onClick={() => navigate(`/app/flows/${row.id}/start`)}>发起</Button> },
  ]

  return <>
    <div className="list-head"><h2 className="page-title">流程</h2></div>
    <div className="toolbar">
      <Input.Search allowClear placeholder="搜索流程" style={{ width: 280 }} onSearch={value => { setKeyword(value.trim()); setPage(1) }} />
    </div>
    <Table rowKey="id" size="middle" columns={columns} dataSource={list} loading={loading}
      pagination={{ current: page, pageSize: limit, total, showSizeChanger: true, onChange: (nextPage, nextLimit) => { setPage(nextPage); setLimit(nextLimit) } }}
      locale={{ emptyText: '暂无可发起的流程' }} />
  </>
}
