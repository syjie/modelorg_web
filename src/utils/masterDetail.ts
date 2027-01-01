import type {
  EntityFieldDTO,
  EntityRelationDTO,
  MasterDetailChange,
  MasterDetailConflict,
  MasterDetailRowChange,
} from '../api/entity'
import { runtimeFieldType } from '../components/fields/types'
import { compareDecimalText, decimalText } from './decimal'

/** 明细行本地状态；已有行保留服务端 ID 与版本，新行只使用临时标识。 */
export interface MasterDetailLocalRow {
  key: string
  id?: number
  clientRowId?: string
  placeholder?: boolean
  updateTime?: string
  original: Record<string, unknown>
  values: Record<string, unknown>
  lookupTitles?: Record<string, string>
  organizationLabels?: unknown
  sortNo?: number
  originalSortNo?: number
}

/** 生成主从写入请求标识；浏览器不支持随机 UUID 时退回时间与随机数组合。 */
export function createMasterDetailRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `md-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`
}

/** 返回字段绑定的主从关系；关系类型兼容历史 masterDetail/subform 写法。 */
export function masterDetailRelationOf(
  field: EntityFieldDTO,
  relations: EntityRelationDTO[],
): EntityRelationDTO | undefined {
  if (runtimeFieldType(field) !== 'masterDetail') return undefined
  return relations.find((relation) => relation.field_id === field.id)
}

/** 判断后端冲突载荷是否可用于定位主记录或明细行。 */
export function asMasterDetailConflict(value: unknown): MasterDetailConflict | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const scope = record.scope
  if (
    scope !== 'master' &&
    scope !== 'detail' &&
    scope !== 'relation' &&
    scope !== 'row'
  ) return null
  return {
    scope,
    relation_id: numberValue(record.relation_id),
    row_id: numberValue(record.row_id),
    client_row_id: typeof record.client_row_id === 'string'
      ? record.client_row_id
      : undefined,
    current_update_time: typeof record.current_update_time === 'string'
      ? record.current_update_time
      : undefined,
  }
}

/** 将本地行与初始值比对，生成仅含实际变化的 create/update/delete 操作。 */
export function buildMasterDetailChange(
  relationId: number,
  rows: MasterDetailLocalRow[],
  removed: MasterDetailLocalRow[],
  writableFields?: ReadonlySet<string>,
): MasterDetailChange | null {
  const changes: MasterDetailRowChange[] = []
  for (const row of rows) {
    if (row.id && row.updateTime) {
      const fields = changedValues(row.original, row.values, writableFields)
      const sortChanged = row.sortNo !== undefined && row.sortNo !== row.originalSortNo
      if (Object.keys(fields).length > 0 || sortChanged) {
        const change: MasterDetailRowChange = {
          op: 'update',
          id: row.id,
          update_time: row.updateTime,
        }
        if (Object.keys(fields).length > 0) change.fields = fields
        if (sortChanged) change.sort_no = row.sortNo
        changes.push(change)
      }
      continue
    }
    if (row.clientRowId) {
      const fields = writableValues(row.values, writableFields)
      if (!hasDetailValues(fields)) continue
      const change: MasterDetailRowChange = {
        op: 'create',
        client_row_id: row.clientRowId,
        fields,
      }
      if (row.sortNo !== undefined) change.sort_no = row.sortNo
      changes.push(change)
    }
  }
  for (const row of removed) {
    if (row.id && row.updateTime) {
      changes.push({
        op: 'delete',
        id: row.id,
        update_time: row.updateTime,
      })
    }
  }
  return changes.length > 0
    ? { relation_id: relationId, rows: changes }
    : null
}

/** 调整本地行顺序后，从当前最小编号起连续写入真实 sort_no。 */
export function assignMasterDetailSortOrder(
  rows: MasterDetailLocalRow[],
): MasterDetailLocalRow[] {
  if (rows.length === 0) return rows
  const numbers = rows.flatMap((row) => {
    if (Number.isInteger(row.sortNo)) return [Number(row.sortNo)]
    if (Number.isInteger(row.originalSortNo)) return [Number(row.originalSortNo)]
    return []
  })
  const base = numbers.length > 0 ? Math.min(...numbers) : 0
  return rows.map((row, index) => ({ ...row, sortNo: base + index }))
}

