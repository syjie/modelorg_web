import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  App,
  Button,
  Drawer,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd'
import { ArrowLeftOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons'

import type { EntityDetailDTO, EntityFieldDTO, EntityListItem, EntityRelationDTO, RecordRow } from '../../api/entity'
import {
  addField,
  createRecord,
  deleteRecord,
  disableField,
  fetchEntities,
  fetchEntityDetail,
  fetchRecords,
  offlineEntity,
  publishEntity,
  updateEntity,
  updateField,
} from '../../api/entity'
import FieldInput from '../../components/fields/FieldInput'
import FieldValue from '../../components/fields/FieldValue'
import InlineEditableCell from '../../components/fields/InlineEditableCell'
import { FIELD_TYPES, FIELD_TYPE_LABEL, isEditableType } from '../../components/fields/types'

const STATUS_TEXT: Record<number, string> = { 0: '草稿', 1: '已发布', 2: '已下架' }

export default function EntityDesign() {
  const { id } = useParams()
  const entityId = Number(id)
  const navigate = useNavigate()
  const { message } = App.useApp()
  const [detail, setDetail] = useState<EntityDetailDTO | null>(null)
  const [activeTab, setActiveTab] = useState('base')

  const load = useCallback(async () => {
    try {
      setDetail(await fetchEntityDetail(entityId))
    } catch (e) {
      message.error(e instanceof Error ? e.message : '加载失败')
    }
  }, [entityId, message])

  useEffect(() => {
    void load()
  }, [load])

  const onPublished = () => {
    void load()
    message.success('发布成功')
  }

  if (!detail) {
    return (
      <div>
        <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/entity')}>
          返回实体列表
        </Button>
        <Typography.Paragraph style={{ marginTop: 24 }}>加载中…</Typography.Paragraph>
      </div>
    )
  }

  const items = [
    { key: 'base', label: '基础信息', children: <BaseInfoPanel detail={detail} onChanged={() => void load()} onPublished={onPublished} /> },
    { key: 'field', label: `字段（${detail.fields.length}）`, children: <FieldPanel detail={detail} onChanged={() => void load()} /> },
    {
      key: 'data',
      label: '数据',
      children:
        detail.entity.status === 1 ? (
          <DataPanel detail={detail} />
        ) : (
          <Typography.Paragraph type="secondary">实体尚未发布，发布后才能录入数据。</Typography.Paragraph>
        ),
    },
    {
      key: 'relation',
      label: '关联关系',
      children: (
        <RelationPanel
          relations={detail.relations}
          fields={detail.fields}
        />
      ),
    },
    { key: 'acl', label: '权限', children: <AclPanel acls={detail.acls} /> },
  ]

  return (
    <div>
      <Space style={{ marginBottom: 16 }}>
        <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/entity')}>
          返回
        </Button>
        <Typography.Title level={4} style={{ margin: 0 }}>
          {detail.entity.name}
          <Typography.Text code style={{ marginLeft: 8, fontSize: 13 }}>
            {detail.entity.api_name}
          </Typography.Text>
          <Tag color={detail.entity.status === 1 ? 'green' : detail.entity.status === 2 ? 'orange' : 'default'} style={{ marginLeft: 8 }}>
            {STATUS_TEXT[detail.entity.status]}
          </Tag>
          <Typography.Text type="secondary" style={{ marginLeft: 8, fontSize: 13 }}>
            v{detail.entity.version}
          </Typography.Text>
        </Typography.Title>
      </Space>
      <Tabs activeKey={activeTab} onChange={setActiveTab} items={items} />
    </div>
  )
}

function BaseInfoPanel({ detail, onChanged, onPublished }: { detail: EntityDetailDTO; onChanged: () => void; onPublished: () => void }) {
  const { message } = App.useApp()
  const [form] = Form.useForm()
  const [saving, setSaving] = useState(false)
  const [drySql, setDrySql] = useState<string[] | null>(null)
  const [warning, setWarning] = useState('')
  const [publishing, setPublishing] = useState(false)
  const e = detail.entity

  useEffect(() => {
    form.setFieldsValue({ name: e.name, title_field: e.title_field, acl_mode: e.acl_mode, remark: e.remark })
  }, [form, e])

  const onSave = async () => {
    const values = await form.validateFields()
    setSaving(true)
    try {
      await updateEntity(e.id, values)
      message.success('已保存')
      onChanged()
    } catch (err) {
      message.error(err instanceof Error ? err.message : '保存失败')
    } finally {
      setSaving(false)
    }
  }

  const preview = async () => {
    try {
      const result = await publishEntity(e.id, true)
      setDrySql(result.sql || [])
      setWarning(result.warning || '')
    } catch (err) {
      message.error(err instanceof Error ? err.message : '预览失败')
    }
  }

  const doPublish = async () => {
    setPublishing(true)
    try {
      await publishEntity(e.id, false)
      setDrySql(null)
      onPublished()
    } catch (err) {
      message.error(err instanceof Error ? err.message : '发布失败')
    } finally {
      setPublishing(false)
    }
  }

  const doOffline = async () => {
    try {
      await offlineEntity(e.id)
      message.success('已下架')
      onChanged()
    } catch (err) {
      message.error(err instanceof Error ? err.message : '下架失败')
    }
  }

  return (
    <div style={{ maxWidth: 640 }}>
      <Form form={form} layout="vertical">
        <Form.Item name="name" label="实体名称" rules={[{ required: true, message: '请输入实体名称' }]}>
          <Input />
        </Form.Item>
        <Form.Item name="title_field" label="标题字段" tooltip="默认 title，列表与关联展示使用">
          <Input />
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
          <Input.TextArea rows={3} />
        </Form.Item>
      </Form>
      <Space>
        <Button type="primary" loading={saving} onClick={() => void onSave()}>
          保存
        </Button>
        <Button type="primary" onClick={() => void preview()}>
          发布
        </Button>
        {e.status === 1 && (
          <Popconfirm title="确定下架？表与列保留" onConfirm={() => void doOffline()}>
            <Button danger>下架</Button>
          </Popconfirm>
        )}
      </Space>

      <Modal
        title="发布预览（仅显示待执行的 DDL）"
        open={drySql !== null}
        width={720}
        onCancel={() => setDrySql(null)}
        onOk={() => void doPublish()}
        confirmLoading={publishing}
        okText="确认发布"
        cancelText="取消"
      >
        {warning && <Typography.Paragraph type="warning">{warning}</Typography.Paragraph>}
        <pre style={{ background: '#f6f6f6', padding: 12, maxHeight: 420, overflow: 'auto', fontSize: 12 }}>
          {drySql?.join('\n\n') || '（无变更，已是最新结构）'}
        </pre>
      </Modal>
    </div>
  )
}

function FieldPanel({ detail, onChanged }: { detail: EntityDetailDTO; onChanged: () => void }) {
  const { message } = App.useApp()
  const [editing, setEditing] = useState<EntityFieldDTO | null>(null)
  const [open, setOpen] = useState(false)

  const columns = [
    { title: '字段名', dataIndex: 'field', render: (v: string) => <Typography.Text code>{v}</Typography.Text> },
    { title: '中文名', dataIndex: 'label' },
    { title: '类型', dataIndex: 'type', width: 110, render: (v: string) => <Tag>{FIELD_TYPE_LABEL[v] || v}</Tag> },
    {
      title: '必填',
      dataIndex: 'validate_json',
      width: 70,
      render: (v: Record<string, any>) => (v?.required ? <Tag color="red">必填</Tag> : '—'),
    },
    { title: '排序', dataIndex: 'sort', width: 70 },
    {
      title: '状态',
      dataIndex: 'status',
      width: 90,
      render: (v: number) => (v === 1 ? <Tag color="green">启用</Tag> : <Tag>停用</Tag>),
    },
    {
      title: '操作',
      width: 160,
      render: (_: any, row: EntityFieldDTO) => (
        <Space>
          <Button
            size="small"
            type="link"
            onClick={() => {
              setEditing(row)
              setOpen(true)
            }}
          >
            编辑
          </Button>
          {!row.is_system && row.status === 1 && (
            <Popconfirm
              title="确定停用？列保留，仅隐藏且不可写"
              onConfirm={async () => {
                try {
                  await disableField(row.id)
                  message.success('已停用')
                  onChanged()
                } catch (err) {
                  message.error(err instanceof Error ? err.message : '停用失败')
                }
              }}
            >
              <Button size="small" type="link" danger>
                停用
              </Button>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ]

  return (
    <div>
      <Space style={{ marginBottom: 16 }}>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => {
          setEditing(null)
          setOpen(true)
        }}>
          新增字段
        </Button>
        <Typography.Text type="secondary">
          已启用字段将映射为实体表列；草稿/下架实体在发布时统一建列，已发布实体新增字段立即加列。
        </Typography.Text>
      </Space>
      <Table rowKey="id" dataSource={detail.fields} columns={columns} pagination={false} size="small" />
      {open && (
        <FieldEditorModal
          detail={detail}
          editing={editing}
          onClose={() => setOpen(false)}
          onSaved={() => {
            setOpen(false)
            onChanged()
          }}
        />
      )}
    </div>
  )
}

function FieldEditorModal({
  detail,
  editing,
  onClose,
  onSaved,
}: {
  detail: EntityDetailDTO
  editing: EntityFieldDTO | null
  onClose: () => void
  onSaved: () => void
}) {
  const { message } = App.useApp()
  const [form] = Form.useForm()
  const [entities, setEntities] = useState<EntityListItem[]>([])
  const [submitting, setSubmitting] = useState(false)
  const published = detail.entity.status === 1
  const type = Form.useWatch('type', form)
  const defaultSource = Form.useWatch('default_source', form)
  const relationTarget = Form.useWatch(['relation', 'target_entity_id'], form)

  useEffect(() => {
    fetchEntities({ page: 1, limit: 500 })
      .then((r) => setEntities(r.list.filter((x) => x.id !== detail.entity.id && x.status === 1)))
      .catch(() => setEntities([]))
  }, [detail.entity.id])

  useEffect(() => {
    if (editing) {
      form.setFieldsValue({
        field: editing.field,
        type: editing.type,
        label: editing.label,
        validate_json: editing.validate_json || {},
        options_json: editing.options_json || [],
        props_json: editing.props_json || {},
        default_source: editing.default_source || '',
        sort: editing.sort,
      })
    } else {
      form.resetFields()
      form.setFieldsValue({ validate_json: {}, options_json: [], props_json: {} })
    }
  }, [editing, form])

  const relationOf = (fieldId: number) => detail.relations.find((r) => r.field_id === fieldId)

  const onSubmit = async () => {
    const values = await form.validateFields()
    const payload: {
      label: string
      validate_json?: Record<string, any>
      options_json?: Array<{ label: string; value: string }>
      props_json?: Record<string, any>
      default_source?: string
      sort?: number
      relation?: Partial<EntityRelationDTO>
    } = {
      label: values.label,
      validate_json: values.validate_json || {},
      options_json: values.options_json || [],
      props_json: values.props_json || {},
      default_source: values.default_source || '',
      sort: values.sort || 0,
    }
    const relType = values.type === 'lookup' || values.type === 'masterDetail'
    if (relType) {
      const rel: Partial<EntityRelationDTO> = values.relation || {}
      if (editing) {
        const old = relationOf(editing.id)
        rel.id = old?.id
      }
      payload.relation = rel
    }
    setSubmitting(true)
    try {
      if (editing) {
        await updateField(editing.id, payload)
      } else {
        await addField(detail.entity.id, {
          field: values.field,
          type: values.type,
          ...payload,
        })
      }
      message.success(editing ? '字段已更新' : '字段已新增')
      onSaved()
    } catch (err) {
      message.error(err instanceof Error ? err.message : '保存失败')
    } finally {
      setSubmitting(false)
    }
  }

  const needsRelation = type === 'lookup' || type === 'masterDetail'
  const needsOptions = type === 'select' || type === 'radio' || type === 'checkbox'

  return (
    <Modal title={editing ? '编辑字段' : '新增字段'} open onCancel={onClose} onOk={() => void onSubmit()} confirmLoading={submitting} width={720} destroyOnClose>
      <Form form={form} layout="vertical">
        <Space style={{ display: 'flex' }} align="start">
          <Form.Item
            name="field"
            label="字段名"
            style={{ width: 220 }}
            rules={[
              { required: true, message: '必填' },
              { pattern: /^[a-z][a-z0-9_]{1,63}$/, message: '小写字母开头，2-64 位' },
            ]}
          >
            <Input disabled={!!editing && published} placeholder="如：customer_name" />
          </Form.Item>
          <Form.Item name="type" label="类型" style={{ width: 200 }} rules={[{ required: true, message: '必选' }]}>
            <Select
              disabled={!!editing && published}
              options={FIELD_TYPES.map((t) => ({ value: t.type, label: `${t.label}（${t.type}）` }))}
              showSearch
              optionFilterProp="label"
              placeholder="选择字段类型"
            />
          </Form.Item>
          <Form.Item name="label" label="中文名" style={{ width: 220 }} rules={[{ required: true, message: '必填' }]}>
            <Input placeholder="如：客户名称" />
          </Form.Item>
        </Space>

        <Space style={{ display: 'flex' }} align="start">
          <Form.Item name="default_source" label="默认值来源" style={{ width: 200 }}>
            <Select
              allowClear
              placeholder="无"
              options={[
                { value: 'fixed', label: '固定值' },
                { value: 'user', label: '当前用户' },
                { value: 'dept', label: '当前部门' },
                { value: 'date', label: '当前日期' },
                { value: 'datetime', label: '当前日期时间' },
              ]}
            />
          </Form.Item>
          {defaultSource === 'fixed' && (
            <Form.Item name={['props_json', 'default_value']} label="固定值" style={{ width: 200 }}>
              <Input />
            </Form.Item>
          )}
          <Form.Item name="sort" label="排序" style={{ width: 160 }}>
            <InputNumber style={{ width: '100%' }} />
          </Form.Item>
        </Space>

        <Space style={{ display: 'flex' }} align="start">
          <Form.Item name={['validate_json', 'required']} label="必填" valuePropName="checked">
            <Switch />
          </Form.Item>
          <Form.Item name={['validate_json', 'max_length']} label="最大长度">
            <InputNumber style={{ width: 160 }} placeholder="不限" />
          </Form.Item>
          {(type === 'member' || type === 'department' || type === 'region') && (
            <Form.Item name={['props_json', 'multiple']} label="多选" valuePropName="checked">
              <Switch />
            </Form.Item>
          )}
          {type === 'number' && (
            <>
              <Form.Item name={['props_json', 'precision']} label="整数位+小数位" tooltip="默认 16,2">
                <InputNumber style={{ width: 110 }} placeholder="16" />
              </Form.Item>
              <Form.Item name={['props_json', 'scale']} label="小数位">
                <InputNumber style={{ width: 110 }} placeholder="2" />
              </Form.Item>
            </>
          )}
          {type === 'serial' && (
            <>
              <Form.Item name={['props_json', 'prefix']} label="前缀">
                <Input style={{ width: 120 }} placeholder="如：KH" />
              </Form.Item>
              <Form.Item name={['props_json', 'date_format']} label="日期段">
                <Select
                  style={{ width: 130 }}
                  options={[
                    { value: 'Ymd', label: '年月日' },
                    { value: 'Ym', label: '年月' },
                    { value: 'Y', label: '年' },
                    { value: '', label: '无日期' },
                  ]}
                />
              </Form.Item>
              <Form.Item name={['props_json', 'digits']} label="位数">
                <InputNumber style={{ width: 100 }} placeholder="5" />
              </Form.Item>
            </>
          )}
        </Space>

        {needsOptions && (
          <Form.Item label="选项（label 为展示名，value 为存储值）">
            <Form.List name="options_json">
              {(fields, { add, remove }) => (
                <div>
                  {fields.map((f) => (
                    <Space key={f.key} style={{ display: 'flex', marginBottom: 8 }}>
                      <Form.Item name={[f.name, 'label']} noStyle>
                        <Input placeholder="选项名" style={{ width: 220 }} />
                      </Form.Item>
                      <Form.Item name={[f.name, 'value']} noStyle>
                        <Input placeholder="选项值" style={{ width: 220 }} />
                      </Form.Item>
                      <Button type="text" danger onClick={() => remove(f.name)}>
                        删除
                      </Button>
                    </Space>
                  ))}
                  <Button size="small" onClick={() => add({ label: '', value: '' })}>
                    + 添加选项
                  </Button>
                </div>
              )}
            </Form.List>
          </Form.Item>
        )}

        {needsRelation && (
          <Space style={{ display: 'flex' }} align="start">
            <Form.Item
              name={['relation', 'target_entity_id']}
              label={type === 'masterDetail' ? '子表实体' : '目标实体'}
              style={{ width: 260 }}
              rules={[{ required: true, message: '必选目标实体' }]}
            >
              <Select
                showSearch
                optionFilterProp="label"
                placeholder="选择已发布实体"
                options={entities.map((x) => ({ value: x.id, label: `${x.name}（${x.api_name}）` }))}
                value={relationTarget}
              />
            </Form.Item>
            {type === 'lookup' && (
              <Form.Item name={['relation', 'title_field']} label="展示字段" style={{ width: 180 }} tooltip="默认取目标实体的标题字段">
                <Input placeholder="title" />
              </Form.Item>
            )}
            {type === 'masterDetail' && (
              <Form.Item name={['relation', 'cascade_delete']} label="主删从删" valuePropName="checked">
                <Switch />
              </Form.Item>
            )}
          </Space>
        )}
      </Form>
    </Modal>
  )
}

function RelationPanel({
  relations,
  fields,
}: {
  relations: EntityRelationDTO[]
  fields: EntityFieldDTO[]
}) {
  const fieldLabel = (id: number) => fields.find((f) => f.id === id)?.label || `#${id}`
  return (
    <Table
      rowKey="id"
      dataSource={relations}
      columns={[
        { title: '字段', render: (_: any, r: EntityRelationDTO) => fieldLabel(r.field_id) },
        { title: '类型', dataIndex: 'type', render: (v: string) => (v === 'lookup' ? '关联记录' : '子表') },
        { title: '目标实体 ID', dataIndex: 'target_entity_id' },
        { title: '展示字段', dataIndex: 'title_field' },
        { title: '级联删除', dataIndex: 'cascade_delete', render: (v: boolean) => (v ? <Tag color="red">是</Tag> : '否') },
      ]}
      pagination={false}
      size="small"
      locale={{ emptyText: '暂无关联关系。在「字段」中新增 lookup / 子表 字段时配置。' }}
    />
  )
}

function AclPanel({ acls }: { acls: Array<Record<string, any>> }) {
  if (!acls || acls.length === 0) {
    return <Typography.Paragraph type="secondary">未配置角色权限（无 ACL 行 = 不限角色）。角色权限编辑在系统权限模块接入后开放。</Typography.Paragraph>
  }
  return (
    <Table
      rowKey="id"
      dataSource={acls}
      columns={[
        { title: '角色', dataIndex: 'role_id' },
        { title: '查看', dataIndex: 'can_view', render: (v: boolean) => (v ? '✓' : '—') },
        { title: '新建', dataIndex: 'can_create', render: (v: boolean) => (v ? '✓' : '—') },
        { title: '编辑', dataIndex: 'can_edit', render: (v: boolean) => (v ? '✓' : '—') },
        { title: '删除', dataIndex: 'can_delete', render: (v: boolean) => (v ? '✓' : '—') },
      ]}
      pagination={false}
      size="small"
    />
  )
}

// 数据面板：行内编辑 + 新增 Drawer + 删除 + 关键字搜索
function DataPanel({ detail }: { detail: EntityDetailDTO }) {
  const { message } = App.useApp()
  const [rows, setRows] = useState<RecordRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [keyword, setKeyword] = useState('')
  const [loading, setLoading] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [lookupOptions, setLookupOptions] = useState<Record<number, Array<{ label: string; value: string }>>>({})

  const enabledFields = useMemo(() => detail.fields.filter((f) => f.status === 1), [detail.fields])

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      const result = await fetchRecords(detail.entity.id, { page, limit, keyword })
      setRows(result.list)
      setTotal(result.total)
    } catch (err) {
      message.error(err instanceof Error ? err.message : '加载失败')
    } finally {
      setLoading(false)
    }
  }, [detail.entity.id, page, limit, keyword, message])

  useEffect(() => {
    void reload()
  }, [reload])

  // 预取 lookup 目标实体选项（每个 lookup 字段一批）
  useEffect(() => {
    const lookupFields = detail.fields.filter((f) => f.type === 'lookup')
    const rels = lookupFields
      .map((f) => ({ field: f, rel: detail.relations.find((r) => r.field_id === f.id) }))
      .filter((x) => x.rel)
    Promise.all(
      rels.map(async ({ field, rel }) => {
        try {
          const r = await fetchRecords(rel!.target_entity_id, { page: 1, limit: 100, sort: '-update_time' })
          return [
            field.id,
            r.list
              .filter((row) => row.id != null)
              .map((row) => ({
                label: String(row.title || row[`${field.field}_title`] || row.id),
                value: String(row.id),
              })),
          ] as [number, Array<{ label: string; value: string }>]
        } catch {
          return [field.id, []] as [number, Array<{ label: string; value: string }>]
        }
      }),
    ).then((entries) => setLookupOptions(Object.fromEntries(entries)))
  }, [detail])

  const doDelete = async (recordId: number) => {
    try {
      await deleteRecord(detail.entity.id, recordId)
      message.success('已删除')
      void reload()
    } catch (err) {
      message.error(err instanceof Error ? err.message : '删除失败')
    }
  }

  const columns: Array<Record<string, any>> = [
    { title: 'ID', dataIndex: 'id', width: 80 },
    { title: '标题', dataIndex: 'title', ellipsis: true, render: (v: string) => v || '—' },
    ...enabledFields.map((f) => ({
      title: (
        <span>
          {f.label}
          <Typography.Text type="secondary" style={{ fontSize: 12, marginLeft: 4 }}>
            {f.field}
          </Typography.Text>
        </span>
      ),
      dataIndex: f.field,
      width: 160,
      render: (_: any, row: RecordRow) =>
        isEditableType(f.type) ? (
          <InlineEditableCell entityId={detail.entity.id} field={f} record={row} options={lookupOptions[f.id]} onSaved={() => void reload()} />
        ) : (
          <FieldValue field={f} value={row[f.field]} />
        ),
    })),
    { title: '创建人', dataIndex: 'create_uid', width: 90 },
    { title: '更新时间', dataIndex: 'update_time', width: 170, render: (v: string) => (v ? new Date(v).toLocaleString() : '—') },
    {
      title: '操作',
      width: 90,
      render: (_: any, row: RecordRow) => (
        <Popconfirm title="确定删除？" onConfirm={() => void doDelete(row.id)}>
          <Button size="small" type="link" danger>
            删除
          </Button>
        </Popconfirm>
      ),
    },
  ]

  return (
    <div>
      <Space style={{ marginBottom: 16 }}>
        <Input.Search
          placeholder="搜索标题关键字"
          allowClear
          style={{ width: 240 }}
          onSearch={(v) => {
            setKeyword(v)
            setPage(1)
          }}
        />
        <Button icon={<ReloadOutlined />} onClick={() => void reload()} />
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setDrawerOpen(true)}>
          新增记录
        </Button>
      </Space>
      <Table
        rowKey="id"
        loading={loading}
        dataSource={rows}
        columns={columns}
        scroll={{ x: 'max-content' }}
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
      <CreateRecordDrawer
        detail={detail}
        fields={enabledFields}
        lookupOptions={lookupOptions}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onCreated={() => {
          setDrawerOpen(false)
          void reload()
        }}
      />
    </div>
  )
}

