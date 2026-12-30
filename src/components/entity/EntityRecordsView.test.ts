import { describe, expect, it } from 'vitest'

import type { EntityFieldDTO, RecordRow } from '../../api/entity'
import { isPendingFormula } from './EntityRecordsView'

function computedField(activatedAt?: string): EntityFieldDTO {
  return {
    id: 1,
    entity_id: 1,
    field: 'amount',
    type: 'number',
    label: '金额',
    default_source: '',
    sort: 1,
    status: 1,
    is_system: false,
    formula_json: {
      expression: 'price * qty',
      result_type: 'number',
      activated_at: activatedAt,
    },
  }
}

describe('EntityRecordsView formula state', () => {
  it('shows pending state only for records older than formula activation', () => {
    const active = computedField('2026-12-17T10:00:00+08:00')
    expect(isPendingFormula(active, {
      id: 1,
      update_time: '2026-12-17T09:59:59+08:00',
    } as RecordRow)).toBe(true)
    expect(isPendingFormula(active, {
      id: 1,
      update_time: '2026-12-17T10:00:01+08:00',
    } as RecordRow)).toBe(false)
    expect(isPendingFormula(computedField(), {
      id: 1,
      update_time: '2026-12-17T09:59:59+08:00',
    } as RecordRow)).toBe(false)
  })

  it('does not miss records created in the same JavaScript millisecond', () => {
    const active = computedField('2026-12-17T10:00:00.123900+08:00')
    expect(isPendingFormula(active, {
      id: 1,
      update_time: '2026-12-17T10:00:00.123600+08:00',
    } as RecordRow)).toBe(true)
    expect(isPendingFormula(active, {
      id: 1,
      update_time: '2026-12-17T10:00:00.124100+08:00',
    } as RecordRow)).toBe(false)
    expect(isPendingFormula(computedField('2026-12-17T10:00:00.123100+08:00'), {
      id: 1,
      update_time: '2026-12-17T10:00:00.123900+08:00',
    } as RecordRow)).toBe(false)
  })
})
