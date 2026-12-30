import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Alert,
  App,
  Button,
  Card,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
} from 'antd'
import {
  checkUniqueRule,
  deleteUniqueRule,
  fetchUniqueRules,
  saveUniqueRule,
  type EntityFieldDTO,
  type UniqueCheckResultDTO,
  type UniqueRuleDTO,
  type UniqueRuleInputDTO,
} from '../../api/entity'

export interface EntityUniqueRulePanelProps {
  entityId: number
  fields: EntityFieldDTO[]
}

interface RuleFormValues {
  name: string
  rule_key: string
  fields: string[]
  ignore_empty: boolean
  ignore_case: boolean
  include_deleted: boolean
  enabled: boolean
}

const SUPPORTED_TYPES = [
  'input', 'textarea', 'richtext', 'number', 'date', 'datetime', 'time',
  'select', 'radio', 'switch', 'serial', 'dataSource', 'region',
  'lookup', 'member', 'department',
]

export default function EntityUniqueRulePanel({
  entityId,
  fields,
}: EntityUniqueRulePanelProps) {
  const { message } = App.useApp()
  const [form] = Form.useForm<RuleFormValues>()
  const [rules, setRules] = useState<UniqueRuleDTO[]>([])
  const [loading, setLoading] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<UniqueRuleDTO | null>(null)
  const [checking, setChecking] = useState(false)
  const [checkResult, setCheckResult] = useState<UniqueCheckResultDTO | null>(null)
  const [checkedSignature, setCheckedSignature] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setRules(await fetchUniqueRules(entityId))
    } catch (error) {
      message.error(error instanceof Error ? error.message : '加载唯一规则失败')
    } finally {
      setLoading(false)
    }
  }, [entityId, message])

  useEffect(() => {
    void load()
  }, [load])

  const fieldOptions = useMemo(
    () => fields
      .filter((field) =>
        field.status === 1 &&
        SUPPORTED_TYPES.includes(field.type) &&
        !field.props_json?.multiple,
      )
      .map((field) => ({
        value: field.field,
        label: `${field.label}（${field.field}）`,
      })),
    [fields],
  )

  const formSignature = (values: RuleFormValues) => JSON.stringify({
    fields: values.fields,
    ignore_empty: values.ignore_empty,
    ignore_case: values.ignore_case,
    include_deleted: values.include_deleted,
  })

  const openCreate = () => {
    setEditing(null)
    setCheckResult(null)
    setCheckedSignature('')
    form.resetFields()
    form.setFieldsValue({
      name: '',
      rule_key: '',
      fields: [],
      ignore_empty: true,
      ignore_case: false,
      include_deleted: false,
      enabled: false,
    })
    setModalOpen(true)
  }

  const openEdit = (rule: UniqueRuleDTO) => {
    setEditing(rule)
    setCheckResult(null)
    setCheckedSignature('')
    form.resetFields()
    form.setFieldsValue({
      name: rule.name,
      rule_key: rule.rule_key,
      fields: rule.fields_json || [],
      ignore_empty: rule.ignore_empty,
      ignore_case: rule.ignore_case,
      include_deleted: rule.include_deleted,
      enabled: rule.enabled,
    })
    setModalOpen(true)
  }

  const valuesToInput = (values: RuleFormValues): UniqueRuleInputDTO => ({
    id: editing?.id,
    rule_key: values.rule_key.trim(),
    name: values.name.trim(),
    fields: values.fields || [],
    ignore_empty: Boolean(values.ignore_empty),
    ignore_case: Boolean(values.ignore_case),
    include_deleted: Boolean(values.include_deleted),
    enabled: Boolean(values.enabled),
  })

  const runCheck = async () => {
    let values: RuleFormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }
    setChecking(true)
    try {
      const result = await checkUniqueRule(entityId, { ...valuesToInput(values), sample_limit: 5 })
      if (formSignature(form.getFieldsValue()) !== formSignature(values)) return
      setCheckResult(result)
      setCheckedSignature(formSignature(values))
    } catch (error) {
      message.error(error instanceof Error ? error.message : '存量冲突检查失败')
    } finally {
      setChecking(false)
    }
  }

  const submit = async () => {
    let values: RuleFormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }
    if (values.enabled) {
      if (checkedSignature !== formSignature(values) || !checkResult) {
        message.warning('启用前请先执行一次存量冲突检查')
        return
      }
      if (checkResult.conflict_count > 0) {
        message.error('存量数据仍有冲突，请先修正后再启用')
        return
      }
    }
    setSaving(true)
    try {
      await saveUniqueRule(entityId, valuesToInput(values))
      message.success(values.enabled ? '唯一规则已启用并建立数据库唯一索引' : '唯一规则已保存')
      setModalOpen(false)
      await load()
    } catch (error) {
      message.error(error instanceof Error ? error.message : '保存唯一规则失败')
    } finally {
      setSaving(false)
    }
  }

  const toggleEnabled = async (rule: UniqueRuleDTO, enabled: boolean) => {
    try {
      if (enabled) {
        const check = await checkUniqueRule(entityId, {
          id: rule.id,
          rule_key: rule.rule_key,
          name: rule.name,
          fields: rule.fields_json,
          ignore_empty: rule.ignore_empty,
          ignore_case: rule.ignore_case,
          include_deleted: rule.include_deleted,
          enabled: true,
          sample_limit: 5,
        })
        if (check.conflict_count > 0) {
          setEditing(rule)
          setCheckResult(check)
          setCheckedSignature(formSignature({
            name: rule.name,
            rule_key: rule.rule_key,
            fields: rule.fields_json,
            ignore_empty: rule.ignore_empty,
            ignore_case: rule.ignore_case,
            include_deleted: rule.include_deleted,
            enabled: true,
          }))
          form.setFieldsValue({
            name: rule.name,
            rule_key: rule.rule_key,
            fields: rule.fields_json,
            ignore_empty: rule.ignore_empty,
            ignore_case: rule.ignore_case,
            include_deleted: rule.include_deleted,
            enabled: true,
          })
          setModalOpen(true)
          message.error(`存在 ${check.conflict_count} 组冲突，不能直接启用`)
          return
        }
      }
      await saveUniqueRule(entityId, {
        id: rule.id,
        rule_key: rule.rule_key,
        name: rule.name,
        fields: rule.fields_json,
        ignore_empty: rule.ignore_empty,
        ignore_case: rule.ignore_case,
        include_deleted: rule.include_deleted,
        enabled,
      })
      message.success(enabled ? '唯一规则已启用' : '唯一规则已停用并移除索引')
      await load()
    } catch (error) {
      message.error(error instanceof Error ? error.message : '切换唯一规则失败')
    }
  }

  const remove = async (rule: UniqueRuleDTO) => {
    try {
      await deleteUniqueRule(entityId, rule.id)
      message.success('唯一规则已删除')
      await load()
    } catch (error) {
      message.error(error instanceof Error ? error.message : '删除唯一规则失败')
    }
  }

  return (
    <Space direction="vertical" size={12} style={{ width: '100%' }}>
      <Alert
        type="info"
        showIcon
        message="唯一性由数据库唯一索引保障并发"
        description="启用前会先只读检查存量冲突并再次核验；启用后并发新增或恢复软删除记录都会触发数据库唯一约束，冲突会返回可定位的字段说明。"
      />
      <Card
        size="small"
        title="唯一规则"
        extra={<Button type="primary" onClick={openCreate}>新建唯一规则</Button>}
      >
        <Table<UniqueRuleDTO>
          rowKey="id"
          size="small"
          loading={loading}
          dataSource={rules}
          pagination={false}
          locale={{ emptyText: '还没有唯一规则' }}
          columns={[
            {
              title: '名称',
              dataIndex: 'name',
              render: (_, rule) => (
                <Space direction="vertical" size={0}>
                  <span>{rule.name}</span>
                  <Typography.Text type="secondary" code>{rule.rule_key}</Typography.Text>
                </Space>
              ),
            },
            {
              title: '字段',
              dataIndex: 'fields_json',
              render: (_, rule) => (
                <Space wrap size={4}>
                  {(rule.fields_json || []).map((field) => (
                    <Tag key={field}>{field}</Tag>
                  ))}
                </Space>
              ),
            },
            {
              title: '口径',
              render: (_, rule) => (
                <Space wrap size={4}>
                  <Tag color={rule.ignore_empty ? 'blue' : 'default'}>
                    {rule.ignore_empty ? '忽略空值' : '空值参与'}
                  </Tag>
                  <Tag color={rule.ignore_case ? 'blue' : 'default'}>
                    {rule.ignore_case ? '忽略大小写' : '区分大小写'}
                  </Tag>
                  <Tag color={rule.include_deleted ? 'orange' : 'default'}>
                    {rule.include_deleted ? '包含已删除' : '忽略已删除'}
                  </Tag>
                </Space>
              ),
            },
            {
              title: '状态',
              render: (_, rule) => (
                <Space direction="vertical" size={2}>
                  <Switch
                    size="small"
                    checked={rule.enabled}
                    checkedChildren="启用"
                    unCheckedChildren="停用"
                    onChange={(checked) => void toggleEnabled(rule, checked)}
                  />
                  {rule.enabled && rule.index_name && (
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {rule.index_name}
                    </Typography.Text>
                  )}
                </Space>
              ),
            },
            {
              title: '操作',
              render: (_, rule) => (
                <Space>
                  <Button size="small" onClick={() => openEdit(rule)}>编辑</Button>
                  <Popconfirm
                    title="删除唯一规则？"
                    description="启用中的规则会同时移除数据库唯一索引。"
                    onConfirm={() => void remove(rule)}
                  >
                    <Button size="small" danger>删除</Button>
                  </Popconfirm>
                </Space>
              ),
            },
          ]}
        />
      </Card>

      <Modal
        title={editing ? `编辑唯一规则 · ${editing.name}` : '新建唯一规则'}
        open={modalOpen}
        width={720}
        onCancel={() => setModalOpen(false)}
        onOk={() => void submit()}
        confirmLoading={saving}
        okText="保存"
      >
        <Form<RuleFormValues>
          form={form}
          layout="vertical"
          onValuesChange={(changed) => {
            if (Object.keys(changed).every(key => key === 'enabled')) return
            setCheckedSignature('')
            setCheckResult(null)
            if (changed.fields && !form.getFieldValue('rule_key')) {
              const generated = `uk_${(changed.fields as string[]).join('_')}`
                .toLowerCase()
                .replace(/[^a-z0-9_]/g, '_')
                .slice(0, 31)
              form.setFieldValue('rule_key', generated)
            }
          }}
        >
          <Form.Item name="name" label="规则名称" rules={[{ required: true, message: '请输入规则名称' }]}>
            <Input placeholder="例如：订单号唯一" maxLength={128} />
          </Form.Item>
          <Form.Item
            name="rule_key"
            label="规则标识"
            rules={[
              { required: true, message: '请输入规则标识' },
              { pattern: /^[a-z][a-z0-9_]{1,30}$/, message: '小写字母开头，仅含小写字母/数字/下划线，2-31 位' },
            ]}
          >
            <Input placeholder="例如：order_no" maxLength={31} />
          </Form.Item>
          <Form.Item
            name="fields"
            label="唯一键字段（单字段或组合）"
            rules={[{ required: true, message: '请至少选择一个字段' }]}
          >
            <Select mode="multiple" options={fieldOptions} placeholder="选择字段" optionFilterProp="label" />
          </Form.Item>
          <Space size={24} wrap>
            <Form.Item name="ignore_empty" label="忽略空值" valuePropName="checked">
              <Switch />
            </Form.Item>
            <Form.Item name="ignore_case" label="忽略大小写" valuePropName="checked">
              <Switch />
            </Form.Item>
            <Form.Item name="include_deleted" label="包含软删除记录" valuePropName="checked">
              <Switch />
            </Form.Item>
            <Form.Item name="enabled" label="保存后立即启用" valuePropName="checked">
              <Switch />
            </Form.Item>
          </Space>
          <Space style={{ marginBottom: 12 }}>
            <Button loading={checking} onClick={() => void runCheck()}>检查存量冲突</Button>
            {checkedSignature && checkResult && (
              <Typography.Text type={checkResult.conflict_count > 0 ? 'danger' : 'success'}>
                {checkResult.conflict_count > 0
                  ? `发现 ${checkResult.conflict_count} 组冲突（${checkResult.record_count} 条记录）`
                  : '检查通过，未发现存量冲突'}
              </Typography.Text>
            )}
          </Space>
          {checkResult && checkResult.conflict_count > 0 && (
            <Alert
              type="error"
              showIcon
              message="修正以下冲突后才能启用"
              description={(
                <Table
                  size="small"
                  pagination={false}
                  rowKey={(row) => String(row.id ?? JSON.stringify(row))}
                  dataSource={checkResult.samples}
                  columns={[
                    { title: '记录 ID', dataIndex: 'id' },
                    { title: '标题', dataIndex: 'title' },
                    ...checkResult.fields.map((field) => ({
                      title: field,
                      dataIndex: field,
                    })),
                  ]}
                />
              )}
            />
          )}
        </Form>
      </Modal>
    </Space>
  )
}
