import type {
  EntityFieldDTO,
  MasterDetailColumnPermission,
  MasterDetailSubtableColumnDTO,
  MasterDetailSubtableConfigDTO,
} from '../api/entity'
import { runtimeFieldType } from '../components/fields/types'

export interface EffectiveSubtableColumn extends MasterDetailSubtableColumnDTO {
  label: string
}

const PERMISSIONS: MasterDetailColumnPermission[] = ['edit', 'read', 'hidden']
const SUMMARY_POSITIONS: MasterDetailSubtableConfigDTO['summary_position'][] = [
  'none',
  'top',
  'bottom',
]

/** 返回未配置关系时与服务端一致的头表运行默认值。 */
export function defaultMasterDetailSubtableConfig(): MasterDetailSubtableConfigDTO {
  return {
    min_rows: 0,
    max_rows: 0,
    allow_add: true,
    allow_delete: true,
    allow_copy: true,
    allow_sort: true,
    columns: [],
    summary_position: 'bottom',
  }
}

function recordOf(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

function integerValue(
  value: unknown,
  fallback: number,
  minimum: number,
  maximum: number,
): number {
  const numeric = Number(value)
  if (!Number.isInteger(numeric)) return fallback
  return Math.min(maximum, Math.max(minimum, numeric))
}

function booleanValue(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function permissionValue(value: unknown): MasterDetailColumnPermission {
  return PERMISSIONS.includes(value as MasterDetailColumnPermission)
    ? value as MasterDetailColumnPermission
    : 'edit'
}

/** 将服务端或本地草稿中的未知 JSON 收窄为完整子表配置。 */
export function normalizeMasterDetailSubtableConfig(
  value: unknown,
): MasterDetailSubtableConfigDTO {
  const defaults = defaultMasterDetailSubtableConfig()
  if (!value || typeof value !== 'object') return defaults
  const record = recordOf(value)
  const columns: MasterDetailSubtableColumnDTO[] = []
  const seen = new Set<string>()
  if (Array.isArray(record.columns)) {
    for (const item of record.columns) {
      const column = recordOf(item)
      const field = typeof column.field === 'string' ? column.field.trim() : ''
      if (!field || seen.has(field)) continue
      seen.add(field)
      columns.push({ field, permission: permissionValue(column.permission) })
    }
  }
  const summary = SUMMARY_POSITIONS.includes(
    record.summary_position as MasterDetailSubtableConfigDTO['summary_position'],
  )
    ? record.summary_position as MasterDetailSubtableConfigDTO['summary_position']
    : defaults.summary_position
  const result: MasterDetailSubtableConfigDTO = {
    min_rows: integerValue(record.min_rows, defaults.min_rows, 0, 2000),
    max_rows: integerValue(record.max_rows, defaults.max_rows, 0, 2000),
    allow_add: booleanValue(record.allow_add, defaults.allow_add),
    allow_delete: booleanValue(record.allow_delete, defaults.allow_delete),
    allow_copy: booleanValue(record.allow_copy, defaults.allow_copy),
    allow_sort: booleanValue(record.allow_sort, defaults.allow_sort),
    columns,
    summary_position: summary,
  }
  if (booleanValue(record.columns_restricted, false)) {
    result.columns_restricted = true
  }
  return result
}

function subtableTargetFields(fields: EntityFieldDTO[]): EntityFieldDTO[] {
  return fields.filter(
    (field) => field.status === 1 && runtimeFieldType(field) !== 'masterDetail',
  )
}

/**
 * 转成设计端可编辑的完整列清单。
 * 空 columns 表示全部可编辑；非空 columns 是白名单，未配置的目标字段仍是隐藏列。
 */
export function effectiveSubtableColumns(
  config: MasterDetailSubtableConfigDTO,
  fields: EntityFieldDTO[],
): EffectiveSubtableColumn[] {
  const targets = subtableTargetFields(fields)
  if (config.columns.length === 0 && !config.columns_restricted) {
    return targets.map((field) => ({
      field: field.field,
      label: field.label,
      permission: 'edit' as const,
    }))
  }
  if (config.columns.length === 0) {
    return targets.map((field) => ({
      field: field.field,
      label: field.label,
      permission: 'hidden' as const,
    }))
  }
  const byField = new Map(targets.map((field) => [field.field, field]))
  const result: EffectiveSubtableColumn[] = []
  const used = new Set<string>()
  for (const column of config.columns) {
    const field = byField.get(column.field)
    if (!field || used.has(column.field)) continue
    result.push({
      field: field.field,
      label: field.label,
      permission: column.permission,
    })
    used.add(column.field)
  }
  for (const field of targets) {
    if (used.has(field.field)) continue
    result.push({
      field: field.field,
      label: field.label,
      permission: 'hidden',
    })
  }
  return result
}

/** 按目标字段上下移动一列，未知字段或越界时保持原顺序。 */
export function moveSubtableColumn<T extends MasterDetailSubtableColumnDTO>(
  columns: T[],
  field: string,
  offset: -1 | 1,
): T[] {
  const index = columns.findIndex((column) => column.field === field)
  const target = index + offset
  if (index < 0 || target < 0 || target >= columns.length) {
    return columns.map((column) => ({ ...column }))
  }
  const next = columns.map((column) => ({ ...column }))
  const [moved] = next.splice(index, 1)
  next.splice(target, 0, moved)
  return next
}

/** 返回配置面板和保存前的可读校验错误。 */
export function subtableConfigIssues(
  value: unknown,
  fields: EntityFieldDTO[],
): string[] {
  const config = normalizeMasterDetailSubtableConfig(value)
  const issues: string[] = []
  if (config.max_rows > 0 && config.min_rows > config.max_rows) {
    issues.push('最少行数不能大于最多行数')
  }
  const targets = new Map(
    fields
      .filter((field) => field.status === 1)
      .map((field) => [field.field, field]),
  )
  const seen = new Set<string>()
  for (const column of config.columns) {
    if (seen.has(column.field)) {
      issues.push(`子表列 ${column.field} 重复`)
      continue
    }
    seen.add(column.field)
    const field = targets.get(column.field)
    if (!field) {
      issues.push(`子表列 ${column.field} 不存在或已停用`)
      continue
    }
    if (runtimeFieldType(field) === 'masterDetail') {
      issues.push(`子表列 ${column.field} 不能再次嵌套主从明细`)
    }
  }
  return issues
}
