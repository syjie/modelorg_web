import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Form } from 'antd'
import type { FormInstance } from 'antd'

import type { DesignRule } from '../types/rules'
import {
  evaluateRuntimeRules,
  type RuntimeRuleEvaluation,
  type RuntimeRuleState,
} from '../utils/rules/evaluate'
import {
  evaluateFormula,
  formulaFieldType,
  type FormulaConfig,
} from '../utils/formula'
import { snapshotBusinessClock } from '../utils/businessClock'
import { FORMULA_TIMEZONE, formulaTimeVariables } from '../utils/ruleVariables'

interface UseRuntimeRulesOptions {
  fields: Array<{ field: string; type?: string }>
  rules: DesignRule[]
  baseStates: Record<string, RuntimeRuleState>
  triggers: string[]
  variables?: Record<string, unknown>
  lookupRecords?: Record<string, Record<string, unknown>>
  formulas?: Array<{ target: string; config: FormulaConfig }>
  now?: Date
  location?: string
  onJump?: (target: string) => void
  active?: boolean
  resetKey?: string | number
  initialValues?: Record<string, unknown>
}

/** Evaluate related computed fields in dependency order for form and detail previews. */
export function evaluateFormulas(
  values: Record<string, unknown>,
  formulas: Array<{ target: string; config: FormulaConfig }>,
  fieldTypes: Record<string, string>,
  variables: Record<string, unknown>,
  now: Date,
  location: string,
) {
  if (formulas.length === 0) return values
  const byTarget = new Map<string, FormulaConfig>()
  formulas.forEach((item) => {
    if (item.config.expression?.trim() && !item.config.redacted) {
      byTarget.set(item.target, item.config)
    }
  })
  const result: Record<string, unknown> = { ...values }
  const visiting = new Set<string>()
  const done = new Set<string>()
  const evaluateTarget = (target: string) => {
    if (done.has(target) || visiting.has(target)) return
    const config = byTarget.get(target)
    if (!config) return
    visiting.add(target)
    try {
      const dependencies = evaluateFormula(config, {
        values: result,
        variables,
        fieldTypes,
        now,
        location,
      }).dependencies
      dependencies.forEach((dependency) => {
        if (byTarget.has(dependency)) evaluateTarget(dependency)
      })
      const evaluated = evaluateFormula(config, {
        values: result,
        variables,
        fieldTypes,
        now,
        location,
      })
      result[target] = evaluated.value
    } catch {
      // 预览公式失败时保留输入值，正式提交仍由服务端校验并报错。
    } finally {
      visiting.delete(target)
      done.add(target)
    }
  }
  Array.from(byTarget.keys()).forEach(evaluateTarget)
  return result
}

function evaluateRuntimeState(
  values: Record<string, unknown>,
  baseStates: Record<string, RuntimeRuleState>,
  rules: DesignRule[],
  triggers: string[],
  variables: Record<string, unknown>,
  lookupRecords: Record<string, Record<string, unknown>>,
  formulas: Array<{ target: string; config: FormulaConfig }>,
  fieldTypes: Record<string, string>,
  now: Date,
  location: string,
) {
  let evaluation = evaluateRuntimeRules(
    values,
    baseStates,
    rules,
    triggers,
    variables,
    lookupRecords,
  )
  if (formulas.length === 0) return evaluation
  let formulaValues = evaluateFormulas(
    evaluation.values,
    formulas,
    fieldTypes,
    variables,
    now,
    location,
  )
  evaluation = evaluateRuntimeRules(
    formulaValues,
    baseStates,
    rules,
    triggers,
    variables,
    lookupRecords,
  )
  formulaValues = evaluateFormulas(
    evaluation.values,
    formulas,
    fieldTypes,
    variables,
    now,
    location,
  )
  const states: Record<string, RuntimeRuleState> = { ...evaluation.states }
  formulas.forEach((item) => {
    if (!item.config.expression?.trim() || item.config.redacted) return
    const current = states[item.target] || {
      visible: baseStates[item.target]?.visible ?? true,
      required: baseStates[item.target]?.required ?? false,
      readonly: true,
    }
    states[item.target] = { ...current, readonly: true }
  })
  return {
    states,
    values: formulaValues,
    trace: evaluation.trace,
    jump: evaluation.jump,
    jumpTrigger: evaluation.jumpTrigger,
  }
}

