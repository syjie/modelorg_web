import { useCallback, useEffect, useState, type Key } from 'react'
import { useNavigate } from 'react-router-dom'
import { App, Button, Form, Input, Modal, Popconfirm, Select, Table, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import dayjs from 'dayjs'

import type { EntityListItem } from '../../api/entity'
import {
  createEntity,
  downloadImportTemplate,
  exportEntity,
  fetchEntities,
  offlineEntity,
  publishEntity,
} from '../../api/entity'
import Icon from '../../components/icons'
import { errorMessage } from '../../utils/error'
import { saveBlob } from '../../utils/download'
import EntityImportModal from './ImportModal'

const STATUS_META: Record<number, { text: string; className?: string }> = {
  0: { text: '草稿' },
  1: { text: '已发布', className: 'v-tag-green' },
  2: { text: '已下架', className: 'v-tag-orange' },
}

const STATUS_TABS: Array<{ key: number | 'all'; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 0, label: '草稿' },
  { key: 1, label: '已发布' },
  { key: 2, label: '已下架' },
]

export default function EntityList() {
  const navigate = useNavigate()
  const { message } = App.useApp()
  const [list, setList] = useState<EntityListItem[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [keyword, setKeyword] = useState('')
  const [keywordInput, setKeywordInput] = useState('')
  const [status, setStatus] = useState<number | 'all'>('all')
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [publishingId, setPublishingId] = useState<number>()
  const [exportingId, setExportingId] = useState<number>()
  const [templatingId, setTemplatingId] = useState<number>()
  const [importTarget, setImportTarget] = useState<EntityListItem | null>(null)
  const [selectedKeys, setSelectedKeys] = useState<Key[]>([])
  const [form] = Form.useForm()

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await fetchEntities({
        page,
        limit,
        keyword,
        status: status === 'all' ? undefined : status,
      })
      setList(result.list)
      setTotal(result.total)
    } catch (e) {
      message.error(e instanceof Error ? e.message : '加载失败')
    } finally {
      setLoading(false)
    }
  }, [page, limit, keyword, status, message])

  const loadCounts = useCallback(async () => {
    try {
      const statuses: Array<number | 'all'> = ['all', 0, 1, 2]
      const results = await Promise.all(
        statuses.map((s) =>
          fetchEntities({ page: 1, limit: 1, status: s === 'all' ? undefined : s }),
        ),
      )
      const next: Record<string, number> = {}
      statuses.forEach((s, index) => {
        next[String(s)] = results[index].total
      })
      setCounts(next)
    } catch {
      setCounts({})
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    void loadCounts()
  }, [loadCounts])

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
      void loadCounts()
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
      void loadCounts()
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
      void loadCounts()
    } catch (e) {
      message.error(e instanceof Error ? e.message : '下架失败')
    }
  }

  const onExport = async (row: EntityListItem) => {
    setExportingId(row.id)
    try {
      const blob = await exportEntity(row.id, { keyword: keyword || undefined })
      saveBlob(blob, `${row.name}-${dayjs().format('YYYYMMDD-HHmm')}.xlsx`)
      message.success('导出成功')
    } catch (err) {
      message.error(errorMessage(err, '导出失败'))
    } finally {
      setExportingId(undefined)
    }
  }

  const onDownloadTemplate = async (row: EntityListItem) => {
    setTemplatingId(row.id)
    try {
      const blob = await downloadImportTemplate(row.id)
      saveBlob(blob, `${row.name}-导入模板.xlsx`)
      message.success('模板已下载')
    } catch (err) {
      message.error(errorMessage(err, '下载模板失败'))
    } finally {
      setTemplatingId(undefined)
    }
  }

  const columns: ColumnsType<EntityListItem> = [
    {
      title: '实体名称',
      dataIndex: 'name',
      render: (v: string, row) => (
        <span className="v-link" onClick={() => navigate(`/admin/entities/${row.id}`)}>
          {v}
        </span>
      ),
    },
    {
      title: 'API 名称',
      dataIndex: 'api_name',
      render: (v: string) => <span style={{ color: '#5A6472', fontFamily: "'Inter','Roboto',monospace" }}>{v}</span>,
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 90,
      render: (v: number) => {
        const meta = STATUS_META[v] || STATUS_META[0]
        return <Tag className={`v-tag ${meta.className || ''}`}>{meta.text}</Tag>
      },
    },
    { title: '字段数', dataIndex: 'field_count', width: 80, align: 'right' },
    {
      title: '版本',
      dataIndex: 'version',
      width: 80,
      align: 'right',
      render: (v: number) => <span style={{ fontFamily: "'Inter','Roboto',monospace" }}>v{v}</span>,
    },
    {
      title: '操作',
      width: 300,
      align: 'right',
      render: (_, row) => (
        <span style={{ whiteSpace: 'nowrap' }}>
          <Button size="small" type="link" onClick={() => navigate(`/admin/entities/${row.id}`)}>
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
          <Button
            size="small"
            type="link"
            loading={exportingId === row.id}
            onClick={() => void onExport(row)}
          >
            导出
          </Button>
          <Button size="small" type="link" onClick={() => setImportTarget(row)}>
            导入
          </Button>
          <Button
            size="small"
            type="link"
            loading={templatingId === row.id}
            onClick={() => void onDownloadTemplate(row)}
          >
            下载模板
          </Button>
        </span>
      ),
    },
  ]

  return (
    <>
      <div className="list-head">
        <h2 className="page-title">实体</h2>
        <span className="head-sep" />
        <div className="tabs-line">
          {STATUS_TABS.map((tab) => {
            const active = status === tab.key
            const count = counts[String(tab.key)]
            return (
              <button
                key={String(tab.key)}
                type="button"
                className={`v-tabbtn${active ? ' is-active' : ''}`}
                onClick={() => {
                  setStatus(tab.key)
                  setPage(1)
                }}
              >
                {tab.label}({count == null ? '…' : count >= 100 ? '99+' : count})
              </button>
            )
          })}
          <button type="button" className="v-tabbtn" title="更多">
            <Icon name="more_horiz" size={14} />
          </button>
        </div>
        <div className="list-head-btns">
          <Button type="primary" icon={<Icon name="add" size={14} />} onClick={() => setModalOpen(true)}>
            新建
          </Button>
        </div>
      </div>
      <div className="toolbar">
        <span className="tb-search-inline">
          <Icon name="search" size={13} />
          <input
            placeholder="搜索名称 / API 名称"
            value={keywordInput}
            onChange={(e) => setKeywordInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                setKeyword(keywordInput)
                setPage(1)
              }
            }}
          />
        </span>
        <button type="button" className="icon-btn" title="刷新" onClick={() => void load()}>
          <Icon name="refresh" size={15} />
        </button>
        <span className="toolbar-right">
          <button type="button" className="icon-btn" title="表格视图">
            <Icon name="table_view" size={15} />
          </button>
          <button type="button" className="icon-btn" title="卡片视图">
            <Icon name="view_agenda" size={15} />
          </button>
          <button type="button" className="icon-btn" title="列设置">
            <Icon name="settings" size={15} />
          </button>
        </span>
      </div>
      <Table
        rowKey="id"
        size="small"
        loading={loading}
        dataSource={list}
        columns={columns}
        rowSelection={{ selectedRowKeys: selectedKeys, onChange: setSelectedKeys }}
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
      <div className="table-foot">
        <span>共 {total} 条实体</span>
      </div>

      {importTarget && (
        <EntityImportModal
          entity={importTarget}
          onClose={() => setImportTarget(null)}
          onImported={() => void load()}
        />
      )}

      <Modal
        title="新建实体"
        open={modalOpen}
        onOk={() => void onCreate()}
        confirmLoading={creating}
        onCancel={() => setModalOpen(false)}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" initialValues={{ acl_mode: 'all', title_field: 'title' }}>
          <Form.Item
            name="name"
            label="实体名称"
            rules={[
              { required: true, message: '实体名称不能为空' },
              { max: 64, message: '实体名称不能超过 64 个字符' },
            ]}
          >
            <Input placeholder="如：客户" />
          </Form.Item>
          <Form.Item
            name="api_name"
            label="API 名称（小写字母/数字/下划线，发布后不可修改）"
            rules={[
              { required: true, message: '请输入 API 名称' },
              { pattern: /^[a-z][a-z0-9_]{1,63}$/, message: 'API 名称不合法：小写字母开头，仅允许小写字母/数字/下划线，2-64 位' },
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
    </>
  )
}
