import type {
  FlowCommentAction,
  FlowDefinitionStatus,
  FlowInstanceStatus,
  FlowNodeType,
  FlowTaskStatus,
} from '../api/workflow'

export const FLOW_DEFINITION_STATUS_META: Record<
  FlowDefinitionStatus,
  { text: string; tagClass: string }
> = {
  0: { text: '草稿', tagClass: '' },
  1: { text: '已发布', tagClass: 'v-tag-green' },
  2: { text: '已下架', tagClass: 'v-tag-orange' },
}

export const FLOW_INSTANCE_STATUS_META: Record<
  FlowInstanceStatus,
  { text: string; tagClass: string }
> = {
  0: { text: '草稿', tagClass: '' },
  1: { text: '审批中', tagClass: 'v-tag-orange' },
  2: { text: '已通过', tagClass: 'v-tag-green' },
  3: { text: '已退审', tagClass: 'v-tag-red' },
  4: { text: '已关闭', tagClass: '' },
}

export const FLOW_TASK_STATUS_META: Record<
  FlowTaskStatus,
  { text: string; tagClass: string }
> = {
  0: { text: '待处理', tagClass: 'v-tag-orange' },
  1: { text: '等待', tagClass: '' },
  2: { text: '已通过', tagClass: 'v-tag-green' },
  3: { text: '已驳回', tagClass: 'v-tag-red' },
  4: { text: '已转办', tagClass: '' },
}

export const FLOW_NODE_TYPE_META: Record<
  FlowNodeType,
  { text: string; tagClass: string }
> = {
  start: { text: '开始', tagClass: 'v-tag-blue' },
  approval: { text: '审批', tagClass: 'v-tag-orange' },
  handle: { text: '办理', tagClass: 'v-tag-orange' },
  cc: { text: '抄送', tagClass: 'v-tag-blue' },
  condition: { text: '条件', tagClass: 'v-tag-purple' },
  update_data: { text: '数据更新', tagClass: 'v-tag-blue' },
  parallel_fork: { text: '并行分叉', tagClass: 'v-tag-purple' },
  parallel_join: { text: '并行汇合', tagClass: 'v-tag-purple' },
  delay: { text: '延时', tagClass: 'v-tag-blue' },
  subflow: { text: '子流程', tagClass: 'v-tag-purple' },
  external_request: { text: '外部请求', tagClass: 'v-tag-blue' },
  end: { text: '结束', tagClass: 'v-tag-green' },
}

export const FLOW_COMMENT_ACTION_TEXT: Record<FlowCommentAction, string> = {
  approve: '同意',
  reject: '驳回',
  comment: '评论',
  transfer: '转办',
  resubmit: '重提',
  withdraw: '撤回',
  close: '关闭',
}

export const FLOW_APPROVER_TYPE_LABEL = {
  user: '指定用户',
  role: '指定角色',
  dept_leader: '指定部门负责人',
  initiator_dept_leader: '发起人部门负责人',
} as const
