import LookupLiveReference from '../../components/fields/LookupLiveReference'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { App, Button, Form, Input } from 'antd'

import type { EntityDetailDTO, MasterDetailChange } from '../../api/entity'
import { fetchEntityDetail } from '../../api/entity'
import type { FlowDefinitionDetailDTO, CreateFlowInstancePayload } from '../../api/workflow'
import { createFlowInstance, fetchFlowStartDetail } from '../../api/workflow'
import FieldFormItem from '../../components/fields/FieldFormItem'
import FormLayoutRenderer, {
  type FormLayoutRendererHandle,
} from '../../components/forms/FormLayoutRenderer'
import { isComputedField } from '../../components/fields/types'
import { useLookupOptions } from '../../components/fields/useLookupOptions'
import Icon from '../../components/icons'
import MasterDetailEditor from '../../components/entity/MasterDetailEditor'
import { useOperationRequestId } from '../../hooks/useOperationRequestId'
import { useRuntimeRules } from '../../hooks/useRuntimeRules'
import { useAuthStore } from '../../store/auth'
import { errorMessage } from '../../utils/error'
import { FLOW_DEFINITION_STATUS_META } from '../../utils/flowStatus'
import { masterDetailRelationOf } from '../../utils/masterDetail'
import { buildRuleVariables } from '../../utils/ruleVariables'
import {
  applyLookupWriteback,
  baseFieldStates,
  effectiveNodeFieldPermission,
  lookupRecordsOf,
  nodeFieldPermissions,
} from '../../utils/rules/evaluate'
import type { FormulaConfig } from '../../utils/formula'
import {
  mergeFormRuntimeFields,
  isFlowFormVisibleField,
  resolveFormRuntimeLayout,
} from '../../utils/process/formRuntime'

interface StartFormValues {
  title?: string
  [key: string]: unknown
}

