import dayjs from 'dayjs'

// formatDateTime 将 RFC3339 时间格式化为紧凑的本地时间展示。
export function formatDateTime(value?: string | null): string {
  if (!value) {
    return '—'
  }
  const parsed = dayjs(value)
  return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm') : value
}
