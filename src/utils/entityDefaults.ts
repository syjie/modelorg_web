import type { EntityFieldDTO } from '../api/entity'
import type { Me } from '../api/auth'
import { snapshotBusinessClock } from './businessClock'
import { normalizeDefaultSource } from './fieldConfig'

/** Compute new-form defaults once using the shared business clock and signed-in identity. */
export function entityInitialValues(fields: EntityFieldDTO[], user: Me | null, now = snapshotBusinessClock().now): Record<string, unknown> {
  const values: Record<string, unknown> = {}
  const businessDate = new Date((now.getTime() || Date.now()) + 8 * 60 * 60 * 1000)
  const date = businessDate.toISOString().slice(0, 10)
  const time = businessDate.toISOString().slice(11, 19)
  for (const field of fields) {
    if (!field.props_json?.designer_component || field.status !== 1) continue
    const anchorDate = (raw: string) => field.type === 'date' && field.props_json?.date_precision === 'year' ? raw.slice(0, 4) + '-01-01'
      : field.type === 'date' && field.props_json?.date_precision === 'month' ? raw.slice(0, 7) + '-01' : raw
    switch (normalizeDefaultSource(field.default_source)) {
      case 'fixed': {
        const value = field.props_json.default_value
        if (value !== undefined) values[field.field] = value
        break
      }
      case 'user':
      case 'dept':
      case 'filler_dept': {
        const id = field.default_source === 'user' ? user?.uid : user?.dept_id
        if (id) values[field.field] = field.props_json.multiple ? [id] : id
        break
      }
      case 'date': values[field.field] = anchorDate(date); break
      case 'date_prev':
      case 'date_next': {
        const day = new Date(businessDate.getTime())
        day.setUTCDate(day.getUTCDate() + (field.default_source === 'date_prev' ? -1 : 1))
        values[field.field] = anchorDate(day.toISOString().slice(0, 10))
        break
      }
      case 'time': values[field.field] = time; break
      case 'datetime': values[field.field] = date + 'T' + time; break
    }
  }
  return values
}
