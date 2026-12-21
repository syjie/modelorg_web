import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { App, Button, Form, Input } from 'antd'

import type { EntityDetailDTO } from '../../api/entity'
import { fetchEntityDetail } from '../../api/entity'
import type { FlowDefinitionDetailDTO, CreateFlowInstancePayload } from '../../api/workflow'
import { createFlowInstance, fetchFlowStartDetail } from '../../api/workflow'
import FieldFormItem from '../../components/fields/FieldFormItem'
import { isFormEditableField } from '../../components/fields/types'
import { useLookupOptions } from '../../components/fields/useLookupOptions'
import Icon from '../../components/icons'
import { errorMessage } from '../../utils/error'
import { FLOW_DEFINITION_STATUS_META } from '../../utils/flowStatus'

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
  const [detail, setDetail] = useState<FlowDefinitionDetailDTO | null>(null)
  const [entityDetail, setEntityDetail] = useState<EntityDetailDTO | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [submitting, setSubmitting] = useState<'draft' | 'submit' | null>(null)
  const [form] = Form.useForm<StartFormValues>()

  const load = useCallback(async () => {
    if (invalidId) {
      setLoading(false)
      return
    }
    setLoading(true)
    setLoadError('')
    try {
      const result = await fetchFlowStartDetail(flowId)
      setDetail(result)
      fetchEntityDetail(result.definition.entity_id)
        .then(setEntityDetail)
        .catch(() => setEntityDetail(null))
    } catch (error) {
      setLoadError(errorMessage(error, '加载流程失败'))
    } finally {
      setLoading(false)
    }
  }, [flowId, invalidId])

  useEffect(() => {
    void load()
  }, [load])

  const fields = useMemo(
    () => (detail?.fields || []).filter((field) => field.status === 1 && isFormEditableField(field)),
    [detail],
  )
  const lookupOptions = useLookupOptions(entityDetail?.fields, entityDetail?.relations)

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
      values = await form.validateFields()
    } catch {
      return
    }
    const data: Record<string, unknown> = {}
    for (const field of fields) {
      const value = values[field.field]
      if (value === undefined || value === null || value === '') {
        continue
      }
      if (Array.isArray(value) && value.length === 0) {
        continue
      }
      data[field.field] = value
    }
    const payload: CreateFlowInstancePayload = { data, draft }
    const title = typeof values.title === 'string' ? values.title.trim() : ''
    if (title) {
      payload.title = title
    }

    setSubmitting(draft ? 'draft' : 'submit')
    try {
      const created = await createFlowInstance(flowId, payload)
      message.success(draft ? '草稿已保存' : '流程已提交')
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
          <div className="form-grid">
            <Form.Item name="title" label="标题">
              <Input placeholder="留空则由系统根据记录内容生成标题" maxLength={200} />
            </Form.Item>
          </div>
          {fields.length > 0 ? (
            <div className="form-grid">
              {fields.map((field) => (
                <FieldFormItem
                  key={field.id}
                  field={field}
                  options={lookupOptions[field.id]}
                />
              ))}
            </div>
          ) : (
            <div className="v-meta">该流程绑定的表单暂无可用输入字段，可直接提交或联系管理员补充表单字段。</div>
          )}
        </Form>
        <div className="flow-start-actions">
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