/** 返回一行明细中各字段的即时校验错误，键为稳定字段编码。 */
export function validateMasterDetailRow(
  fields: EntityFieldDTO[],
  values: Record<string, unknown>,
): Record<string, string> {
  const errors: Record<string, string> = {}
  for (const field of fields) {
    const message = fieldValueError(field, values[field.field])
    if (message) errors[field.field] = message
  }
  return errors
}

function fieldValueError(field: EntityFieldDTO, value: unknown): string | undefined {
  const validate = field.validate_json || {}
  const fieldType = runtimeFieldType(field)
  const empty = value === undefined ||
    value === null ||
    value === '' ||
    (Array.isArray(value) && value.length === 0)
  if (validate.required && empty && fieldType !== 'switch') {
    return `${field.label}必填`
  }
  if (empty) return undefined

  const minLength = finiteNumber(validate.min_length)
  const maxLength = finiteNumber(validate.max_length)
  if (typeof value === 'string' || Array.isArray(value)) {
    const length = value.length
    if (minLength !== undefined && length < minLength) {
      return `${field.label}至少输入 ${minLength} 个字符`
    }
    if (maxLength !== undefined && length > maxLength) {
      return `${field.label}最多输入 ${maxLength} 个字符`
    }
  }

  const text = typeof value === 'string' ? value : String(value)
  if (fieldType === 'email' || validate.format === 'email') {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) {
      return '请输入正确的邮箱地址'
    }
  } else if (fieldType === 'url' || validate.format === 'url') {
    try {
      new URL(text)
    } catch {
      return '请输入正确的网址'
    }
  } else if (fieldType === 'phone' || (fieldType === 'input' && validate.format === 'phone')) {
    if (!/^1[3-9]\d{9}$/.test(text)) return '请输入正确的手机号'
  } else if (fieldType === 'telephone') {
    if (!/^[0-9+\-() ]{6,20}$/.test(text)) return '请输入正确的联系电话'
  }

  if (typeof validate.pattern === 'string' && validate.pattern.trim()) {
    try {
      if (!new RegExp(validate.pattern).test(text)) {
        return `${field.label}格式不正确`
      }
    } catch {
      return undefined
    }
  }

  const minValue = decimalText(validate.min_value)
  const maxValue = decimalText(validate.max_value)
  if (minValue !== undefined || maxValue !== undefined) {
    const minComparison = minValue === undefined ? null : compareDecimalText(value, minValue)
    const maxComparison = maxValue === undefined ? null : compareDecimalText(value, maxValue)
    if (
      (minValue !== undefined && minComparison === null) ||
      (maxValue !== undefined && maxComparison === null)
    ) {
      return '必须是数字'
    }
    if (minValue !== undefined && minComparison !== null && minComparison < 0) {
      return `${field.label}不能小于 ${minValue}`
    }
    if (maxValue !== undefined && maxComparison !== null && maxComparison > 0) {
      return `${field.label}不能大于 ${maxValue}`
    }
  }
  return undefined
}

function finiteNumber(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined
  const numeric = Number(value)
  return Number.isFinite(numeric) ? numeric : undefined
}

/** 从服务端偶发非字符串数值中安全提取正整数。 */
export function numberValue(value: unknown): number | undefined {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined
}

function changedValues(
  original: Record<string, unknown>,
  current: Record<string, unknown>,
  writableFields?: ReadonlySet<string>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(current).filter(
      ([key, value]) => (
        (!writableFields || writableFields.has(key)) &&
        JSON.stringify(value) !== JSON.stringify(original[key])
      ),
    ).map(([key, value]) => [key, value === undefined ? null : value]),
  )
}

function writableValues(
  values: Record<string, unknown>,
  writableFields?: ReadonlySet<string>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(values).filter(([key, value]) => (
      value !== undefined && (!writableFields || writableFields.has(key))
    )),
  )
}

/** A zero or false input counts as a populated row; an untouched placeholder does not. */
export function hasDetailValues(values: Record<string, unknown>): boolean {
  return Object.values(values).some(value => value !== undefined && value !== null && value !== '' &&
    (!Array.isArray(value) || value.length > 0))
}