function ruleTargets(rule: DesignRule): string[] {
  const targets = new Set<string>()
  const actions = [...(rule.then || []), ...(rule.else || [])]
  actions.forEach((action) => {
    if (typeof action.target === 'string' && action.target) {
      targets.add(action.target)
    }
  })
  return Array.from(targets)
}

interface RuntimeEvaluationContext {
  values: Record<string, unknown>
  fields: Array<{ field: string; type?: string }>
  rules: DesignRule[]
  baseStates: Record<string, RuntimeRuleState>
  variables: Record<string, unknown>
  lookupRecords: Record<string, Record<string, unknown>>
  formulas: Array<{ target: string; config: FormulaConfig }>
  fieldTypes: Record<string, string>
  now: Date
  location: string
  initialValues?: Record<string, unknown>
  onJump?: (target: string) => void
}

function effectiveRuleValues(
  values: Record<string, unknown>,
  initialValues?: Record<string, unknown>,
): Record<string, unknown> {
  return { ...(initialValues || {}), ...values }
}

function fieldValueSignature(
  fields: Array<{ field: string }>,
  values: Record<string, unknown>,
): string {
  return JSON.stringify(Object.fromEntries(
    fields.map(({ field }) => [field, values[field]]),
  ))
}

function evaluateTriggerJump(
  context: RuntimeEvaluationContext,
  trigger: 'page_load' | 'field_change',
): string | undefined {
  return evaluateRuntimeState(
    context.values,
    context.baseStates,
    context.rules,
    [trigger],
    context.variables,
    context.lookupRecords,
    context.formulas,
    context.fieldTypes,
    context.now,
    context.location,
  ).jump
}

