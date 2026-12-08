import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { App, Button, Form, Input, Modal, Popconfirm, Select, Space, Table, Tag, Typography } from 'antd'
import { PlusOutlined, ReloadOutlined } from '@ant-design/icons'

import type { EntityListItem } from '../../api/entity'
import { createEntity, fetchEntities, offlineEntity, publishEntity } from '../../api/entity'

const STATUS: Record<number, { text: string; color: string }> = {
  0: { text: '草稿', color: 'default' },
  1: { text: '已发布', color: 'green' },
  2: { text: '已下架', color: 'orange' },
}

export default function EntityList() {
  const navigate = useNavigate()
  const { message } = App.useApp()
  const [list, setList] = useState<EntityListItem[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [keyword, setKeyword] = useState('')
  const [status, setStatus] = useState<number | undefined>()
  const [loading, setLoading] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [publishingId, setPublishingId] = useState<number>()
  const [form] = Form.useForm()

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await fetchEntities({ page, limit, keyword, status })
      setList(result.list)
      setTotal(result.total)
    } catch (e) {
      message.error(e instanceof Error ? e.message : '加载失败')
    } finally {
      setLoading(false)
    }
  }, [page, limit, keyword, status, message])

  useEffect(() => {
    void load()
  }, [load])

  const onCreate = async () => {
    const values = await form.validateFields()
    setCreating(true)
    try {
      await createEntity({
        name: values.name,
        api_name: values.api_name,
        title_field: values.title_field || 'title',
        acl_mode: values.acl_mode || 'all',
        remark: values.remark || '',
      })
      message.success('实体已创建（草稿）')
      setModalOpen(false)
      form.resetFields()
      void load()
    } catch (e) {
      message.error(e instanceof Error ? e.message : '创建失败')
    } finally {
      setCreating(false)
    }
  }

  const onPublish = async (row: EntityListItem) => {
    setPublishingId(row.id)
    try {
      const result = await publishEntity(row.id, false)
      message.success(`发布成功 v${result.version}${result.warning ? '：' + result.warning : ''}`)
      void load()
    } catch (e) {
      message.error(e instanceof Error ? e.message : '发布失败')
    } finally {
      setPublishingId(undefined)
    }
  }

  const onOffline = async (id: number) => {
    try {
      await offlineEntity(id)
      message.success('已下架')
      void load()
    } catch (e) {
      message.error(e instanceof Error ? e.message : '下架失败')
    }
  }

  const columns = [
    {
      title: '实体名称',
      dataIndex: 'name',
      render: (v: string, row: EntityListItem) => (
        <Typography.Link onClick={() => navigate(`/entity/${row.id}`)}>{v}</Typography.Link>
      ),
    },
    { title: 'API 名称', dataIndex: 'api_name', render: (v: string) => <Typography.Text code>{v}</Typography.Text> },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      render: (v: number) => {
        const s = STATUS[v] || STATUS[0]
        return <Tag color={s.color}>{s.text}</Tag>
      },
    },
    { title: '字段数', dataIndex: 'field_count', width: 90 },
    { title: '版本', dataIndex: 'version', width: 80 },
    {
      title: '操作',
      width: 220,
      render: (_: any, row: EntityListItem) => (
        <Space>
          <Button size="small" type="link" onClick={() => navigate(`/entity/${row.id}`)}>
            设计
          </Button>
          {row.status === 0 && (
            <Button size="small" type="link" loading={publishingId === row.id} onClick={() => void onPublish(row)}>
              发布
            </Button>
          )}
          {row.status === 1 && (
            <Popconfirm title="确定下架？表与列保留，仅不可访问" onConfirm={() => void onOffline(row.id)}>
              <Button size="small" type="link" danger>
                下架
              </Button>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ]

  return (
    <div>
      <Space style={{ marginBottom: 16, justifyContent: 'space-between', width: '100%' }}>
        <Space>
          <Input.Search
            placeholder="搜索名称 / API 名称"
            allowClear
            style={{ width: 260 }}
            onSearch={(v) => {
              setKeyword(v)
              setPage(1)
            }}
          />
          <Select
            placeholder="状态"
            allowClear
            style={{ width: 120 }}
            options={[
              { value: 0, label: '草稿' },
              { value: 1, label: '已发布' },
              { value: 2, label: '已下架' },
            ]}
            onChange={(v) => {
              setStatus(v)
              setPage(1)
            }}
          />
          <Button icon={<ReloadOutlined />} onClick={() => void load()} />
        </Space>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setModalOpen(true)}>
          新建实体
        </Button>
      </Space>

      <Table
        rowKey="id"
        loading={loading}
        dataSource={list}
        columns={columns}
        pagination={{
          current: page,
          pageSize: limit,
          total,
          showSizeChanger: true,
          onChange: (p, ps) => {
            setPage(p)
            setLimit(ps)
          },
        }}
      />

      <Modal
        title="新建实体"
        open={modalOpen}
        onOk={() => void onCreate()}
        confirmLoading={creating}
        onCancel={() => setModalOpen(false)}
        destroyOnClose
      >
        <Form form={form} layout="vertical" initialValues={{ acl_mode: 'all', title_field: 'title' }}>
          <Form.Item name="name" label="实体名称" rules={[{ required: true, message: '请输入实体名称' }]}>
            <Input placeholder="如：客户" />
          </Form.Item>
          <Form.Item
            name="api_name"
            label="API 名称（小写字母/数字/下划线，发布后不可修改）"
            rules={[
              { required: true, message: '请输入 API 名称' },
              { pattern: /^[a-z][a-z0-9_]{1,63}$/, message: '仅小写字母开头，2-64 位' },
            ]}
          >
            <Input placeholder="如：customer" />
          </Form.Item>
          <Form.Item name="title_field" label="标题字段" tooltip="列表与关联展示使用的标题列，默认 title">
            <Input placeholder="title" />
          </Form.Item>
          <Form.Item name="acl_mode" label="记录级权限">
            <Select
              options={[
                { value: 'all', label: '全部可见' },
                { value: 'dept', label: '本部门可见' },
                { value: 'private', label: '仅创建人可见' },
              ]}
            />
          </Form.Item>
          <Form.Item name="remark" label="备注">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}
