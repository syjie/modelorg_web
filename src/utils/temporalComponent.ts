import dayjs, { type Dayjs } from 'dayjs'
import type { EntityFieldDTO } from '../api/entity'
import { snapshotBusinessClock } from './businessClock'

export function managedTemporal(field: EntityFieldDTO) {
  return ['date', 'datetime', 'time', 'datetimerange'].includes(field.type) && field.props_json?.designer_component === field.type
}

/** Interpret absolute instants in Beijing; plain dates and times retain their text. */
export function temporalDate(value: unknown, kind: string): Dayjs | null {
  if (value == null || value === '') return null
  let text = String(value)
  if (kind === 'time') text = '2000-01-01T' + text
  else if (/T.*(?:Z|[+-]\d{2}:?\d{2})$/.test(text) || value instanceof Date) {
    const timestamp = new Date(value instanceof Date ? value.getTime() : text)
    if (Number.isFinite(timestamp.getTime())) text = new Date(timestamp.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 19)
  }
  const parsed = dayjs(text)
  return parsed.isValid() ? parsed : null
}
export function temporalDisplayFormat(field: EntityFieldDTO) {
  const props = field.props_json || {}
  if (field.type === 'date') {
    if (props.date_precision === 'year') return 'YYYY'
    if (props.date_precision === 'month') return 'YYYY-MM'
    return props.date_format === 'slash' ? 'YYYY/MM/DD' : props.date_format === 'chinese' ? 'YYYY年MM月DD日' : 'YYYY-MM-DD'
  }
  if (field.type === 'time') return props.show_seconds ? 'HH:mm:ss' : 'HH:mm'
  if (field.type === 'datetimerange' && props.range_mode === 'date') return 'YYYY-MM-DD'
  return (props.date_format === 'chinese' ? 'YYYY年MM月DD日' : 'YYYY-MM-DD') + (props.show_seconds ? ' HH:mm:ss' : ' HH:mm')
}

export function formatTemporalValue(field: EntityFieldDTO, value: unknown) {
  const format = temporalDisplayFormat(field)
  if (field.type === 'datetimerange' && Array.isArray(value)) {
    const kind = field.props_json?.range_mode === 'date' ? 'date' : 'datetime'
    return value.map(item => temporalDate(item, kind)?.format(format) || '').join(' ~ ')
  }
  return temporalDate(value, field.type)?.format(format) || String(value ?? '')
}

export function temporalBound(field: EntityFieldDTO, side: 'temporal_min' | 'temporal_max', values: Record<string, unknown> = {}) {
  const rule = field.validate_json?.[side]
  if (!rule) return null
  const kind = field.type === 'datetimerange' ? field.props_json?.range_mode === 'date' ? 'date' : 'datetime' : field.type
  if (rule.kind === 'current') {
    const now = temporalDate(snapshotBusinessClock().now, kind === 'time' ? 'datetime' : kind)
    return kind === 'date' ? now?.startOf('day') || null : kind === 'time' && now ? dayjs('2000-01-01T' + now.format('HH:mm:ss')) : now
  }
  return temporalDate(rule.kind === 'field' ? values[rule.value] : rule.kind === 'fixed' ? rule.value : undefined, kind)
}
export function temporalDuration(field: EntityFieldDTO, value: unknown) {
  if (!Array.isArray(value) || value.length !== 2) return ''
  const dateOnly = field.props_json?.range_mode === 'date'
  const start = temporalDate(value[0], dateOnly ? 'date' : 'datetime')
  const end = temporalDate(value[1], dateOnly ? 'date' : 'datetime')
  if (!start || !end) return ''
  if (dateOnly) return end.startOf('day').diff(start.startOf('day'), 'day') + 1 + ' 天'
  return field.props_json?.duration_unit === 'minute' ? end.diff(start, 'minute', true) + ' 分钟' : Number(end.diff(start, 'hour', true).toFixed(2)) + ' 小时'
}
