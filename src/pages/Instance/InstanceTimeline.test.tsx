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

  it('办结时未派发当前轮审批任务的节点显示已跳过，历史驳回仍保留', () => {
    const historical: FlowTaskDTO = {
      id: 9, instance_id: instance.id, node_key: 'review', node_name: '复核',
      assignee_uid: 1, status: 3, comment: '历史驳回意见', urged_count: 0,
      is_current: false, create_time: instance.create_time, update_time: instance.update_time, round: 1,
    }
    render(<InstanceProgress
      instance={{ ...instance, status: 2, version: 2, current_node_key: 'end' }}
      nodes={[node('review', '复核', 'approval', 1), node('end', '结束', 'end', 2)]}
      tasks={[historical]}
    />)
    const item = screen.getByText('复核').closest('.flow-progress-item')
    expect(item?.className).toContain('is-skipped')
    expect(item?.querySelector('.flow-progress-state')?.textContent).toBe('已跳过')
    expect(screen.getByText('历史驳回意见')).toBeTruthy()
  })

  it('审批进行中依实际条件判断日志显示已完成，未到达的审批保持待处理', () => {
    const log: FlowLogDTO = {
      id: 10, instance_id: instance.id, node_key: 'condition',
      uid: 1, action: 'condition', content: '条件判断完成', create_time: instance.create_time,
    }
    render(<InstanceProgress
      instance={{ ...instance, current_node_key: 'review' }}
      nodes={[node('condition', '金额判断', 'condition', 1), node('review', '复核', 'approval', 2),
        node('other', '其他审批', 'approval', 3)]}
      tasks={[]} logs={[log]}
    />)
    expect(screen.getByText('金额判断').closest('.flow-progress-item')?.className).toContain('is-done')
    expect(screen.getByText('其他审批').closest('.flow-progress-item')?.className).toContain('is-pending')
    expect(screen.getByText('复核').closest('.flow-progress-item')?.className).toContain('is-current')
  })

  it('新一轮重提不会把历史条件判断当作当前轮完成', () => {
    const log: FlowLogDTO = {
      id: 10, instance_id: instance.id, node_key: 'condition',
      uid: 1, action: 'condition', content: '条件判断完成', create_time: instance.create_time,
    }
    render(<InstanceProgress instance={{ ...instance, version: 2, current_node_key: 'review' }}
      nodes={[node('condition', '金额判断', 'condition', 1), node('review', '复核', 'approval', 2)]}
      tasks={[]} logs={[log, { ...log, id: 11, action: 'resubmit', node_key: 'review', create_time: '2026-12-20T11:00:00+08:00' }]} />)
    expect(screen.getByText('金额判断').closest('.flow-progress-item')?.className).toContain('is-pending')
  })

  it('历史办结实例没有条件判断记录时不声称该条件已经执行', () => {
    render(<InstanceProgress instance={{ ...instance, status: 2, current_node_key: 'end' }}
      nodes={[node('condition', '金额判断', 'condition', 1), node('end', '结束', 'end', 2)]} tasks={[]} />)
    expect(screen.getByText('金额判断').closest('.flow-progress-item')?.querySelector('.flow-progress-state')?.textContent).toBe('未记录')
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
