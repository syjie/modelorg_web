import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  App,
  Button,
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

import type {
  EntityDetailDTO,
  EntityFieldDTO,
  EntityLayoutDTO,
  EntityLayoutType,
  EntityListItem,
  EntityRelationDTO,
  LayoutFieldDTO,
} from '../../api/entity'
import {
  addField,
  disableField,
  fetchAdminEntityDetail,
  fetchAdminEntityLayout,
  fetchEntities,
  offlineEntity,
  publishEntity,
  saveEntityLayout,
  updateEntity,
  updateField,
} from '../../api/entity'
import { TITLE_FIELD } from '../../components/entity/recordField'
import { FIELD_TYPES, FIELD_TYPE_LABEL } from '../../components/fields/types'
import Icon from '../../components/icons'
import {
  DEFAULT_SOURCE_OPTIONS,
  TEXT_FORMAT_OPTIONS,
  normalizeDefaultSource,
  normalizeTextFormat,
} from '../../utils/fieldConfig'

const DESIGNER_TABS: Array<{ key: string; label: string }> = [
  { key: 'base', label: '基础信息' },
  { key: 'field', label: '字段' },
  { key: 'layout', label: '布局配置' },
  { key: 'relation', label: '关联关系' },
  { key: 'acl', label: '权限' },
]

