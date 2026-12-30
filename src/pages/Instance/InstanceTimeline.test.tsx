import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import type {
  FlowInstanceDTO,
  FlowNodeDTO,
} from '../../api/workflow'
import { InstanceProgress } from './InstanceTimeline'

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
