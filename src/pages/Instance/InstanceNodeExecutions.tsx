import { useMemo, useState } from 'react'
import { App, Button, Input, Modal, Radio, Tag } from 'antd'

import type {
  FlowInstanceDetailDTO,
  FlowNodeExecutionDTO,
  RetryFlowNodeExecutionPayload,
} from '../../api/workflow'
import { retryFlowNodeExecution } from '../../api/workflow'
import Icon from '../../components/icons'
import { errorMessage } from '../../utils/error'
import { formatDateTime } from '../../utils/format'

const EXECUTION_STATUS: Record<
  FlowNodeExecutionDTO['status'],
  { text: string; color: string }
> = {
  pending: { text: '待执行', color: 'default' },
  running: { text: '执行中', color: 'processing' },
  waiting: { text: '等待中', color: 'warning' },
  completed: { text: '已完成', color: 'success' },
  failed: { text: '执行失败', color: 'error' },
  uncertain: { text: '结果不确定', color: 'warning' },
  canceled: { text: '已取消', color: 'default' },
}

const BRANCH_STATUS: Record<string, { text: string; color: string }> = {
  active: { text: '流转中', color: 'processing' },
  waiting: { text: '等待任务', color: 'warning' },
  completed: { text: '已完成', color: 'success' },
  canceled: { text: '已取消', color: 'default' },
}

