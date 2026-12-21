import { useCallback, useEffect, useState } from 'react'
import {
  App,
  Button,
  DatePicker,
  Descriptions,
  Form,
  Input,
  Modal,
  Select,
  Table,
  Tag,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import type { Dayjs } from 'dayjs'

import type {
  AuditLogDTO,
  AuditLogEvent,
  AuditLogQueryParams,
} from '../../api/system'
import { fetchLogList } from '../../api/system'
import Icon from '../../components/icons'
import { errorMessage } from '../../utils/error'
import { formatDateTime } from '../../utils/format'

const { RangePicker } = DatePicker

const EVENT_META: Record<AuditLogEvent, { text: string; tagClass: string }> = {
  add: { text: '新增', tagClass: 'v-tag-green' },
  update: { text: '修改', tagClass: 'v-tag-blue' },
  delete: { text: '删除', tagClass: 'v-tag-red' },
}

const EVENT_FILTER_OPTIONS: Array<{ value: 'all' | AuditLogEvent; label: string }> = [
  { value: 'all', label: '全部事件' },
  { value: 'add', label: '新增' },
  { value: 'update', label: '修改' },
  { value: 'delete', label: '删除' },
]

interface LogFilterValues {
  table?: string
  event?: 'all' | AuditLogEvent
  uid?: string
  pk_id?: string
  keyword?: string
  range?: [Dayjs | null, Dayjs | null] | null
}

const VALUE_PRE_STYLE = {
  margin: 0,
  padding: 10,
  maxHeight: 260,
  overflow: 'auto',
  whiteSpace: 'pre-wrap' as const,
  wordBreak: 'break-word' as const,
  background: '#fafbfc',
  border: '1px solid var(--c-border)',
  borderRadius: 6,
  fontSize: 12,
  lineHeight: 1.6,
  fontFamily: "'Inter','Roboto',monospace",
}

function formatLogValue(value: string | null | undefined): string {
  return value === null || value === undefined || value === '' ? '（空）' : value
}

function summarizeLogValue(value: string | null | undefined): string {
  const text = formatLogValue(value).replace(/\s+/g, ' ').trim()
  return text || '（空）'
}

function operatorName(row: AuditLogDTO): string {
  if (row.operator_name?.trim()) {
    return row.operator_name
  }
  return row.create_uid ? `用户 #${row.create_uid}` : '—'
}

function EventTag({ event }: { event: AuditLogEvent }) {
  const meta = EVENT_META[event] ?? { text: event || '—', tagClass: '' }
  return <Tag className={`v-tag ${meta.tagClass}`}>{meta.text}</Tag>
}

// SystemLogs 审计日志页：按条件分页查询字段级写操作记录并查看完整变更详情。
export default function SystemLogs() {
  const { message } = App.useApp()
  const [form] = Form.useForm<LogFilterValues>()
  const [query, setQuery] = useState<AuditLogQueryParams>({ page: 1, limit: 20 })
  const [list, setList] = useState<AuditLogDTO[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [detail, setDetail] = useState<AuditLogDTO | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await fetchLogList(query)
      setList(Array.isArray(result.list) ? result.list : [])
      setTotal(Number(result.total) || 0)
    } catch (error) {
      message.error(errorMessage(error, '加载审计日志失败'))
    } finally {
      setLoading(false)
    }
  }, [query, message])

  useEffect(() => {
    void load()
  }, [load])

  const handleSearch = (values: LogFilterValues) => {
    const next: AuditLogQueryParams = { page: 1, limit: query.limit ?? 20 }
    const table = values.table?.trim()
    if (table) {
      next.table = table
    }
    if (values.event && values.event !== 'all') {
      next.event = values.event
    }
    const uidText = values.uid?.trim()
    if (uidText) {
      if (!/^\d+$/.test(uidText)) {
        message.warning('操作人 UID 需为数字')
        return
      }
      next.uid = Number(uidText)
    }
    const recordIdText = values.pk_id?.trim()
    if (recordIdText) {
      if (!/^\d+$/.test(recordIdText)) {
        message.warning('记录 ID 需为数字')
        return
      }
      next.pk_id = Number(recordIdText)
    }
    const keyword = values.keyword?.trim()
    if (keyword) {
      next.keyword = keyword
    }
    const range = values.range
    if (range?.[0] && range?.[1]) {
      next.start = range[0].format('YYYY-MM-DD')
      next.end = range[1].format('YYYY-MM-DD')
    }
    setQuery(next)
  }

  const handleReset = () => {
    form.resetFields()
    setQuery({ page: 1, limit: query.limit ?? 20 })
  }

  const columns: ColumnsType<AuditLogDTO> = [
    {
      title: '时间',
      dataIndex: 'create_time',
      width: 150,
      render: (value: string) => formatDateTime(value),
    },
    {
      title: '操作人',
      dataIndex: 'operator_name',
      width: 140,
      render: (_, row) => operatorName(row),
    },
    {
      title: '数据表',
      dataIndex: 'table',
      width: 170,
      render: (value: string) => (
        <span style={{ color: 'var(--c-text-2)', fontFamily: "'Inter','Roboto',monospace" }}>
          {value || '—'}
        </span>
      ),
    },
    {
      title: '记录 ID',
      dataIndex: 'pk_id',
      width: 90,
      align: 'right',
      render: (value: number) => value ?? '—',
    },
    {
      title: '事件',
      dataIndex: 'event',
      width: 80,
      render: (value: AuditLogEvent) => <EventTag event={value} />,
    },
    {
      title: '字段',
      dataIndex: 'field',
      width: 140,
      ellipsis: true,
      render: (value: string) => value || '—',
    },
    {
      title: '变更',
      dataIndex: 'old_value',
      render: (_, row) => {
        const oldText = summarizeLogValue(row.old_value)
        const newText = summarizeLogValue(row.new_value)
        const ellipsisStyle = {
          maxWidth: 180,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap' as const,
        }
        return (
          <span
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, maxWidth: '100%' }}
            title={`${oldText} → ${newText}`}
          >
            <span style={ellipsisStyle}>{oldText}</span>
            <span style={{ color: 'var(--c-text-3)', flex: 'none' }}>→</span>
            <span style={ellipsisStyle}>{newText}</span>
          </span>
        )
      },
    },
    {
      title: '操作',
      key: 'action',
      width: 72,
      align: 'right',
      render: (_, row) => (
        <Button size="small" type="link" style={{ paddingInline: 0 }} onClick={() => setDetail(row)}>
          详情
        </Button>
      ),
    },
  ]

  return (
    <>
      <div className="list-head">
        <h2 className="page-title">审计日志</h2>
        <span className="head-sep" />
        <span className="v-meta">字段级写操作审计记录，仅超级管理员可查看</span>
      </div>
      <div className="v-panel" style={{ marginBottom: 10 }}>
        <Form<LogFilterValues>
          form={form}
          layout="inline"
          initialValues={{ event: 'all' }}
          onFinish={handleSearch}
          style={{ rowGap: 10 }}
        >
          <Form.Item name="table" label="表名">
            <Input placeholder="数据表名" allowClear style={{ width: 140 }} />
          </Form.Item>
          <Form.Item name="event" label="事件">
            <Select options={EVENT_FILTER_OPTIONS} style={{ width: 115 }} />
          </Form.Item>
          <Form.Item name="uid" label="操作人 UID">
            <Input placeholder="操作人 UID" allowClear inputMode="numeric" style={{ width: 115 }} />
          </Form.Item>
          <Form.Item name="pk_id" label="记录 ID">
            <Input placeholder="记录 ID" allowClear inputMode="numeric" style={{ width: 105 }} />
          </Form.Item>
          <Form.Item name="keyword" label="关键词">
            <Input placeholder="关键词" allowClear style={{ width: 150 }} />
          </Form.Item>
          <Form.Item name="range" label="日期范围">
            <RangePicker allowClear style={{ width: 230 }} />
          </Form.Item>
          <Form.Item>
            <Button type="primary" htmlType="submit" icon={<Icon name="search" size={13} />}>
              查询
            </Button>
          </Form.Item>
          <Form.Item>
            <Button onClick={handleReset}>重置</Button>
          </Form.Item>
        </Form>
      </div>
      <Table
        rowKey="id"
        size="small"
        loading={loading}
        dataSource={list}
        columns={columns}
        scroll={{ x: 1100 }}
        pagination={{
          current: query.page,
          pageSize: query.limit,
          total,
          showSizeChanger: true,
          onChange: (page, limit) => {
            setQuery((prev) => ({ ...prev, page, limit }))
          },
        }}
      />
      <div className="table-foot">
        <span>共 {total} 条</span>
      </div>

      <Modal
        open={detail !== null}
        title="日志详情"
        width={720}
        footer={<Button onClick={() => setDetail(null)}>关闭</Button>}
        onCancel={() => setDetail(null)}
        destroyOnHidden
      >
        {detail && (
          <>
            <Descriptions size="small" bordered column={2} style={{ marginBottom: 12 }}>
              <Descriptions.Item label="时间">{formatDateTime(detail.create_time)}</Descriptions.Item>
              <Descriptions.Item label="操作人">{operatorName(detail)}</Descriptions.Item>
              <Descriptions.Item label="数据表">{detail.table || '—'}</Descriptions.Item>
              <Descriptions.Item label="记录 ID">{detail.pk_id ?? '—'}</Descriptions.Item>
              <Descriptions.Item label="事件">
                <EventTag event={detail.event} />
              </Descriptions.Item>
              <Descriptions.Item label="字段">{detail.field || '—'}</Descriptions.Item>
            </Descriptions>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <div className="v-meta" style={{ marginBottom: 6 }}>
                  旧值
                </div>
                <pre style={VALUE_PRE_STYLE}>{formatLogValue(detail.old_value)}</pre>
              </div>
              <div>
                <div className="v-meta" style={{ marginBottom: 6 }}>
                  新值
                </div>
                <pre style={VALUE_PRE_STYLE}>{formatLogValue(detail.new_value)}</pre>
              </div>
            </div>
          </>
        )}
      </Modal>
    </>
  )
}