function CreateRecordDrawer({
  detail,
  fields,
  lookupOptions,
  open,
  onClose,
  onCreated,
}: {
  detail: EntityDetailDTO
  fields: EntityFieldDTO[]
  lookupOptions: Record<number, Array<{ label: string; value: string }>>
  open: boolean
  onClose: () => void
  onCreated: () => void
}) {
  const { message } = App.useApp()
  const [values, setValues] = useState<Record<string, any>>({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) {
      setValues({})
    }
  }, [open])

  const doCreate = async () => {
    setSaving(true)
    try {
      await createRecord(detail.entity.id, values)
      message.success('已创建')
      onCreated()
    } catch (err) {
      message.error(err instanceof Error ? err.message : '创建失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Drawer title={`新增记录：${detail.entity.name}`} width={480} open={open} onClose={onClose} extra={<Button type="primary" loading={saving} onClick={() => void doCreate()}>保存</Button>} destroyOnClose>
      <Form layout="vertical">
        {fields.map((f) => (
          <Form.Item key={f.id} label={`${f.label}（${f.field}）`} required={!!f.validate_json?.required}>
            <FieldInput
              field={f}
              value={values[f.field]}
              options={lookupOptions[f.id]}
              onChange={(v) => setValues((prev) => ({ ...prev, [f.field]: v }))}
            />
          </Form.Item>
        ))}
      </Form>
    </Drawer>
  )
}
