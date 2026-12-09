import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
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
  Tag,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'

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
import Icon from '../../components/icons'

const DESIGNER_TABS: Array<{ key: string; label: string }> = [
  { key: 'base', label: '基础信息' },
  { key: 'field', label: '字段' },
  { key: 'layout', label: '布局配置' },
  { key: 'data', label: '数据' },
  { key: 'relation', label: '关联关系' },
  { key: 'acl', label: '权限' },
]

// 记录标题列：title 为系统标准列，不在业务字段列表中，行内编辑经 InlineEditableCell
// 直接提交 fields.title（后端 design-20261208-09 放开 title 更新后即通路）。
const TITLE_FIELD: EntityFieldDTO = {
  id: -1,
  entity_id: -1,
  field: 'title',
  type: 'input',
  label: '标题',
  default_source: '',
  sort: 0,
  status: 1,
  is_system: true,
}

export default function EntityDesign() {
  const { id } = useParams()
  const entityId = Number(id)
  const navigate = useNavigate()
  const { message } = App.useApp()
  const [detail, setDetail] = useState<EntityDetailDTO | null>(null)
  const [loadError, setLoadError] = useState('')
  const [activeTab, setActiveTab] = useState('base')

  const load = useCallback(async () => {
    setLoadError('')
    try {
      setDetail(await fetchEntityDetail(entityId))
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : '加载失败')
    }
  }, [entityId])

  useEffect(() => {
    void load()
  }, [load])

  const onPublished = () => {
    void load()
    message.success('发布成功')
  }

  // 路径参数非法或实体不存在：展示错误态，提供返回列表/重试入口，避免永久加载。
  const invalidId = !Number.isInteger(entityId) || entityId <= 0
  if (loadError || invalidId) {
    const notFound = /不存在/.test(loadError)
    return (
      <div>
        <Button type="text" icon={<Icon name="arrow_back" size={14} />} onClick={() => navigate('/entity')}>
          返回
        </Button>
        <div className="state-demo is-error">
          <Icon name="error" size={36} />
          <p>{invalidId || notFound ? '实体不存在或已被删除' : '实体加载失败'}</p>
          <span className="v-meta">{invalidId ? '访问地址无效' : loadError}</span>
          <Space style={{ marginTop: 8 }}>
            <Button type="primary" onClick={() => navigate('/entity')}>
              返回实体列表
            </Button>
            {!invalidId && (
              <Button
                onClick={() => {
                  setDetail(null)
                  void load()
                }}
              >
                重试
              </Button>
            )}
          </Space>
        </div>
      </div>
    )
  }

  if (!detail) {
    return (
      <div>
        <Button type="text" icon={<Icon name="arrow_back" size={14} />} onClick={() => navigate('/entity')}>
          返回
        </Button>
        <div className="state-demo">
          <span style={{ color: 'var(--c-primary)', animation: 'v3-spin 0.9s linear infinite', display: 'inline-flex' }}>
            <Icon name="progress_activity" size={22} />
          </span>
          <p>正在加载…</p>
        </div>
      </div>
    )
  }

  const tabLabel = DESIGNER_TABS.find((t) => t.key === activeTab)?.label || ''

  const renderTab = () => {
    switch (activeTab) {
      case 'base':
        return <BaseInfoPanel detail={detail} onChanged={() => void load()} onPublished={onPublished} />
      case 'field':
        return <FieldPanel detail={detail} onChanged={() => void load()} />
      case 'layout':
        return <LayoutDesigner />
      case 'data':
        return detail.entity.status === 1 ? (
          <DataPanel detail={detail} />
        ) : (
          <div className="designer-body designer-simple">
            <section className="v-panel">
              <div className="state-demo">
                <Icon name="inbox" size={36} />
                <p>实体尚未发布</p>
                <span className="v-meta">发布后才能录入数据。</span>
              </div>
            </section>
          </div>
        )
      case 'relation':
        return <RelationPanel relations={detail.relations} fields={detail.fields} />
      default:
        return <AclPanel acls={detail.acls} />
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <div className="view-line">
        <span className="v-crumb">
          {detail.entity.name} / {tabLabel}
        </span>
        <div className="view-tabs">
          {DESIGNER_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              className={`v-viewtab${activeTab === tab.key ? ' is-active' : ''}`}
              onClick={() => setActiveTab(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>
      <div className="stepper-bar">
        <div className="stepper">
          <span className="st-title">{detail.entity.name}</span>
          <span className={`st-step${activeTab === 'base' ? ' is-current' : ' is-done'}`}>
            <i>{activeTab === 'base' ? '1' : <Icon name="check" size={12} />}</i>基础信息
          </span>
          <span className="st-dash" />
          <span className={`st-step${activeTab === 'layout' ? ' is-current' : ''}`}>
            <i>2</i>布局配置
          </span>
        </div>
        <div className="stepper-btns">
          <button type="button" className="icon-btn" title="帮助">
            <Icon name="help" size={15} />
          </button>
          {activeTab === 'layout' && (
            <>
              <Button disabled>上一步</Button>
              <Button type="primary" onClick={() => message.info('布局已保存（演示）')}>
                保存
              </Button>
              <Button onClick={() => navigate('/entity')}>保存并退出</Button>
              <Button onClick={() => navigate('/entity')}>取消</Button>
            </>
          )}
        </div>
      </div>
      {renderTab()}
    </div>
  )
}

function BaseInfoPanel({
  detail,
  onChanged,
  onPublished,
}: {
  detail: EntityDetailDTO
  onChanged: () => void
  onPublished: () => void
}) {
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
    <div className="designer-body designer-simple">
      <section className="v-panel" style={{ maxWidth: 760 }}>
        <div className="v-panel-head">基础信息</div>
        <Form form={form} layout="vertical" className="form-grid">
          <Form.Item
            name="name"
            label="实体名称"
            rules={[
              { required: true, message: '实体名称不能为空' },
              { max: 64, message: '实体名称不能超过 64 个字符' },
            ]}
          >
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
          <Form.Item name="remark" label="备注" className="f-full">
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
        <Space style={{ marginTop: 16 }}>
          <Button type="primary" loading={saving} onClick={() => void onSave()}>
            保存
          </Button>
          <Button onClick={() => void preview()}>发布</Button>
          {e.status === 1 && (
            <Popconfirm title="确定下架？表与列保留" onConfirm={() => void doOffline()}>
              <Button danger>下架</Button>
            </Popconfirm>
          )}
        </Space>
        <p className="v-meta" style={{ marginTop: 12 }}>
          发布将根据字段改动生成 DDL 并弹窗预览；已发布实体下架后不可访问。
        </p>
      </section>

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
        {warning && (
          <p style={{ color: 'var(--c-warning)', margin: '0 0 8px' }}>
            <Icon name="warning" size={14} /> {warning}
          </p>
        )}
        <pre
          style={{
            background: '#F7F8FA',
            border: '1px solid var(--c-border)',
            borderRadius: 4,
            padding: 12,
            maxHeight: 420,
            overflow: 'auto',
            fontSize: 12,
            fontFamily: "'Inter','Roboto',monospace",
            margin: 0,
          }}
        >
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

  const columns: ColumnsType<EntityFieldDTO> = [
    {
      title: '字段名',
      dataIndex: 'field',
      render: (v: string) => <span style={{ fontFamily: "'Inter','Roboto',monospace", color: '#3D4756' }}>{v}</span>,
    },
    { title: '中文名', dataIndex: 'label' },
    {
      title: '类型',
      dataIndex: 'type',
      width: 110,
      render: (v: string) => <Tag className="v-tag">{FIELD_TYPE_LABEL[v] || v}</Tag>,
    },
    {
      title: '必填',
      dataIndex: 'validate_json',
      width: 70,
      render: (v: Record<string, unknown>) =>
        v?.required ? (
          <Tag className="v-tag v-tag-orange">必填</Tag>
        ) : (
          <span style={{ color: 'var(--c-text-3)' }}>—</span>
        ),
    },
    { title: '排序', dataIndex: 'sort', width: 70, align: 'right' },
    {
      title: '状态',
      dataIndex: 'status',
      width: 90,
      render: (v: number) =>
        v === 1 ? <Tag className="v-tag v-tag-green">启用</Tag> : <Tag className="v-tag">停用</Tag>,
    },
    {
      title: '操作',
      width: 150,
      align: 'right',
      render: (_, row) => (
        <span style={{ whiteSpace: 'nowrap' }}>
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
        </span>
      ),
    },
  ]

  return (
    <div className="designer-body designer-simple">
      <section className="v-panel">
        <div className="v-panel-head">
          字段信息（{detail.fields.length}）
          <Button
            type="primary"
            size="small"
            icon={<Icon name="add" size={13} />}
            style={{ marginLeft: 'auto' }}
            onClick={() => {
              setEditing(null)
              setOpen(true)
            }}
          >
            新增字段
          </Button>
        </div>
        <p className="v-meta" style={{ marginBottom: 8 }}>
          已启用字段将映射为实体表列；草稿/下架实体在发布时统一建列，已发布实体新增字段立即加列。
        </p>
        <Table rowKey="id" size="small" dataSource={detail.fields} columns={columns} pagination={false} />
      </section>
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
      validate_json?: Record<string, unknown>
      options_json?: Array<{ label: string; value: string }>
      props_json?: Record<string, unknown>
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
    <Modal
      title={editing ? '编辑字段' : '新增字段'}
      open
      onCancel={onClose}
      onOk={() => void onSubmit()}
      confirmLoading={submitting}
      width={720}
      destroyOnHidden
    >
      <Form form={form} layout="vertical">
        <Space style={{ display: 'flex' }} align="start">
          <Form.Item
            name="field"
            label="字段名"
            style={{ width: 220 }}
            rules={[
              { required: true, message: '请输入字段名' },
              { pattern: /^[a-z][a-z0-9_]{1,63}$/, message: '字段名不合法：小写字母开头，仅允许小写字母/数字/下划线，2-64 位' },
            ]}
          >
            <Input disabled={!!editing && published} placeholder="如：customer_name" />
          </Form.Item>
          <Form.Item name="type" label="类型" style={{ width: 200 }} rules={[{ required: true, message: '请选择字段类型' }]}>
            <Select
              disabled={!!editing && published}
              options={FIELD_TYPES.map((t) => ({ value: t.type, label: `${t.label}（${t.type}）` }))}
              showSearch
              optionFilterProp="label"
              placeholder="选择字段类型"
            />
          </Form.Item>
          <Form.Item
            name="label"
            label="中文名"
            style={{ width: 220 }}
            rules={[{ required: true, message: '字段中文名（label）不能为空' }]}
          >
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
    <div className="designer-body designer-simple">
      <section className="v-panel">
        <div className="v-panel-head">关联关系</div>
        {relations.length === 0 ? (
          <div className="state-demo">
            <Icon name="link" size={32} />
            <p>暂无关联关系</p>
            <span className="v-meta">在「字段」中新增 lookup / 子表 字段时配置。</span>
          </div>
        ) : (
          <Table
            rowKey="id"
            size="small"
            dataSource={relations}
            columns={[
              { title: '字段', render: (_, r: EntityRelationDTO) => fieldLabel(r.field_id) },
              { title: '类型', dataIndex: 'type', render: (v: string) => (v === 'lookup' ? '关联记录' : '子表') },
              { title: '目标实体 ID', dataIndex: 'target_entity_id' },
              { title: '展示字段', dataIndex: 'title_field' },
              {
                title: '级联删除',
                dataIndex: 'cascade_delete',
                render: (v: boolean) => (v ? <Tag className="v-tag v-tag-orange">是</Tag> : '否'),
              },
            ]}
            pagination={false}
          />
        )}
      </section>
    </div>
  )
}

function AclPanel({ acls }: { acls: Array<Record<string, unknown>> }) {
  return (
    <div className="designer-body designer-simple">
      <section className="v-panel">
        <div className="v-panel-head">权限</div>
        {!acls || acls.length === 0 ? (
          <p className="v-meta" style={{ margin: 0 }}>
            未配置角色权限（无 ACL 行 = 不限角色）。角色权限编辑在系统权限模块接入后开放。
          </p>
        ) : (
          <Table
            rowKey="id"
            size="small"
            dataSource={acls}
            columns={[
              { title: '角色', dataIndex: 'role_id' },
              { title: '查看', dataIndex: 'can_view', render: (v: boolean) => (v ? '✓' : '—') },
              { title: '新建', dataIndex: 'can_create', render: (v: boolean) => (v ? '✓' : '—') },
              { title: '编辑', dataIndex: 'can_edit', render: (v: boolean) => (v ? '✓' : '—') },
              { title: '删除', dataIndex: 'can_delete', render: (v: boolean) => (v ? '✓' : '—') },
            ]}
            pagination={false}
          />
        )}
      </section>
    </div>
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
  const [keywordInput, setKeywordInput] = useState('')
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

  const columns: ColumnsType<RecordRow> = [
    { title: 'ID', dataIndex: 'id', width: 80, align: 'right' },
    {
      title: '标题',
      dataIndex: 'title',
      ellipsis: true,
      render: (_: unknown, row: RecordRow) => (
        <InlineEditableCell
          entityId={detail.entity.id}
          field={TITLE_FIELD}
          record={row}
          onSaved={() => void reload()}
        />
      ),
    },
    ...enabledFields.map((f) => ({
      title: (
        <span>
          {f.label}
          <span className="v-meta" style={{ marginLeft: 4 }}>
            {f.field}
          </span>
        </span>
      ),
      dataIndex: f.field,
      width: 160,
      render: (_: unknown, row: RecordRow) =>
        isEditableType(f.type) ? (
          <InlineEditableCell
            entityId={detail.entity.id}
            field={f}
            record={row}
            options={lookupOptions[f.id]}
            onSaved={() => void reload()}
          />
        ) : (
          <FieldValue field={f} value={row[f.field]} />
        ),
    })),
    { title: '创建人', dataIndex: 'create_uid', width: 90 },
    {
      title: '更新时间',
      dataIndex: 'update_time',
      width: 170,
      render: (v: string) => (v ? new Date(v).toLocaleString() : '—'),
    },
    {
      title: '操作',
      width: 90,
      align: 'right',
      render: (_, row) => (
        <Popconfirm title="确定删除？" onConfirm={() => void doDelete(row.id)}>
          <Button size="small" type="link" danger>
            删除
          </Button>
        </Popconfirm>
      ),
    },
  ]

  return (
    <div className="designer-body designer-simple" style={{ display: 'block' }}>
      <div className="toolbar">
        <span className="tb-search-inline">
          <Icon name="search" size={13} />
          <input
            placeholder="搜索标题关键字"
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
        <button type="button" className="icon-btn" title="刷新" onClick={() => void reload()}>
          <Icon name="refresh" size={15} />
        </button>
        <span className="toolbar-right">
          <Button type="primary" size="small" icon={<Icon name="add" size={13} />} onClick={() => setDrawerOpen(true)}>
            新增记录
          </Button>
        </span>
      </div>
      <Table
        rowKey="id"
        size="small"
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
  const [form] = Form.useForm<Record<string, unknown>>()
  const [saving, setSaving] = useState(false)
  // 默认标题列实体（title_field 为空或 title）提供「标题」输入，与记录标题联动；
  // 自定义 title_field 实体的标题由该字段推导，字段输入即标题。
  const showTitleInput = !detail.entity.title_field || detail.entity.title_field === 'title'

  useEffect(() => {
    if (open) {
      form.resetFields()
    }
  }, [open, form])

  const doCreate = async () => {
    let values: Record<string, unknown>
    try {
      values = await form.validateFields()
    } catch {
      return
    }
    // 禁止全空提交：至少填写标题或任一字段（后端对全空记录无校验，前端兜底）。
    const isEmptyValue = (v: unknown): boolean =>
      v == null || v === '' || (Array.isArray(v) && v.length === 0)
    if (Object.values(values).every(isEmptyValue)) {
      message.warning('请至少填写一项内容再保存')
      return
    }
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
    <Drawer
      title={`新增记录：${detail.entity.name}`}
      width={440}
      open={open}
      onClose={onClose}
      extra={
        <Button type="primary" loading={saving} onClick={() => void doCreate()}>
          保存
        </Button>
      }
      destroyOnHidden
    >
      <Form form={form} layout="vertical">
        {showTitleInput && (
          <Form.Item name="title" label="标题">
            <Input placeholder="记录标题，留空则取首个非空字段内容" />
          </Form.Item>
        )}
        {fields.map((f) => (
          <DrawerFieldItem key={f.id} field={f} options={lookupOptions[f.id]} />
        ))}
      </Form>
    </Drawer>
  )
}

// 抽屉内字段表单项：required 规则消息与后端口径一致（「{label} 必填」），
// switch 经 valuePropName 接入 Form，由桥接组件转回 FieldInput 的 value 契约。
function DrawerFieldItem({
  field,
  options,
}: {
  field: EntityFieldDTO
  options?: Array<{ label: string; value: string }>
}) {
  const required = !!field.validate_json?.required
  return (
    <Form.Item
      name={field.field}
      label={`${field.label}（${field.field}）`}
      required={required}
      rules={required ? [{ required: true, message: `${field.label} 必填` }] : []}
      valuePropName={field.type === 'switch' ? 'checked' : undefined}
    >
      <FieldInputBridge field={field} options={options} />
    </Form.Item>
  )
}

function FieldInputBridge({
  field,
  value,
  checked,
  onChange,
  options,
}: {
  field: EntityFieldDTO
  value?: unknown
  checked?: boolean
  onChange?: (v: unknown) => void
  options?: Array<{ label: string; value: string }>
}) {
  return (
    <FieldInput
      field={field}
      value={field.type === 'switch' ? checked : value}
      onChange={(v) => onChange?.(v)}
      options={options}
    />
  )
}

// 布局配置：v3 三栏设计器（组件面板 + 画布 + 属性面板），一期为可视化演示，无后端持久化。
interface CanvasBlock {
  id: string
  label: string
  kind: 'skeleton' | 'detail'
}

const CANVAS_BLOCKS: CanvasBlock[] = [
  { id: 'stage', label: '阶段推进组件', kind: 'skeleton' },
  { id: 'approval', label: '审批流组件', kind: 'skeleton' },
  { id: 'bizflow', label: '业务流程组件', kind: 'skeleton' },
  { id: 'detail', label: '详细信息', kind: 'detail' },
]

const PALETTE_GROUPS: Array<{ key: string; label: string; tabs?: string[]; items: string[] }> = [
  {
    key: 'common',
    label: '通用组件',
    items: [
      '标题和按钮', '摘要信息', '相关团队', '动态', '详细信息', '修改记录', '业务流程', '审批流程',
      '嵌入页面', '图表', '电子签', '通用关联组件', '表格组件', '文本框', '关键信息', '驾驶舱',
      '业务流程组件', '阶段推进器组件', '审批流组件', '轮廓图', '富文本',
    ],
  },
  { key: 'ai', label: 'AI 组件', items: ['AI Chat', 'AI洞察', 'AI产物'] },
  { key: 'container', label: '容器', items: ['页签容器', '栅格容器'] },
  {
    key: 'field',
    label: '字段信息',
    tabs: ['字段', '(0)隐藏的字段'],
    items: [
      '单行文本', '多行文本', '长文本', '富文本', '协同富文本', '单选', '多选', '数字', '金额',
      '日期', '时间', '日期时间', '手机', '图片', '附件', '大附件', '邮箱', '布尔值', '百分数',
      '网址', '查找关联', '查找关联(多选)', '自增编号', '计算字段', '部门', '外部部门', '部门(多选)',
      '人员', '人员(多选)', '外部人员', '定位', '主从关系', '统计字段', '签名字段', '引用字段',
      '日期范围', '评星', '视频', '预约时间段', '支付(收款)组件', '签到组件', '地区定位', '字段分组',
    ],
  },
]

function LayoutDesigner() {
  const { message } = App.useApp()
  const [query, setQuery] = useState('')
  const [paletteTab, setPaletteTab] = useState(0)
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({})
  const [selectedBlock, setSelectedBlock] = useState<string | null>('bizflow')
  const [propsTab, setPropsTab] = useState<'global' | 'attr'>('global')

  const groupOpen = (key: string) => openGroups[key] !== false

  const selectBlock = (id: string) => {
    setSelectedBlock(id)
    setPropsTab('attr')
  }

  const paletteHtml = (
    <aside className="palette">
      <div className="palette-head">
        <span>组件</span>
        <button type="button" className="icon-btn" aria-label="收起">
          <Icon name="close" size={15} />
        </button>
      </div>
      <div className="palette-search">
        <Icon name="search" size={13} />
        <input placeholder="搜索组件" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <div className="palette-groups">
        {PALETTE_GROUPS.map((group) => {
          const matched =
            !query ||
            group.label.includes(query) ||
            group.items.some((item) => item.includes(query))
          if (!matched) return null
          const open = groupOpen(group.key)
          const items = group.items.filter((item) => !query || item.includes(query))
          return (
            <div key={group.key} className="pg-group">
              <button
                type="button"
                className="pg-head"
                onClick={() => setOpenGroups((prev) => ({ ...prev, [group.key]: !groupOpen(group.key) }))}
              >
                <Icon name={open ? 'arrow_drop_down' : 'chevron_right'} size={14} />
                <span>{group.label}</span>
              </button>
              {group.tabs && open && (
                <div className="pg-subtabs">
                  {group.tabs.map((t, index) => (
                    <button
                      key={t}
                      type="button"
                      className={`pg-subtab${paletteTab === index ? ' is-active' : ''}`}
                      onClick={() => setPaletteTab(index)}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              )}
              {open && (
                <div className="pg-grid">
                  {items.map((item) => (
                    <button
                      key={item}
                      type="button"
                      className="pg-btn"
                      onClick={() => message.info(`已添加组件「${item}」（演示）`)}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </aside>
  )

  const selected = CANVAS_BLOCKS.find((b) => b.id === selectedBlock) || null

  const propsBody =
    propsTab === 'global' ? (
      <>
        <label className="v-meta" style={{ display: 'block', marginBottom: 4 }}>
          <span style={{ color: 'var(--c-primary)' }}>*</span> 布局名称
        </label>
        <Input defaultValue="默认布局" />
        <label className="v-meta" style={{ display: 'block', margin: '10px 0 4px' }}>
          <span style={{ color: 'var(--c-primary)' }}>*</span> API Name
        </label>
        <Input defaultValue="default_layout" />
        <label className="v-meta" style={{ display: 'block', margin: '10px 0 4px' }}>
          布局描述
        </label>
        <Input.TextArea rows={2} defaultValue="详情页默认布局" />
        <label className="v-meta" style={{ display: 'block', margin: '10px 0 4px' }}>
          布局
        </label>
        <div className="layout-pick">
          <span className="lp-thumb">
            <i />
            <i />
            <i />
          </span>
          <span>上左右右布局</span>
          <Button type="primary" size="small">
            更改
          </Button>
        </div>
        <label className="v-meta" style={{ display: 'block', margin: '10px 0 4px' }}>
          PC端详情页PWC插件
        </label>
        <Select options={[{ value: 'off', label: '不启用' }, { value: 'on', label: '启用' }]} defaultValue="off" style={{ width: '100%' }} />
        <label className="v-meta" style={{ display: 'block', margin: '10px 0 4px' }}>
          移动端详情页布局
        </label>
        <Select
          options={[{ value: 'follow', label: '跟随PC端' }, { value: 'custom', label: '独立配置' }]}
          defaultValue="follow"
          style={{ width: '100%' }}
        />
        <div className="f-switch-line">
          <span>字段布局</span>
          <Switch defaultChecked size="small" />
        </div>
      </>
    ) : selected ? (
      <>
        <div className="attr-block-name">{selected.label}</div>
        <div className="f-switch-line" style={{ paddingTop: 0 }}>
          <span>显示标题</span>
          <Switch defaultChecked size="small" />
        </div>
        <label className="v-meta" style={{ display: 'block', margin: '10px 0 4px' }}>
          宽度
        </label>
        <Select
          options={[
            { value: 'full', label: '整行' },
            { value: 'half', label: '1/2' },
            { value: 'third', label: '1/3' },
          ]}
          defaultValue="full"
          style={{ width: '100%' }}
        />
        <Button
          danger
          size="small"
          icon={<Icon name="delete" size={13} />}
          style={{ marginTop: 12, alignSelf: 'flex-start' }}
          onClick={() => message.warning('已移除组件（演示）')}
        >
          移除组件
        </Button>
      </>
    ) : (
      <p className="v-meta">请选择画布中的组件</p>
    )

  return (
    <div className="designer-body">
      {paletteHtml}
      <div className="canvas">
        {CANVAS_BLOCKS.map((block) => {
          const isSelected = block.id === selectedBlock
          let inner: ReactNode
          if (block.kind === 'detail') {
            inner = (
              <>
                <div className="cv-detail-tabs">
                  <span className="is-active">详细信息</span>
                  <span>业务流程</span>
                  <span>审批流程</span>
                </div>
                <div className="cv-sec">基本信息</div>
                <div className="cv-fields">
                  <div className="cv-field">
                    <label>名称</label>
                    <input value="自定义对象(示例)" readOnly />
                  </div>
                  <div className="cv-field">
                    <label>项目代号</label>
                    <input value="N4-009249" readOnly />
                  </div>
                  <div className="cv-field">
                    <label>负责人</label>
                    <input value="张伟" readOnly />
                  </div>
                  <div className="cv-field">
                    <label>所属部门</label>
                    <input value="模式生物中心" readOnly />
                  </div>
                </div>
                <div className="cv-sec">系统信息</div>
                <div className="cv-fields">
                  <div className="cv-field">
                    <label>创建人</label>
                    <input value="张伟" readOnly />
                  </div>
                  <div className="cv-field">
                    <label>创建时间</label>
                    <input value="2026-12-05 14:32" readOnly />
                  </div>
                </div>
              </>
            )
          } else {
            inner = (
              <div className="cv-skel">
                <i style={{ width: '42%' }} />
                <i style={{ width: '78%' }} />
                <i style={{ width: '64%' }} />
              </div>
            )
          }
          return (
            <div
              key={block.id}
              className={`cv-block${isSelected ? ' is-selected' : ''}`}
              onClick={() => selectBlock(block.id)}
            >
              {isSelected && <em className="cv-tag">{block.label}</em>}
              <div className="cv-block-head">
                <Icon name="drag_indicator" size={13} />
                <span>{block.label}</span>
              </div>
              {inner}
            </div>
          )
        })}
      </div>
      <aside className="props">
        <div className="props-tabs">
          <button
            type="button"
            className={`props-tab${propsTab === 'global' ? ' is-active' : ''}`}
            onClick={() => setPropsTab('global')}
          >
            全局
          </button>
          <button
            type="button"
            className={`props-tab${propsTab === 'attr' ? ' is-active' : ''}`}
            onClick={() => setPropsTab('attr')}
          >
            属性
          </button>
        </div>
        <div className="props-body">{propsBody}</div>
      </aside>
    </div>
  )
}
