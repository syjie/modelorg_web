import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  App,
  Button,
  Form,
  Input,
  Modal,
  Popconfirm,
  Radio,
  Select,
  Space,
  Switch,
  Table,
  Tag,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'

import type { EntityListItem } from '../../api/entity'
import { fetchEntities } from '../../api/entity'
import type {
  CreateFlowDefinitionPayload,
  FlowDefinitionListItem,
  FlowDefinitionStatus,
  FlowFormMode,
  FlowInitialFieldInput,
} from '../../api/workflow'
import {
  createFlowDefinition,
  fetchFlowDefinitions,
  offlineFlowDefinition,
  publishFlowDefinition,
} from '../../api/workflow'
import Icon from '../../components/icons'
import { errorMessage } from '../../utils/error'
import { FLOW_DEFINITION_STATUS_META } from '../../utils/flowStatus'
import { formatDateTime } from '../../utils/format'

const STATUS_TABS: Array<{ key: 'all' | FlowDefinitionStatus; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 0, label: '草稿' },
  { key: 1, label: '已发布' },
  { key: 2, label: '已下架' },
]

const FIELD_TYPE_OPTIONS = [
  { value: 'input', label: '单行文本' },
  { value: 'textarea', label: '多行文本' },
  { value: 'number', label: '数字' },
  { value: 'date', label: '日期' },
  { value: 'datetime', label: '日期时间' },
  { value: 'select', label: '下拉选择' },
  { value: 'switch', label: '开关' },
]

interface CreateFlowFormValues {
  name: string
  form_mode: FlowFormMode
  entity_id?: number
  icon?: string
  description?: string
  fields?: Array<{ label?: string; field?: string; type?: string; required?: boolean }>
}

