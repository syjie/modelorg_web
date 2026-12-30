import { describe, expect, it } from 'vitest'

import { parseTimestampNanoseconds } from './timestamp'

describe('parseTimestampNanoseconds', () => {
  it('keeps sub-millisecond timestamp ordering without rounding', () => {
    expect(parseTimestampNanoseconds('2026-12-17T10:00:00.123900+08:00'))
      .toBe(BigInt(Date.parse('2026-12-17T10:00:00.123+08:00')) * 1_000_000n + 900_000n)
    expect(parseTimestampNanoseconds('2026-12-17T10:00:00.123600+08:00'))
      .toBeLessThan(parseTimestampNanoseconds('2026-12-17T10:00:00.123900+08:00')!)
    expect(parseTimestampNanoseconds('2026-12-17T10:00:00.123900+08:00'))
      .toBeLessThan(parseTimestampNanoseconds('2026-12-17T10:00:00.124100+08:00')!)
  })
})
