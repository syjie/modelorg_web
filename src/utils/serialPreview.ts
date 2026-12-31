import { snapshotBusinessClock } from './businessClock'

/** Format a possible number without allocating a business counter. */
export function serialPreview(props: Record<string, unknown> = {}) {
  const date = new Date(snapshotBusinessClock().now.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10).replace(/-/g, '')
  const digits = Math.max(1, Math.min(14, Number(props.digits || 4)))
  const sequence = '1'.padStart(digits, '0')
  const format = props.date_format ?? 'Ymd'
  const datePart = format === 'Ymd' ? date : format === 'Ym' ? date.slice(0, 6) : format === 'Y' ? date.slice(0, 4) : ''
  if (typeof props.template === 'string' && props.template) {
    return props.template.replace(/\{(YYYY|YY|MM|DD|seq|SEQ)\}/g, (_, key: string) => ({
      YYYY: date.slice(0, 4), YY: date.slice(2, 4), MM: date.slice(4, 6), DD: date.slice(6, 8), seq: sequence, SEQ: '1',
    })[key] || '')
  }
  return [String(props.prefix || ''), datePart, sequence].filter(Boolean).join(String(props.separator || ''))
}
