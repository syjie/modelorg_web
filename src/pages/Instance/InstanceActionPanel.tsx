import LookupLiveReference from '../../components/fields/LookupLiveReference'
import { useEffect, useMemo, useRef, useState } from 'react'
import { App, Button, Form, Input, Modal, Popconfirm, Select, Space } from 'antd'
import { useNavigate } from 'react-router-dom'

import type {
  MasterDetailChange,
  MasterDetailConflict,
  RecordRow,
} from '../../api/entity'
import type { UserOption } from '../../api/system'
import { ApiError } from '../../api/http'
import { fetchUsers } from '../../api/system'
import type { EntityFieldDTO } from '../../api/entity'
import type {
  ApproveFlowTaskPayload,
  FlowInstanceDetailDTO,
  ResubmitFlowInstancePayload,
} from '../../api/workflow'
import {
  approveFlowTask,
  closeFlowInstance,
  createFlowComment,
  pauseFlowInstance,
  rejectFlowTask,
  resubmitFlowInstance,
  resumeFlowInstance,
  submitFlowInstance,
  transferFlowInstance,
  urgeFlowInstance,
  withdrawFlowInstance,
} from '../../api/workflow'
import FieldFormItem from '../../components/fields/FieldFormItem'
import { isComputedField } from '../../components/fields/types'
import type { LookupOptionsHandle } from '../../components/fields/useLookupOptions'
import MasterDetailEditor from '../../components/entity/MasterDetailEditor'
import FormLayoutRenderer, {
  type FormLayoutRendererHandle,
} from '../../components/forms/FormLayoutRenderer'
import Icon from '../../components/icons'
import { useMasterDetailLists } from '../../hooks/useMasterDetailLists'
import { useOperationRequestId } from '../../hooks/useOperationRequestId'
import { useRuntimeRules } from '../../hooks/useRuntimeRules'
import { useAuthStore } from '../../store/auth'
import { errorMessage } from '../../utils/error'
import {
  asMasterDetailConflict,
  masterDetailRelationOf,
} from '../../utils/masterDetail'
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

function instanceFormulaConfigs(
  fields: EntityFieldDTO[],
  formJson: Record<string, any> | undefined,
): Array<{ target: string; config: FormulaConfig }> {
  const configs: Array<{ target: string; config: FormulaConfig }> = []
  const seen = new Set<string>()
  fields.forEach((field) => {
    if (field.formula_json) {
      configs.push({
        target: field.field,
        config: { ...field.formula_json, target: field.field },
      })
      seen.add(field.field)
    }
  })
  const formFormulas = formJson?.designer?.formulas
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
}

export interface InstanceActionPanelProps {
  detail: FlowInstanceDetailDTO
  lookupOptions: LookupOptionsHandle
  onUpdated: (detail: FlowInstanceDetailDTO) => void
  onReload: () => Promise<void>
}

