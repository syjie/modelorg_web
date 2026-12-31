import type {
  DesignRule,
  RuleCondition,
  RuleOperator,
  RuleTrace,
} from '../../types/rules'
import { addDecimalText } from '../decimal'
import { compareFormulaNumbers } from '../formula'

export type RuntimeRuleState = {
  visible: boolean
  required: boolean
  readonly: boolean
  hint?: string
  options?: string[]
  value?: unknown
}

export type RuntimeRuleEvaluation = {
  states: Record<string, RuntimeRuleState>
  values: Record<string, unknown>
  trace: RuleTrace[]
  jump?: string
  jumpTrigger?: string
}

type Operand = NonNullable<RuleCondition['left']>

const FIELD_OPERATORS: Record<string, RuleOperator[]> = {
  number: ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'between', 'empty', 'not_empty'],
  stat: ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'between', 'empty', 'not_empty'],
  calculate: ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'between', 'empty', 'not_empty'],
  rate: ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'between', 'empty', 'not_empty'],
  date: ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'between', 'empty', 'not_empty'],
  datetime: ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'between', 'empty', 'not_empty'],
  time: ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'between', 'empty', 'not_empty'],
  datetimerange: ['eq', 'ne', 'between', 'contains', 'empty', 'not_empty'],
  select: ['eq', 'ne', 'in', 'not_in', 'empty', 'not_empty'],
  radio: ['eq', 'ne', 'in', 'not_in', 'empty', 'not_empty'],
  checkbox: ['contains', 'in', 'not_in', 'empty', 'not_empty'],
  cascader: ['contains', 'eq', 'ne', 'empty', 'not_empty'],
  switch: ['eq', 'ne'],
}

const DEFAULT_OPERATORS: RuleOperator[] = [
  'eq',
  'ne',
  'in',
  'not_in',
  'contains',
  'empty',
  'not_empty',
]

export const SYSTEM_VARIABLES = [
  { value: 'current_user_id', label: '当前用户 ID', type: 'number' },
  { value: 'current_dept_id', label: '当前部门 ID', type: 'number' },
  { value: 'current_user', label: '当前用户', type: 'input' },
  { value: 'current_dept', label: '当前部门', type: 'input' },
  { value: 'today', label: '今天', type: 'date' },
  { value: 'now', label: '当前时间', type: 'datetime' },
  { value: 'submit_time', label: '提交时间', type: 'datetime' },
] as const

export function operatorsForFieldType(type?: string): RuleOperator[] {
  return type ? FIELD_OPERATORS[type] || DEFAULT_OPERATORS : DEFAULT_OPERATORS
}

export function isEmptyRuleValue(value: unknown): boolean {
  if (value == null) return true
  if (typeof value === 'string') return value.trim() === ''
  if (Array.isArray(value)) return value.length === 0
  return false
}