export default function EntityDesign() {
  const { id } = useParams()
  const entityId = Number(id)
  const navigate = useNavigate()
  const { message } = App.useApp()
  const [detail, setDetail] = useState<EntityDetailDTO | null>(null)
  const [loadError, setLoadError] = useState('')
  const [activeTab, setActiveTab] = useState('base')
  const [layoutType, setLayoutType] = useState<EntityLayoutType>('new')
  const [layout, setLayout] = useState<EntityLayoutDTO | null>(null)
  const [layoutName, setLayoutName] = useState('')
  const [layoutFields, setLayoutFields] = useState<LayoutFieldDTO[]>([])
  const [layoutLoading, setLayoutLoading] = useState(false)
  const [layoutSaving, setLayoutSaving] = useState(false)

  const load = useCallback(async () => {
    setLoadError('')
    try {
      setDetail(await fetchAdminEntityDetail(entityId))
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : '加载失败')
    }
  }, [entityId])

  useEffect(() => {
    void load()
  }, [load])

  const loadLayout = useCallback(
    async (type: EntityLayoutType) => {
      setLayoutLoading(true)
      try {
        const data = await fetchAdminEntityLayout(entityId, type)
        setLayout(data)
        setLayoutName(data.name || '')
        setLayoutFields(data.schema_json?.fields || [])
      } catch {
        setLayout(null)
        setLayoutName('')
        setLayoutFields([])
      } finally {
        setLayoutLoading(false)
      }
    },
    [entityId],
  )

  useEffect(() => {
    if (activeTab === 'layout') {
      void loadLayout(layoutType)
    }
  }, [activeTab, layoutType, loadLayout])

  const onLayoutTypeChange = (type: EntityLayoutType) => {
    setLayoutType(type)
  }

  const onSaveLayout = async (): Promise<boolean> => {
    if (!detail) return false
    setLayoutSaving(true)
    try {
      const saved = await saveEntityLayout(entityId, layoutType, {
        name: layoutName.trim() || undefined,
        schema_json: { ...(layout?.schema_json || {}), fields: layoutFields },
      })
      setLayout(saved)
      setLayoutName(saved.name || '')
      setLayoutFields(saved.schema_json?.fields || layoutFields)
      message.success('布局已保存')
      return true
    } catch (e) {
      message.error(e instanceof Error ? e.message : '保存失败')
      return false
    } finally {
      setLayoutSaving(false)
    }
  }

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
        <Button type="text" icon={<Icon name="arrow_back" size={14} />} onClick={() => navigate('/admin/entities')}>
          返回
        </Button>
        <div className="state-demo is-error">
          <Icon name="error" size={36} />
          <p>{invalidId || notFound ? '实体不存在或已被删除' : '实体加载失败'}</p>
          <span className="v-meta">{invalidId ? '访问地址无效' : loadError}</span>
          <Space style={{ marginTop: 8 }}>
            <Button type="primary" onClick={() => navigate('/admin/entities')}>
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
        <Button type="text" icon={<Icon name="arrow_back" size={14} />} onClick={() => navigate('/admin/entities')}>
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
        return (
          <LayoutDesigner
            detail={detail}
            layoutType={layoutType}
            layoutName={layoutName}
            layoutFields={layoutFields}
            loading={layoutLoading}
            onLayoutTypeChange={onLayoutTypeChange}
            onLayoutNameChange={setLayoutName}
            onLayoutFieldsChange={setLayoutFields}
          />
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
              <Button type="primary" loading={layoutSaving} onClick={() => void onSaveLayout()}>
                保存
              </Button>
              <Button
                onClick={async () => {
                  if (await onSaveLayout()) navigate('/admin/entities')
                }}
              >
                保存并退出
              </Button>
              <Button onClick={() => navigate('/admin/entities')}>取消</Button>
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
  const defaultSource = normalizeDefaultSource(Form.useWatch('default_source', form))
  const relationTarget = Form.useWatch(['relation', 'target_entity_id'], form)

  useEffect(() => {
    fetchEntities({ page: 1, limit: 500 })
      .then((r) => setEntities(r.list.filter((x) => x.id !== detail.entity.id && x.status === 1)))
      .catch(() => setEntities([]))
  }, [detail.entity.id])

  useEffect(() => {
    if (editing) {
      const validateJSON: Record<string, unknown> = { ...(editing.validate_json || {}) }
      const textFormat = normalizeTextFormat(validateJSON.format)
      if (textFormat) {
        validateJSON.format = textFormat
      } else {
        delete validateJSON.format
      }
      const propsJSON: Record<string, unknown> = { ...(editing.props_json || {}) }
      if (propsJSON.default_value === undefined) {
        const legacyFixedValue = propsJSON.customDefaultValue ?? propsJSON.defaultValue
        if (legacyFixedValue !== undefined) {
          propsJSON.default_value = legacyFixedValue
        }
      }
      form.setFieldsValue({
        field: editing.field,
        type: editing.type,
        label: editing.label,
        validate_json: validateJSON,
        options_json: editing.options_json || [],
        props_json: propsJSON,
        default_source: normalizeDefaultSource(editing.default_source) || undefined,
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
    const validateJSON: Record<string, unknown> = { ...(values.validate_json || {}) }
    const textFormat = normalizeTextFormat(validateJSON.format)
    if (textFormat) {
      validateJSON.format = textFormat
    } else {
      delete validateJSON.format
    }
    const propsJSON: Record<string, unknown> = { ...(values.props_json || {}) }
    const defaultSourceCode = normalizeDefaultSource(values.default_source)
    if (defaultSourceCode === 'fixed' && propsJSON.default_value === undefined) {
      const legacyFixedValue = propsJSON.customDefaultValue ?? propsJSON.defaultValue
      if (legacyFixedValue !== undefined) {
        propsJSON.default_value = legacyFixedValue
      }
    }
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
      validate_json: validateJSON,
      options_json: values.options_json || [],
      props_json: propsJSON,
      default_source: defaultSourceCode,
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
              aria-label="默认值来源"
              placeholder="无"
              options={[...DEFAULT_SOURCE_OPTIONS]}
            />
          </Form.Item>
          {defaultSource === 'fixed' && (
            <Form.Item name={['props_json', 'default_value']} label="固定值" style={{ width: 200 }}>
              <Input aria-label="固定默认值" />
            </Form.Item>
          )}
          <Form.Item name="sort" label="排序" style={{ width: 160 }}>
            <InputNumber style={{ width: '100%' }} />
          </Form.Item>
        </Space>

        <Space style={{ display: 'flex' }} align="start" wrap>
          <Form.Item name={['validate_json', 'required']} label="必填" valuePropName="checked">
            <Switch />
          </Form.Item>
          {(type === 'input' || type === 'textarea' || type === 'richtext') && (
            <>
              <Form.Item
                name={['validate_json', 'format']}
                label="文本格式"
                style={{ width: 140 }}
                getValueProps={(value) => ({
                  value: normalizeTextFormat(value) || 'plain',
                })}
                normalize={(value) => (value === 'plain' ? undefined : value)}
              >
                <Select
                  aria-label="文本格式"
                  options={TEXT_FORMAT_OPTIONS.map((item) => ({ ...item }))}
                />
              </Form.Item>
              <Form.Item name={['validate_json', 'min_length']} label="最小长度">
                <InputNumber min={0} style={{ width: 120 }} placeholder="不限" />
              </Form.Item>
              <Form.Item name={['validate_json', 'max_length']} label="最大长度">
                <InputNumber min={0} style={{ width: 120 }} placeholder="不限" />
              </Form.Item>
              <Form.Item name={['validate_json', 'pattern']} label="格式正则">
                <Input style={{ width: 180 }} placeholder="如：^[A-Z]{2}\\d+$" />
              </Form.Item>
            </>
          )}
          {type === 'number' && (
            <>
              <Form.Item name={['validate_json', 'min_value']} label="最小值">
                <InputNumber style={{ width: 120 }} placeholder="不限" />
              </Form.Item>
              <Form.Item name={['validate_json', 'max_value']} label="最大值">
                <InputNumber style={{ width: 120 }} placeholder="不限" />
              </Form.Item>
            </>
          )}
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
                <InputNumber min={1} max={14} style={{ width: 100 }} placeholder="4" />
              </Form.Item>
              <Form.Item
                name={['props_json', 'autoFillDigits']}
                label="自动补零"
                getValueProps={(value) => ({ checked: value !== false })}
              >
                <Switch />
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

// 布局配置：v3 三栏设计器（字段面板 + 画布 + 属性面板），读写管理端实体布局接口。
interface LayoutDesignerProps {
  detail: EntityDetailDTO
  layoutType: EntityLayoutType
  layoutName: string
  layoutFields: LayoutFieldDTO[]
  loading: boolean
  onLayoutTypeChange: (type: EntityLayoutType) => void
  onLayoutNameChange: (name: string) => void
  onLayoutFieldsChange: (fields: LayoutFieldDTO[]) => void
}

const LAYOUT_TYPE_OPTIONS: Array<{ value: EntityLayoutType; label: string }> = [
  { value: 'new', label: '新建布局' },
  { value: 'detail', label: '详情布局' },
  { value: 'list', label: '列表布局' },
  { value: 'mobile', label: '移动布局' },
]

const LAYOUT_WIDTH_OPTIONS: Array<{ value: LayoutFieldDTO['width']; label: string }> = [
  { value: 'full', label: '整行' },
  { value: 'half', label: '1/2' },
  { value: 'third', label: '1/3' },
]

function LayoutDesigner({
  detail,
  layoutType,
  layoutName,
  layoutFields,
  loading,
  onLayoutTypeChange,
  onLayoutNameChange,
  onLayoutFieldsChange,
}: LayoutDesignerProps) {
  const [query, setQuery] = useState('')
  const [selectedField, setSelectedField] = useState<string | null>(null)
  const [propsTab, setPropsTab] = useState<'global' | 'attr'>('global')
  const initializedFor = useRef<string | null>(null)

  const allFields = useMemo<EntityFieldDTO[]>(
    () => [TITLE_FIELD, ...detail.fields.filter((f) => f.status === 1).sort((a, b) => a.sort - b.sort)],
    [detail.fields],
  )
  const fieldMap = useMemo(() => new Map(allFields.map((f) => [f.field, f])), [allFields])
  const inLayout = useMemo(() => new Set(layoutFields.map((f) => f.field)), [layoutFields])

  useEffect(() => {
    setSelectedField(null)
    setPropsTab('global')
  }, [layoutType])

  // 空布局（如首次进入移动布局）默认铺满全部启用字段。
  useEffect(() => {
    if (
      !loading &&
      layoutFields.length === 0 &&
      allFields.length > 0 &&
      initializedFor.current !== layoutType
    ) {
      initializedFor.current = layoutType
      onLayoutFieldsChange(allFields.map((f) => ({ field: f.field, visible: true, width: 'full' })))
    }
  }, [loading, layoutFields.length, allFields, layoutType, onLayoutFieldsChange])

  const addField = (field: string) => {
    if (inLayout.has(field)) return
    onLayoutFieldsChange([...layoutFields, { field, visible: true, width: 'full' }])
    setSelectedField(field)
    setPropsTab('attr')
  }

  const updateField = (field: string, patch: Partial<LayoutFieldDTO>) => {
    onLayoutFieldsChange(layoutFields.map((f) => (f.field === field ? { ...f, ...patch } : f)))
  }

  const moveField = (field: string, delta: number) => {
    const index = layoutFields.findIndex((f) => f.field === field)
    const target = index + delta
    if (index < 0 || target < 0 || target >= layoutFields.length) return
    const next = [...layoutFields]
    ;[next[index], next[target]] = [next[target], next[index]]
    onLayoutFieldsChange(next)
  }

  const removeField = (field: string) => {
    onLayoutFieldsChange(layoutFields.filter((f) => f.field !== field))
    if (selectedField === field) setSelectedField(null)
  }

  const resetLayout = () => {
    onLayoutFieldsChange(allFields.map((f) => ({ field: f.field, visible: true, width: 'full' })))
  }

  const selected = layoutFields.find((f) => f.field === selectedField) || null
  const selectedMeta = selected ? fieldMap.get(selected.field) : null
  const paletteFields = allFields.filter(
    (f) => !query || f.label.includes(query) || f.field.includes(query),
  )

  const propsBody =
    propsTab === 'global' ? (
      <>
        <label className="v-meta" style={{ display: 'block', marginBottom: 4 }}>
          布局名称
        </label>
        <Input
          value={layoutName}
          placeholder="留空使用默认名称"
          onChange={(e) => onLayoutNameChange(e.target.value)}
        />
        <label className="v-meta" style={{ display: 'block', margin: '10px 0 4px' }}>
          布局类型
        </label>
        <Select
          value={layoutType}
          options={LAYOUT_TYPE_OPTIONS}
          style={{ width: '100%' }}
          onChange={(value) => onLayoutTypeChange(value)}
        />
        <div className="f-switch-line" style={{ marginTop: 10 }}>
          <span>已放入字段</span>
          <span className="v-meta">{layoutFields.length} / {allFields.length}</span>
        </div>
        <Button size="small" style={{ marginTop: 8 }} onClick={resetLayout}>
          重置为全部字段
        </Button>
      </>
    ) : selected && selectedMeta ? (
      <>
        <div className="attr-block-name">{selectedMeta.label}</div>
        <p className="v-meta" style={{ marginBottom: 8 }}>
          {selectedMeta.field} · {FIELD_TYPE_LABEL[selectedMeta.type] || selectedMeta.type}
        </p>
        <div className="f-switch-line" style={{ paddingTop: 0 }}>
          <span>显示该字段</span>
          <Switch
            checked={selected.visible}
            size="small"
            onChange={(checked) => updateField(selected.field, { visible: checked })}
          />
        </div>
        <label className="v-meta" style={{ display: 'block', margin: '10px 0 4px' }}>
          宽度
        </label>
        <Select
          value={selected.width}
          options={LAYOUT_WIDTH_OPTIONS}
          style={{ width: '100%' }}
          onChange={(value) => updateField(selected.field, { width: value })}
        />
        <Space style={{ marginTop: 12 }}>
          <Button size="small" onClick={() => moveField(selected.field, -1)}>
            上移
          </Button>
          <Button size="small" onClick={() => moveField(selected.field, 1)}>
            下移
          </Button>
          <Button
            danger
            size="small"
            icon={<Icon name="delete" size={13} />}
            onClick={() => removeField(selected.field)}
          >
            移除
          </Button>
        </Space>
      </>
    ) : (
      <p className="v-meta">请选择画布中的字段</p>
    )

  return (
    <div className="designer-body">
      <aside className="palette">
        <div className="palette-head">
          <span>可用字段</span>
        </div>
        <div className="palette-search">
          <Icon name="search" size={13} />
          <input placeholder="搜索字段" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="palette-groups">
          <div className="pg-group">
            <div className="pg-grid">
              {paletteFields.map((f) => (
                <button
                  key={f.field}
                  type="button"
                  className="pg-btn"
                  disabled={inLayout.has(f.field)}
                  onClick={() => addField(f.field)}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </aside>
      <div className="canvas">
        {loading ? (
          <div className="state-demo">
            <Icon name="progress_activity" size={22} />
            <p>正在加载布局…</p>
          </div>
        ) : layoutFields.length === 0 ? (
          <div className="state-demo">
            <Icon name="inbox" size={32} />
            <p>当前布局还没有字段</p>
            <span className="v-meta">从左侧字段面板点击添加。</span>
          </div>
        ) : (
          <div className="cv-block">
            <div className="cv-block-head">
              <Icon name="drag_indicator" size={13} />
              <span>
                {LAYOUT_TYPE_OPTIONS.find((t) => t.value === layoutType)?.label || layoutType}
                {' · '}
                {layoutName || '未命名布局'}
              </span>
            </div>
            <div className="cv-fields">
              {layoutFields.map((item, index) => {
                const meta = fieldMap.get(item.field)
                const isSelected = item.field === selectedField
                return (
                  <div
                    key={item.field}
                    className={`cv-block${isSelected ? ' is-selected' : ''}`}
                    style={{ opacity: item.visible ? 1 : 0.45, marginBottom: 8 }}
                    onClick={() => {
                      setSelectedField(item.field)
                      setPropsTab('attr')
                    }}
                  >
                    {isSelected && <em className="cv-tag">{meta?.label || item.field}</em>}
                    <div className="cv-block-head">
                      <Icon name="drag_indicator" size={13} />
                      <span>{meta?.label || item.field}</span>
                      <span className="v-meta" style={{ marginLeft: 'auto' }}>
                        {item.width === 'full' ? '整行' : item.width === 'half' ? '1/2' : '1/3'}
                      </span>
                    </div>
                    <div className="cv-field">
                      <label>{meta?.label || item.field}</label>
                      <input
                        value={item.visible ? `[{${meta?.type || item.field}}]` : '已隐藏'}
                        readOnly
                      />
                    </div>
                    <div style={{ display: 'flex', gap: 4, marginTop: 6 }}>
                      <Button
                        size="small"
                        disabled={index === 0}
                        onClick={(e) => {
                          e.stopPropagation()
                          moveField(item.field, -1)
                        }}
                      >
                        上移
                      </Button>
                      <Button
                        size="small"
                        disabled={index === layoutFields.length - 1}
                        onClick={(e) => {
                          e.stopPropagation()
                          moveField(item.field, 1)
                        }}
                      >
                        下移
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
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
