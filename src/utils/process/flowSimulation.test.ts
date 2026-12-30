import { describe, expect, it } from 'vitest'

import type {
  FlowSimulationResult,
  FlowSimulationStep,
  FlowSimulationTask,
} from '../../api/workflow'
import {
  currentSimulationStep,
  firstSimulationDifference,
  pendingSimulationTask,
  rejectedSimulationTask,
  simulationEdgeStates,
  simulationNodeStates,
} from './flowSimulation'

const task = (
  taskId: string,
  nodeId: string,
  assigneeUid: number,
  status: string,
): FlowSimulationTask => ({
  task_id: taskId,
  node_id: nodeId,
  assignee_uid: assigneeUid,
  status,
  synthetic: true,
})

const step = (
  seq: number,
  nodeId: string,
  status: FlowSimulationStep['status'],
  tasks?: FlowSimulationTask[],
): FlowSimulationStep => ({
  seq,
  round: 1,
  node_id: nodeId,
  node_key: nodeId,
  node_type: nodeId.startsWith('condition') ? 'condition' : 'approval',
  status,
  actor_ids: [1],
  field_permissions: [],
  tasks,
  reason: '',
  assumption: false,
})

const result = (
  steps: FlowSimulationStep[],
  overrides: Partial<FlowSimulationResult> = {},
): FlowSimulationResult => ({
  design_revision: 2,
  identity: {
    uid: 1,
    name: '张三',
    dept_id: 8,
    applicant_dept_id: 8,
    is_super: false,
  },
  started_at: '2026-12-24T09:00:00+08:00',
  validation: {
    valid: true,
    issues: [],
    counts: { error: 0, warning: 0, suggestion: 0 },
  },
  steps,
  edges: [],
  stop_reason: 'awaiting_action',
  required_inputs: [],
  assumptions: [],
  hypothetical: false,
  limits: {
    max_steps: 100,
    max_edges: 200,
    max_design_nodes: 300,
    max_duration_ms: 5000,
    max_response_bytes: 1048576,
    steps_used: steps.length,
    edges_used: 0,
    duration_ms: 10,
    response_bytes: 512,
  },
  context_fingerprint: 'fingerprint',
  preview_only: true,
  ...overrides,
})

describe('流程模拟路径工具', () => {
  it('合并重复节点状态并优先保留当前、无法确定和已走路径', () => {
    const simulation = result([
      step(1, 'start', 'passed'),
      step(2, 'condition_1', 'passed'),
      step(3, 'approval_1', 'uncertain'),
      step(4, 'start', 'passed'),
      step(5, 'approval_1', 'current'),
      step(6, 'end', 'not_taken'),
    ])

    expect(simulationNodeStates(simulation)).toEqual({
      start: 'passed',
      condition_1: 'passed',
      approval_1: 'current',
      end: 'not_taken',
    })
    expect(simulationNodeStates(null)).toEqual({})
  })

  it('按有向边键输出画布状态', () => {
    const simulation = result([], {
      edges: [
        {
          from: 'condition_1',
          to: 'approval_1',
          node_type: 'condition',
          status: 'passed',
          default_used: false,
        },
        {
          from: 'condition_1',
          to: 'end',
          node_type: 'condition',
          status: 'not_taken',
          default_used: true,
          default_reason: '前序条件已命中',
        },
      ],
    })

    expect(simulationEdgeStates(simulation)).toEqual({
      'condition_1->approval_1': 'passed',
      'condition_1->end': 'not_taken',
    })
  })

  it('定位当前节点并优先匹配所选处理人的待办任务', () => {
    const current = step(4, 'approval_1', 'current', [
      task('task-a', 'approval_1', 1, 'pending'),
      task('task-b', 'approval_1', 2, 'pending'),
    ])
    const simulation = result([
      step(1, 'start', 'passed'),
      step(2, 'approval_1', 'passed'),
      current,
    ])

    expect(currentSimulationStep(simulation)).toBe(current)
    expect(pendingSimulationTask(current, 2)?.task_id).toBe('task-b')
    expect(pendingSimulationTask(current, 9)?.task_id).toBe('task-a')
    expect(currentSimulationStep(null)).toBeUndefined()
  })

  it('驳回后找到最近一轮被驳回任务用于重提', () => {
    const older = step(2, 'approval_1', 'passed', [
      task('old-rejected', 'approval_1', 1, 'rejected'),
    ])
    const latest = step(5, 'approval_1', 'passed', [
      task('new-rejected', 'approval_1', 2, 'rejected'),
    ])
    const simulation = result([older, step(3, 'start', 'passed'), latest], {
      stop_reason: 'rejected',
    })

    expect(rejectedSimulationTask(simulation)).toMatchObject({
      step: latest,
      task: { task_id: 'new-rejected' },
    })
    expect(
      rejectedSimulationTask(
        result([step(1, 'approval_1', 'passed', [task('done', 'approval_1', 1, 'done')])]),
      ),
    ).toBeUndefined()
  })

  it('比较两次运行并定位首个差异之前的条件节点', () => {
    const left = result([
      step(1, 'start', 'passed'),
      step(2, 'condition_1', 'passed'),
      step(3, 'approval_a', 'current'),
    ])
    const right = result([
      step(1, 'start', 'passed'),
      step(2, 'condition_1', 'passed'),
      step(3, 'approval_b', 'current'),
    ])

    expect(firstSimulationDifference(left, right)).toMatchObject({
      index: 2,
      leftNodeId: 'approval_a',
      rightNodeId: 'approval_b',
      conditionNodeId: 'condition_1',
    })
    expect(firstSimulationDifference(left, left)).toBeNull()
  })

  it('节点顺序一致时继续比较停止原因', () => {
    const steps = [step(1, 'approval_1', 'current')]
    const left = result(steps, { stop_reason: 'awaiting_action' })
    const right = result(steps, { stop_reason: 'stop_at' })

    expect(firstSimulationDifference(left, right)?.message).toContain('停止原因不同')
  })
})
