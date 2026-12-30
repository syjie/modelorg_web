import type {
  FlowSimulationEdge,
  FlowSimulationResult,
  FlowSimulationStep,
  FlowSimulationStepStatus,
  FlowSimulationTask,
} from '../../api/workflow'

export type FlowSimulationNodeState = Record<string, FlowSimulationStepStatus>
export type FlowSimulationEdgeState = Record<string, FlowSimulationStepStatus>

export interface FlowSimulationDifference {
  index: number
  leftNodeId?: string
  rightNodeId?: string
  conditionNodeId?: string
  message: string
}

export function simulationNodeStates(result: FlowSimulationResult | null): FlowSimulationNodeState {
  if (!result) return {}
  const states: FlowSimulationNodeState = {}
  result.steps.forEach((step) => {
    const current = states[step.node_id]
    if (
      !current ||
      step.status === 'current' ||
      step.status === 'uncertain' ||
      (current !== 'current' && current !== 'uncertain' && step.status === 'passed')
    ) {
      states[step.node_id] = step.status
    }
  })
  return states
}

export function simulationEdgeStates(result: FlowSimulationResult | null): FlowSimulationEdgeState {
  if (!result) return {}
  const states: FlowSimulationEdgeState = {}
  result.edges.forEach((edge: FlowSimulationEdge) => {
    states[`${edge.from}->${edge.to}`] = edge.status
  })
  return states
}

export function latestSimulationStep(
  result: FlowSimulationResult,
): FlowSimulationStep | undefined {
  return result.steps[result.steps.length - 1]
}

export function currentSimulationStep(
  result: FlowSimulationResult | null,
): FlowSimulationStep | undefined {
  if (!result) return undefined
  for (let index = result.steps.length - 1; index >= 0; index -= 1) {
    const step = result.steps[index]
    if (
      step.status === 'current' ||
      (result.active_node_id && step.node_id === result.active_node_id)
    ) {
      return step
    }
  }
  return undefined
}

export function pendingSimulationTask(
  step: FlowSimulationStep | undefined,
  assigneeUID?: number,
): FlowSimulationTask | undefined {
  if (!step?.tasks?.length) return undefined
  return (
    step.tasks.find(
      (task) =>
        task.status === 'pending' &&
        (assigneeUID === undefined || task.assignee_uid === assigneeUID),
    ) || step.tasks.find((task) => task.status === 'pending')
  )
}

export function rejectedSimulationTask(
  result: FlowSimulationResult | null,
): { step: FlowSimulationStep; task: FlowSimulationTask } | undefined {
  if (!result) return undefined
  for (let stepIndex = result.steps.length - 1; stepIndex >= 0; stepIndex -= 1) {
    const step = result.steps[stepIndex]
    const task = step.tasks?.find((item) => item.status === 'rejected')
    if (task) return { step, task }
  }
  return undefined
}

export function firstSimulationDifference(
  left: FlowSimulationResult | null,
  right: FlowSimulationResult | null,
): FlowSimulationDifference | null {
  if (!left || !right) return null
  const max = Math.max(left.steps.length, right.steps.length)
  for (let index = 0; index < max; index += 1) {
    const leftStep = left.steps[index]
    const rightStep = right.steps[index]
    if (leftStep?.node_id === rightStep?.node_id) continue
    const condition = [...left.steps.slice(0, index)]
      .reverse()
      .find((step) => step.node_type === 'condition')
    const leftName = leftStep?.node_id || '流程结束'
    const rightName = rightStep?.node_id || '流程结束'
    return {
      index,
      leftNodeId: leftStep?.node_id,
      rightNodeId: rightStep?.node_id,
      conditionNodeId: condition?.node_id,
      message: condition
        ? `第 ${index + 1} 步在条件「${condition.node_id}」后产生差异：A 进入 ${leftName}，B 进入 ${rightName}`
        : `第 ${index + 1} 步产生路径差异：A 为 ${leftName}，B 为 ${rightName}`,
    }
  }
  if (left.stop_reason !== right.stop_reason) {
    return {
      index: max,
      message: `节点顺序一致，但停止原因不同：A 为 ${left.stop_reason}，B 为 ${right.stop_reason}`,
    }
  }
  return null
}
