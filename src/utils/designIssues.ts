import type {
  DesignIssue,
  DesignIssueStatus,
} from '../api/design'

export interface DesignIssueFilters {
  severity: 'all' | DesignIssue['severity']
  status: 'all' | 'unresolved' | DesignIssueStatus
}

export const initialDesignIssueFilters: DesignIssueFilters = {
  severity: 'all',
  status: 'unresolved',
}

/** 生成跨重新检查仍稳定的问题标识，覆盖所有可定位对象。 */
export function designIssueKey(issue: DesignIssue): string {
  return [
    issue.rule,
    issue.step,
    issue.entity_id ?? '',
    issue.layout_type ?? '',
    issue.relation_id ?? '',
    issue.node_id ?? '',
    issue.field_id ?? '',
    issue.field ?? '',
    issue.path ?? '',
  ].join('\u0000')
}

const SEVERITY_ORDER: Record<DesignIssue['severity'], number> = {
  error: 0,
  warning: 1,
  suggestion: 2,
}

const STEP_ORDER: Record<string, number> = {
  base: 0,
  fields: 1,
  relations: 2,
  layout: 3,
  permissions: 4,
  form: 5,
  fill: 6,
  node: 7,
  flow: 8,
  cross: 9,
  runtime: 10,
}

function naturalCompare(left = '', right = ''): number {
  const leftParts = left.match(/\d+|\D+/g) || []
  const rightParts = right.match(/\d+|\D+/g) || []
  const length = Math.max(leftParts.length, rightParts.length)
  for (let index = 0; index < length; index += 1) {
    const leftPart = leftParts[index] || ''
    const rightPart = rightParts[index] || ''
    if (leftPart === rightPart) continue
    if (/^\d/.test(leftPart) && /^\d/.test(rightPart)) {
      const numericCompare = Number(leftPart) - Number(rightPart)
      if (numericCompare !== 0) return numericCompare
    }
    return leftPart < rightPart ? -1 : 1
  }
  return 0
}

/** 按严重度、阶段顺序、自然路径和稳定对象标识统一排列问题。 */
export function sortDesignIssues(issues: DesignIssue[]): DesignIssue[] {
  return issues
    .map((issue, index) => ({ issue, index }))
    .sort((leftItem, rightItem) => {
      const left = leftItem.issue
      const right = rightItem.issue
      const comparisons = [
        SEVERITY_ORDER[left.severity] - SEVERITY_ORDER[right.severity],
        (STEP_ORDER[left.step] ?? Object.keys(STEP_ORDER).length) -
          (STEP_ORDER[right.step] ?? Object.keys(STEP_ORDER).length),
        naturalCompare(left.path, right.path),
        naturalCompare(left.node_id, right.node_id),
        naturalCompare(left.rule, right.rule),
        naturalCompare(left.field, right.field),
        (left.relation_id ?? 0) - (right.relation_id ?? 0),
        naturalCompare(left.layout_type, right.layout_type),
        (left.entity_id ?? 0) - (right.entity_id ?? 0),
        (left.field_id ?? 0) - (right.field_id ?? 0),
      ]
      const firstDifference = comparisons.find((value) => value !== 0)
      return firstDifference ?? leftItem.index - rightItem.index
    })
    .map(({ issue }) => issue)
}

/** 按稳定对象标识去重，保留当前批次中首次出现的问题。 */
export function dedupeDesignIssues(issues: DesignIssue[]): DesignIssue[] {
  const seen = new Set<string>()
  return issues.filter((issue) => {
    const key = designIssueKey(issue)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** 编辑后保留旧问题，等待轻量检查确认已修复或服务端重新复核。 */
export function markDesignIssuesStale(issues: DesignIssue[]): DesignIssue[] {
  return dedupeDesignIssues(issues).map((issue) =>
    issue.status === 'fixed' ? issue : { ...issue, status: 'stale' },
  )
}

export function mergeDesignIssueResults(
  previous: DesignIssue[],
  current: DesignIssue[],
  options: {
    complete?: boolean
    ownsRule?: (rule: string) => boolean
  } = {},
): DesignIssue[] {
  const currentIssues = dedupeDesignIssues(current)
  const currentKeys = new Set(currentIssues.map(designIssueKey))
  const result: DesignIssue[] = currentIssues.map((issue) => ({
    ...issue,
    status: 'open',
  }))
  const previousKeys = new Set<string>()
  for (const issue of dedupeDesignIssues(previous)) {
    const key = designIssueKey(issue)
    if (previousKeys.has(key)) continue
    previousKeys.add(key)
    if (currentKeys.has(key)) continue
    const proved = options.complete || options.ownsRule?.(issue.rule)
    result.push({
      ...issue,
      status: proved ? 'fixed' : issue.status === 'fixed' ? 'fixed' : 'stale',
    })
  }
  return sortDesignIssues(result)
}

export function filterDesignIssues(
  issues: DesignIssue[],
  filters: DesignIssueFilters,
): DesignIssue[] {
  return issues.filter((issue) => {
    if (filters.severity !== 'all' && issue.severity !== filters.severity) {
      return false
    }
    const status = issue.status || 'open'
    if (filters.status === 'all') return true
    if (filters.status === 'unresolved') {
      return status === 'open' || status === 'stale'
    }
    return status === filters.status
  })
}
