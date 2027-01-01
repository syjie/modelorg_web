import { useCallback, useEffect, useState } from 'react'
import {
  App,
  Button,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Table,
  Tag,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { Link } from 'react-router-dom'

import type { UserOption } from '../../api/system'
import { fetchUsers } from '../../api/system'
import type { MessageDTO, MessageType } from '../../api/support'
import {
  deleteMessage,
  fetchMessages,
  markAllMessagesRead,
  markMessageRead,
  sendMessage,
} from '../../api/support'
import Icon from '../../components/icons'
import { errorMessage } from '../../utils/error'
import { formatDateTime } from '../../utils/format'
import { notifyMessageChanged } from '../../utils/messageEvents'

const TYPE_META: Record<MessageType, { text: string; tagClass: string }> = {
  system: { text: '系统', tagClass: 'v-tag-blue' },
  todo: { text: '待办', tagClass: 'v-tag-orange' },
  audit: { text: '审计', tagClass: '' },
}

interface SendFormValues {
  title: string
  content: string
  receiver_uids: number[]
  type?: MessageType
}

export default function MessageCenter() {
  const { message } = App.useApp()
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [list, setList] = useState<MessageDTO[]>([])
  const [total, setTotal] = useState(0)
  const [unreadCount, setUnreadCount] = useState(0)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [loading, setLoading] = useState(false)
  const [readingAll, setReadingAll] = useState(false)
  const [sendOpen, setSendOpen] = useState(false)
  const [sending, setSending] = useState(false)
  const [users, setUsers] = useState<UserOption[]>([])
  const [form] = Form.useForm<SendFormValues>()

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await fetchMessages({
        page,
        limit,
        unread: unreadOnly ? 1 : undefined,
      })
      setList(result.list)
      setTotal(result.total)
      setUnreadCount(result.unread_count)
    } catch (error) {
      message.error(errorMessage(error, '加载消息失败'))
    } finally {
      setLoading(false)
    }
  }, [page, limit, unreadOnly, message])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!sendOpen) {
      return
    }
    form.resetFields()
    form.setFieldsValue({ type: 'todo' })
    fetchUsers()
      .then((result) => setUsers(result.list))
      .catch(() => setUsers([]))
  }, [sendOpen, form])

  const handleRead = async (row: MessageDTO) => {
    try {
      await markMessageRead(row.id)
      message.success('已标记为已读')
      notifyMessageChanged()
      await load()
    } catch (error) {
      message.error(errorMessage(error, '标记已读失败'))
    }
  }

  const handleReadAll = async () => {
    setReadingAll(true)
    try {
      const result = await markAllMessagesRead()
      message.success(`已全部标记已读（${result.updated} 条）`)
      notifyMessageChanged()
      await load()
    } catch (error) {
      message.error(errorMessage(error, '全部已读失败'))
    } finally {
      setReadingAll(false)
    }
  }

  const handleDelete = async (row: MessageDTO) => {
    try {
      await deleteMessage(row.id)
      message.success('消息已删除')
      notifyMessageChanged()
      await load()
    } catch (error) {
      message.error(errorMessage(error, '删除消息失败'))
    }
  }

  const handleSend = async () => {
    let values: SendFormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }
    setSending(true)
    try {
      await sendMessage({
        title: values.title.trim(),
        content: values.content.trim(),
        receiver_uids: values.receiver_uids,
        type: values.type || 'todo',
      })
      message.success('消息已发送')
      setSendOpen(false)
      notifyMessageChanged()
      await load()
    } catch (error) {
      message.error(errorMessage(error, '发送消息失败'))
    } finally {
      setSending(false)
    }
  }

  const columns: ColumnsType<MessageDTO> = [
    {
      title: '标题',
      dataIndex: 'title',
      width: 230,
      render: (value: string, row) => (
        <span className={`msg-title${row.is_read ? '' : ' is-unread'}`}>
          {!row.is_read && <i className="msg-unread-dot" />}
          {value}{row.instance_title ? ` · ${row.instance_title}` : ''}
          {row.instance_accessible && <div><Link to={`/app/instances/${row.biz_id}`}>查看申请</Link></div>}
        </span>
      ),
    },
    {
      title: '内容',
      dataIndex: 'content',
      ellipsis: true,
    },
    {
      title: '类型',
      dataIndex: 'type',
      width: 80,
      render: (value: MessageType, row) => {
        const meta = row.biz_type === 'flow_instance' && value !== 'todo'
          ? { text: '业务通知', tagClass: 'v-tag-blue' }
          : TYPE_META[value] || TYPE_META.system
        return <Tag className={`v-tag ${meta.tagClass}`}>{meta.text}</Tag>
      },
    },
    {
      title: '状态',
      dataIndex: 'is_read',
      width: 80,
      render: (value: boolean) =>
        value ? (
          <Tag className="v-tag v-tag-green">已读</Tag>
        ) : (
          <Tag className="v-tag v-tag-orange">未读</Tag>
        ),
    },
    {
      title: '发送人',
      dataIndex: 'sender_uid',
      width: 90,
      render: (value: number, row) => row.sender_name || (value === 0 ? '系统' : `用户 #${value}`),
    },
    {
      title: '时间',
      dataIndex: 'create_time',
      width: 150,
      render: (value: string) => formatDateTime(value),
    },
    {
      title: '操作',
      width: 140,
      align: 'right',
      render: (_, row) => (
        <span style={{ whiteSpace: 'nowrap' }}>
          {!row.is_read && (
            <Button size="small" type="link" onClick={() => void handleRead(row)}>
              标记已读
            </Button>
          )}
          <Popconfirm title="确定删除这条消息？" onConfirm={() => void handleDelete(row)}>
            <Button size="small" type="link" danger>
              删除
            </Button>
          </Popconfirm>
        </span>
      ),
    },
  ]

  return (
    <>
      <div className="list-head">
        <h2 className="page-title">消息</h2>
        <span className="head-sep" />
        <div className="tabs-line">
          <button
            type="button"
            className={`v-tabbtn${!unreadOnly ? ' is-active' : ''}`}
            onClick={() => {
              setUnreadOnly(false)
              setPage(1)
            }}
          >
            全部
          </button>
          <button
            type="button"
            className={`v-tabbtn${unreadOnly ? ' is-active' : ''}`}
            onClick={() => {
              setUnreadOnly(true)
              setPage(1)
            }}
          >
            未读（{unreadCount}）
          </button>
        </div>
        <div className="list-head-btns">
          <Button
            loading={readingAll}
            disabled={unreadCount === 0}
            onClick={() => void handleReadAll()}
          >
            全部已读
          </Button>
          <Button
            type="primary"
            icon={<Icon name="send" size={14} />}
            onClick={() => setSendOpen(true)}
          >
            发送消息
          </Button>
        </div>
      </div>
      <div className="toolbar">
        <span className="v-meta">
          共 {total} 条消息，未读 {unreadCount} 条
        </span>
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

      <Modal
        title="发送消息"
        open={sendOpen}
        confirmLoading={sending}
        onOk={() => void handleSend()}
        onCancel={() => setSendOpen(false)}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" initialValues={{ type: 'todo' }}>
          <Form.Item
            name="title"
            label="标题"
            rules={[
              { required: true, message: '请输入消息标题' },
              { max: 120, message: '标题不能超过 120 个字符' },
            ]}
          >
            <Input placeholder="消息标题" />
          </Form.Item>
          <Form.Item
            name="content"
            label="内容"
            rules={[{ required: true, message: '请输入消息内容' }]}
          >
            <Input.TextArea rows={4} placeholder="消息内容" />
          </Form.Item>
          <Form.Item
            name="receiver_uids"
            label="接收人"
            rules={[{ required: true, message: '请选择接收人' }]}
          >
            <Select
              mode="multiple"
              showSearch
              optionFilterProp="label"
              placeholder="选择接收人（可多选）"
              options={users.map((user) => ({
                value: user.id,
                label: `${user.nickname || user.username}（${user.username}）`,
              }))}
            />
          </Form.Item>
          <Form.Item name="type" label="消息类型">
            <Select
              options={[
                { value: 'system', label: '系统' },
                { value: 'todo', label: '待办' },
                { value: 'audit', label: '审计' },
              ]}
            />
          </Form.Item>
        </Form>
      </Modal>
    </>
  )
}
