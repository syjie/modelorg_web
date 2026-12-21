import { useEffect, useMemo, useState } from 'react'
import { App, Button, Form, Input, Modal, Popconfirm, Select, Space } from 'antd'

import type { RecordRow } from '../../api/entity'
import type { UserOption } from '../../api/system'
import { fetchUsers } from '../../api/system'
import type { EntityFieldDTO } from '../../api/entity'
import type { FlowInstanceDetailDTO } from '../../api/workflow'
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
import { isFormEditableField } from '../../components/fields/types'
import type { OptionItem } from '../../components/fields/useOptions'
import Icon from '../../components/icons'
import { useAuthStore } from '../../store/auth'
import { errorMessage } from '../../utils/error'

export interface InstanceActionPanelProps {
  detail: FlowInstanceDetailDTO
  lookupOptions: Record<number, OptionItem[]>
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
  const user = useAuthStore((state) => state.user)
  const { permissions, instance } = detail
  const [opinion, setOpinion] = useState('')
  const [acting, setActing] = useState<string | null>(null)
  const [pauseOpen, setPauseOpen] = useState(false)
  const [pauseReason, setPauseReason] = useState('')
  const [closeOpen, setCloseOpen] = useState(false)
  const [closeReason, setCloseReason] = useState('')
  const [resubmitOpen, setResubmitOpen] = useState(false)
  const [transferOpen, setTransferOpen] = useState(false)
  const [commentText, setCommentText] = useState('')

  const currentTask = useMemo(() => {
    const openTasks = detail.current_tasks.filter((task) => task.status === 0 && task.is_current)
    const mine = user ? openTasks.find((task) => task.assignee_uid === user.uid) : undefined
    return mine || openTasks[0] || detail.current_tasks.find((task) => task.status === 0)
  }, [detail.current_tasks, user])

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
      const updated = await approveFlowTask(instance.id, currentTask.id, {
        comment: opinion.trim() || undefined,
      })
      onUpdated(updated)
      setOpinion('')
      message.success('已同意')
    })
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

  const handleSubmitDraft = () => {
    void run('submit', async () => {
      const updated = await submitFlowInstance(instance.id)
      onUpdated(updated)
      message.success('已提交审批')
    })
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

  const showOpinion = permissions.can_approve || permissions.can_reject || permissions.can_withdraw
  const showResume = instance.paused && (permissions.can_pause || permissions.can_close)
  const hasAction =
    instance.status === 0 ||
    permissions.can_approve ||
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
            placeholder="审批意见（可选，同意/驳回/撤回时一并记录）"
            onChange={(event) => setOpinion(event.target.value)}
            style={{ marginBottom: 10 }}
          />
        )}
        <Space wrap>
          {instance.status === 0 && (
            <Button type="primary" loading={acting === 'submit'} onClick={handleSubmitDraft}>
              提交审批
            </Button>
          )}
          {permissions.can_approve && (
            <Button
              type="primary"
              loading={acting === 'approve'}
              disabled={instance.paused || !currentTask}
              onClick={handleApprove}
            >
              同意
            </Button>
          )}
          {permissions.can_reject && (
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
  lookupOptions: Record<number, OptionItem[]>
  onCancel: () => void
  onUpdated: (detail: FlowInstanceDetailDTO) => void
}) {
  const { message } = App.useApp()
  const [form] = Form.useForm<Record<string, any>>()
  const [comment, setComment] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [initialValues, setInitialValues] = useState<Record<string, any>>({})
  const editableFields = useMemo(
    () => detail.fields.filter((field) => field.status === 1 && isFormEditableField(field)),
    [detail.fields],
  )

  useEffect(() => {
    if (!open) {
      return
    }
    const initial = buildResubmitValues(editableFields, detail.record)
    setInitialValues(initial)
    setComment('')
    form.resetFields()
    form.setFieldsValue(initial)
  }, [open, editableFields, detail.record, form])

  const submit = async () => {
    let values: Record<string, any>
    try {
      values = await form.validateFields()
    } catch {
      return
    }
    const changed: Record<string, unknown> = {}
    for (const field of editableFields) {
      if (JSON.stringify(values[field.field]) !== JSON.stringify(initialValues[field.field])) {
        changed[field.field] = values[field.field]
      }
    }
    setSubmitting(true)
    try {
      const updated = await resubmitFlowInstance(detail.instance.id, {
        fields: Object.keys(changed).length > 0 ? changed : undefined,
        comment: comment.trim() || undefined,
      })
      message.success('已重新提交')
      onUpdated(updated)
    } catch (error) {
      message.error(errorMessage(error, '重新提交失败'))
    } finally {
      setSubmitting(false)
    }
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
        {editableFields.length > 0 ? (
          <div className="form-grid">
            {editableFields.map((field) => (
              <FieldFormItem key={field.id} field={field} options={lookupOptions[field.id]} />
            ))}
          </div>
        ) : (
          <div className="v-meta">当前表单没有可编辑字段。</div>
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
