import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import type {
  FlowInstanceDTO,
  FlowNodeDTO,
  FlowTaskDTO,
  FlowCommentDTO,
  FlowLogDTO,
} from '../../api/workflow'
import { ActivityTimeline, InstanceProgress } from './InstanceTimeline'

const instance = {
  id: 101,
  flow_id: 20,
  entity_id: 12,
  record_id: 88,
  title: '并行实例',
  status: 1,
  current_node_key: 'fork',
  applicant_uid: 1,
  applicant_dept_id: 3,
  paused: false,
  pause_reason: '',
  version: 1,
  create_time: '2026-12-20T10:00:00+08:00',
  update_time: '2026-12-20T10:00:00+08:00',
} as FlowInstanceDTO

const node = (
  nodeKey: string,
  name: string,
  type: FlowNodeDTO['type'],
  sort: number,
): FlowNodeDTO => ({
  node_key: nodeKey,
  name,
  type,
  sort,
})

describe('InstanceProgress 并行活动节点', () => {
  afterEach(cleanup)

  it('同时把多个活动分支节点标为当前节点', () => {
    render(
      <InstanceProgress
        instance={instance}
        nodes={[
          node('start', '开始', 'start', 1),
          node('fork', '并行分叉', 'parallel_fork', 2),
          node('branch_a', '分支 A', 'approval', 3),
          node('branch_b', '分支 B', 'approval', 4),
          node('join', '全部汇合', 'parallel_join', 5),
          node('end', '结束', 'end', 6),
        ]}
        tasks={[]}
        activeNodeKeys={['branch_a', 'branch_b']}
      />,
    )

    expect(
      screen.getByText('分支 A').closest('.flow-progress-item')?.className,
    ).toContain('is-current')
    expect(
      screen.getByText('分支 B').closest('.flow-progress-item')?.className,
    ).toContain('is-current')
    expect(
      screen.getByText('全部汇合').closest('.flow-progress-item')?.className,
    ).toContain('is-pending')
  })

  it('存在活动分支时不再使用旧当前节点字段', () => {
    render(
      <InstanceProgress
        instance={{ ...instance, current_node_key: 'branch_b' }}
        nodes={[
          node('start', '开始', 'start', 1),
          node('fork', '并行分叉', 'parallel_fork', 2),
          node('branch_a', '分支 A', 'approval', 3),
          node('branch_b', '分支 B', 'approval', 4),
          node('join', '全部汇合', 'parallel_join', 5),
          node('end', '结束', 'end', 6),
        ]}
        tasks={[]}
        activeNodeKeys={['branch_a']}
      />,
    )

    expect(
      screen.getByText('分支 A').closest('.flow-progress-item')?.className,
    ).toContain('is-current')
    expect(
      screen.getByText('分支 B').closest('.flow-progress-item')?.className,
    ).not.toContain('is-current')
  })
})

describe('驳回重提后的流程进度', () => {
  afterEach(cleanup)

  it('当前轮审批完成，保留之前轮次的驳回意见', () => {
    const baseTask: FlowTaskDTO = {
      id: 10, instance_id: instance.id, node_key: 'approval',
      node_name: '采购审批', assignee_uid: 1, status: 3,
      comment: '请补充用途', urged_count: 0, is_current: false,
      create_time: instance.create_time, update_time: instance.update_time, round: 1,
    }
    render(<InstanceProgress instance={{ ...instance, status: 2, version: 2, current_node_key: 'end' }}
      nodes={[node('approval', '采购审批', 'approval', 1), node('end', '结束', 'end', 2)]}
      tasks={[baseTask, { ...baseTask, id: 11, status: 2, comment: '同意采购', round: 2 }]} />)
    expect(screen.getByText('采购审批').closest('.flow-progress-item')?.className).toContain('is-done')
    expect(screen.getByText('第 1 轮（历史）')).toBeTruthy()
    expect(screen.getByText('请补充用途')).toBeTruthy()
    expect(screen.getByText('第 2 轮（本轮）')).toBeTruthy()
  })

  it('展示审批意见与同一操作日志一次，并翻译办结动作', () => {
    const comment: FlowCommentDTO = {
      id: 1, instance_id: instance.id, task_id: 10, node_key: 'approval',
      uid: 1, action: 'approve', content: '同意采购', create_time: instance.create_time,
    }
    const log: FlowLogDTO = {
      id: 10, instance_id: instance.id, node_key: 'approval',
      uid: 1, action: 'approve', content: comment.content, create_time: comment.create_time,
    }
    render(<ActivityTimeline comments={[comment]} logs={[log, { ...log, id: 11, action: 'finish', content: '流程已办结' }]} />)
    expect(screen.getAllByText('同意采购')).toHaveLength(1)
    expect(screen.getByText('流程办结')).toBeTruthy()
  })
})
