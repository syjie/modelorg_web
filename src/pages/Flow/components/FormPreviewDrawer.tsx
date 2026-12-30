import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  Button,
  Drawer,
  Form,
  Input,
  Segmented,
  Select,
  Tag,
} from 'antd'

import type { EntityFieldDTO } from '../../../api/entity'
import DetailSampleEditor, { useDetailSamples } from './DetailSampleEditor'
import { runtimeFieldType } from '../../../components/fields/types'
import type { DesignIssue } from '../../../api/design'
import type { UserOption } from '../../../api/system'
import type {
  FlowDefinitionDetailDTO,
  FlowDesignPreview,
  SaveFlowDesignPayload,
} from '../../../api/workflow'
import {
  fetchFlowPreviewLookupCandidates,
  previewFlowDesign,
} from '../../../api/workflow'
import DesignIssuePanel from '../../../components/design/DesignIssuePanel'
import FieldFormItem from '../../../components/fields/FieldFormItem'
import { useLookupOptions } from '../../../components/fields/useLookupOptions'
import FormLayoutRenderer from '../../../components/forms/FormLayoutRenderer'
import Icon from '../../../components/icons'
import { errorMessage } from '../../../utils/error'
import {
  mergeFormRuntimeFields,
  resolveFormRuntimeLayout,
} from '../../../utils/process/formRuntime'

export interface FormPreviewDrawerProps {
  open: boolean
  onClose: () => void
  flowId: number
  detail: FlowDefinitionDetailDTO
  payload: SaveFlowDesignPayload
  clientRevision: number
  users: UserOption[]
  userLoadError?: string
  onRetryUsers?: () => void
  onLocate: (issue: DesignIssue) => void
}

interface PreviewNodeOption {
  value: string
  label: string
  type: number
}