export function evaluateRuntimeRules(
  inputValues: Record<string, unknown>,
  base: Record<string, RuntimeRuleState>,
  rules: DesignRule[],
  triggers: string[],
  variables: Record<string, unknown> = {},
  lookupRecords: Record<string, Record<string, unknown>> = {},
): RuntimeRuleEvaluation {
  const values = { ...inputValues }
  const states = cloneStates(base)
  const dynamicRequired = new Map<string, boolean>()
  const winners = new Map<string, { priority: number; id: string }>()
  const ordered = orderRules(rules, triggers)
  const trace: RuleTrace[] = []
  let jump: string | undefined
  let jumpTrigger: string | undefined

  for (const rule of ordered) {
    const triggered = matchCondition(rule.when, values, variables)
    const actions = triggered ? rule.then : rule.else || []
    const traceActions: string[] = []
    for (const action of actions) {
      if (action.action === 'jump') {
        const target = safeJumpTarget(action.value)
        if (!jump && target) {
          jump = target
          jumpTrigger = rule.trigger || triggers[0]
        }
        traceActions.push(`jump:${jump ?? ''}`)
        continue
      }
      const baseState = base[action.target] || { visible: true, required: false, readonly: false }
      const state = states[action.target] || { ...baseState }
      switch (action.action) {
        case 'visible':
          state.visible = baseState.visible && truthy(action.value)
          break
        case 'required':
          if (truthy(action.value)) dynamicRequired.set(action.target, true)
          break
        case 'readonly':
          if (truthy(action.value)) state.readonly = true
          break
        case 'hint':
          state.hint = String(action.value ?? '')
          break
        case 'set':
          if (winsWrite(winners, action.target, rule)) {
            values[action.target] = action.value
          }
          break
        case 'clear':
          if (winsWrite(winners, action.target, rule)) {
            values[action.target] = undefined
          }
          break
        case 'filter_options':
          state.options = intersectOptions(
            state.options,
            stringArray(action.value),
          )
          break
        case 'fill_lookup':
          if (winsWrite(winners, action.target, rule)) {
            const current = values[action.lookup_field || '']
            const record = lookupRecords[`${action.lookup_field}:${current ?? ''}`]
            if (action.overwrite || isEmptyRuleValue(values[action.target])) {
              if (record && action.source_field && action.source_field in record) {
                values[action.target] = record[action.source_field]
              }
            }
          }
          break
      }
      if (baseState.readonly) state.readonly = true
      state.visible = state.visible && baseState.visible
      state.required = state.visible && (
        baseState.required || dynamicRequired.get(action.target) === true
      )
      states[action.target] = state
      traceActions.push(`${action.action}:${action.target}`)
    }
    trace.push({
      rule_id: rule.id,
      rule_name: rule.name,
      triggered,
      actions: traceActions,
    })
  }
  return { states, values, trace, jump, jumpTrigger }
}

export function safeJumpTarget(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const target = value.trim()
  if (
    !target ||
    target.length > 2048 ||
    !target.startsWith('/') ||
    target.startsWith('//') ||
    target.includes('\\') ||
    /[\u0000-\u001f\u007f]/.test(target)
  ) {
    return undefined
  }
  return target
}

export function baseFieldStates(
  fields: Array<{ field: string; type?: string; is_system?: boolean; validate_json?: Record<string, any> }>,
  fieldPermissions?: Record<string, 'E' | 'R' | 'H'>,
): Record<string, RuntimeRuleState> {
  const policyEnabled = Object.keys(fieldPermissions || {}).length > 0
  return Object.fromEntries(fields.map((field) => {
    const permission = policyEnabled
      ? fieldPermissions?.[field.field] ?? 'R'
      : undefined
    const readonly = field.type === 'stat' || field.type === 'calculate' || field.is_system
    return [field.field, {
      visible: permission !== 'H',
      readonly: readonly || permission === 'R',
      required: !!field.validate_json?.required,
    }]
  }))
}

export function nodeFieldPermissions(
  property: Record<string, unknown> | undefined,
): Record<string, 'E' | 'R' | 'H'> {
  const raw = property?.fieldPrems
  if (!Array.isArray(raw)) return {}
  const result: Record<string, 'E' | 'R' | 'H'> = {}
  raw.forEach((item) => {
    if (!item || typeof item !== 'object') return
    const value = item as Record<string, unknown>
    const field = String(value.fieldId || value.field || value.fieldKey || '')
    const permission = String(value.perm || '').toUpperCase()
    if (!field) return
    if (permission === 'E' || permission === 'R' || permission === 'H') {
      result[field] = permission
    } else if (value.hidden === true) {
      result[field] = 'H'
    } else {
      result[field] = value.editable === true ? 'E' : 'R'
    }
  })
  return result
}

/** 按节点字段策略返回有效权限；策略非空但未列出的字段与服务端一致按 R 处理。 */
export function effectiveNodeFieldPermission(
  fieldPermissions: Record<string, 'E' | 'R' | 'H'>,
  field: string,
): 'E' | 'R' | 'H' | undefined {
  if (Object.keys(fieldPermissions).length === 0) return undefined
  return fieldPermissions[field] ?? 'R'
}