export default function FlowStart() {
  const { id } = useParams()
  const flowId = Number(id)
  const invalidId = !Number.isInteger(flowId) || flowId <= 0
  const navigate = useNavigate()
  const { message } = App.useApp()
  const user = useAuthStore((state) => state.user)
  const [detail, setDetail] = useState<FlowDefinitionDetailDTO | null>(null)
  const [entityDetail, setEntityDetail] = useState<EntityDetailDTO | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [submitting, setSubmitting] = useState<'draft' | 'submit' | null>(null)
  const [masterDetailChanges, setMasterDetailChanges] = useState<
    Record<number, MasterDetailChange>
  >({})
  const [form] = Form.useForm<StartFormValues>()
  const formLayoutRef = useRef<FormLayoutRendererHandle>(null)
  const operationRequestId = useOperationRequestId()
  const loadVersion = useRef(0)

  const load = useCallback(async () => {
    if (invalidId) {
      setLoading(false)
      return
    }
    const version = ++loadVersion.current
    setLoading(true)
    setLoadError('')
    setMasterDetailChanges({})
    try {
      const result = await fetchFlowStartDetail(flowId)
      const metadata = await fetchEntityDetail(result.definition.entity_id)
      if (version !== loadVersion.current) return
      setDetail(result)
      setEntityDetail(metadata)
    } catch (error) {
      if (version === loadVersion.current) setLoadError(errorMessage(error, '加载流程失败'))
    } finally {
      if (version === loadVersion.current) setLoading(false)
    }
  }, [flowId, invalidId])

  useEffect(() => {
    void load()
    return () => { loadVersion.current++ }
  }, [load])

  const runtimeFields = useMemo(
    () => mergeFormRuntimeFields(detail?.fields || [], detail?.form_json),
    [detail?.fields, detail?.form_json],
  )
  const fields = useMemo(
    () => runtimeFields.filter((field) => field.status === 1 && isFlowFormVisibleField(field, detail?.form_json)),
    [runtimeFields, detail?.form_json],
  )
  const fieldByCode = useMemo(
    () => new Map(fields.map((field) => [field.field, field])),
    [fields],
  )
  const formLayout = useMemo(
    () => resolveFormRuntimeLayout(detail?.form_json),
    [detail?.form_json],
  )
  const lookupState = useLookupOptions(entityDetail?.fields, entityDetail?.relations, { rules: detail?.form_json?.designer?.rules })
  const lookupOptions = lookupState.options
  const lookupRecords = useMemo(() => lookupRecordsOf(lookupOptions, entityDetail?.fields), [lookupOptions, entityDetail?.fields])
  const rules = detail?.form_json?.designer?.rules || []
  const formFormulaConfigs = useMemo<Array<{ target: string; config: FormulaConfig }>>(() => {
    const configs: Array<{ target: string; config: FormulaConfig }> = []
    const seen = new Set<string>()
    const entityFields = entityDetail?.fields || detail?.fields || []
    entityFields.forEach((field) => {
      if (field.formula_json) {
        configs.push({
          target: field.field,
          config: { ...field.formula_json, target: field.field },
        })
        seen.add(field.field)
      }
    })
    const formFormulas = detail?.form_json?.designer?.formulas
    if (Array.isArray(formFormulas)) {
      formFormulas.forEach((raw) => {
        const config = raw as FormulaConfig
        if (config?.target && !seen.has(config.target)) {
          configs.push({ target: config.target, config })
          seen.add(config.target)
        }
      })
    }
    return configs
  }, [detail?.fields, detail?.form_json, entityDetail?.fields])
  const startNode = detail?.nodes.find(
    (node) => node.type === 'start' || node.node_type_num === 1,
  )
  const startFieldPermissions = useMemo(
    () => nodeFieldPermissions(startNode?.node_property_json),
    [startNode?.node_property_json],
  )
  const baseStates = useMemo(
    () => baseFieldStates(runtimeFields, startFieldPermissions),
    [runtimeFields, startFieldPermissions],
  )
  const variables = useMemo(() => buildRuleVariables(user), [user])
  const runtimeKey = detail
    ? [
        flowId,
        detail.definition.id,
        detail.definition.version || 0,
        entityDetail?.entity.version || 0,
      ].join(':')
    : 'loading'
  const runtimeRules = useRuntimeRules(form, {
    fields,
    rules,
    baseStates,
    triggers: ['page_load', 'field_change', 'submit'],
    variables,
    lookupRecords,
    formulas: formFormulaConfigs,
    active: Boolean(
      detail &&
      entityDetail &&
      !loading &&
      !loadError &&
      detail.definition.status === 1,
    ),
    resetKey: runtimeKey,
    onJump: (target) => navigate(target),
  })
  const masterDetailFields = useMemo(
    () => (detail?.fields || []).filter(
      (field) => field.status === 1 &&
        masterDetailRelationOf(field, entityDetail?.relations || []),
    ),
    [detail?.fields, entityDetail?.relations],
  )

  if (loadError || invalidId) {
    return (
      <div>
        <Button type="text" icon={<Icon name="arrow_back" size={14} />} onClick={() => navigate('/app/tasks')}>
          返回任务
        </Button>
        <div className="state-demo is-error">
          <Icon name="error" size={36} />
          <p>{invalidId ? '访问地址无效' : '流程加载失败'}</p>
          <span className="v-meta">{invalidId ? '请从应用首页或任务列表进入' : loadError}</span>
          {!invalidId && <Button onClick={() => void load()}>重新加载</Button>}
          <Button type="primary" style={{ marginTop: 8 }} onClick={() => navigate('/app/tasks')}>
            返回任务列表
          </Button>
        </div>
      </div>
    )
  }

  if (loading || !detail) {
    return (
      <div className="state-demo">
        <span style={{ color: 'var(--c-primary)', animation: 'v3-spin 0.9s linear infinite', display: 'inline-flex' }}>
          <Icon name="progress_activity" size={22} />
        </span>
        <p>正在加载流程…</p>
      </div>
    )
  }

  if (detail.definition.status !== 1) {
    const statusMeta = FLOW_DEFINITION_STATUS_META[detail.definition.status]
    return (
      <div>
        <Button
          type="text"
          icon={<Icon name="arrow_back" size={14} />}
          onClick={() => navigate('/app/tasks')}
        >
          返回任务
        </Button>
        <div className="state-demo">
          <Icon name="lock" size={36} />
          <p>流程当前状态为「{statusMeta.text}」，暂不可发起</p>
          <span className="v-meta">请联系管理员发布流程后再发起审批。</span>
          <Button type="primary" style={{ marginTop: 8 }} onClick={() => navigate('/app/tasks')}>
            返回任务
          </Button>
        </div>
      </div>
    )
  }

  const doSubmit = async (draft: boolean) => {
    let values: StartFormValues
    try {
      values = draft && entityDetail?.entity?.published_version_id
        ? await form.validateFields(Object.keys(form.getFieldsValue()).filter(code => !fields.some(field => field.field === code && field.type === 'signature')))
        : await form.validateFields()
      if (formLayoutRef.current?.validateDetails() === false) return
    } catch {
      formLayoutRef.current?.locateErrors()
      return
    }
    const data: Record<string, unknown> = {}
    for (const field of fields) {
      if (isComputedField(field)) continue
      if (runtimeRules.states[field.field]?.readonly) continue
      const value = values[field.field]
      if (value === undefined || value === null || value === '') {
        continue
      }
      if (Array.isArray(value) && value.length === 0) {
        continue
      }
      data[field.field] = value
    }
    const details = Object.values(masterDetailChanges)
    const payload: CreateFlowInstancePayload = {
      data,
      draft,
    }
    if (masterDetailFields.length > 0 || details.length > 0 || entityDetail?.entity?.published_version_id) {
      payload.request_id = operationRequestId.keyFor(JSON.stringify({
        data,
        details,
        draft,
      }))
      payload.details = details
    }
    const title = typeof values.title === 'string' ? values.title.trim() : ''
    if (title) {
      payload.title = title
    }

    setSubmitting(draft ? 'draft' : 'submit')
    try {
      const created = await createFlowInstance(flowId, payload)
      operationRequestId.reset()
      message.success(draft ? fields.some(field => field.type === 'signature') ? '草稿已保存，正式提交时确认签名' : '草稿已保存' : '流程已提交')
      navigate(`/app/instances/${created.instance.id}`)
    } catch (error) {
      message.error(errorMessage(error, draft ? '保存草稿失败' : '提交失败'))
    } finally {
      setSubmitting(null)
    }
  }

  return (
    <div className="flow-start-page">
      <div className="flow-design-head">
        <div className="flow-design-title-wrap">
          <Button
            type="text"
            size="small"
            icon={<Icon name="arrow_back" size={14} />}
            onClick={() => navigate('/app/tasks')}
          >
            返回任务
          </Button>
          <span className="flow-design-icon">
            <Icon name="play_arrow" size={18} />
          </span>
          <div>
            <div className="flow-design-name">发起流程：{detail.definition.name}</div>
            <div className="v-meta">
              {detail.definition.description || '填写表单后保存草稿或直接提交审批'}
            </div>
          </div>
        </div>
      </div>

      <section className="v-panel flow-start-card">
        <div className="v-panel-head">申请信息</div>
        <Form form={form} layout="vertical" className="flow-start-form">
          {(!detail.entity.title_field || detail.entity.title_field === 'title') && <div className="form-grid">
            <Form.Item name="title" label="标题">
              <Input placeholder="留空则由系统根据记录内容生成标题" maxLength={200} />
            </Form.Item>
          </div>}
          {fields.length > 0 || masterDetailFields.length > 0 ? (
            <FormLayoutRenderer
              ref={formLayoutRef}
              layout={formLayout}
              renderReference={(reference, title) => runtimeRules.states[reference.lookup_field]?.visible !== false &&
                <LookupLiveReference reference={reference} title={title} form={form} candidates={lookupOptions} fields={fields} />}
              fields={fields
                .filter((field) => runtimeRules.states[field.field]?.visible !== false)
                .map((field) => field.field)}
              empty={
                <div className="v-meta">
                  当前容器布局未放置可见字段，可联系管理员调整页面布局。
                </div>
              }
              detailFields={masterDetailFields.map(field => field.field)}
              renderField={(fieldCode) => {
                const detailField = masterDetailFields.find(item => item.field === fieldCode)
                if (detailField) {
                  const field = detailField
                  const relation = masterDetailRelationOf(
                    field,
                    entityDetail?.relations || [],
                  )
                  if (!relation) return null
                  const permission = effectiveNodeFieldPermission(
                    startFieldPermissions,
                    field.field,
                  )
                  if (permission === 'H') return null
                  return (
                    <MasterDetailEditor
                      key={relation.id}
                      relationId={relation.id}
                      targetEntityId={relation.target_entity_id}
                      targetEntityName={relation.relation_name || field.label}
                      subtable={relation.subtable_json}
                      mode="create"
                      disabled={permission === 'R'}
                      onChange={(change) => setMasterDetailChanges((current) => {
                        const next = { ...current }
                        if (change) next[relation.id] = change
                        else delete next[relation.id]
                        return next
                      })}
                    />
                  )
                }
                  const field = fieldByCode.get(fieldCode)
                  if (!field || runtimeRules.states[field.field]?.visible === false) return null
                  const state = runtimeRules.states[field.field]
                  return (
                    <FieldFormItem
                      key={field.id}
                      field={field}
                      allowedOptions={state?.options}
                      options={lookupOptions[field.id]}
                      loading={lookupState.loading[field.id]}
                      onLookupMore={lookupState.more ? () => void lookupState.more?.(field.id) : undefined}
                    lookupHasMore={lookupState.hasMore?.[field.id]}
                    onLookupSearch={(keyword) => {
                        void lookupState.search(field.id, keyword)
                      }}
                      required={state?.required ?? Boolean(field.validate_json?.required)}
                      hint={state?.hint}
                      disabled={state?.readonly || isComputedField(field)}
                      onLookupSelect={(record) => {
                        const relation = entityDetail?.relations.find(
                          (item) => item.field_id === field.id,
                        )
                        form.setFieldsValue(applyLookupWriteback(
                          record,
                          relation?.writeback_json,
                          form.getFieldsValue(true),
                        ) as any)
                      }}
                    />
                  )
              }}
            />
          ) : (
            <div className="v-meta">该流程绑定的表单暂无可用输入字段，可直接提交或联系管理员补充表单字段。</div>
          )}

        </Form>
        <div className="flow-start-actions">
          {runtimeRules.buttonRules.map((rule) => (
            <Button
              key={rule.id}
              onClick={() => runtimeRules.runButtonClick(rule.id)}
            >
              {rule.name || '执行页面动作'}
            </Button>
          ))}
          <Button onClick={() => navigate('/app/tasks')}>取消</Button>
          <Button loading={submitting === 'draft'} disabled={submitting !== null} onClick={() => void doSubmit(true)}>
            存为草稿
          </Button>
          <Button
            type="primary"
            loading={submitting === 'submit'}
            disabled={submitting !== null}
            onClick={() => void doSubmit(false)}
          >
            提交审批
          </Button>
        </div>
      </section>
    </div>
  )
}
