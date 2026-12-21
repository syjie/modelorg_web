import http from './http'

export interface DashboardStats {
  published_entities: number
  published_flows: number
  pending_tasks: number
  unread_messages: number
}

export interface DashboardTodo {
  task_id: number
  instance_id: number
  title: string
  flow_name: string
  node_name: string
  create_time: string
}

export interface DashboardRecent {
  instance_id: number
  title: string
  flow_name: string
  status: 0 | 1 | 2 | 3 | 4
  update_time: string
}

export interface DashboardSummary {
  stats: DashboardStats
  todos: DashboardTodo[]
  recents: DashboardRecent[]
}

// fetchDashboardSummary 获取当前用户工作台的真实指标、待办与最近流程。
export function fetchDashboardSummary(): Promise<DashboardSummary> {
  return http.get('/dashboard/summary')
}