export function applyLookupWriteback(
  record: Record<string, unknown>,
  mapping: Record<string, unknown> | undefined,
  values: Record<string, unknown>,
): Record<string, unknown> {
  if (!mapping) return values
  const next = { ...values }
  for (const [targetField, rawMapping] of Object.entries(mapping)) {
    let sourceField = ''
    let overwrite = false
    let operator = 'replace'
    if (typeof rawMapping === 'string') {
      sourceField = rawMapping
    } else if (rawMapping && typeof rawMapping === 'object' && !Array.isArray(rawMapping)) {
      const object = rawMapping as Record<string, unknown>
      if (object.protect_manual === true) continue
      sourceField = String(object.source || object.source_field || object.field || '')
      overwrite = object.overwrite === true
      operator = String(object.operator || 'replace').trim().toLowerCase()
    }
    if (!sourceField) continue
    const current = next[targetField]
    if (operator === 'increase' || operator === 'decrease') {
      const result = addDecimalText(
        current,
        record[sourceField],
        operator === 'decrease',
      )
      if (result !== undefined) next[targetField] = result
      continue
    }
    if (operator !== 'replace') continue
    if (
      overwrite ||
      current == null ||
      current === '' ||
      (Array.isArray(current) && current.length === 0)
    ) {
      next[targetField] = record[sourceField]
    }
  }
  return next
}

export function lookupRecordsOf(
  lookupOptions: Record<number, Array<{ value: string; record?: Record<string, unknown> }>>,
  fields: ReadonlyArray<{ id: number; field: string }> = [],
): Record<string, Record<string, unknown>> {
  const result: Record<string, Record<string, unknown>> = {}
  fields.forEach(({ id, field }) => {
    lookupOptions[id]?.forEach((option) => {
      if (option.record) result[`${field}:${option.value}`] = option.record
    })
  })
  return result
}

function cloneStates(
  base: Record<string, RuntimeRuleState>,
): Record<string, RuntimeRuleState> {
  return Object.fromEntries(
    Object.entries(base).map(([field, state]) => [field, { ...state }]),
  )
}

function orderRules(rules: DesignRule[], triggers: string[]): DesignRule[] {
  const selected = rules.filter(
    (rule) => rule.enabled && (!rule.trigger || triggers.includes(rule.trigger)),
  )
  const writers = new Map<string, string[]>()
  selected.forEach((rule) => {
    ;[...(rule.then || []), ...(rule.else || [])].forEach((action) => {
      if (['set', 'clear', 'fill_lookup'].includes(action.action)) {
        writers.set(action.target, [...(writers.get(action.target) || []), rule.id])
      }
    })
  })
  const edges = new Map<string, string[]>()
  const indegree = new Map<string, number>()
  selected.forEach((rule) => indegree.set(rule.id, 0))
  selected.forEach((reader) => {
    const reads = new Set<string>()
    collectReads(reader.when, reads)
    ;[...(reader.then || []), ...(reader.else || [])].forEach((action) => {
      if (action.action === 'fill_lookup' && action.lookup_field) {
        reads.add(action.lookup_field)
      }
    })
    reads.forEach((field) => {
      ;(writers.get(field) || []).forEach((writerId) => {
        if (writerId === reader.id) return
        const current = edges.get(writerId) || []
        if (current.includes(reader.id)) return
        edges.set(writerId, [...current, reader.id])
        indegree.set(reader.id, (indegree.get(reader.id) || 0) + 1)
      })
    })
  })
  const result: DesignRule[] = []
  const used = new Set<string>()
  while (result.length < selected.length) {
    const available = selected
      .filter((rule) => !used.has(rule.id) && (indegree.get(rule.id) || 0) === 0)
      .sort((left, right) => left.priority - right.priority || left.id.localeCompare(right.id))
    const next = available[0] || selected
      .filter((rule) => !used.has(rule.id))
      .sort((left, right) => left.priority - right.priority || left.id.localeCompare(right.id))[0]
    if (!next) break
    used.add(next.id)
    result.push(next)
    ;(edges.get(next.id) || []).forEach((consumer) => {
      indegree.set(consumer, Math.max(0, (indegree.get(consumer) || 0) - 1))
    })
  }
  return result
}

function winsWrite(
  winners: Map<string, { priority: number; id: string }>,
  field: string,
  rule: DesignRule,
): boolean {
  const current = winners.get(field)
  if (current && (
    current.priority < rule.priority ||
    (current.priority === rule.priority && current.id.localeCompare(rule.id) < 0)
  )) {
    return false
  }
  winners.set(field, { priority: rule.priority, id: rule.id })
  return true
}

