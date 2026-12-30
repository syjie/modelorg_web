import type { EntityFieldDTO } from '../../api/entity'
import type { RuleAction } from '../../types/rules'
import { safeJumpTarget } from './evaluate'

export type LegacyRuleTrigger =
  | 'page_load'
  | 'field_change'
  | 'submit'
  | 'button_click'

export interface LegacyPageEventInput {
  id: string
  category: string
  trigger: string
  action: string
}

export interface LegacyPageEventMapping {
  event: LegacyPageEventInput
  status: 'mapped' | 'unconverted'
  targetTrigger?: LegacyRuleTrigger
  targetTriggerLabel?: string
  actions: RuleAction[]
  summaries: string[]
  reason?: string
}

const TRIGGER_META: Record<string, {
  target: LegacyRuleTrigger
  label: string
  triggers: string[]
}> = {
  page_load: {
    target: 'page_load',
    label: '页面加载',
    triggers: ['', 'page_load'],
  },
  field_change: {
    target: 'field_change',
    label: '字段变更',
    triggers: ['', 'field_change'],
  },
  validation: {
    target: 'submit',
    label: '提交校验',
    triggers: ['before_save', 'before_submit'],
  },
  button_click: {
    target: 'button_click',
    label: '按钮点击',
    triggers: ['', 'button_click', 'custom_action'],
  },
}

const ACTION_ALIASES: Record<string, string> = {
  显示: 'visible',
  show: 'visible',
  隐藏: 'hide',
  hide: 'hide',
  必填: 'required',
  required: 'required',
  只读: 'readonly',
  readonly: 'readonly',
  提示: 'hint',
  hint: 'hint',
  设置: 'set',
  赋值: 'set',
  set: 'set',
  清空: 'clear',
  clear: 'clear',
  跳转: 'jump',
  打开: 'jump',
  jump: 'jump',
  navigate: 'jump',
}

function normalizeLegacyText(value: string): string {
  return value.trim().replace(/：/g, ':').replace(/＝/g, '=')
}

