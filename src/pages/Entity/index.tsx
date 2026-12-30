import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { App, Button, Form, Input, Modal, Popconfirm, Select, Table, Tooltip } from 'antd'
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
import EntityTemplateInstantiateModal from '../../components/entity/EntityTemplateInstantiateModal'
import SaveEntityTemplateModal from '../../components/entity/SaveEntityTemplateModal'
import { errorMessage } from '../../utils/error'
import { saveBlob } from '../../utils/download'
import { formatDateTime } from '../../utils/format'
import EntityImportModal from './ImportModal'

const STATUS_META: Record<number, { text: string; className: string }> = {
  0: { text: '草稿', className: 'is-draft' },
  1: { text: '启用', className: 'is-enabled' },
  2: { text: '禁用', className: 'is-disabled' },
}

const STATUS_FILTERS: Array<{ key: number | 'all'; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 0, label: '草稿' },
  { key: 1, label: '启用' },
  { key: 2, label: '禁用' },
]

const ENTITY_LIST_RETURN_KEY = 'modelorg:entity-list-return'

interface EntityListReturnState {
  query: string
  scrollTop: number
}

const positiveInteger = (value: string | null, fallback: number) => {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

const readEntityListReturnState = (): EntityListReturnState | null => {
  try {
    const raw = window.sessionStorage.getItem(ENTITY_LIST_RETURN_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<EntityListReturnState>
    if (typeof parsed.query !== 'string' || typeof parsed.scrollTop !== 'number') {
      return null
    }
    return { query: parsed.query, scrollTop: parsed.scrollTop }
  } catch {
    return null
  }
}

export default function EntityList() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { message } = App.useApp()
  const [list, setList] = useState<EntityListItem[]>([])
  const [total, setTotal] = useState(0)
  const keyword = searchParams.get('keyword')?.trim() || ''
  const statusQuery = searchParams.get('status')
  const statusParam = statusQuery === null || statusQuery === '' ? Number.NaN : Number(statusQuery)
  const status: number | 'all' =
    [0, 1, 2].includes(statusParam) ? statusParam : 'all'
  const page = positiveInteger(searchParams.get('page'), 1)
  const limit = positiveInteger(searchParams.get('limit'), 20)
  const [keywordInput, setKeywordInput] = useState(keyword)
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [statusChangingId, setStatusChangingId] = useState<number>()
  const [exportingId, setExportingId] = useState<number>()
  const [templatingId, setTemplatingId] = useState<number>()
  const [importTarget, setImportTarget] = useState<EntityListItem | null>(null)
  const [saveTemplateTarget, setSaveTemplateTarget] = useState<EntityListItem | null>(null)
  const [copyTarget, setCopyTarget] = useState<EntityListItem | null>(null)
  const [form] = Form.useForm()

  useEffect(() => {
    setKeywordInput(keyword)
  }, [keyword])

  const updateListQuery = useCallback(
    (patch: {
      keyword?: string
      status?: number | 'all'
      page?: number
      limit?: number
    }) => {
      const next = new URLSearchParams(searchParams)
      if (patch.keyword !== undefined) {
        const value = patch.keyword.trim()
        if (value) next.set('keyword', value)
        else next.delete('keyword')
      }
      if (patch.status !== undefined) {
        if (patch.status === 'all') next.delete('status')
        else next.set('status', String(patch.status))
      }
      if (patch.page !== undefined) {
        if (patch.page <= 1) next.delete('page')
        else next.set('page', String(patch.page))
      }
      if (patch.limit !== undefined) {
        if (patch.limit === 20) next.delete('limit')
        else next.set('limit', String(patch.limit))
      }
      setSearchParams(next, { replace: true })
    },
    [searchParams, setSearchParams],
  )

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

  useEffect(() => {
    if (loading) return
    const saved = readEntityListReturnState()
    if (!saved || saved.query !== searchParams.toString()) return
    const timer = window.setTimeout(() => {
      const container = document.querySelector<HTMLElement>('.management-content')
      if (container) {
        container.scrollTop = saved.scrollTop
      } else {
        window.scrollTo(0, saved.scrollTop)
      }
      try {
        window.sessionStorage.removeItem(ENTITY_LIST_RETURN_KEY)
      } catch {
        return
      }
    }, 0)
    return () => window.clearTimeout(timer)
  }, [limit, loading, page, searchParams, status, keyword])

  const openFields = (row: EntityListItem) => {
    const query = searchParams.toString()
    const container = document.querySelector<HTMLElement>('.management-content')
    const scrollTop = container?.scrollTop ?? window.scrollY
    try {
      window.sessionStorage.setItem(
        ENTITY_LIST_RETURN_KEY,
        JSON.stringify({ query, scrollTop } satisfies EntityListReturnState),
      )
    } catch {
      message.warning('浏览器本地存储不可用，返回后无法恢复滚动位置')
    }
    navigate(`/admin/entities/${row.id}/fields${query ? `?${query}` : ''}`)
  }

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
    setStatusChangingId(row.id)
    try {
      const result = await publishEntity(row.id, false)
      message.success(`已启用 v${result.version}${result.warning ? '：' + result.warning : ''}`)
      void load()
      void loadCounts()
    } catch (e) {
      message.error(e instanceof Error ? e.message : '启用失败')
    } finally {
      setStatusChangingId(undefined)
    }
  }

  const onOffline = async (row: EntityListItem) => {
    setStatusChangingId(row.id)
    try {
      await offlineEntity(row.id)
      message.success('已禁用')
      void load()
      void loadCounts()
    } catch (e) {
      message.error(e instanceof Error ? e.message : '禁用失败')
    } finally {
      setStatusChangingId(undefined)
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
      width: 170,
      render: (v: string, row) => (
        <button
          type="button"
          className="entity-name-link"
          onClick={() => navigate(`/admin/entities/${row.id}`)}
        >
          {v}
        </button>
      ),
    },
    {
      title: 'API Name',
      dataIndex: 'api_name',
      width: 160,
      ellipsis: true,
      render: (v: string) => <span className="entity-api-name">{v}</span>,
    },
    {
      title: '描述',
      dataIndex: 'remark',
      ellipsis: true,
      render: (v: string) => <span className="entity-remark">{v || '—'}</span>,
    },
    {
      title: '创建人',
      dataIndex: 'creator_name',
      width: 100,
      ellipsis: true,
      render: (v?: string) => <span className="entity-user-name">{v || '—'}</span>,
    },
    {
      title: '创建时间',
      dataIndex: 'create_time',
      width: 140,
      render: (v: string) => <span className="entity-time">{formatDateTime(v)}</span>,
    },
    {
      title: '最后修改人',
      dataIndex: 'updater_name',
      width: 110,
      ellipsis: true,
      render: (v?: string) => <span className="entity-user-name">{v || '—'}</span>,
    },
    {
      title: '最后修改时间',
      dataIndex: 'update_time',
      width: 140,
      render: (v: string) => <span className="entity-time">{formatDateTime(v)}</span>,
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 68,
      render: (v: number) => {
        const meta = STATUS_META[v] || STATUS_META[0]
        return <span className={`entity-status-text ${meta.className}`}>{meta.text}</span>
      },
    },
    {
      title: '操作',
      width: 390,
      render: (_, row) => (
        <div className="entity-row-actions">
          {row.status === 1 ? (
            <Popconfirm
              title="确定禁用该实体？"
              description="表与列会保留，仅不可访问"
              onConfirm={() => void onOffline(row)}
            >
              <Button
                size="small"
                type="link"
                loading={statusChangingId === row.id}
              >
                禁用
              </Button>
            </Popconfirm>
          ) : (
            <Button
              size="small"
              type="link"
              loading={statusChangingId === row.id}
              onClick={() => void onPublish(row)}
            >
              启用
            </Button>
          )}
          <Button size="small" type="link" onClick={() => setImportTarget(row)}>
            导入
          </Button>
          <Button
            size="small"
            type="link"
            onClick={() => openFields(row)}
          >
            字段
          </Button>
          <Button
            size="small"
            type="link"
            loading={exportingId === row.id}
            onClick={() => void onExport(row)}
          >
            导出
          </Button>
          <Button
            size="small"
            type="link"
            loading={templatingId === row.id}
            onClick={() => void onDownloadTemplate(row)}
          >
            下载模板
          </Button>
          <Button
            size="small"
            type="link"
            onClick={() => setSaveTemplateTarget(row)}
          >
            保存模板
          </Button>
          <Button
            size="small"
            type="link"
            onClick={() => setCopyTarget(row)}
          >
            复制结构
          </Button>
        </div>
      ),
    },
  ]

  const statusOptions = STATUS_FILTERS.map((item) => {
    const count = counts[String(item.key)]
    return {
      value: item.key,
      label: `${item.label}${count == null ? '' : ` (${count >= 100 ? '99+' : count})`}`,
    }
  })

  return (
    <>
      <div className="entity-manage">
        <div className="entity-manage-head">
          <div className="entity-manage-title">
            <h2 className="page-title">实体管理</h2>
            <Tooltip title="实体对应业务对象，可配置字段、布局、流程和权限">
              <button type="button" className="entity-help-btn" aria-label="实体说明">
                <Icon name="help" size={15} />
              </button>
            </Tooltip>
          </div>
          <span className="entity-manage-search">
            <Icon name="search" size={14} />
            <input
              placeholder="搜索实体名称 / API Name"
              value={keywordInput}
              onChange={(e) => setKeywordInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  updateListQuery({ keyword: keywordInput, page: 1 })
                }
              }}
            />
          </span>
          <Select
            className="entity-status-filter"
            aria-label="实体状态"
            value={status}
            options={statusOptions}
            onChange={(value) => {
              updateListQuery({ status: value, page: 1 })
            }}
          />
          <div className="entity-manage-actions">
            <Button
              type="text"
              className="entity-refresh-btn"
              icon={<Icon name="refresh" size={16} />}
              aria-label="刷新"
              onClick={() => void load()}
            />
            <Button onClick={() => navigate('/admin/entities/import')}>导入实体</Button>
            <Button onClick={() => navigate('/admin/entity-templates')}>实体模板</Button>
            <Button type="primary" onClick={() => setModalOpen(true)}>
              新建
            </Button>
          </div>
        </div>

        <Table
          className="entity-manage-table"
          rowKey="id"
          size="small"
          loading={loading}
          dataSource={list}
          columns={columns}
          scroll={{ x: 1180 }}
          pagination={{
            current: page,
            pageSize: limit,
            total,
            showSizeChanger: true,
            onChange: (p, ps) => {
              updateListQuery({ page: p, limit: ps })
            },
          }}
        />
        <div className="entity-manage-foot">
          <span>当前实体个数 {total}</span>
          <span className="entity-manage-foot-sep">|</span>
          <span>点击实体名称可进入设计</span>
        </div>
      </div>

      {importTarget && (
        <EntityImportModal
          entity={importTarget}
          onClose={() => setImportTarget(null)}
          onImported={() => void load()}
        />
      )}

      {saveTemplateTarget && (
        <SaveEntityTemplateModal
          open
          entityId={saveTemplateTarget.id}
          entityName={saveTemplateTarget.name}
          onClose={() => setSaveTemplateTarget(null)}
          onSaved={() => void load()}
        />
      )}

      <EntityTemplateInstantiateModal
        open={Boolean(copyTarget)}
        mode="copy"
        sourceEntity={
          copyTarget
            ? {
                id: copyTarget.id,
                name: copyTarget.name,
                api_name: copyTarget.api_name,
              }
            : null
        }
        onClose={() => setCopyTarget(null)}
        onCreated={() => {
          void load()
          void loadCounts()
        }}
      />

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
