import { Button, Select, Tag } from 'antd'
import { useState } from 'react'

import type { DesignIssue, DesignIssueSeverity } from '../../api/design'
import Icon from '../icons'
import {
  dedupeDesignIssues,
  designIssueKey,
  filterDesignIssues,
  initialDesignIssueFilters,
  sortDesignIssues,
  type DesignIssueFilters,
} from '../../utils/designIssues'

export interface DesignIssuePanelProps {
  issues: DesignIssue[]
  onLocate?: (issue: DesignIssue) => void
  onClose?: () => void
  title?: string
  emptyMessage?: string
  filters?: DesignIssueFilters
  onFiltersChange?: (filters: DesignIssueFilters) => void
}

const SEVERITY_META: Record<
  DesignIssueSeverity,
  { label: string; color: string }
> = {
  error: { label: '错误', color: 'error' },
  warning: { label: '警告', color: 'warning' },
  suggestion: { label: '建议', color: 'default' },
}

/** 实体与流程共用的检查结果面板，问题可点击定位到具体配置。 */
export default function DesignIssuePanel({
  issues,
  onLocate,
  onClose,
  title = '设计检查',
  emptyMessage = '未发现问题，可以继续保存或发布。',
  filters,
  onFiltersChange,
}: DesignIssuePanelProps) {
  const [localFilters, setLocalFilters] = useState(initialDesignIssueFilters)
  const activeFilters = filters || localFilters
  const updateFilters = (next: DesignIssueFilters) => {
    if (onFiltersChange) onFiltersChange(next)
    else setLocalFilters(next)
  }
  const uniqueIssues = dedupeDesignIssues(issues)
  const visibleIssues = sortDesignIssues(filterDesignIssues(uniqueIssues, activeFilters))
  const counts = {
    error: uniqueIssues.filter((item) => item.severity === 'error').length,
    warning: uniqueIssues.filter((item) => item.severity === 'warning').length,
    suggestion: uniqueIssues.filter((item) => item.severity === 'suggestion').length,
  }
  return (
    <section className="design-issue-panel" aria-label={title}>
      <div className="design-issue-head">
        <strong>
          <Icon name="task_alt" size={15} /> {title}
        </strong>
        <span className="v-meta">
          {counts.error} 错误 · {counts.warning} 警告 · {counts.suggestion} 建议
        </span>
        <Select
          aria-label="问题级别筛选"
          size="small"
          style={{ width: 104 }}
          value={activeFilters.severity}
          options={[
            { value: 'all', label: '全部级别' },
            { value: 'error', label: '错误' },
            { value: 'warning', label: '警告' },
            { value: 'suggestion', label: '建议' },
          ]}
          onChange={(severity) => updateFilters({ ...activeFilters, severity })}
        />
        <Select
          aria-label="问题状态筛选"
          size="small"
          style={{ width: 116 }}
          value={activeFilters.status}
          options={[
            { value: 'unresolved', label: '未处理' },
            { value: 'open', label: '待处理' },
            { value: 'stale', label: '待复核' },
            { value: 'fixed', label: '已修复' },
            { value: 'all', label: '全部状态' },
          ]}
          onChange={(status) => updateFilters({ ...activeFilters, status })}
        />
        {onClose && (
          <Button type="text" size="small" onClick={onClose}>
            关闭
          </Button>
        )}
      </div>
      {visibleIssues.length === 0 ? (
        <div className="design-issue-empty">
          {issues.length === 0 ? emptyMessage : '当前筛选下没有待处理问题'}
        </div>
      ) : (
        <div className="design-issue-list">
          {visibleIssues.map((issue) => {
            const meta = SEVERITY_META[issue.severity]
            const status = issue.status || 'open'
            const statusLabel =
              status === 'fixed' ? '已修复' : status === 'stale' ? '待复核' : ''
            return (
              <button
                key={designIssueKey(issue)}
                type="button"
                className={`design-issue-item is-${issue.severity} is-${status}`}
                onClick={() => onLocate?.(issue)}
              >
                <Tag color={meta.color}>{meta.label}</Tag>
                {statusLabel && (
                  <Tag color={status === 'fixed' ? 'success' : 'processing'}>
                    {statusLabel}
                  </Tag>
                )}
                <span className="design-issue-copy">
                  <strong>{issue.message}</strong>
                  {issue.suggestion && <small>{issue.suggestion}</small>}
                </span>
                <span className="design-issue-path">{issue.path || issue.field || issue.node_id}</span>
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}
