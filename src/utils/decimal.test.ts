import { describe, expect, it } from 'vitest'

import { compareDecimalText, decimalText } from './decimal'

describe('decimalText', () => {
  it('keeps large decimal input as text and compares exactly', () => {
    expect(decimalText('9007199254740993')).toBe('9007199254740993')
    expect(compareDecimalText('9007199254740993', '9007199254740992')).toBe(1)
    expect(compareDecimalText('1/2', '0.5')).toBeNull()
  })
})