/** 将联动规则接到 antd 表单，返回值变化、状态和只读/必填判定。 */
export function useRuntimeRules(
  form: FormInstance,
  options: UseRuntimeRulesOptions,
) {
  const [buttonStateOverrides, setButtonStateOverrides] = useState<
    Record<string, RuntimeRuleState>
  >({})
  const [pageEvaluation, setPageEvaluation] =
    useState<RuntimeRuleEvaluation | null>(null)
  const [fieldChangeActive, setFieldChangeActive] = useState(false)
  const active = options.active ?? true
  const activeRef = useRef(false)
  const pageLoadReadyRef = useRef(false)
  const fieldBaselineRef = useRef('')
  const lastFieldJumpRef = useRef('')
  const watchedValues = Form.useWatch(
    (allValues: Record<string, unknown>) => allValues,
    { form, preserve: true },
  ) as Record<string, unknown> | undefined
  const values = useMemo(
    () => ({
      ...(form.getFieldsValue(true) as Record<string, unknown>),
      ...(watchedValues || {}),
    }),
    [form, watchedValues],
  )
  const fieldTypes = useMemo(() => {
    const result: Record<string, string> = {}
    options.fields.forEach((field) => {
      result[field.field] = formulaFieldType(field.type)
    })
    return result
  }, [options.fields])
  const runtimeRules = useMemo(
    () => options.rules.filter((rule) => rule.trigger !== 'button_click'),
    [options.rules],
  )
  const pageRules = useMemo(
    () => options.triggers.includes('page_load')
      ? runtimeRules.filter(
          (rule) => !rule.trigger || rule.trigger === 'page_load',
        )
      : [],
    [options.triggers, runtimeRules],
  )
  const fieldRules = useMemo(
    () => options.triggers.includes('field_change')
      ? runtimeRules.filter(
          (rule) => !rule.trigger || rule.trigger === 'field_change',
        )
      : [],
    [options.triggers, runtimeRules],
  )
  const fieldClockKey = options.fields
    .map((field) => `${field.field}:${field.type || ''}`)
    .join('|')
  const operationClock = useMemo(
    () => snapshotBusinessClock(),
    [fieldClockKey],
  )
  const evaluationNow = options.now || operationClock.now
  const evaluationLocation = options.location || operationClock.location || FORMULA_TIMEZONE
  const evaluation = useMemo(() => {
    const evaluationVariables = {
      ...(options.variables || {}),
      ...formulaTimeVariables(evaluationNow, evaluationLocation),
    }
    const baseStates = pageEvaluation?.states || options.baseStates
    const activeRules = pageEvaluation && fieldChangeActive
      ? fieldRules
      : []
    const activeTriggers = pageEvaluation && fieldChangeActive
      ? ['field_change']
      : []
    const baseEvaluation = evaluateRuntimeState(
      values,
      baseStates,
      activeRules,
      activeTriggers,
      evaluationVariables,
      options.lookupRecords || {},
      options.formulas || [],
      fieldTypes,
      evaluationNow,
      evaluationLocation,
    )
    const withEntryTrace = pageEvaluation
      ? {
          ...baseEvaluation,
          trace: [...pageEvaluation.trace, ...baseEvaluation.trace],
        }
      : baseEvaluation
    if (Object.keys(buttonStateOverrides).length === 0) return withEntryTrace
    return {
      ...withEntryTrace,
      states: { ...withEntryTrace.states, ...buttonStateOverrides },
    }
  }, [
    fieldChangeActive,
    fieldRules,
    fieldTypes,
    buttonStateOverrides,
    options.baseStates,
    pageEvaluation,
    options.formulas,
    options.lookupRecords,
    evaluationLocation,
    evaluationNow,
    options.variables,
    values,
  ])
  const latestContextRef = useRef<RuntimeEvaluationContext>({
    values,
    fields: options.fields,
    rules: runtimeRules,
    baseStates: options.baseStates,
    variables: {},
    lookupRecords: options.lookupRecords || {},
    formulas: options.formulas || [],
    fieldTypes,
    now: evaluationNow,
    location: evaluationLocation,
    initialValues: options.initialValues,
    onJump: options.onJump,
  })
  latestContextRef.current = {
    values: effectiveRuleValues(evaluation.values, options.initialValues),
    fields: options.fields,
    rules: runtimeRules,
    baseStates: options.baseStates,
    variables: {
      ...(options.variables || {}),
      ...formulaTimeVariables(evaluationNow, evaluationLocation),
    },
    lookupRecords: options.lookupRecords || {},
    formulas: options.formulas || [],
    fieldTypes,
    now: evaluationNow,
    location: evaluationLocation,
    initialValues: options.initialValues,
    onJump: options.onJump,
  }
  const pageRulesRef = useRef(pageRules)
  pageRulesRef.current = pageRules

  useEffect(() => {
    const changes: Record<string, unknown> = {}
    options.fields.forEach((field) => {
      const next = evaluation.values[field.field]
      const current = values[field.field]
      if (JSON.stringify(next) !== JSON.stringify(current)) {
        changes[field.field] = next
      }
    })
    if (Object.keys(changes).length > 0) {
      form.setFieldsValue(changes)
    }
  }, [evaluation, form, options.fields, values])

  useEffect(() => {
    activeRef.current = active
    pageLoadReadyRef.current = false
    fieldBaselineRef.current = ''
    lastFieldJumpRef.current = ''
    setPageEvaluation(null)
    setFieldChangeActive(false)
    setButtonStateOverrides({})
    if (!active) return
    const initialValuesSnapshot = effectiveRuleValues(
      latestContextRef.current.values,
      options.initialValues,
    )
    let cancelled = false
    const timer = window.setTimeout(() => {
      if (cancelled) return
      const context = latestContextRef.current
      const pageResult = evaluateRuntimeState(
        initialValuesSnapshot,
        context.baseStates,
        pageRulesRef.current,
        ['page_load'],
        context.variables,
        context.lookupRecords,
        context.formulas,
        context.fieldTypes,
        context.now,
        context.location,
      )
      const pageValues = effectiveRuleValues(
        pageResult.values,
        context.initialValues,
      )
      const currentValues = effectiveRuleValues(
        context.values,
        context.initialValues,
      )
      let fieldChanged = false
      const mergedValues: Record<string, unknown> = { ...pageValues }
      context.fields.forEach((field) => {
        const current = currentValues[field.field]
        const initial = initialValuesSnapshot[field.field]
        if (JSON.stringify(current) !== JSON.stringify(initial)) {
          mergedValues[field.field] = current
          fieldChanged = true
        }
      })
      const changes: Record<string, unknown> = {}
      context.fields.forEach((field) => {
        const current = form.getFieldValue(field.field)
        const next = mergedValues[field.field]
        if (JSON.stringify(next) !== JSON.stringify(current)) {
          changes[field.field] = next
        }
      })
      if (Object.keys(changes).length > 0) form.setFieldsValue(changes)
      fieldBaselineRef.current = fieldValueSignature(
        context.fields,
        mergedValues,
      )
      setFieldChangeActive(fieldChanged)
      setPageEvaluation(pageResult)
      pageLoadReadyRef.current = true
      if (pageResult.jump) context.onJump?.(pageResult.jump)
    }, 0)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [active, form, options.resetKey])

  useEffect(() => {
    if (!active || !activeRef.current || !pageLoadReadyRef.current) return
    const context = latestContextRef.current
    const signature = fieldValueSignature(context.fields, context.values)
    if (signature === fieldBaselineRef.current) return
    fieldBaselineRef.current = signature
    setFieldChangeActive(true)
    const target = evaluateTriggerJump(context, 'field_change')
    if (!target) {
      lastFieldJumpRef.current = ''
      return
    }
    if (lastFieldJumpRef.current === target) return
    lastFieldJumpRef.current = target
    context.onJump?.(target)
  }, [active, evaluation, options.resetKey])

  const runButtonClick = useCallback((ruleId: string): { jump?: string } => {
    const rule = options.rules.find((item) =>
      item.id === ruleId && item.enabled && item.trigger === 'button_click',
    )
    if (!rule) return {}
    const currentValues = (form.getFieldsValue(true) || {}) as Record<string, unknown>
    const evaluationVariables = {
      ...(options.variables || {}),
      ...formulaTimeVariables(evaluationNow, evaluationLocation),
    }
    const normal = evaluateRuntimeState(
      currentValues,
      pageEvaluation?.states || options.baseStates,
      pageEvaluation && fieldChangeActive ? fieldRules : [],
      pageEvaluation && fieldChangeActive ? ['field_change'] : [],
      evaluationVariables,
      options.lookupRecords || {},
      options.formulas || [],
      fieldTypes,
      evaluationNow,
      evaluationLocation,
    )
    const targets = new Set(ruleTargets(rule))
    const baseStates: Record<string, RuntimeRuleState> = { ...normal.states }
    Object.entries(buttonStateOverrides).forEach(([field, state]) => {
      if (!targets.has(field)) baseStates[field] = state
    })
    const clicked = evaluateRuntimeState(
      normal.values,
      baseStates,
      [rule],
      ['button_click'],
      evaluationVariables,
      options.lookupRecords || {},
      options.formulas || [],
      fieldTypes,
      evaluationNow,
      evaluationLocation,
    )
    const changedValues: Record<string, unknown> = {}
    options.fields.forEach((field) => {
      if (JSON.stringify(clicked.values[field.field]) !==
        JSON.stringify(currentValues[field.field])) {
        changedValues[field.field] = clicked.values[field.field]
      }
    })
    if (Object.keys(changedValues).length > 0) {
      form.setFieldsValue(changedValues)
    }
    const nextOverrides: Record<string, RuntimeRuleState> = {}
    Object.entries(buttonStateOverrides).forEach(([field, state]) => {
      if (!targets.has(field)) nextOverrides[field] = state
    })
    targets.forEach((field) => {
      const next = clicked.states[field]
      const base = normal.states[field]
      if (next && base && JSON.stringify(next) !== JSON.stringify(base)) {
        nextOverrides[field] = next
      }
    })
    setButtonStateOverrides(nextOverrides)
    if (clicked.jump) {
      lastFieldJumpRef.current = clicked.jump
      fieldBaselineRef.current = fieldValueSignature(
        options.fields,
        effectiveRuleValues(clicked.values, options.initialValues),
      )
      options.onJump?.(clicked.jump)
    }
    return clicked.jump ? { jump: clicked.jump } : {}
  }, [
    buttonStateOverrides,
    fieldTypes,
    form,
    options.baseStates,
    options.fields,
    options.formulas,
    evaluationLocation,
    evaluationNow,
    options.lookupRecords,
    options.onJump,
    options.initialValues,
    options.rules,
    options.variables,
    fieldChangeActive,
    fieldRules,
    pageEvaluation,
  ])
  const resetButtonState = useCallback(() => {
    setButtonStateOverrides({})
  }, [])

  return {
    states: evaluation.states,
    evaluation,
    buttonRules: options.rules.filter((rule) =>
      rule.enabled && rule.trigger === 'button_click',
    ),
    runButtonClick,
    resetButtonState,
  }
}