// InstanceActionPanel 实例操作区：按 permissions 显隐动作，承载审批意见与暂停/关闭/重提/转办弹窗。
export default function InstanceActionPanel({
  detail,
  lookupOptions,
  onUpdated,
  onReload,
}: InstanceActionPanelProps) {
  const { message } = App.useApp()
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)
  const { permissions, instance } = detail
  const [draftSignatureOpen, setDraftSignatureOpen] = useState(false)
  const [draftSignatureForm] = Form.useForm<Record<string, unknown>>()
  const draftSignatureFields = detail.fields.filter(field => field.status === 1 && field.type === 'signature' && detail.record?.[field.field] == null)
  const [opinion, setOpinion] = useState('')
  const [acting, setActing] = useState<string | null>(null)
  const [pauseOpen, setPauseOpen] = useState(false)
  const [pauseReason, setPauseReason] = useState('')
  const [closeOpen, setCloseOpen] = useState(false)
  const [closeReason, setCloseReason] = useState('')
  const [resubmitOpen, setResubmitOpen] = useState(false)
  const [transferOpen, setTransferOpen] = useState(false)
  const [commentText, setCommentText] = useState('')
  const [masterDetailChanges, setMasterDetailChanges] = useState<
    Record<number, MasterDetailChange>
  >({})
  const [masterDetailConflict, setMasterDetailConflict] =
    useState<MasterDetailConflict | null>(null)
  const [masterDetailResetVersion, setMasterDetailResetVersion] = useState(0)
  const [approvalInitialValues, setApprovalInitialValues] = useState<
    Record<string, unknown>
  >({})
  const [recordVersionOverride, setRecordVersionOverride] = useState<string>()
  const operationRequestId = useOperationRequestId()

  const currentTask = useMemo(() => {
    const openTasks = detail.current_tasks.filter((task) => task.status === 0 && task.is_current)
    const mine = user ? openTasks.find((task) => task.assignee_uid === user.uid) : undefined
    return mine || openTasks[0] || detail.current_tasks.find((task) => task.status === 0)
  }, [detail.current_tasks, user])
  const currentNode = useMemo(
    () =>
      detail.nodes.find(
        (node) =>
          node.node_key === (currentTask?.node_key || instance.current_node_key),
      ),
    [currentTask?.node_key, detail.nodes, instance.current_node_key],
  )
  const isHandleNode = currentNode?.type === 'handle'
  const canActCurrentNode =
    permissions.can_approve || permissions.can_handle
  const handleRequiredFields = useMemo(() => {
    const raw = currentNode?.node_property_json?.requiredFields
    return new Set(
      Array.isArray(raw)
        ? raw.filter((field): field is string => typeof field === 'string')
        : [],
    )
  }, [currentNode])
  const [approvalForm] = Form.useForm<Record<string, unknown>>()
  const approvalLayoutRef = useRef<FormLayoutRendererHandle>(null)
  const runtimeFields = useMemo(
    () => mergeFormRuntimeFields(detail.fields, detail.flow.form_json),
    [detail.fields, detail.flow.form_json],
  )
  const approvalFields = useMemo(
    () => runtimeFields.filter((field) => field.status === 1 && isFlowFormVisibleField(field, detail.flow.form_json)),
    [runtimeFields, detail.flow.form_json],
  )
  const approvalFieldByCode = useMemo(
    () => new Map(approvalFields.map((field) => [field.field, field])),
    [approvalFields],
  )
  const formLayout = useMemo(
    () => resolveFormRuntimeLayout(detail.flow.form_json),
    [detail.flow.form_json],
  )
  const masterDetailFields = useMemo(
    () => detail.fields.filter(
      (field) => field.status === 1 &&
        masterDetailRelationOf(field, detail.relations),
    ),
    [detail.fields, detail.relations],
  )
  const masterDetails = useMasterDetailLists(
    detail.entity.id,
    detail.instance.record_id,
    canActCurrentNode && masterDetailFields.length > 0,
    detail.record?.update_time,
  )
  const approvalNode = useMemo(
    () => detail.nodes.find((node) => node.node_key === currentTask?.node_key),
    [currentTask?.node_key, detail.nodes],
  )
  const approvalNodePermissions = useMemo(
    () => nodeFieldPermissions(approvalNode?.node_property_json),
    [approvalNode?.node_property_json],
  )
  const approvalBaseStates = useMemo(
    () => baseFieldStates(
      runtimeFields.filter((field) => field.status === 1),
      approvalNodePermissions,
    ),
    [approvalNodePermissions, runtimeFields],
  )
  const approvalLookupRecords = useMemo(
    () => lookupRecordsOf(lookupOptions.options, detail.fields),
    [lookupOptions.options, detail.fields],
  )
  const approvalVariables = useMemo(() => buildRuleVariables(user), [user])
  const approvalFormulas = useMemo(
    () => instanceFormulaConfigs(detail.fields, detail.flow.form_json),
    [detail.fields, detail.flow.form_json],
  )
  const approvalBaselineKey = [
    detail.instance.id,
    detail.instance.record_id ?? 0,
    currentTask?.id ?? 0,
  ].join(':')
  const approvalSeed = useMemo(
    () => buildResubmitValues(approvalFields, detail.record),
    [approvalFields, detail.record],
  )
  const approvalRuntime = useRuntimeRules(approvalForm, {
    fields: approvalFields,
    rules: detail.flow.form_json?.designer?.rules || [],
    baseStates: approvalBaseStates,
    triggers: ['page_load', 'field_change', 'submit'],
    variables: approvalVariables,
    lookupRecords: approvalLookupRecords,
    formulas: approvalFormulas,
    active: canActCurrentNode && Boolean(currentTask) && !instance.paused,
    resetKey: approvalBaselineKey,
    initialValues: approvalSeed,
    onJump: (target) => navigate(target),
  })

  useEffect(() => {
    if (!canActCurrentNode) return
    const initial = approvalSeed
    setApprovalInitialValues(initial)
    setRecordVersionOverride(undefined)
    approvalForm.resetFields()
    approvalForm.setFieldsValue(initial as any)
    approvalRuntime.resetButtonState()
  }, [
    approvalBaselineKey,
    approvalSeed,
    approvalForm,
    approvalRuntime.resetButtonState,
    canActCurrentNode,
  ])

  const run = async (key: string, action: () => Promise<void>) => {
    setActing(key)
    try {
      await action()
    } catch (error) {
      message.error(errorMessage(error, '操作失败'))
    } finally {
      setActing(null)
    }
  }

  const handleApprove = () => {
    if (!currentTask) {
      message.error('未找到当前待办任务')
      return
    }
    void run('approve', async () => {
      let fields: Record<string, unknown> | undefined
      if (approvalFields.length > 0) {
        try {
          const values = await approvalForm.validateFields()
          const changed = Object.fromEntries(
            Object.entries(values).filter(
              ([field, value]) => {
                const meta = approvalFields.find((item) => item.field === field)
                return !(meta && isComputedField(meta)) &&
                  !approvalRuntime.states[field]?.readonly &&
                  JSON.stringify(value) !==
                    JSON.stringify(approvalInitialValues[field])
              },
            ),
          )
          fields = Object.keys(changed).length > 0 ? changed : undefined
        } catch {
          approvalLayoutRef.current?.locateErrors()
          return
        }
      }
      if (approvalLayoutRef.current?.validateDetails() === false) return
      let updated: FlowInstanceDetailDTO
      try {
        const payload: ApproveFlowTaskPayload = {
          comment: opinion.trim() || undefined,
          fields,
        }
        if (masterDetailFields.length > 0) {
          payload.request_id = operationRequestId.keyFor(JSON.stringify({
            comment: opinion.trim(),
            fields,
            details: Object.values(masterDetailChanges),
          }))
        }
        if (Object.keys(masterDetailChanges).length > 0) {
          payload.details = Object.values(masterDetailChanges)
        }
        if (fields || payload.details) {
          const updateTime = recordVersionOverride ?? detail.record?.update_time
          if (typeof updateTime === 'string' && updateTime) {
            payload.record_update_time = updateTime
          }
        }
        updated = await approveFlowTask(instance.id, currentTask.id, payload)
      } catch (error) {
        if (error instanceof ApiError && error.code === 409) {
          setMasterDetailConflict(asMasterDetailConflict(error.data))
          void masterDetails.reload()
        }
        throw error
      }
      onUpdated(updated)
      setMasterDetailChanges({})
      setMasterDetailConflict(null)
      setMasterDetailResetVersion((value) => value + 1)
      setRecordVersionOverride(undefined)
      operationRequestId.reset()
      void masterDetails.reload()
      setOpinion('')
      message.success(isHandleNode ? '已完成办理' : '已同意')
    })
  }

  const adoptApprovalServerVersion = async () => {
    if (!masterDetailConflict) return
    if (masterDetailConflict.scope === 'master') {
      if (masterDetailConflict.current_update_time) {
        setRecordVersionOverride(masterDetailConflict.current_update_time)
      }
      setMasterDetailConflict(null)
      return
    }
    operationRequestId.reset()
    setMasterDetailChanges({})
    setMasterDetailConflict(null)
    setMasterDetailResetVersion((value) => value + 1)
    await masterDetails.reload()
  }

  const handleReject = () => {
    if (!currentTask) {
      message.error('未找到当前待办任务')
      return
    }
    void run('reject', async () => {
      const updated = await rejectFlowTask(instance.id, currentTask.id, {
        comment: opinion.trim() || undefined,
      })
      onUpdated(updated)
      setOpinion('')
      message.success('已驳回')
    })
  }

  const handleWithdraw = () => {
    void run('withdraw', async () => {
      const updated = await withdrawFlowInstance(instance.id, {
        comment: opinion.trim() || undefined,
      })
      onUpdated(updated)
      setOpinion('')
      message.success('已撤回')
    })
  }

  const handleResume = () => {
    void run('resume', async () => {
      const updated = await resumeFlowInstance(instance.id)
      onUpdated(updated)
      message.success('已恢复流程')
    })
  }

  const handleUrge = () => {
    void run('urge', async () => {
      const result = await urgeFlowInstance(instance.id)
      message.success(`已催办 ${result.urged} 人`)
      await onReload()
    })
  }

  const submitDraftWithSignatures = (signatures?: Record<string, unknown>) => {
    void run('submit', async () => {
      const updated = signatures ? await submitFlowInstance(instance.id, signatures) : await submitFlowInstance(instance.id)
      setDraftSignatureOpen(false)
      onUpdated(updated)
      message.success('已提交审批')
    })
  }
  const handleSubmitDraft = () => {
    if (draftSignatureFields.length) { draftSignatureForm.resetFields(); setDraftSignatureOpen(true); return }
    submitDraftWithSignatures()
  }

  const handlePause = () => {
    if (!pauseReason.trim()) {
      message.warning('请填写暂停原因')
      return
    }
    void run('pause', async () => {
      const updated = await pauseFlowInstance(instance.id, pauseReason.trim())
      onUpdated(updated)
      setPauseOpen(false)
      setPauseReason('')
      message.success('流程已暂停')
    })
  }

  const handleClose = () => {
    if (!closeReason.trim()) {
      message.warning('请填写关闭原因')
      return
    }
    void run('close', async () => {
      const updated = await closeFlowInstance(instance.id, closeReason.trim())
      onUpdated(updated)
      setCloseOpen(false)
      setCloseReason('')
      message.success('流程已关闭')
    })
  }

  const handleComment = () => {
    if (!commentText.trim()) {
      message.warning('请输入评论内容')
      return
    }
    void run('comment', async () => {
      await createFlowComment(instance.id, commentText.trim())
      setCommentText('')
      message.success('评论已发布')
      await onReload()
    })
  }

  const showOpinion = permissions.can_handle || permissions.can_reject || permissions.can_withdraw
  const hasBlockingNodeExecution = (detail.node_executions || []).some(
    (execution) =>
      (execution.status === 'failed' || execution.status === 'uncertain'),
  )
  const showResume =
    instance.paused &&
    !hasBlockingNodeExecution &&
    (permissions.can_pause || permissions.can_close)
  const hasAction =
    instance.status === 0 ||
    permissions.can_handle ||
    permissions.can_reject ||
    permissions.can_withdraw ||
    permissions.can_pause ||
    permissions.can_urge ||
    permissions.can_close ||
    permissions.can_resubmit ||
    (permissions.can_handle && detail.current_tasks.some((task) => task.status === 0))

  return (
    <>
      <section className="v-panel flow-action-card">
        <div className="v-panel-head">
          操作
          {instance.paused && <span className="flow-paused-pill">流程已暂停</span>}
        </div>
        {showOpinion && (
          <Input.TextArea
            rows={3}
            value={opinion}
            placeholder={
              isHandleNode
                ? '办理说明（可选，完成时记录）'
                : '审批意见（可选，同意/驳回/撤回时一并记录）'
            }
            onChange={(event) => setOpinion(event.target.value)}
            style={{ marginBottom: 10 }}
          />
        )}
        {canActCurrentNode && (approvalFields.length > 0 || masterDetailFields.length > 0) && (
          <Form
            form={approvalForm}
            layout="vertical"
            className="flow-approval-fields"
            style={{ marginBottom: 12 }}
          >
            <FormLayoutRenderer
              ref={approvalLayoutRef}
              layout={formLayout}
              renderReference={(reference, title) => approvalRuntime.states[reference.lookup_field]?.visible !== false &&
                <LookupLiveReference reference={reference} title={title} form={approvalForm} fields={detail.fields} candidates={lookupOptions.options} record={detail.record} />}
              fields={approvalFields
                .filter((field) => approvalRuntime.states[field.field]?.visible !== false)
                .map((field) => field.field)}
              empty={<div className="v-meta">当前布局未放置可审批字段。</div>}
              detailFields={masterDetailFields.map(field => field.field)}
              renderField={(fieldCode) => {
                const detailField = masterDetailFields.find(item => item.field === fieldCode)
                if (detailField) {
                  const field = detailField
                  const relation = masterDetailRelationOf(field, detail.relations)
                  if (!relation) return null
                  const list = masterDetails.details.find(
                    (item) => item.relation_id === relation.id,
                  )
                  const permission = effectiveNodeFieldPermission(
                    approvalNodePermissions,
                    field.field,
                  )
                  if (permission === 'H') return null
                  return (
                    <MasterDetailEditor
                      instanceId={detail.instance.id}
                      key={relation.id}
                      relationId={relation.id}
                      targetEntityId={relation.target_entity_id}
                      targetEntityName={relation.relation_name || field.label}
                      subtable={relation.subtable_json}
                      list={list}
                      mode="edit"
                      disabled={permission === 'R'}
                      conflict={masterDetailConflict}
                      resetVersion={masterDetailResetVersion}
                      onAdoptServerVersion={adoptApprovalServerVersion}
                      onChange={(change) => setMasterDetailChanges((current) => {
                        const next = { ...current }
                        if (change) next[relation.id] = change
                        else delete next[relation.id]
                        return next
                      })}
                      onRefresh={() => {
                        void masterDetails.reload()
                      }}
                    />
                  )
                }
                  const field = approvalFieldByCode.get(fieldCode)
                  if (!field || approvalRuntime.states[field.field]?.visible === false) return null
                  const state = approvalRuntime.states[field.field]
                  return (
                    <FieldFormItem
                      instanceId={detail.instance.id}
                      key={field.id}
                      field={field}
                      allowedOptions={state?.options}
                      options={lookupOptions.options[field.id]}
                      loading={lookupOptions.loading[field.id]}
                      onLookupMore={lookupOptions.more ? () => void lookupOptions.more?.(field.id) : undefined}
                    lookupHasMore={lookupOptions.hasMore?.[field.id]}
                    onLookupSearch={(keyword) => {
                        void lookupOptions.search(field.id, keyword)
                      }}
                      required={
                        state?.required ||
                        (isHandleNode && handleRequiredFields.has(field.field)) ||
                        Boolean(field.validate_json?.required)
                      }
                      hint={state?.hint}
                      disabled={state?.readonly || isComputedField(field)}
                      onLookupSelect={(record) => {
                        const relation = detail.relations.find(
                          (item) => item.field_id === field.id,
                        )
                        approvalForm.setFieldsValue(applyLookupWriteback(
                          record,
                          relation?.writeback_json,
                          approvalForm.getFieldsValue(true),
                        ) as any)
                      }}
                    />
                  )
              }}
            />
          </Form>
        )}
        {canActCurrentNode && masterDetails.error && <div className="v-meta">{masterDetails.error}</div>}
        <Space wrap>
          {canActCurrentNode && approvalRuntime.buttonRules.map((rule) => (
            <Button
              key={rule.id}
              onClick={() => approvalRuntime.runButtonClick(rule.id)}
            >
              {rule.name || '执行页面动作'}
            </Button>
          ))}
          {instance.status === 0 && (
            <Button type="primary" loading={acting === 'submit'} onClick={handleSubmitDraft}>
              提交审批
            </Button>
          )}
          {permissions.can_handle && (
            <Button
              type="primary"
              loading={acting === 'approve'}
              disabled={instance.paused || !currentTask}
              onClick={handleApprove}
            >
              {isHandleNode ? '完成办理' : '同意'}
            </Button>
          )}
          {permissions.can_reject && !isHandleNode && (
            <Popconfirm
              title="确定驳回该审批？"
              disabled={instance.paused || !currentTask}
              onConfirm={handleReject}
            >
              <Button danger loading={acting === 'reject'} disabled={instance.paused || !currentTask}>
                驳回
              </Button>
            </Popconfirm>
          )}
          {permissions.can_withdraw && (
            <Popconfirm title="确定撤回该流程？" onConfirm={handleWithdraw}>
              <Button loading={acting === 'withdraw'}>撤回</Button>
            </Popconfirm>
          )}
          {showResume && (
            <Button
              type="primary"
              icon={<Icon name="play_arrow" size={13} />}
              loading={acting === 'resume'}
              onClick={handleResume}
            >
              恢复
            </Button>
          )}
          {permissions.can_pause && !instance.paused && (
            <Button onClick={() => setPauseOpen(true)}>暂停</Button>
          )}
          {permissions.can_urge && (
            <Button loading={acting === 'urge'} disabled={instance.paused} onClick={handleUrge}>
              催办
            </Button>
          )}
          {permissions.can_close && (
            <Button danger onClick={() => setCloseOpen(true)}>
              关闭
            </Button>
          )}
          {permissions.can_resubmit && (
            <Button type="primary" onClick={() => setResubmitOpen(true)}>
              重提
            </Button>
          )}
          {permissions.can_handle && !instance.paused && detail.current_tasks.some((task) => task.status === 0) && (
            <Button onClick={() => setTransferOpen(true)}>转办</Button>
          )}
        </Space>
        {!hasAction && <div className="v-meta" style={{ marginTop: 8 }}>当前账号暂无可用操作。</div>}
      </section>

      <section className="v-panel flow-comment-panel">
        <div className="v-panel-head">评论</div>
        <div className="flow-comment-composer">
          <Input.TextArea
            rows={2}
            value={commentText}
            placeholder="写下你的评论或补充说明"
            onChange={(event) => setCommentText(event.target.value)}
          />
          <Button
            type="primary"
            icon={<Icon name="send" size={13} />}
            loading={acting === 'comment'}
            onClick={handleComment}
          >
            发表评论
          </Button>
        </div>
      </section>

      <Modal title="提交前签名确认" open={draftSignatureOpen} confirmLoading={acting === 'submit'}
        onCancel={() => setDraftSignatureOpen(false)} onOk={() => void draftSignatureForm.validateFields().then(
          values => submitDraftWithSignatures(Object.fromEntries(Object.entries(values).filter(([, value]) => value != null))), () => undefined)}>
        <Form form={draftSignatureForm} layout="vertical">
          {draftSignatureFields.map(field => <FieldFormItem key={field.id} field={field} />)}
        </Form>
      </Modal>
      <Modal
        title="暂停流程"
        open={pauseOpen}
        confirmLoading={acting === 'pause'}
        onOk={handlePause}
        onCancel={() => setPauseOpen(false)}
      >
        <Input.TextArea
          rows={3}
          value={pauseReason}
          placeholder="请输入暂停原因（必填）"
          onChange={(event) => setPauseReason(event.target.value)}
        />
      </Modal>

      <Modal
        title="关闭流程"
        open={closeOpen}
        confirmLoading={acting === 'close'}
        onOk={handleClose}
        onCancel={() => setCloseOpen(false)}
      >
        <Input.TextArea
          rows={3}
          value={closeReason}
          placeholder="请输入关闭原因（必填）"
          onChange={(event) => setCloseReason(event.target.value)}
        />
      </Modal>

      <ResubmitModal
        open={resubmitOpen}
        detail={detail}
        lookupOptions={lookupOptions}
        onCancel={() => setResubmitOpen(false)}
        onUpdated={(updated) => {
          onUpdated(updated)
          setResubmitOpen(false)
        }}
      />

      <TransferModal
        open={transferOpen}
        detail={detail}
        onCancel={() => setTransferOpen(false)}
        onUpdated={(updated) => {
          onUpdated(updated)
          setTransferOpen(false)
        }}
      />
    </>
  )
}