/** 表单试填抽屉：复用运行时字段组件，只调用预览接口，不创建实例或业务记录。 */
export default function FormPreviewDrawer({
  open,
  onClose,
  flowId,
  detail,
  payload,
  clientRevision,
  users,
  userLoadError,
  onRetryUsers,
  onLocate,
}: FormPreviewDrawerProps) {
  const [form] = Form.useForm<Record<string, unknown>>()
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop')
  const [identityUID, setIdentityUID] = useState<number | undefined>(
    () => users[0]?.id,
  )
  const [nodeId, setNodeId] = useState('')
  const [testData, setTestData] = useState<Record<string, unknown>>({})
  const [preview, setPreview] = useState<FlowDesignPreview | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const requestSequence = useRef(0)
  const { samples, revision, reset: resetDetails, update } = useDetailSamples()
  const testDataRef = useRef(testData)
  const samplesRef = useRef(samples)
  testDataRef.current = testData
  samplesRef.current = samples

  const nodeOptions = useMemo<PreviewNodeOption[]>(() => {
    const rawNodes = payload.flow_json || detail.definition.flow_json || []
    return rawNodes.map((node, index) => ({
      value: String(node.nodeId || node.node_key || `node-${index + 1}`),
      label: String(node.nodeName || node.node_name || `节点 ${index + 1}`),
      type: Number(node.nodeType || node.type || 0),
    }))
  }, [detail.definition.flow_json, payload.flow_json])

  const previewFormJson = payload.form_json || detail.form_json || detail.definition.form_json
  const runtimeFields = useMemo(
    () => mergeFormRuntimeFields(detail.fields, previewFormJson),
    [detail.fields, previewFormJson],
  )
  const entityRelations = useMemo(
    () => detail.relations || [],
    [detail.relations],
  )
  const detailFields = runtimeFields.filter((field) => runtimeFieldType(field) === 'masterDetail').map((field) => field.field)
  const fieldMap = useMemo(
    () => new Map(runtimeFields.map((field) => [field.field, field])),
    [runtimeFields],
  )
  const formLayout = useMemo(
    () => resolveFormRuntimeLayout(previewFormJson),
    [previewFormJson],
  )
  const loadPreviewLookupCandidates = useCallback(
    (
      _field: EntityFieldDTO,
      relation: { id: number },
      params: {
        page: number
        limit: number
        keyword?: string
        identityUID?: number
        sourceFields?: string[]
      },
    ) =>
      fetchFlowPreviewLookupCandidates(flowId, {
        identity_uid: params.identityUID,
        source_fields: params.sourceFields,
        relation_id: relation.id,
        keyword: params.keyword,
        page: params.page,
        limit: params.limit,
      }),
    [flowId],
  )
  const lookupState = useLookupOptions(runtimeFields, entityRelations, {
    rules: previewFormJson?.designer?.rules,
    identityUID,
    scopeKey: `${flowId}:${identityUID ?? ''}`,
    loadCandidates: loadPreviewLookupCandidates,
  })
  const previewRenderFields = useMemo(() => {
    if (!preview) return []
    const states = new Map(preview.fields.map((field) => [field.field, field]))
    return runtimeFields.flatMap((field) => {
      if (runtimeFieldType(field) === 'masterDetail') return []
      const state = states.get(field.field)
      if (field.type === 'divider' || field.type === 'desc') {
        return state?.visible === false ? [] : [field.field]
      }
      return state?.visible ? [field.field] : []
    })
  }, [preview, runtimeFields])

  useEffect(() => {
    if (!open) return
    setIdentityUID((current) => {
      if (current && users.some((user) => user.id === current)) return current
      return users[0]?.id
    })
    setNodeId('')
    resetDetails()
    setTestData({})
    form.resetFields()
  }, [form, open, users])

  const loadPreview = useCallback(
    async (
      nextIdentity = identityUID,
      nextNode = nodeId,
      nextData?: Record<string, unknown>,
      nextDevice = device,
    ) => {
      const sequence = ++requestSequence.current
      setLoading(true)
      setLoadError('')
      try {
        const selectedNode = nodeOptions.find((item) => item.value === nextNode)
        const currentTestData = nextData ?? testDataRef.current
        const currentSamples = samplesRef.current
        const result = await previewFlowDesign(flowId, {
          ...payload,
          client_revision: clientRevision,
          identity_uid: nextIdentity,
          node_id: nextNode || undefined,
          operation: previewOperation(selectedNode?.type, nextNode),
          test_data: currentTestData,
          ...(Object.keys(currentSamples).length && (!nextNode || selectedNode?.type === 1)
            ? { details: Object.values(currentSamples) } : {}),
          device: nextDevice,
        })
        if (sequence !== requestSequence.current) return
        const nextValues: Record<string, unknown> = {}
        result.fields.forEach((field) => {
          if (!field.visible) {
            nextValues[field.field] = undefined
          } else if (
            Object.prototype.hasOwnProperty.call(field, 'value') &&
            field.value !== undefined
          ) {
            nextValues[field.field] = field.value
          }
        })
        if (Object.keys(nextValues).length > 0) {
          form.setFields(
            Object.entries(nextValues).map(([name, value]) => ({ name, value })),
          )
        }
        setPreview(result)
      } catch (error) {
        if (sequence !== requestSequence.current) return
        setPreview(null)
        setLoadError(errorMessage(error, '试填预览失败'))
      } finally {
        if (sequence === requestSequence.current) setLoading(false)
      }
    },
    [
      clientRevision,
      device,
      flowId,
      form,
      identityUID,
      nodeId,
      nodeOptions,
      payload,
    ],
  )

  useEffect(() => {
    if (!open) return
    void loadPreview()
  }, [clientRevision, device, identityUID, loadPreview, nodeId, open])

  const changeIdentity = (value: number) => {
    requestSequence.current += 1
    lookupState.reset()
    setPreview(null)
    setLoadError('')
    setLoading(false)
    resetDetails()
    setIdentityUID(value)
    setTestData({})
    form.resetFields()
  }

  const reset = () => {
    requestSequence.current += 1
    lookupState.reset()
    setPreview(null)
    setLoadError('')
    resetDetails()
    setTestData({})
    form.resetFields()
    void loadPreview(identityUID, nodeId, {}, device)
  }

  const lookupErrors = Object.values(lookupState.error)

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width={1120}
      title="表单试填与权限预览"
      extra={<Tag>仅校验 · 不创建实例</Tag>}
    >
      <div className="form-preview-toolbar">
        <Select
          aria-label="预览身份"
          style={{ width: 180 }}
          value={identityUID}
          placeholder="选择身份"
          options={users.map((user) => ({
            value: user.id,
            label: user.nickname || user.username,
          }))}
          onChange={changeIdentity}
        />
        <Select
          aria-label="预览节点"
          style={{ width: 180 }}
          value={nodeId}
          options={[{ value: '', label: '发起人视角' }, ...nodeOptions]}
          onChange={(value) => {
            requestSequence.current += 1
            setPreview(null)
            setLoading(false)
            setNodeId(value)
            resetDetails()
          }}
        />
        <Segmented
          aria-label="预览终端"
          value={device}
          options={[
            { value: 'desktop', label: '桌面' },
            { value: 'mobile', label: '手机' },
          ]}
          onChange={(value) => setDevice(value as 'desktop' | 'mobile')}
        />
        <Button icon={<Icon name="refresh" size={14} />} onClick={reset}>
          重置试填
        </Button>
        <Button
          type="primary"
          loading={loading}
          onClick={() => {
            const values = form.getFieldsValue()
            setTestData(values)
            void loadPreview(identityUID, nodeId, values, device)
          }}
        >
          验证试填
        </Button>
      </div>
      {loadError && (
        <Alert
          type="error"
          showIcon
          message="无法取得预览结果"
          description={loadError}
          action={<Button size="small" onClick={() => void loadPreview()}>重试</Button>}
        />
      )}
      {userLoadError && (
        <Alert
          type="warning"
          showIcon
          message="预览身份加载失败"
          description={userLoadError}
          action={onRetryUsers && <Button size="small" onClick={onRetryUsers}>重试</Button>}
        />
      )}
      {lookupErrors.length > 0 && (
        <Alert
          type="error"
          showIcon
          message="关联候选加载失败"
          description={lookupErrors[0]}
          action={
            <Button size="small" onClick={() => lookupState.retry()}>
              重试
            </Button>
          }
        />
      )}
      {preview?.expected_outcome === 'direct_complete' && (
        <Alert
          type="info"
          showIcon
          message="提交后直接办结，不进入审批节点"
          description="普通单仅校验并保存业务记录，不会生成审批任务。"
        />
      )}
      <div
        className={`form-preview-stage${device === 'mobile' ? ' is-mobile' : ''}`}
      >
        <div className="form-preview-form">
          <Form
            form={form}
            layout="vertical"
            onValuesChange={(_, allValues) => setTestData(allValues)}
          >
            <FormLayoutRenderer
              layout={formLayout}
              fields={previewRenderFields}
              device={device}
              renderField={(fieldCode) => {
                const field = preview?.fields.find((item) => item.field === fieldCode)
                const base = fieldMap.get(fieldCode)
                if (!base) return null
                if (!field) {
                  return base.type === 'divider' || base.type === 'desc'
                    ? <FieldFormItem key={fieldCode} field={base} disabled />
                    : null
                }
                if (!field.visible) return null
                if (['attachment', 'signature', 'electronicSignature'].includes(runtimeFieldType(base))) {
                  return (
                    <Form.Item
                      key={field.field}
                      name={field.field}
                      label={field.title}
                      required={field.required}
                    >
                      <Input
                        disabled={!field.editable}
                        placeholder="占位附件（预览不上传）"
                      />
                    </Form.Item>
                  )
                }
                if (base.type === 'serial') {
                  return (
                    <Form.Item key={field.field} name={field.field} label={field.title}>
                      <Input disabled placeholder="示例流水号（不占号）" />
                    </Form.Item>
                  )
                }
                const runtimeField: EntityFieldDTO = {
                  ...base,
                  label: field.title,
                  validate_json: {
                    ...(base.validate_json || {}),
                    required: field.required,
                  },
                }
                const lookupEnabled = runtimeFieldType(base) === 'lookup'
                return (
                  <FieldFormItem
                    key={field.field}
                    field={runtimeField}
                    allowedOptions={field.allowed_options}
                    disabled={!field.editable}
                    options={
                      lookupEnabled
                        ? lookupState.options[base.id]
                        : undefined
                    }
                    loading={
                      lookupEnabled
                        ? lookupState.loading[base.id]
                        : undefined
                    }
                    onLookupSearch={
                      lookupEnabled
                        ? (keyword) => {
                            void lookupState.search(base.id, keyword)
                          }
                        : undefined
                    }
                    onLookupSelect={
                      lookupEnabled
                        ? (record) => {
                            if (record.id == null) return
                            form.setFieldsValue({
                              [base.field]: String(record.id),
                            })
                          }
                        : undefined
                    }
                  />
                )
              }}
            />
          </Form>
          {open && detailFields.length > 0 && (!nodeId || nodeOptions.find((node) => node.value === nodeId)?.type === 1) && (
            <DetailSampleEditor
              key={revision}
              entityId={detail.definition.entity_id}
              fields={detailFields}
              start={payload.flow_json?.find((node) => node.nodeType === 1)}
              onChange={update}
            />
          )}
          {!loading && preview?.fields.filter((field) => field.visible).length === 0 && (
            <Alert
              type="info"
              showIcon
              message="当前身份和节点下没有可填写字段"
              description="请检查角色字段策略、节点权限或切换预览身份。"
            />
          )}
        </div>
        <aside className="form-preview-states">
          <h4>字段最终状态</h4>
          {preview?.fields.map((field) => (
            <div key={field.field} className="preview-state-item">
              <div>
                <strong>{field.title}</strong>
                <Tag
                  color={
                    field.state === 'edit'
                      ? 'green'
                      : field.state === 'read'
                        ? 'blue'
                        : 'default'
                  }
                >
                  {field.state === 'edit' ? '可编辑' : field.state === 'read' ? '只读' : '隐藏'}
                </Tag>
              </div>
              {field.visible && field.value != null && ['number', 'string', 'boolean'].includes(typeof field.value) && (
                <div>试填结果 {String(field.value)}</div>
              )}
              {field.reasons.map((reason) => (
                <small key={reason}>{reason}</small>
              ))}
              {!field.visible && field.reasons.length > 0 && (
                <span className="v-meta">值不会发送到表单或诊断结果中。</span>
              )}
            </div>
          ))}
          {preview?.rule_trace && preview.rule_trace.length > 0 && (
            <div className="preview-rule-trace">
              <h4>联动命中日志</h4>
              {preview.rule_trace.map((trace, index) => (
                <div key={`${trace.rule_id}-${index}`} className="preview-state-item">
                  <strong>{trace.rule_name || trace.rule_id}</strong>
                  <Tag color={trace.triggered ? 'green' : 'default'}>
                    {trace.triggered ? '命中' : '未命中'}
                  </Tag>
                  <small>
                    {trace.actions.length > 0 ? trace.actions.join('、') : '无动作'}
                  </small>
                </div>
              ))}
            </div>
          )}
          {preview && preview.validation.issues.length > 0 && (
            <DesignIssuePanel
              title="试填校验"
              issues={preview.validation.issues}
              onLocate={onLocate}
            />
          )}
        </aside>
      </div>
    </Drawer>
  )
}

function previewOperation(nodeType: number | undefined, nodeId: string): 'can_view' | 'can_create' | 'can_edit' {
  if (!nodeId) return 'can_create'
  if (nodeType === 1) return 'can_create'
  if (nodeType === 4 || nodeType === 8) return 'can_edit'
  return 'can_view'
}
