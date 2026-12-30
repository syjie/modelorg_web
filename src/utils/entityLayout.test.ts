import { describe, expect, it } from 'vitest'

import {
  configuredLayoutFields,
  isEntityLayoutConfigured,
} from './entityLayout'

describe('entity layout configuration detection', () => {
  it('distinguishes an absent fields array from an intentionally empty one', () => {
    expect(isEntityLayoutConfigured({ schema_json: {} })).toBe(false)
    expect(configuredLayoutFields({ schema_json: { fields: undefined } })).toBeNull()
    expect(isEntityLayoutConfigured({ schema_json: { fields: [] } })).toBe(true)
    expect(configuredLayoutFields({ schema_json: { fields: [] } })).toEqual([])
  })
})