function buildResubmitValues(fields: EntityFieldDTO[], record: RecordRow | null): Record<string, unknown> {
  const values: Record<string, unknown> = {}
  if (!record) {
    return values
  }
  for (const field of fields) {
    if (field.type === 'lookup') {
      values[field.field] = record[`${field.field}_id`] ?? record[field.field]
    } else {
      values[field.field] = record[field.field]
    }
  }
  return values
}

function ResubmitModal({
  open,
  detail,
  lookupOptions,
  onCancel,
  onUpdated,
}: {
  open: boolean
  detail: FlowInstanceDetailDTO
  lookupOptions: LookupOptionsHandle
  onCancel: () => void
  onUpdated: (detail: FlowInstanceDetailDTO) => void
}) {
  const { message } = App.useApp()
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)
  const [form] = Form.useForm<Record<string, any>>()
  const layoutRef = useRef<FormLayoutRendererHandle>(null)
  const [comment, setComment] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [initialValues, setInitialValues] = useState<Record<string, any>>({})
  const [masterDetailChanges, setMasterDetailChanges] = useState<
    Record<number, MasterDetailChange>
  >({})
  const [masterDetailConflict, setMasterDetailConflict] =
    useState<MasterDetailConflict | null>(null)
  const [masterDetailResetVersion, setMasterDetailResetVersion] = useState(0)
  const [recordVersionOverride, setRecordVersionOverride] = useState<string>()
  const operationRequestId = useOperationRequestId()
  const runtimeFields = useMemo(
    () => mergeFormRuntimeFields(detail.fields, detail.flow.form_json),
    [detail.fields, detail.flow.form_json],
  )
  const editableFields = useMemo(
    () => runtimeFields.filter((field) => field.status === 1 && isFlowFormVisibleField(field, detail.flow.form_json)),
    [runtimeFields, detail.flow.form_json],
  )
  const editableFieldByCode = useMemo(
    () => new Map(editableFields.map((field) => [field.field, field])),
    [editableFields],
  )
  const formLayout = useMemo(
    () => resolveFormRuntimeLayout(detail.flow.form_json),
    [detail.flow.form_json],
  )
  const masterDetailFields = useMemo(
    () => detail.fields.filter(
      (field) => field.status === 1 &&
        masterDetailRelationOf(field, detail.relations),
    ),
    [detail.fields, detail.relations],
  )
  const masterDetails = useMasterDetailLists(
    detail.entity.id,
    detail.instance.record_id,
    open && masterDetailFields.length > 0,
    detail.record?.update_time,
  )
  const rules = detail.flow.form_json?.designer?.rules || []
  const formulas = useMemo(
    () => instanceFormulaConfigs(detail.fields, detail.flow.form_json),
    [detail.fields, detail.flow.form_json],
  )
  const lookupRecords = useMemo(
    () => lookupRecordsOf(lookupOptions.options, detail.fields),
    [lookupOptions.options, detail.fields],
  )
  const startNode = detail.nodes.find(
    (node) => node.type === 'start' || node.node_type_num === 1,
  )
  const startFieldPermissions = useMemo(
    () => nodeFieldPermissions(startNode?.node_property_json),
    [startNode?.node_property_json],
  )
  const baseStates = useMemo(
    () => baseFieldStates(
      editableFields,
      startFieldPermissions,
    ),
    [editableFields, startFieldPermissions],
  )
  const variables = useMemo(() => buildRuleVariables(user), [user])
  const initialSeed = useMemo(
    () => buildResubmitValues(editableFields, detail.record),
    [detail.record, editableFields],
  )
  const runtimeKey = [
    detail.instance.id,
    detail.instance.record_id ?? 0,
    detail.record?.update_time || '',
    open ? 'open' : 'closed',
  ].join(':')
  const runtimeRules = useRuntimeRules(form, {
    fields: editableFields,
    rules,
    baseStates,
    triggers: ['page_load', 'field_change', 'submit'],
    variables,
    lookupRecords,
    formulas,
    active: open,
    resetKey: runtimeKey,
    initialValues: initialSeed,
    onJump: (target) => {
      onCancel()
      navigate(target)
    },
  })

  useEffect(() => {
    if (!open) {
      return
    }
    const initial = initialSeed
    setInitialValues(initial)
    setComment('')
    setMasterDetailChanges({})
    setMasterDetailConflict(null)
    setMasterDetailResetVersion((value) => value + 1)
    setRecordVersionOverride(undefined)
    form.resetFields()
    runtimeRules.resetButtonState()
    form.setFieldsValue(initial)
  }, [
    open,
    detail.instance.id,
    detail.instance.record_id,
    form,
    initialSeed,
    runtimeRules.resetButtonState,
  ])

  const submit = async () => {
    let values: Record<string, any>
    try {
      values = await form.validateFields()
      if (layoutRef.current?.validateDetails() === false) return
    } catch {
      layoutRef.current?.locateErrors()
      return
    }
    const changed: Record<string, unknown> = {}
    for (const field of editableFields) {
      if (isComputedField(field)) continue
      if (runtimeRules.states[field.field]?.readonly) continue
      if (JSON.stringify(values[field.field]) !== JSON.stringify(initialValues[field.field])) {
        changed[field.field] = values[field.field]
      }
    }
    setSubmitting(true)
    try {
      const details = Object.values(masterDetailChanges)
      const payloadFields = Object.keys(changed).length > 0 ? changed : undefined
      const payload: ResubmitFlowInstancePayload = {
        fields: payloadFields,
        comment: comment.trim() || undefined,
      }
      if (masterDetailFields.length > 0) {
        payload.request_id = operationRequestId.keyFor(JSON.stringify({
          fields: payloadFields,
          comment: comment.trim(),
          details,
        }))
      }
      if (details.length > 0) {
        payload.details = details
      }
      if (payloadFields || payload.details) {
        const updateTime = recordVersionOverride ?? detail.record?.update_time
        if (typeof updateTime === 'string' && updateTime) {
          payload.record_update_time = updateTime
        }
      }
      let updated: FlowInstanceDetailDTO
      try {
        updated = await resubmitFlowInstance(detail.instance.id, payload)
      } catch (error) {
        if (error instanceof ApiError && error.code === 409) {
          setMasterDetailConflict(asMasterDetailConflict(error.data))
          void masterDetails.reload()
        }
        throw error
      }
      operationRequestId.reset()
      message.success('已重新提交')
      onUpdated(updated)
    } catch (error) {
      message.error(errorMessage(error, '重新提交失败'))
    } finally {
      setSubmitting(false)
    }
  }

  const adoptServerVersion = async () => {
    if (!masterDetailConflict) return
    if (masterDetailConflict.scope === 'master') {
      if (masterDetailConflict.current_update_time) {
        setRecordVersionOverride(masterDetailConflict.current_update_time)
      }
      setMasterDetailConflict(null)
      return
    }
    operationRequestId.reset()
    setMasterDetailChanges({})
    setMasterDetailConflict(null)
    setMasterDetailResetVersion((value) => value + 1)
    await masterDetails.reload()
  }

  return (
    <Modal
      title="重新提交"
      open={open}
      width={620}
      confirmLoading={submitting}
      onOk={() => void submit()}
      onCancel={onCancel}
      destroyOnHidden
    >
      <Form form={form} layout="vertical">
        {editableFields.length > 0 || masterDetailFields.length > 0 ? (
          <FormLayoutRenderer
            ref={layoutRef}
            layout={formLayout}
            renderReference={(reference, title) => runtimeRules.states[reference.lookup_field]?.visible !== false &&
              <LookupLiveReference reference={reference} title={title} form={form} fields={detail.fields} candidates={lookupOptions.options} record={detail.record} />}
            fields={editableFields
              .filter((field) => runtimeRules.states[field.field]?.visible !== false)
              .map((field) => field.field)}
            empty={<div className="v-meta">当前布局未放置可编辑字段。</div>}
            detailFields={masterDetailFields.map(field => field.field)}
            renderField={(fieldCode) => {
              const detailField = masterDetailFields.find(item => item.field === fieldCode)
              if (detailField) {
                const field = detailField
                const relation = masterDetailRelationOf(field, detail.relations)
                if (!relation) return null
                const list = masterDetails.details.find(
                  (item) => item.relation_id === relation.id,
                )
                const permission = effectiveNodeFieldPermission(
                  startFieldPermissions,
                  field.field,
                )
                if (permission === 'H') return null
                return (
                  <MasterDetailEditor
                      instanceId={detail.instance.id}
                    key={relation.id}
                    relationId={relation.id}
                    targetEntityId={relation.target_entity_id}
                    targetEntityName={relation.relation_name || field.label}
                    subtable={relation.subtable_json}
                    list={list}
                    mode="edit"
                    disabled={permission === 'R'}
                    conflict={masterDetailConflict}
                    resetVersion={masterDetailResetVersion}
                    onAdoptServerVersion={adoptServerVersion}
                    onChange={(change) => setMasterDetailChanges((current) => {
                      const next = { ...current }
                      if (change) next[relation.id] = change
                      else delete next[relation.id]
                      return next
                    })}
                    onRefresh={() => {
                      void masterDetails.reload()
                    }}
                  />
                )
              }
                const field = editableFieldByCode.get(fieldCode)
                if (!field || runtimeRules.states[field.field]?.visible === false) return null
                const state = runtimeRules.states[field.field]
                return (
                  <FieldFormItem
                      instanceId={detail.instance.id}
                    key={field.id}
                    field={field}
                    allowedOptions={state?.options}
                    options={lookupOptions.options[field.id]}
                    loading={lookupOptions.loading[field.id]}
                    onLookupMore={lookupOptions.more ? () => void lookupOptions.more?.(field.id) : undefined}
                    lookupHasMore={lookupOptions.hasMore?.[field.id]}
                    onLookupSearch={(keyword) => {
                      void lookupOptions.search(field.id, keyword)
                    }}
                    required={state?.required ?? Boolean(field.validate_json?.required)}
                    hint={state?.hint}
                    disabled={state?.readonly || isComputedField(field)}
                    onLookupSelect={(record) => {
                      const relation = detail.relations.find(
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
          <div className="v-meta">当前表单没有可编辑字段。</div>
        )}
        {runtimeRules.buttonRules.length > 0 && (
          <Space wrap style={{ marginTop: 8 }}>
            {runtimeRules.buttonRules.map((rule) => (
              <Button
                key={rule.id}
                onClick={() => runtimeRules.runButtonClick(rule.id)}
              >
                {rule.name || '执行页面动作'}
              </Button>
            ))}
          </Space>
        )}
        <div className="flow-field-block" style={{ marginTop: 8 }}>
          <label className="flow-field-label">重提说明</label>
          <Input.TextArea
            rows={3}
            value={comment}
            placeholder="说明修改内容或重提原因（可选）"
            onChange={(event) => setComment(event.target.value)}
          />
        </div>
      </Form>
    </Modal>
  )
}

function TransferModal({
  open,
  detail,
  onCancel,
  onUpdated,
}: {
  open: boolean
  detail: FlowInstanceDetailDTO
  onCancel: () => void
  onUpdated: (detail: FlowInstanceDetailDTO) => void
}) {
  const { message } = App.useApp()
  const [users, setUsers] = useState<UserOption[]>([])
  const [taskId, setTaskId] = useState<number>()
  const [toUid, setToUid] = useState<number>()
  const [comment, setComment] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const openTasks = useMemo(
    () => detail.current_tasks.filter((task) => task.status === 0),
    [detail.current_tasks],
  )

  useEffect(() => {
    if (!open) {
      return
    }
    setTaskId(openTasks[0]?.id)
    setToUid(undefined)
    setComment('')
    fetchUsers()
      .then((result) => setUsers(result.list))
      .catch(() => setUsers([]))
  }, [open, openTasks])

  const submit = async () => {
    if (!taskId) {
      message.warning('请选择要转办的待办任务')
      return
    }
    if (!toUid) {
      message.warning('请选择转办接收人')
      return
    }
    setSubmitting(true)
    try {
      const updated = await transferFlowInstance(detail.instance.id, {
        task_id: taskId,
        to_uid: toUid,
        comment: comment.trim() || undefined,
      })
      message.success('已转办')
      onUpdated(updated)
    } catch (error) {
      message.error(errorMessage(error, '转办失败'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      title="转办任务"
      open={open}
      confirmLoading={submitting}
      onOk={() => void submit()}
      onCancel={onCancel}
      destroyOnHidden
    >
      <div className="flow-field-block" style={{ marginBottom: 12 }}>
        <label className="flow-field-label">待办任务</label>
        <Select
          style={{ width: '100%' }}
          value={taskId}
          placeholder="选择待办任务"
          options={openTasks.map((task) => ({
            value: task.id,
            label: `${task.node_name}（当前处理人：${task.assignee_name || `#${task.assignee_uid}`}）`,
          }))}
          onChange={(value: number) => setTaskId(value)}
        />
      </div>
      <div className="flow-field-block" style={{ marginBottom: 12 }}>
        <label className="flow-field-label">转办给</label>
        <Select
          showSearch
          optionFilterProp="label"
          style={{ width: '100%' }}
          value={toUid}
          placeholder="选择接收人"
          options={users.map((user) => ({
            value: user.id,
            label: `${user.nickname || user.username}（${user.username}）`,
          }))}
          onChange={(value: number) => setToUid(value)}
        />
      </div>
      <div className="flow-field-block">
        <label className="flow-field-label">转办说明</label>
        <Input.TextArea
          rows={3}
          value={comment}
          placeholder="转办说明（可选）"
          onChange={(event) => setComment(event.target.value)}
        />
      </div>
    </Modal>
  )
}