export default function FlowList() {
  const navigate = useNavigate()
  const { message } = App.useApp()
  const [list, setList] = useState<FlowDefinitionListItem[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [keyword, setKeyword] = useState('')
  const [keywordInput, setKeywordInput] = useState('')
  const [status, setStatus] = useState<'all' | FlowDefinitionStatus>('all')
  const [loading, setLoading] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [publishingId, setPublishingId] = useState<number>()
  const [entities, setEntities] = useState<EntityListItem[]>([])
  const [form] = Form.useForm<CreateFlowFormValues>()
  const formMode = Form.useWatch('form_mode', form) as FlowFormMode | undefined

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await fetchFlowDefinitions({
        page,
        limit,
        keyword,
        status: status === 'all' ? undefined : status,
      })
      setList(result.list)
      setTotal(result.total)
    } catch (error) {
      message.error(errorMessage(error, '加载流程列表失败'))
    } finally {
      setLoading(false)
    }
  }, [page, limit, keyword, status, message])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!modalOpen) {
      return
    }
    form.resetFields()
    form.setFieldsValue({ form_mode: 'reference', icon: 'account_tree', fields: [] })
    fetchEntities({ page: 1, limit: 500, status: 1 })
      .then((result) => setEntities(Array.isArray(result.list) ? result.list : []))
      .catch(() => setEntities([]))
  }, [modalOpen, form])

  const onCreate = async () => {
    let values: CreateFlowFormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }

    const payload: CreateFlowDefinitionPayload = {
      name: values.name.trim(),
      form_mode: values.form_mode,
      icon: values.icon || 'account_tree',
      description: values.description || '',
    }
    if (values.form_mode === 'reference') {
      payload.entity_id = values.entity_id
    } else {
      payload.managed_design = true
      const fields: FlowInitialFieldInput[] = (values.fields || [])
        .filter((item) => item?.field && item?.label)
        .map((item, index) => ({
          field: item.field!.trim(),
          type: item.type || 'input',
          label: item.label!.trim(),
          sort: index,
          validate_json: item.required ? { required: true } : {},
        }))
      if (fields.length > 0) {
        payload.fields = fields
      }
    }

    setCreating(true)
    try {
      const created = await createFlowDefinition(payload)
      message.success(`流程「${created.definition.name}」已创建`)
      setModalOpen(false)
      void load()
    } catch (error) {
      message.error(errorMessage(error, '创建流程失败'))
    } finally {
      setCreating(false)
    }
  }

  const onPublish = async (row: FlowDefinitionListItem) => {
    setPublishingId(row.id)
    try {
      const result = await publishFlowDefinition(row.id)
      message.success(`发布成功 v${result.version}`)
      void load()
    } catch (error) {
      message.error(errorMessage(error, '发布流程失败'))
    } finally {
      setPublishingId(undefined)
    }
  }

  const onOffline = async (row: FlowDefinitionListItem) => {
    try {
      await offlineFlowDefinition(row.id)
      message.success('流程已下架')
      void load()
    } catch (error) {
      message.error(errorMessage(error, '下架流程失败'))
    }
  }

  const columns: ColumnsType<FlowDefinitionListItem> = [
    {
      title: '流程名称',
      dataIndex: 'name',
      render: (value: string, row) => (
        <span className="v-link" onClick={() => navigate(`/admin/flows/${row.id}`)}>
          {value}
        </span>
      ),
    },
    {
      title: '表单来源',
      dataIndex: 'form_mode',
      width: 130,
      render: (value: FlowFormMode, row) =>
        value === 'self' ? (
          <Tag className="v-tag v-tag-blue">自建表单</Tag>
        ) : (
          <span>{row.entity_name || '引用实体'}</span>
        ),
    },
    { title: '节点数', dataIndex: 'node_count', width: 78, align: 'right' },
    {
      title: '状态',
      dataIndex: 'status',
      width: 90,
      render: (value: FlowDefinitionStatus) => {
        const meta = FLOW_DEFINITION_STATUS_META[value] || FLOW_DEFINITION_STATUS_META[0]
        return <Tag className={`v-tag ${meta.tagClass}`}>{meta.text}</Tag>
      },
    },
    { title: '版本', dataIndex: 'version', width: 72, align: 'right', render: (value: number) => `v${value}` },
    {
      title: '更新时间',
      dataIndex: 'update_time',
      width: 150,
      render: (value: string) => formatDateTime(value),
    },
    {
      title: '操作',
      width: 210,
      align: 'right',
      render: (_, row) => (
        <span style={{ whiteSpace: 'nowrap' }}>
          <Button size="small" type="link" onClick={() => navigate(`/admin/flows/${row.id}`)}>
            设计
          </Button>
          {row.status === 0 && (
            <Button
              size="small"
              type="link"
              loading={publishingId === row.id}
              onClick={() => void onPublish(row)}
            >
              发布
            </Button>
          )}
          {row.status === 1 && (
            <Popconfirm title="确定下架该流程？" onConfirm={() => void onOffline(row)}>
              <Button size="small" type="link" danger>
                下架
              </Button>
            </Popconfirm>
          )}
        </span>
      ),
    },
  ]

  return (
    <>
      <div className="list-head">
        <h2 className="page-title">流程</h2>
        <span className="head-sep" />
        <div className="tabs-line">
          {STATUS_TABS.map((tab) => (
            <button
              key={String(tab.key)}
              type="button"
              className={`v-tabbtn${status === tab.key ? ' is-active' : ''}`}
              onClick={() => {
                setStatus(tab.key)
                setPage(1)
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="list-head-btns">
          <Button type="primary" icon={<Icon name="add" size={14} />} onClick={() => setModalOpen(true)}>
            新建流程
          </Button>
        </div>
      </div>
      <div className="toolbar">
        <span className="tb-search-inline">
          <Icon name="search" size={13} />
          <input
            placeholder="搜索流程名称"
            value={keywordInput}
            onChange={(event) => setKeywordInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                setKeyword(keywordInput.trim())
                setPage(1)
              }
            }}
          />
        </span>
        <button type="button" className="icon-btn" title="刷新" onClick={() => void load()}>
          <Icon name="refresh" size={15} />
        </button>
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
      <div className="table-foot">
        <span>共 {total} 条流程</span>
      </div>

      <Modal
        title="新建流程"
        open={modalOpen}
        width={760}
        onOk={() => void onCreate()}
        confirmLoading={creating}
        onCancel={() => setModalOpen(false)}
        destroyOnHidden
      >
        <Form
          form={form}
          layout="vertical"
          initialValues={{ form_mode: 'reference', icon: 'account_tree', fields: [] }}
        >
          <Form.Item
            name="name"
            label="流程名称"
            rules={[
              { required: true, message: '流程名称不能为空' },
              { max: 64, message: '流程名称不能超过 64 个字符' },
            ]}
          >
            <Input placeholder="如：费用报销审批" />
          </Form.Item>

          <Form.Item name="form_mode" label="表单来源" rules={[{ required: true }]}>
            <Radio.Group
              options={[
                { value: 'reference', label: '引用已有已发布实体' },
                { value: 'self', label: '自建表单（生成流程私有实体）' },
              ]}
            />
          </Form.Item>

          {formMode === 'reference' && (
            <Form.Item
              name="entity_id"
              label="引用实体"
              rules={[{ required: true, message: '请选择已发布实体' }]}
            >
              <Select
                showSearch
                optionFilterProp="label"
                placeholder="选择已发布实体"
                options={entities.map((item) => ({
                  value: item.id,
                  label: `${item.name}（${item.api_name}）`,
                }))}
              />
            </Form.Item>
          )}

          {formMode === 'self' && (
            <Form.List name="fields">
              {(fields, { add, remove }) => (
                <div className="flow-initial-fields">
                  <div className="flow-initial-fields-head">
                    <span className="v-meta">初始字段（可选，也可创建后在流程设计器中继续设计表单）</span>
                    <Button
                      size="small"
                      icon={<Icon name="add" size={13} />}
                      onClick={() => add({ type: 'input', required: false })}
                    >
                      添加字段
                    </Button>
                  </div>
                  {fields.length === 0 && <div className="v-meta">暂未添加初始字段。</div>}
                  {fields.map((field) => (
                    <Space key={field.key} align="baseline" className="flow-initial-field-row">
                      <Form.Item
                        name={[field.name, 'label']}
                        rules={[{ required: true, message: '请填写字段中文名' }]}
                      >
                        <Input placeholder="中文名，如：报销金额" style={{ width: 180 }} />
                      </Form.Item>
                      <Form.Item
                        name={[field.name, 'field']}
                        rules={[
                          { required: true, message: '请填写字段名' },
                          {
                            pattern: /^[a-z][a-z0-9_]{1,63}$/,
                            message: '小写字母开头，仅允许小写字母/数字/下划线',
                          },
                        ]}
                      >
                        <Input placeholder="字段名，如：amount" style={{ width: 170 }} />
                      </Form.Item>
                      <Form.Item name={[field.name, 'type']}>
                        <Select options={FIELD_TYPE_OPTIONS} style={{ width: 130 }} />
                      </Form.Item>
                      <Form.Item name={[field.name, 'required']} valuePropName="checked">
                        <Switch checkedChildren="必填" unCheckedChildren="选填" />
                      </Form.Item>
                      <Button type="text" danger onClick={() => remove(field.name)}>
                        删除
                      </Button>
                    </Space>
                  ))}
                </div>
              )}
            </Form.List>
          )}

          <div className="form-grid">
            <Form.Item name="icon" label="图标">
              <Input placeholder="account_tree" />
            </Form.Item>
            <Form.Item name="description" label="流程说明">
              <Input placeholder="一句话描述流程用途" />
            </Form.Item>
          </div>
        </Form>
      </Modal>
    </>
  )
}
