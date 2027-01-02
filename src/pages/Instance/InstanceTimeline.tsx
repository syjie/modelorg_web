import { Tag } from 'antd'

import type {
  FlowCcDTO,
  FlowCommentDTO,
  FlowInstanceDTO,
  FlowLogDTO,
  FlowNodeExecutionDTO,
  FlowNodeDTO,
  FlowNodeType,
  FlowTaskDTO,
} from '../../api/workflow'
import Icon, { type IconName } from '../../components/icons'
import {
  FLOW_COMMENT_ACTION_TEXT,
  FLOW_NODE_TYPE_META,
  FLOW_TASK_STATUS_META,
} from '../../utils/flowStatus'
import { formatDateTime } from '../../utils/format'

const NODE_ICON: Record<FlowNodeType, IconName> = {
  start: 'play_arrow',
  approval: 'task_alt',
  handle: 'assignment',
  cc: 'mail',
  condition: 'account_tree',
  update_data: 'edit',
  parallel_fork: 'account_tree',
  parallel_join: 'link',
  delay: 'history',
  subflow: 'account_tree',
  external_request: 'link',
  end: 'check_circle',
}

const LOG_ACTION_TEXT: Record<string, string> = {
  create: '创建',
  finish: '流程办结',
  submit: '提交',
  approve: '同意',
  reject: '驳回',
  withdraw: '撤回',
  close: '关闭',
  pause: '暂停',
  resume: '恢复',
  urge: '催办',
  transfer: '转办',
  resubmit: '重提',
  cc: '抄送',
  condition: '条件判断',
  parallel_fork: '进入并行分叉',
  parallel_join: '完成并行汇合',
  parallel_cancel: '并行分支随驳回撤销',
}

type NodeState = 'done' | 'current' | 'error' | 'pending' | 'skipped' | 'unrecorded'

function resolveNodeState(
  node: FlowNodeDTO,
  instance: FlowInstanceDTO,
  nodeTasks: FlowTaskDTO[],
  ccs: FlowCcDTO[],
  executions: FlowNodeExecutionDTO[],
  activeNodeKeys: string[],
  completedConditions: Set<string>,
): NodeState {
  const currentKeys =
    activeNodeKeys.length > 0
      ? activeNodeKeys
      : [instance.current_node_key].filter(Boolean)
  if (
    instance.status === 1 &&
    currentKeys.includes(node.node_key)
  ) {
    return 'current'
  }
  if (nodeTasks.some((task) => task.status === 3)) {
    return 'error'
  }
  if (node.type === 'end' && instance.status === 2) {
    return 'done'
  }
  if (node.type === 'condition') {
    if (completedConditions.has(node.node_key)) return 'done'
    // Older instances may not have recorded traversed conditions; avoid claiming they ran.
    if (instance.status === 2) return 'unrecorded'
  }
  if (node.type === 'start' && instance.status !== 0) {
    return 'done'
  }
  if (node.type === 'cc' && ccs.some((cc) => cc.node_key === node.node_key)) {
    return 'done'
  }
  const nodeExecutions = executions.filter(
    (execution) => execution.node_key === node.node_key,
  )
  if (nodeExecutions.some((execution) => execution.status === 'completed')) {
    return 'done'
  }
  if (
    nodeExecutions.some((execution) =>
      ['running', 'pending', 'waiting', 'failed', 'uncertain'].includes(execution.status),
    )
  ) {
    return 'current'
  }
  if (nodeTasks.some((task) => task.status === 2) && nodeTasks.every((task) => [2, 4, 5].includes(task.status))) {
    return 'done'
  }
  if (instance.status === 2 && nodeTasks.length === 0 && (node.type === 'approval' || node.type === 'handle')) {
    return 'skipped'
  }
  return 'pending'
}