export default function InstanceNodeExecutions({
  detail,
  onUpdated,
}: {
  detail: FlowInstanceDetailDTO
  onUpdated: (detail: FlowInstanceDetailDTO) => void
}) {
  const { message } = App.useApp()
  const [retryingId, setRetryingId] = useState<number>()
  const [uncertain, setUncertain] = useState<FlowNodeExecutionDTO | null>(null)
  const [resolution, setResolution] = useState<'retry' | 'completed'>('retry')
  const [note, setNote] = useState('')
  const branches = detail.branches || []
  const forkBatches = detail.fork_batches || []
  const joinArrivals = detail.join_arrivals || []
  const executions = detail.node_executions || []
  const nodeNameByKey = useMemo(
    () => new Map(detail.nodes.map((node) => [node.node_key, node.name])),
    [detail.nodes],
  )

  const runRetry = async (
    execution: FlowNodeExecutionDTO,
    payload: RetryFlowNodeExecutionPayload = {},
  ) => {
    setRetryingId(execution.id)
    try {
      const updated = await retryFlowNodeExecution(
        detail.instance.id,
        execution.id,
        payload,
      )
      onUpdated(updated)
      message.success(
        payload.resolution === 'completed'
          ? '已按对账结果确认节点完成'
          : '节点已安全重试',
      )
      setUncertain(null)
      setNote('')
      setResolution('retry')
    } catch (error) {
      message.error(errorMessage(error, '节点重试失败'))
    } finally {
      setRetryingId(undefined)
    }
  }

  const requestRetry = (execution: FlowNodeExecutionDTO) => {
    if (execution.status === 'uncertain') {
      setResolution('retry')
      setNote('')
      setUncertain(execution)
      return
    }
    void runRetry(execution)
  }

  const closeUncertain = () => {
    if (retryingId) return
    setUncertain(null)
    setNote('')
  }

  if (branches.length === 0 && executions.length === 0) {
    return null
  }

  return (
    <section className="v-panel">
      <div className="v-panel-head">
        节点执行与分支
        <span className="v-meta" style={{ marginLeft: 'auto', fontWeight: 400 }}>
          {executions.length} 次执行 · {branches.length} 条分支
        </span>
      </div>

      {executions.length === 0 ? (
        <div className="v-meta">当前实例没有异步或可重试节点执行记录。</div>
      ) : (
        <div className="flow-execution-list">
          {executions.map((execution) => {
            const status = EXECUTION_STATUS[execution.status] || {
              text: execution.status,
              color: 'default',
            }
            const retryable =
              detail.instance.status === 1 &&
              ['failed', 'uncertain'].includes(execution.status)
            return (
              <div key={execution.id} className="flow-execution-row">
                <div className="flow-execution-main">
                  <div className="flow-execution-title">
                    <strong>
                      {nodeNameByKey.get(execution.node_key) || execution.node_key}
                    </strong>
                    <Tag color={status.color}>{status.text}</Tag>
                    <span className="v-meta">
                      分支 #{execution.branch_id || '—'} · 第 {execution.round_no} 轮 · 尝试{' '}
                      {execution.attempts} 次
                    </span>
                  </div>
                  {execution.target_entity_id > 0 && (
                    <div className="v-meta">
                      目标：实体 #{execution.target_entity_id} / 记录 #
                      {execution.target_record_id || '—'}
                    </div>
                  )}
                  {execution.child_instance_id > 0 && (
                    <div className="v-meta">
                      关联子流程实例 #{execution.child_instance_id}
                    </div>
                  )}
                  {(execution.due_at || execution.timing_mode) && (
                    <div className="v-meta">
                      {execution.child_instance_id > 0 ? '子流程等待' : '计划到期'}：
                      {execution.due_at
                        ? formatDateTime(execution.due_at)
                        : execution.timing_mode}
                      {execution.status === 'waiting' &&
                        (execution.child_instance_id > 0
                          ? execution.remaining_seconds > 0
                            ? ` · 超时 ${execution.remaining_seconds} 秒`
                            : ' · 不设超时'
                          : ` · 剩余 ${execution.remaining_seconds} 秒`)}
                    </div>
                  )}
                  {execution.pause_started_at && (
                    <div className="v-meta">
                      计时暂停于 {formatDateTime(execution.pause_started_at)}
                    </div>
                  )}
                  {execution.result_summary && (
                    <div className="flow-execution-result">{execution.result_summary}</div>
                  )}
                  {execution.error_summary && (
                    <div className="flow-execution-error">
                      <Icon name="error" size={13} />
                      <span>{execution.error_summary}</span>
                    </div>
                  )}
                  {execution.reconciliation_note && (
                    <div className="v-meta">
                      对账说明：{execution.reconciliation_note}
                      {execution.reconciled_time
                        ? ` · ${formatDateTime(execution.reconciled_time)}`
                        : ''}
                    </div>
                  )}
                  {execution.finish_time && (
                    <div className="v-meta">
                      完成于 {formatDateTime(execution.finish_time)}
                    </div>
                  )}
                </div>
                {retryable && (
                  <Button
                    size="small"
                    loading={retryingId === execution.id}
                    icon={<Icon name="refresh" size={13} />}
                    onClick={() => requestRetry(execution)}
                  >
                    {execution.status === 'uncertain' ? '对账' : '重试'}
                  </Button>
                )}
              </div>
            )
          })}
        </div>
      )}

      {branches.length > 0 && (
        <div className="flow-branch-list">
          {forkBatches.map((batch) => {
            const arrived = joinArrivals.filter(
              (arrival) => arrival.fork_batch_id === batch.id,
            ).length
            return (
              <div key={`batch-${batch.id}`} className="flow-branch-row">
                <span>并行批次 #{batch.id}</span>
                <Tag
                  color={
                    batch.status === 'completed'
                      ? 'success'
                      : batch.status === 'canceled'
                        ? 'default'
                        : 'processing'
                  }
                >
                  {batch.status === 'completed'
                    ? '已汇合'
                    : batch.status === 'canceled'
                      ? '已取消'
                      : '等待全部完成'}
                </Tag>
                <span className="v-meta">
                  {nodeNameByKey.get(batch.fork_node_key) || batch.fork_node_key}
                  {' → '}
                  {nodeNameByKey.get(batch.join_node_key) || batch.join_node_key}
                </span>
                <span className="v-meta">
                  已到达 {arrived}/{batch.required_count}
                  {batch.finish_time
                    ? ` · ${formatDateTime(batch.finish_time)}`
                    : ''}
                </span>
              </div>
            )
          })}
          {branches.map((branch) => {
            const meta = BRANCH_STATUS[branch.status] || {
              text: branch.status,
              color: 'default',
            }
            return (
              <div key={branch.id} className="flow-branch-row">
                <span>分支 #{branch.id}</span>
                {branch.fork_batch_id > 0 && (
                  <span className="v-meta">
                    批次 #{branch.fork_batch_id} · 第 {branch.branch_no || '—'} 支
                  </span>
                )}
                <Tag color={meta.color}>{meta.text}</Tag>
                <span className="v-meta">
                  当前节点：{nodeNameByKey.get(branch.node_key) || branch.node_key || '—'}
                </span>
                {branch.arrived_at && (
                  <span className="v-meta">到达 {formatDateTime(branch.arrived_at)}</span>
                )}
              </div>
            )
          })}
        </div>
      )}

      <Modal
        title="不确定结果对账"
        open={Boolean(uncertain)}
        okText="确认并继续"
        cancelText="取消"
        confirmLoading={Boolean(retryingId)}
        onOk={() => {
          if (!note.trim()) {
            message.warning('请填写对账说明')
            return
          }
          if (uncertain) {
            void runRetry(uncertain, {
              confirm_uncertain: true,
              reconciliation_note: note.trim(),
              resolution,
            })
          }
        }}
        onCancel={closeUncertain}
        destroyOnHidden
      >
        <div className="flow-field-block">
          <label className="flow-field-label">对账结论</label>
          <Radio.Group
            value={resolution}
            onChange={(event) => setResolution(event.target.value as 'retry' | 'completed')}
          >
            <Radio value="retry">确认目标尚未写入，允许重试</Radio>
            <Radio value="completed">确认目标已经写入，直接标记完成</Radio>
          </Radio.Group>
        </div>
        <div className="flow-field-block" style={{ marginTop: 12 }}>
          <label className="flow-field-label">对账说明</label>
          <Input.TextArea
            rows={3}
            value={note}
            placeholder="填写核对依据、目标记录状态或人工确认信息"
            onChange={(event) => setNote(event.target.value)}
          />
        </div>
      </Modal>
    </section>
  )
}
