import { snapshotBusinessClock } from './businessClock'
import { formatFormulaDate, formatFormulaDateTime } from './formula'

export interface RuleVariableUser {
  uid?: number
  username?: string
  dept_id?: number
  dept_name?: string
}

export const FORMULA_TIMEZONE = 'Asia/Shanghai'

export function formulaTimeVariables(
  now: Date,
  location = FORMULA_TIMEZONE,
): Record<string, string> {
  return {
    today: formatFormulaDate(now, location),
    now: formatFormulaDateTime(now, location),
    submit_time: formatFormulaDateTime(now, location),
  }
}

// buildRuleVariables 统一前后端在页面加载、字段变化、提交和按钮点击时的系统变量。
export function buildRuleVariables(
  user: RuleVariableUser | null | undefined,
  now?: Date,
): Record<string, unknown> {
  const clock = snapshotBusinessClock()
  return {
    current_user: user?.username || '',
    current_user_id: user?.uid,
    current_dept: user?.dept_name || '',
    current_dept_id: user?.dept_id,
    ...formulaTimeVariables(now || clock.now, clock.location),
  }
}