function nodeStateText(state: NodeState, instance: FlowInstanceDTO): string {
  if (state === 'current') {
    return instance.paused ? '当前（已暂停）' : '当前节点'
  }
  if (state === 'done') {
    return '已完成'
  }
  if (state === 'error') {
    return '已驳回'
  }
  if (state === 'skipped') return '已跳过'
  if (state === 'unrecorded') return '未记录'
  return '待处理'
}

export function InstanceProgress({
  instance,
  nodes,
  tasks,
  ccs,
  executions = [],
  activeNodeKeys = [],
  logs = [],
}: {
  instance: FlowInstanceDTO
  nodes: FlowNodeDTO[]
  tasks: FlowTaskDTO[]
  ccs?: FlowCcDTO[]
  executions?: FlowNodeExecutionDTO[]
  activeNodeKeys?: string[]
  logs?: FlowLogDTO[]
}) {
  const lastResubmit = Math.max(0, ...logs.filter((log) => log.action === 'resubmit').map((log) => timeValue(log.create_time)))
  const completedConditions = new Set(logs.filter((log) =>
    log.action === 'condition' && timeValue(log.create_time) >= lastResubmit,
  ).map(log => log.node_key))
  const ccList = (ccs || []).filter((cc) => timeValue(cc.create_time) >= lastResubmit)
  const currentExecutions = executions.filter((execution) => timeValue(execution.create_time) >= lastResubmit)
  const taskRound = (task: FlowTaskDTO) => task.round ?? (timeValue(task.create_time) >= lastResubmit ? instance.version : 1)

  const sortedNodes = [...nodes].sort((left, right) => left.sort - right.sort)
  if (sortedNodes.length === 0) {
    return <div className="v-meta">暂无流程节点信息</div>
  }

  return (
    <div className="flow-progress">
      {sortedNodes.map((node, index) => {
        const nodeTasks = tasks.filter((task) => task.node_key === node.node_key)
        const state = resolveNodeState(
          node,
          instance,
          nodeTasks.filter((task) => taskRound(task) === instance.version),
          ccList,
          currentExecutions,
          activeNodeKeys,
          completedConditions,
        )
        const typeMeta = FLOW_NODE_TYPE_META[node.type]
        return (
          <div key={node.node_key} className={`flow-progress-item is-${state}`}>
            <div className="flow-progress-rail">
              <span className="flow-progress-dot">
                <Icon name={NODE_ICON[node.type]} size={13} />
              </span>
              {index < sortedNodes.length - 1 && <span className="flow-progress-line" />}
            </div>
            <div className="flow-progress-content">
              <div className="flow-progress-head">
                <span className="flow-progress-name">{node.name}</span>
                <Tag className={`v-tag ${typeMeta.tagClass}`}>{typeMeta.text}</Tag>
                <span className={`flow-progress-state is-${state}`}>
                  {nodeStateText(state, instance)}
                </span>
              </div>
              {node.type === 'start' && (
                <div className="v-meta">
                  发起人：{instance.applicant_name || `#${instance.applicant_uid}`} ·{' '}
                  {formatDateTime(instance.create_time)}
                </div>
              )}
              {state === 'unrecorded' && <div className="v-meta">本轮无条件判断执行记录</div>}
              {node.type === 'condition' && (
                <div className="v-meta">
                  {node.condition_json
                    ? `条件字段：${node.condition_json.field} ${node.condition_json.op} ${String(
                        node.condition_json.value ?? '',
                      )}`
                    : '未配置条件'}
                </div>
              )}
              {[...nodeTasks].sort((a, b) => taskRound(b) - taskRound(a) || a.id - b.id).map((task, index, ordered) => {
                const round = taskRound(task)
                const showRound = instance.version > 1 && (index === 0 || taskRound(ordered[index - 1]) !== round)
                const taskMeta =
                  node.type === 'handle' && task.status === 2
                    ? { text: '已完成', tagClass: 'v-tag-green' }
                    : FLOW_TASK_STATUS_META[task.status] || FLOW_TASK_STATUS_META[0]
                return (
                  <div key={task.id} className="flow-task-row">
                    {showRound && <div className="v-meta">第 {round} 轮{round === instance.version ? '（本轮）' : '（历史）'}</div>}
                    <div className="flow-task-main">
                      <span className="flow-task-assignee">
                        {task.assignee_name || `用户 #${task.assignee_uid}`}
                      </span>
                      <Tag className={`v-tag ${taskMeta.tagClass}`}>{taskMeta.text}</Tag>
                      {task.urged_count > 0 && (
                        <span className="v-meta">已催办 {task.urged_count} 次</span>
                      )}
                      {task.due_time && (
                        <span className="v-meta">截止 {formatDateTime(task.due_time)}</span>
                      )}
                      {task.handle_time && (
                        <span className="v-meta">处理于 {formatDateTime(task.handle_time)}</span>
                      )}
                    </div>
                    {task.comment && <div className="flow-task-comment">{task.comment}</div>}
                  </div>
                )
              })}
              {node.type === 'cc' && nodeTasks.length === 0 && (
                <div className="v-meta">到达该节点时向抄送人发送通知</div>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

interface ActivityItem {
  key: string
  time: string
  user: string
  action: string
  content: string
  kind: 'comment' | 'log'
}

function timeValue(value: string): number {
  const parsed = new Date(value).getTime()
  return Number.isNaN(parsed) ? 0 : parsed
}

export function ActivityTimeline({
  comments,
  logs,
  nodes = [],
}: {
  comments: FlowCommentDTO[]
  logs: FlowLogDTO[]
  nodes?: FlowNodeDTO[]
}) {
  const nodeTypeByKey = new Map(nodes.map((node) => [node.node_key, node.type]))
  const actionText = (
    action: string,
    fallback: Record<string, string>,
    nodeKey: string,
  ) => {
    if (action === 'approve' && nodeTypeByKey.get(nodeKey) === 'handle') {
      return '办理完成'
    }
    return fallback[action] || action
  }
  const pairedComments = new Map<string, number>()
  const eventKey = (event: FlowCommentDTO | FlowLogDTO) =>
    JSON.stringify([event.uid, event.action, event.node_key, event.content, event.create_time])
  for (const comment of comments) {
    const key = eventKey(comment)
    pairedComments.set(key, (pairedComments.get(key) || 0) + 1)
  }
  const distinctLogs = logs.filter((log) => {
    const key = eventKey(log)
    const count = pairedComments.get(key) || 0
    if (count === 0) return true
    pairedComments.set(key, count - 1)
    return false
  })
  const items: ActivityItem[] = [
    ...comments.map((comment) => ({
      key: `comment-${comment.id}`,
      time: comment.create_time,
      user: comment.user_name || `用户 #${comment.uid}`,
      action: actionText(
        comment.action,
        FLOW_COMMENT_ACTION_TEXT,
        comment.node_key,
      ),
      content: comment.content,
      kind: 'comment' as const,
    })),
    ...distinctLogs.map((log) => ({
      key: `log-${log.id}`,
      time: log.create_time,
      user: log.user_name || `用户 #${log.uid}`,
      action: actionText(log.action, LOG_ACTION_TEXT, log.node_key),
      content: log.content,
      kind: 'log' as const,
    })),
  ].sort((left, right) => timeValue(right.time) - timeValue(left.time))

  if (items.length === 0) {
    return <div className="v-meta">暂无评论与操作日志</div>
  }

  return (
    <div className="flow-activity-list">
      {items.map((item) => (
        <div key={item.key} className="flow-activity-item">
          <span className={`flow-activity-dot is-${item.kind}`} />
          <div className="flow-activity-body">
            <div className="flow-activity-head">
              <span className="flow-activity-user">{item.user}</span>
              <Tag className={`v-tag ${item.kind === 'comment' ? 'v-tag-blue' : ''}`}>
                {item.action}
              </Tag>
              <span className="v-meta">{formatDateTime(item.time)}</span>
            </div>
            <div className="flow-activity-content">{item.content || '—'}</div>
          </div>
        </div>
      ))}
    </div>
  )
}
