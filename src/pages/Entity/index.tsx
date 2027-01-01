import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { App, Button, Dropdown, Form, Input, Modal, Select, Space, Table, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { createEntity, enableEntity, fetchEntities, offlineEntity, type EntityListItem } from '../../api/entity'
import { copySavedEntityDesign, deleteInitialEntity, getEntityDraft } from '../../api/entityDraft'
import { errorMessage } from '../../utils/error'
import { formatDateTime } from '../../utils/format'
import { suggestEntityName } from '../../utils/entityNames'
import { useDesignTranslation } from '../../hooks/useDesignTranslation'

const statusOptions = [
  { value: 'all', label: '全部' }, { value: '0', label: '草稿' },
  { value: '1', label: '启用' }, { value: '2', label: '禁用' },
]
const returnKey = 'modelorg:entity-list-return'

const positive = (value: string | null, fallback: number) =>
  Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : fallback

export default function EntityList() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { message, modal } = App.useApp()
  const [form] = Form.useForm<{ name: string; api_name: string; remark?: string; labels_json?: { en?: string; remark_en?: string } }>()
  const [entities, setEntities] = useState<EntityListItem[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [creating, setCreating] = useState(false)
  const [open, setOpen] = useState(false)
  const [copyTarget, setCopyTarget] = useState<EntityListItem | null>(null)
  const [copyForm] = Form.useForm<{ name: string; api_name: string }>()
  const [copying, setCopying] = useState(false)
  const [busy, setBusy] = useState<number>()
  const manuallyNamed = useRef(false)
  const translation = useDesignTranslation()
  const requestSequence = useRef(0)
  const keyword = params.get('keyword') || ''
  const [search, setSearch] = useState(keyword)
  const status = params.get('status') || 'all'
  const page = positive(params.get('page'), 1)
  const limit = positive(params.get('limit'), 20)

  const patchQuery = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params)
    Object.entries(patch).forEach(([key, value]) => {
      if (value) next.set(key, value)
      else next.delete(key)
    })
    setParams(next, { replace: true })
  }

  const load = useCallback(async () => {
    const sequence = ++requestSequence.current
    setLoading(true)
    try {
      const result = await fetchEntities({ page, limit, keyword, status: status === 'all' ? undefined : Number(status) })
      if (requestSequence.current !== sequence) return
      setEntities(result.list)
      setTotal(result.total)
    } catch (error) {
      if (requestSequence.current === sequence) message.error(errorMessage(error, '加载失败'))
    } finally {
      if (requestSequence.current === sequence) setLoading(false)
    }
  }, [keyword, limit, message, page, status])

  useEffect(() => { void load() }, [load])
  useEffect(() => { setSearch(keyword) }, [keyword])
  useEffect(() => {
    if (loading) return
    try {
      const saved = sessionStorage.getItem(returnKey)
      if (!saved) return
      const payload = JSON.parse(saved) as { query: string; scrollTop: number }
      if (payload.query !== params.toString()) return
      const timer = window.setTimeout(() => {
        document.querySelector('.management-content')?.scrollTo(0, payload.scrollTop)
        sessionStorage.removeItem(returnKey)
      }, 0)
      return () => window.clearTimeout(timer)
    } catch { return }
  }, [loading, params])

  const design = (id: number) => {
    const query = params.toString()
    try {
      sessionStorage.setItem(returnKey, JSON.stringify({
        query, scrollTop: document.querySelector('.management-content')?.scrollTop || 0,
      }))
    } catch { message.warning('浏览器无法保存滚动位置') }
    navigate('/admin/entities/' + id + (query ? '?' + query : ''))
  }

  const create = async () => {
    if (creating || translation.pending) return
    const values = await form.validateFields().catch(() => null)
    if (!values) return
    setCreating(true)
    try {
      const { name, api_name, remark, labels_json } = values
      const labels = Object.fromEntries(Object.entries(labels_json || {}).filter(([, value]) => value !== undefined && value !== ''))
      const entity = await createEntity({ name, api_name, ...(remark ? { remark } : {}), ...(Object.keys(labels).length ? { labels_json: labels } : {}) })
      setOpen(false)
      form.resetFields()
      design(entity.id)
    } catch (error) {
      form.setFields([{ name: 'api_name', errors: [errorMessage(error, '创建失败')] }])
    } finally { setCreating(false) }
  }

  const manage = async (row: EntityListItem, action: 'delete' | 'enable' | 'disable') => {
    setBusy(row.id)
    try {
      if (action === 'delete') {
        const current = await getEntityDraft(row.id)
        await deleteInitialEntity(row.id, current?.revision ?? 0)
      } else if (action === 'enable') {
        await enableEntity(row.id)
      } else {
        await offlineEntity(row.id)
      }
      await load()
    } catch (error) { message.error(errorMessage(error, '操作失败')) }
    finally { setBusy(undefined) }
  }

  const columns: ColumnsType<EntityListItem> = [
    { title: '实体名称', dataIndex: 'name', render: (name: string, row) => <Button type="link" onClick={() => design(row.id)}>{name}</Button> },
    { title: 'API Name', dataIndex: 'api_name', ellipsis: true },
    { title: '状态', dataIndex: 'status', render: (value: number, row) => <Space wrap>
      <Tag color={value === 1 ? 'green' : value === 2 ? 'default' : 'blue'}>{statusOptions.find(item => item.value === String(value))?.label}</Tag>
      {row.has_unpublished_changes && <Tag color="orange">有未发布修改</Tag>}
    </Space> },
    { title: '最近修改', render: (_, row) => <span>{row.updater_name || '—'} · {formatDateTime(row.update_time)}</span> },
    { title: '操作', width: 140, render: (_, row) => <Space>
      <Button type="link" onClick={() => design(row.id)}>设计</Button>
      <Dropdown menu={{
        items: [
          { key: 'copy', label: '复制实体' },
          row.status === 0 ? { key: 'delete', label: '删除草稿', danger: true }
            : row.status === 1 ? { key: 'disable', label: '禁用', danger: true }
              : { key: 'enable', label: '启用' },
        ],
        onClick: ({ key }) => {
          if (key === 'copy') { copyForm.setFieldsValue({ name: row.name + ' 副本', api_name: row.api_name.slice(0, 48) + '_copy' }); setCopyTarget(row); return }
          if (key === 'enable') { void manage(row, key); return }
          if (key === 'delete' || key === 'disable') {
            modal.confirm({
              title: (key === 'delete' ? '删除草稿 ' : '禁用实体 ') + row.name + '？',
              content: key === 'delete' ? '仅允许删除首次发布前且没有依赖的实体。' : '禁用后业务人员将无法访问该实体。',
              okButtonProps: { danger: true },
              onOk: () => manage(row, key),
            })
          }
        },
      }}><Button type="text" loading={busy === row.id} aria-label="更多操作">⋯</Button></Dropdown>
    </Space> },
  ]

  return <div className="entity-manage-page">
    <div className="entity-manage-panel">
      <div className="entity-manage-toolbar" style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
        <Input.Search allowClear placeholder="搜索名称或 API Name" value={search} style={{ width: 270 }}
          onChange={event => setSearch(event.target.value)} onSearch={value => patchQuery({ keyword: value.trim(), page: '' })} />
        <Select aria-label="实体状态" value={status} options={statusOptions} onChange={value => patchQuery({ status: value === 'all' ? '' : value, page: '' })} />
        <div style={{ flex: 1 }} />
        <Dropdown.Button type="primary" onClick={() => {
          translation.cancel()
          manuallyNamed.current = false
          form.resetFields()
          setOpen(true)
        }} menu={{ items: [{ key: 'excel', label: '从 Excel 创建' }], onClick: () => navigate('/admin/entities/import') }}>新建实体</Dropdown.Button>
      </div>
      <Table rowKey="id" size="middle" loading={loading} dataSource={entities} columns={columns}
        pagination={{ current: page, pageSize: limit, total, showSizeChanger: true, showTotal: count => '共 ' + count + ' 项',
          onChange: (next, size) => patchQuery({ page: String(next), limit: String(size) }) }} />
    </div>
    <Modal open={!!copyTarget} title="复制实体" okText="复制并设计" cancelText="取消" confirmLoading={copying}
      onCancel={() => setCopyTarget(null)} onOk={async () => {
        if (!copyTarget || copying) return
        const values = await copyForm.validateFields().catch(() => null)
        if (!values) return
        setCopying(true)
        try {
          const result = await copySavedEntityDesign(copyTarget.id, values)
          setCopyTarget(null)
          design(result.id)
        } catch (error) { copyForm.setFields([{ name: 'api_name', errors: [errorMessage(error, '复制失败')] }]) }
        finally { setCopying(false) }
      }}>
      <Form form={copyForm} layout="vertical">
        <Form.Item name="name" label="实体名称" rules={[{ required: true }, { max: 64 }]}><Input /></Form.Item>
        <Form.Item name="api_name" label="API Name" rules={[{ required: true }, { pattern: /^[a-z][a-z0-9_]{1,52}$/ }]}><Input /></Form.Item>
      </Form>
      <p style={{ color: '#64748b' }}>复制已保存的设计及专属子表。新实体默认仅本人记录可见，发布前请检查角色授权。</p>
    </Modal>
    <Modal open={open} title="新建实体" okText="创建并设计" cancelText="取消" confirmLoading={creating}
      onCancel={() => { translation.cancel(); setOpen(false) }} onOk={() => void create()} okButtonProps={{ disabled: translation.pending > 0 }}>
      <Form form={form} layout="vertical" onValuesChange={(changed, values) => {
        if ('api_name' in changed) manuallyNamed.current = true
        if ('name' in changed && !manuallyNamed.current) form.setFieldValue('api_name', suggestEntityName(values.name))
      }}>
        <Form.Item name="name" label="实体名称" rules={[{ required: true, message: '请输入实体名称' }, { max: 64 }]}>
          <Input placeholder="销售合同" autoFocus onBlur={event => {
            const source = event.target.value
            if (form.getFieldValue(['labels_json', 'en']) && (manuallyNamed.current || form.getFieldValue('api_name'))) return
            void translation.run('entity-name', source, result => {
              if (form.getFieldValue('name') !== source) return
              if (!form.getFieldValue(['labels_json', 'en'])) form.setFieldValue(['labels_json', 'en'], result.text)
              if (!manuallyNamed.current && result.code) form.setFieldValue('api_name', result.code)
            })
          }} />
        </Form.Item>
        <Form.Item name={['labels_json', 'en']} label="英文名称">
          <Input placeholder="输入中文后自动翻译，可修改" />
        </Form.Item>
        <Form.Item name="api_name" label="API Name" rules={[{ required: true, message: '请输入英文 API Name' }, { pattern: /^[a-z][a-z0-9_]{1,52}$/, message: '小写字母开头，仅允许英文、数字和下划线，2–53 位' }]}>
          <Input placeholder="sales_contract" />
        </Form.Item>
        <Form.Item name="remark" label="描述">
          <Input.TextArea maxLength={255} onBlur={event => {
            const source = event.target.value
            if (!form.getFieldValue(['labels_json', 'remark_en'])) void translation.run('entity-remark', source, result => {
              if (form.getFieldValue('remark') === source && !form.getFieldValue(['labels_json', 'remark_en'])) {
                form.setFieldValue(['labels_json', 'remark_en'], result.text)
              }
            })
          }} />
        </Form.Item>
        <Form.Item name={['labels_json', 'remark_en']} label="英文描述">
          <Input.TextArea placeholder="自动翻译，可修改" />
        </Form.Item>
      </Form>
    </Modal>
  </div>
}
