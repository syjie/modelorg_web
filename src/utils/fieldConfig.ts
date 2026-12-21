export const DEFAULT_SOURCE_OPTIONS = [
  { value: 'fixed', label: '固定值' },
  { value: 'user', label: '当前用户' },
  { value: 'dept', label: '当前部门' },
  { value: 'filler_dept', label: '填单人部门' },
  { value: 'date', label: '填写当天' },
  { value: 'date_prev', label: '填写前一天' },
  { value: 'date_next', label: '填写后一天' },
  { value: 'time', label: '当天时间' },
  { value: 'datetime', label: '填写当时 / 提单时间' },
] as const

export const TEXT_FORMAT_OPTIONS = [
  { value: 'plain', label: '普通' },
  { value: 'email', label: '邮箱' },
  { value: 'phone', label: '手机号' },
] as const

const DEFAULT_SOURCE_ALIASES: Record<string, string> = {
  '': '',
  无: '',
  none: '',
  fixed: 'fixed',
  固定值: 'fixed',
  自定义: 'fixed',
  特定日期: 'fixed',
  user: 'user',
  current_user: 'user',
  filler: 'user',
  当前用户: 'user',
  填单人: 'user',
  dept: 'dept',
  current_dept: 'dept',
  当前部门: 'dept',
  filler_dept: 'filler_dept',
  填单人部门: 'filler_dept',
  date: 'date',
  current_date: 'date',
  当前日期: 'date',
  填写当天: 'date',
  date_prev: 'date_prev',
  current_date_prev: 'date_prev',
  填写前一天: 'date_prev',
  date_next: 'date_next',
  current_date_next: 'date_next',
  填写后一天: 'date_next',
  time: 'time',
  current_time: 'time',
  当前时间: 'time',
  当天时间: 'time',
  datetime: 'datetime',
  current_datetime: 'datetime',
  当前日期时间: 'datetime',
  填写当时: 'datetime',
  提单时间: 'datetime',
}

/** 归一化默认值来源，兼容中文历史配置与后端内部编码。 */
export function normalizeDefaultSource(raw: unknown): string {
  const value = String(raw ?? '').trim()
  if (!value) return ''
  return DEFAULT_SOURCE_ALIASES[value] ?? DEFAULT_SOURCE_ALIASES[value.toLowerCase()] ?? value
}

/** 归一化文本校验格式，兼容 mobile/telephone 历史值。 */
export function normalizeTextFormat(raw: unknown): '' | 'email' | 'phone' {
  const value = String(raw ?? '').trim().toLowerCase()
  if (value === 'email' || value === '邮箱' || value === '电子邮箱') return 'email'
  if (
    value === 'mobile' ||
    value === 'phone' ||
    value === 'telephone' ||
    value === '手机号' ||
    value === '手机号码' ||
    value === '手机' ||
    value === '电话'
  ) {
    return 'phone'
  }
  return ''
}
