export type DesignIssueSeverity = 'error' | 'warning' | 'suggestion'
export type DesignIssueStatus = 'open' | 'stale' | 'fixed'

export interface DesignIssue {
  rule: string
  severity: DesignIssueSeverity
  step: string
  entity_id?: number
  field_id?: number
  field?: string
  layout_type?: string
  relation_id?: number
  node_id?: string
  path?: string
  message: string
  suggestion?: string
  status?: DesignIssueStatus
}

export interface DesignCheckResult {
  valid: boolean
  issues: DesignIssue[]
  counts: Record<DesignIssueSeverity, number>
}