function resolveField(
  token: string,
  fields: EntityFieldDTO[],
): { field?: EntityFieldDTO; reason?: string } {
  const reference = token.trim().replace(/^[`'"]|[`'"]$/g, '')
  if (!reference) return { reason: '未指定目标字段' }
  const byCode = fields.find((field) => field.field === reference)
  if (byCode) {
    return byCode.status === 1
      ? { field: byCode }
      : { reason: `字段 ${reference} 已停用` }
  }
  if (/^\d+$/.test(reference)) {
    const byId = fields.find((field) => String(field.id) === reference)
    if (byId) {
      return byId.status === 1
        ? { field: byId }
        : { reason: `字段 ${byId.field} 已停用` }
    }
  }
  const byLabel = fields.filter((field) => field.label === reference)
  if (byLabel.length === 1) {
    return byLabel[0].status === 1
      ? { field: byLabel[0] }
      : { reason: `字段 ${byLabel[0].field} 已停用` }
  }
  if (byLabel.length > 1) {
    return { reason: `字段名称“${reference}”不唯一，请使用字段编码` }
  }
  return { reason: `字段“${reference}”不存在` }
}

function splitTargetAndValue(
  value: string,
  requireSeparator: boolean,
): { target: string; rest?: string } | { reason: string } {
  const equalIndex = value.indexOf('=')
  if (equalIndex >= 0) {
    return {
      target: value.slice(0, equalIndex).trim(),
      rest: value.slice(equalIndex + 1).trim(),
    }
  }
  const whitespace = value.search(/\s/)
  if (whitespace >= 0) {
    return {
      target: value.slice(0, whitespace).trim(),
      rest: value.slice(whitespace).trim(),
    }
  }
  return requireSeparator
    ? { reason: '缺少字段与动作值之间的分隔符，例如 提示:name=说明' }
    : { target: value.trim() }
}

function actionSummary(action: RuleAction, field?: EntityFieldDTO): string {
  const fieldLabel = field ? `${field.label}（${field.field}）` : action.target
  switch (action.action) {
    case 'visible':
      return `${action.value === false ? '隐藏' : '显示'}字段 ${fieldLabel}`
    case 'required':
      return `字段 ${fieldLabel} 必填`
    case 'readonly':
      return `字段 ${fieldLabel} 只读`
    case 'hint':
      return `字段 ${fieldLabel} 提示“${String(action.value ?? '')}”`
    case 'set':
      return `字段 ${fieldLabel} 设置为 ${String(action.value ?? '')}`
    case 'clear':
      return `清空字段 ${fieldLabel}`
    case 'jump':
      return `跳转至 ${String(action.value ?? '')}`
    default:
      return `${action.action}:${action.target}`
  }
}

function parseLegacyAction(
  raw: string,
  fields: EntityFieldDTO[],
): { actions?: RuleAction[]; summaries?: string[]; reason?: string } {
  const normalized = normalizeLegacyText(raw)
  if (!normalized) return { reason: '执行动作为空' }
  const prefix = /^([^\s:]+)\s*(?::\s*|\s+)([\s\S]*)$/.exec(normalized)
  if (!prefix) {
    return { reason: `无法转换动作“${normalized}”，需使用“动作:字段或值”格式` }
  }
  const actionName = ACTION_ALIASES[prefix[1].toLowerCase()] ||
    ACTION_ALIASES[prefix[1]]
  if (!actionName) {
    return { reason: `无法转换动作“${prefix[1]}”` }
  }
  const operand = prefix[2].trim()
  if (!operand) return { reason: '动作缺少目标字段或跳转地址' }

  if (actionName === 'jump') {
    const target = safeJumpTarget(operand)
    if (!target) {
      return { reason: `跳转地址“${operand}”不是合法的站内路径` }
    }
    const action: RuleAction = { target: '', action: 'jump', value: target }
    return { actions: [action], summaries: [actionSummary(action)] }
  }

  if (actionName === 'hint' || actionName === 'set') {
    const split = splitTargetAndValue(operand, true)
    if ('reason' in split) return split
    if (!split.rest) {
      return {
        reason: actionName === 'hint'
          ? '提示动作缺少提示文本'
          : '设置值动作缺少目标值',
      }
    }
    const resolved = resolveField(split.target, fields)
    if (!resolved.field) return resolved
    const action: RuleAction = {
      target: resolved.field.field,
      action: actionName,
      value: split.rest,
    }
    return {
      actions: [action],
      summaries: [actionSummary(action, resolved.field)],
    }
  }

  const split = splitTargetAndValue(operand, false)
  if ('reason' in split) return split
  if (split.rest) {
    return { reason: `“${prefix[1]}”动作只接受目标字段，不接受额外值` }
  }
  const resolved = resolveField(split.target, fields)
  if (!resolved.field) return resolved
  let action: RuleAction
  if (actionName === 'visible') {
    action = { target: resolved.field.field, action: 'visible', value: true }
  } else if (actionName === 'hide') {
    action = { target: resolved.field.field, action: 'visible', value: false }
  } else if (actionName === 'required' || actionName === 'readonly') {
    action = { target: resolved.field.field, action: actionName, value: true }
  } else {
    action = { target: resolved.field.field, action: 'clear' }
  }
  return {
    actions: [action],
    summaries: [actionSummary(action, resolved.field)],
  }
}

/** 将旧页面事件转换为规则入口和动作清单；无法转换的项保留原配置并说明原因。 */
export function mapLegacyPageEvents(
  events: LegacyPageEventInput[],
  fields: EntityFieldDTO[],
): LegacyPageEventMapping[] {
  return events.map((event) => {
    const copiedEvent = { ...event }
    const triggerMeta = TRIGGER_META[event.category]
    if (!triggerMeta) {
      return {
        event: copiedEvent,
        status: 'unconverted',
        actions: [],
        summaries: [],
        reason: `未知事件分类“${event.category || '未填写'}”`,
      }
    }
    if (!triggerMeta.triggers.includes(event.trigger)) {
      return {
        event: copiedEvent,
        status: 'unconverted',
        actions: [],
        summaries: [],
        reason: `事件分类与触发条件“${event.trigger || '未填写'}”不匹配`,
      }
    }
    const parsed = parseLegacyAction(event.action, fields)
    if (!parsed.actions || parsed.actions.length === 0) {
      return {
        event: copiedEvent,
        status: 'unconverted',
        actions: [],
        summaries: [],
        reason: parsed.reason || '动作无法转换',
      }
    }
    return {
      event: copiedEvent,
      status: 'mapped',
      targetTrigger: triggerMeta.target,
      targetTriggerLabel: triggerMeta.label,
      actions: parsed.actions,
      summaries: parsed.summaries || [],
    }
  })
}