function collectReads(condition: RuleCondition, result: Set<string>) {
  if (condition.all?.length) {
    condition.all.forEach((child) => collectReads(child, result))
    return
  }
  if (condition.any?.length) {
    condition.any.forEach((child) => collectReads(child, result))
    return
  }
  const left = condition.left
  if (left?.kind === 'field' && left.field) result.add(left.field)
  else if (condition.field) result.add(condition.field)
  if (condition.right?.kind === 'field' && condition.right.field) result.add(condition.right.field)
  else if (condition.right_field) result.add(condition.right_field)
}

function matchCondition(
  condition: RuleCondition,
  values: Record<string, unknown>,
  variables: Record<string, unknown>,
): boolean {
  if (condition.all?.length) {
    return condition.all.every((child) => matchCondition(child, values, variables))
  }
  if (condition.any?.length) {
    return condition.any.some((child) => matchCondition(child, values, variables))
  }
  const leftOperand = condition.left || (condition.field
    ? { kind: 'field' as const, field: condition.field }
    : undefined)
  if (!leftOperand) return false
  const rightOperand = condition.right || (condition.right_field
    ? { kind: 'field' as const, field: condition.right_field }
    : { kind: 'constant' as const, value: condition.value })
  return compareValues(
    operandValue(leftOperand, values, variables),
    condition.op || 'eq',
    operandValue(rightOperand, values, variables),
  )
}

function operandValue(
  operand: Operand,
  values: Record<string, unknown>,
  variables: Record<string, unknown>,
): unknown {
  if (operand.kind === 'constant') return operand.value
  if (operand.kind === 'variable') return variables[operand.variable || '']
  return values[operand.field || '']
}

function compareValues(left: unknown, op: string, right: unknown): boolean {
  if (op === 'empty') return isEmptyRuleValue(left)
  if (op === 'not_empty' || op === 'notEmpty') return !isEmptyRuleValue(left)
  if (op === 'eq' || op === 'ne' || op === 'neq') {
    const numeric = compareFormulaNumbers(left, right)
    const equal = numeric !== null
      ? numeric === 0
      : String(left ?? '') === String(right ?? '')
    return op === 'eq' ? equal : !equal
  }
  if (['gt', 'gte', 'lt', 'lte'].includes(op)) {
    const order = orderedComparison(left, right)
    if (op === 'gt') return order > 0
    if (op === 'gte') return order >= 0
    if (op === 'lt') return order < 0
    return order <= 0
  }
  if (op === 'between') {
    const parts = Array.isArray(right) ? right : []
    if (parts.length !== 2) return false
    return orderedComparison(left, parts[0]) >= 0 &&
      orderedComparison(left, parts[1]) <= 0
  }
  const candidates = Array.isArray(right)
    ? right
    : String(right ?? '').split(',').map((item) => item.trim()).filter(Boolean)
  const contained = candidates.some((candidate) => compareValues(left, 'eq', candidate))
  if (op === 'in') return contained
  if (op === 'not_in') return !contained
  if (op === 'contains') {
    if (Array.isArray(left)) {
      return left.some((item) => compareValues(item, 'eq', right))
    }
    return String(left ?? '').includes(String(right ?? ''))
  }
  return false
}

function orderedComparison(left: unknown, right: unknown): number {
  const numeric = compareFormulaNumbers(left, right)
  if (numeric !== null) return numeric
  const leftText = String(left ?? '')
  const rightText = String(right ?? '')
  return leftText === rightText ? 0 : leftText > rightText ? 1 : -1
}

function truthy(value: unknown): boolean {
  if (typeof value === 'string') return value === 'true' || value === '1'
  return Boolean(value)
}

function stringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String)
  if (typeof value === 'string') {
    return value.split(',').map((item) => item.trim()).filter(Boolean)
  }
  return []
}

function intersectOptions(current: string[] | undefined, next: string[]): string[] {
  if (!current) return next
  return current.filter((item) => next.includes(item))
}
