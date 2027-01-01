import { describe, expect, it } from 'vitest'
import {
  evaluateFormula,
  extractFormulaDependencies,
  FormulaError,
  formulaFieldType,
  validateFormula,
  type FormulaConfig,
} from './formula'

function evaluateNumber(expression: string, values: Record<string, unknown> = {}, scale = 2) {
  const value = evaluateFormula(
    { expression, result_type: 'number', scale },
    { values, now: new Date(2026, 2, 1, 8, 30, 0) },
  ).value
  expect(typeof value).toBe('string')
  return Number(value)
}

describe('formula evaluation', () => {
  it('uses the same identifier types as backend entity and flow formulas', () => {
    expect(formulaFieldType('calculate')).toBe('number')
    expect(formulaFieldType('lookup')).toBe('number')
    expect(formulaFieldType('member')).toBe('number')
    expect(formulaFieldType('department')).toBe('number')
    expect(formulaFieldType('switch')).toBe('boolean')
    expect(formulaFieldType('date')).toBe('date')
    expect(formulaFieldType('datetime')).toBe('datetime')
    expect(formulaFieldType('checkbox')).toBe('string')
  })

  it('uses decimal fixed point arithmetic for 0.1 + 0.2', () => {
    expect(evaluateNumber('0.1 + 0.2')).toBe(0.3)
    expect(evaluateNumber('0.3 - 0.1')).toBe(0.2)
    expect(evaluateNumber('1.1 * 1.1')).toBe(1.21)
  })

  it('adds decimal-string values as numbers when field metadata says number', () => {
    const value = evaluateFormula(
      { expression: 'amount + 1', result_type: 'number', scale: 2 },
      { values: { amount: '0.1' }, fieldTypes: { amount: 'number' } },
    ).value
    expect(Number(value)).toBe(1.1)
  })

  it('bounds numeric literals, round scale and intermediate values', () => {
    for (const expression of ['1e1001', '9'.repeat(1001)]) {
      const issue = validateFormula(
        { expression, result_type: 'string' },
        {},
      ).find((item) => item.code === 'formula.number_invalid')
      expect(issue?.position).toBeGreaterThan(0)
      expect(issue?.end).toBe(Array.from(expression).length)
      expect(() => evaluateFormula(
        { expression, result_type: 'string' },
        { values: {} },
      )).toThrow(FormulaError)
    }
    for (const expression of [
      'ROUND(1.2, 1001)',
      'ROUND(1.2, -1001)',
      'ROUND(1.2, 9007199254740992)',
    ]) {
      expect(validateFormula(
        { expression, result_type: 'string' },
        {},
      ).find((item) => item.code === 'formula.argument_invalid')).toBeTruthy()
    }
    expect(validateFormula(
      { expression: 'ROUND(1.2, 9223372036854775808)', result_type: 'string' },
      {},
    ).find((item) => item.code === 'formula.type_invalid')).toBeTruthy()
    const errorCode = (expression: string, resultType: 'string' | 'number' = 'string') => {
      try {
        evaluateFormula({ expression, result_type: resultType }, { values: {} })
        throw new Error('expected formula error')
      } catch (error) {
        expect(error).toBeInstanceOf(FormulaError)
        return (error as FormulaError).code
      }
    }
    expect(errorCode('ROUND(1.2, 100001)')).toBe('formula.argument_invalid')
    expect(errorCode('ROUND(1.2, -1001)')).toBe('formula.argument_invalid')
    expect(errorCode('ROUND(1.2, 9007199254740992)')).toBe('formula.argument_invalid')
    expect(errorCode('ROUND(1.2, 9223372036854775808)')).toBe('formula.type_invalid')
    expect(errorCode('LEFT("abc", 9223372036854775808)')).toBe('formula.argument_invalid')
    expect(evaluateFormula(
      { expression: 'LEFT("abc", 9007199254740992)', result_type: 'string' },
      { values: {} },
    ).value).toBe('abc')
    try {
      evaluateFormula(
        { expression: '1.2', result_type: 'number', scale: 13 },
        { values: {} },
      )
      throw new Error('expected formula error')
    } catch (error) {
      expect(error).toBeInstanceOf(FormulaError)
      expect((error as FormulaError).code).toBe('formula.scale_invalid')
    }
    expect(evaluateFormula(
      { expression: 'ROUND(1.2, 1000)', result_type: 'string' },
      { values: {} },
    ).value).toBe('1.2')
    const product = evaluateFormula(
      { expression: '1e1000 * 1e1000', result_type: 'string' },
      { values: {} },
    ).value as string
    expect(product).toBe(`1${'0'.repeat(2000)}`)
    expect(errorCode('1e1000 * 1e1000 * 1e1000')).toBe('formula.overflow')
  })

  it('rounds midpoints away from zero', () => {
    expect(evaluateNumber('ROUND(2.5, 0)')).toBe(3)
    expect(evaluateNumber('ROUND(-2.5, 0)')).toBe(-3)
    expect(evaluateNumber('ROUND(1.25, 1)')).toBe(1.3)
    expect(evaluateNumber('ROUND(-1.25, 1)')).toBe(-1.3)
    expect(evaluateNumber('ROUND(1234, -2)')).toBe(1200)
    expect(evaluateNumber('ROUND(-1250, -2)')).toBe(-1300)
  })

  it('applies null and empty aggregate semantics', () => {
    const result = evaluateFormula(
      { expression: 'amount + 1', result_type: 'number', scale: 2 },
      { values: { amount: null } },
    )
    expect(result.value).toBeNull()
    expect(evaluateNumber('SUM(empty)', { empty: [] })).toBe(0)
    expect(evaluateNumber('COUNT(empty)', { empty: [] }, 0)).toBe(0)
    for (const expression of ['AVG(empty)', 'MAX(empty)', 'MIN(empty)']) {
      const evaluated = evaluateFormula(
        { expression, result_type: 'number' },
        { values: { empty: [] } },
      )
      expect(evaluated.value).toBeNull()
    }
    expect(evaluateNumber('COUNT(list)', { list: [0, null, '', 3, false] }, 0)).toBe(3)
  })

  it('returns locatable errors for divide by zero, unknown functions and bad arguments', () => {
    const expectCode = (expression: string, code: string) => {
      try {
        evaluateFormula({ expression, result_type: 'number' }, { values: {} })
        throw new Error('expected formula error')
      } catch (error) {
        expect(error).toBeInstanceOf(FormulaError)
        expect((error as FormulaError).code).toBe(code)
      }
    }
    expectCode('1 / 0', 'formula.divide_zero')
    expectCode('UNKNOWN(1)', 'formula.function_unknown')
    expectCode('LEN()', 'formula.argument_count')
    expectCode('ROUND("abc", 2)', 'formula.type_invalid')
    try {
      evaluateFormula({ expression: '1 + (2', result_type: 'number' }, { values: {} })
    } catch (error) {
      expect((error as FormulaError).position).toBeGreaterThan(0)
      expect((error as FormulaError).end).toBeGreaterThanOrEqual((error as FormulaError).position)
    }
  })

  it('returns character ranges for static and runtime errors', () => {
    const issues = validateFormula(
      {
        expression: 'ROUND("abc", 2)',
        result_type: 'number',
      },
      {},
    )
    const typeIssue = issues.find((issue) => issue.code === 'formula.type_invalid')
    expect(typeIssue?.position).toBe(7)
    expect(typeIssue?.end).toBe(11)
    const missing = validateFormula(
      { expression: 'price + missing', result_type: 'number' },
      { price: 'number' },
    ).find((issue) => issue.code === 'formula.field_missing')
    expect(missing?.position).toBe(9)
    expect(missing?.end).toBe(15)
    try {
      evaluateFormula({ expression: '1 / 0', result_type: 'number' }, { values: {} })
    } catch (error) {
      expect((error as FormulaError).position).toBe(1)
      expect((error as FormulaError).end).toBe(5)
    }
  })

  it('checks argument and result types before evaluation', () => {
    expect(validateFormula(
      { expression: 'ROUND("abc", 2)', result_type: 'number' },
      {},
    ).some((issue) => issue.code === 'formula.type_invalid')).toBe(true)
    expect(validateFormula(
      { expression: 'true + 1', result_type: 'number' },
      {},
    ).some((issue) => issue.code === 'formula.type_invalid')).toBe(true)
    expect(validateFormula(
      { expression: 'true', result_type: 'number' },
      {},
    ).some((issue) => issue.code === 'formula.result_type_mismatch')).toBe(true)
  })

  it('compares text, boolean and date values with matching type semantics', () => {
    expect(evaluateFormula(
      { expression: "name == '中文'", result_type: 'boolean' },
      { values: { name: '中文' } },
    ).value).toBe(true)
    expect(evaluateFormula(
      { expression: 'enabled > false', result_type: 'boolean' },
      { values: { enabled: true } },
    ).value).toBe(true)
    expect(evaluateFormula(
      { expression: "finish >= start", result_type: 'boolean' },
      { values: { start: '2026-03-01', finish: '2026-03-02' } },
    ).value).toBe(true)
    expect(() => evaluateFormula(
      { expression: 'true > 1', result_type: 'boolean' },
      { values: {} },
    )).toThrow(FormulaError)
  })

  it('uses one evaluation clock and explicit timezone for calendar functions', () => {
    const now = new Date('2026-03-01T00:30:00Z')
    expect(evaluateFormula(
      { expression: 'today', result_type: 'date' },
      { values: {}, now, location: 'Asia/Shanghai' },
    ).value).toBe('2026-03-01')
    expect(evaluateFormula(
      { expression: 'today', result_type: 'date' },
      { values: {}, now, location: 'America/Los_Angeles' },
    ).value).toBe('2026-02-28')
    expect(() => evaluateFormula(
      {
        expression: "DATEDIFF('2026-02-30', '2026-02-01')",
        result_type: 'number',
      },
      { values: {}, location: 'Asia/Shanghai' },
    )).toThrow(FormulaError)
  })

  it('rejects formula versions newer than the supported evaluator', () => {
    const issues = validateFormula(
      {
        expression: '1 + 1',
        result_type: 'number',
        formula_version: 999,
      },
      {},
    )
    expect(issues.some((issue) => issue.code === 'formula.version_unsupported')).toBe(true)
  })

  it('short-circuits IF and logical functions', () => {
    expect(evaluateNumber('IF(true, 7, 1 / 0)')).toBe(7)
    expect(evaluateNumber('IF(false, 1 / 0, 8)')).toBe(8)
    expect(
      evaluateFormula({ expression: 'AND(false, 1 / 0 > 0)', result_type: 'boolean' }, { values: {} }).value,
    ).toBe(false)
    expect(
      evaluateFormula({ expression: 'OR(true, 1 / 0 > 0)', result_type: 'boolean' }, { values: {} }).value,
    ).toBe(true)
  })

  it('references range endpoints and inclusive or elapsed duration across years', () => {
    const values = { period: ['2026-12-31T22:00:00+08:00', '2027-01-01T02:00:00+08:00'], days: ['2026-12-30', '2027-01-02'], empty: [null, null] }
    const context = { values, location: 'Asia/Shanghai' }
    expect(evaluateFormula({ expression: "RANGE_DURATION(period, 'hour')", result_type: 'number' }, context).value).toBe('4')
    expect(evaluateFormula({ expression: "RANGE_DURATION(period, 'minute')", result_type: 'number' }, context).value).toBe('240')
    expect(evaluateFormula({ expression: "RANGE_DURATION(days, 'day')", result_type: 'number' }, context).value).toBe('4')
    expect(evaluateFormula({ expression: 'RANGE_START(period)', result_type: 'datetime' }, context).value).toBe('2026-12-31T22:00:00+08:00')
    expect(evaluateFormula({ expression: 'RANGE_END(period)', result_type: 'datetime' }, context).value).toBe('2027-01-01T02:00:00+08:00')
    expect(evaluateFormula({ expression: "RANGE_DURATION(empty, 'hour')", result_type: 'number' }, context).value).toBeNull()
  })

  it('counts Chinese characters and parses dates across months', () => {
    expect(evaluateNumber('LEN(text)', { text: '中文ab' }, 0)).toBe(4)
    expect(
      evaluateFormula(
        { expression: 'LEFT(text, 2)', result_type: 'string' },
        { values: { text: '中文ab' } },
      ).value,
    ).toBe('中文')
    expect(evaluateNumber("DATEDIFF('2026-03-01', '2026-01-31')", {}, 0)).toBe(29)
    expect(evaluateNumber("DATEDIFF('2026-03-01', '2026-01-31', 'month')", {}, 0)).toBe(2)
    expect(
      evaluateFormula(
        { expression: "DATEADD(date, 1, 'month')", result_type: 'string' },
        { values: { date: '2026-03-01' } },
      ).value,
    ).toBe('2026-04-01')
    expect(
      evaluateFormula(
        {
          expression: "DATEDIFF('2026-01-02T00:30:00+08:00', '2026-01-01T23:30:00+00:00')",
          result_type: 'number',
        },
        { values: {}, now: new Date('2026-03-01T00:00:00Z'), location: 'Asia/Shanghai' },
      ).value,
    ).toBe('0')
  })

  it('matches early-year date math and reports DATEADD overflow distinctly', () => {
    expect(evaluateNumber("DATEDIFF('0050-01-01', '1050-01-01')", {}, 0)).toBe(-365242)
    expect(evaluateFormula(
      { expression: "DATEADD('0050-02-28', 1, 'day')", result_type: 'string' },
      { values: {}, location: 'UTC' },
    ).value).toBe('0050-03-01')
    const errorCode = (expression: string) => {
      try {
        evaluateFormula({ expression, result_type: 'string' }, { values: {}, location: 'UTC' })
        throw new Error('expected formula error')
      } catch (error) {
        expect(error).toBeInstanceOf(FormulaError)
        return (error as FormulaError).code
      }
    }
    expect(errorCode("DATEADD('9999-12-31', 1, 'day')")).toBe('formula.overflow')
    expect(errorCode("DATEADD('2026-01-01', 1000000000000, 'year')")).toBe('formula.overflow')
    expect(errorCode("DATEADD('2026-01-01', 9007199254740992, 'day')")).toBe('formula.overflow')
    expect(errorCode("DATEADD('2026-01-01', 9223372036854775808, 'day')")).toBe('formula.argument_invalid')
    expect(errorCode("DATEADD('2026-01-01', 1, 'week')")).toBe('formula.argument_invalid')
  })

  it('keeps exact decimal output and parses operator punctuation as strings', () => {
    for (const [expression, expected] of [
      ["CONCAT('a', '-', 'b')", 'a-b'],
      ["CONCAT('a', '+', '(', 'b')", 'a+(b'],
      ["CONCAT(9007199254740993, '')", '9007199254740993'],
      ["CONCAT(99999999999999.99, '')", '99999999999999.99'],
    ]) {
      expect(evaluateFormula(
        { expression, result_type: 'string' },
        { values: {} },
      ).value).toBe(expected)
    }
    expect(evaluateFormula(
      { expression: '99999999999999.99', result_type: 'number', scale: 2 },
      { values: {} },
    ).value).toBe('99999999999999.99')
  })

  it('shares cross-language decimal and offset datetime vectors', () => {
    expect(evaluateFormula(
      { expression: "CONCAT(2 / 3, '')", result_type: 'string' },
      { values: {} },
    ).value).toBe('0.6666666666666666')
    expect(evaluateFormula(
      { expression: "DATEADD('2026-03-01T23:30:00-05:00', 1, 'day')", result_type: 'string' },
      { values: {}, location: 'Asia/Shanghai' },
    ).value).toBe('2026-03-03T12:30:00+08:00')
    expect(evaluateFormula(
      { expression: "DATEADD('2026-03-01T00:30:00+14:00', 1, 'month')", result_type: 'string' },
      { values: {}, location: 'Asia/Shanghai' },
    ).value).toBe('2026-03-28T18:30:00+08:00')
    expect(evaluateFormula(
      { expression: "DATEADD('2026-03-07T12:00:00-05:00', 1, 'day')", result_type: 'string' },
      { values: {}, location: 'America/New_York' },
    ).value).toBe('2026-03-08T12:00:00-04:00')
    expect(evaluateFormula(
      { expression: 'NOW()', result_type: 'string' },
      {
        values: {},
        now: new Date('2026-03-01T16:30:00.123Z'),
        location: 'Asia/Shanghai',
      },
    ).value).toBe('2026-03-02T00:30:00.123+08:00')
  })

  it('uses matching string types for current user and department names', () => {
    const config: FormulaConfig = {
      expression: "AND(current_user == '张三', current_dept == '研发部')",
      result_type: 'boolean',
    }
    expect(validateFormula(config, {})).toEqual([])
    expect(evaluateFormula(config, {
      values: {},
      variables: { current_user: '张三', current_dept: '研发部' },
    }).value).toBe(true)
    expect(validateFormula(
      { expression: "ROUND('1/2', 0)", result_type: 'number' },
      {},
    ).some((issue) => issue.code === 'formula.type_invalid')).toBe(true)
  })

  it('extracts dependencies and validates missing fields', () => {
    expect(extractFormulaDependencies('ROUND(price * qty + price + today, 2)')).toEqual([
      'price',
      'qty',
      'today',
    ])
    const issues = validateFormula(
      { expression: 'price * missing', result_type: 'number' },
      { price: 'number' },
    )
    expect(issues.some((issue) => issue.code === 'formula.field_missing')).toBe(true)
  })

  it('supports null policy zero only for numbers', () => {
    const evaluated = evaluateFormula(
      { expression: 'missing', result_type: 'number', null_policy: 'zero', scale: 2 },
      { values: {}, fieldTypes: { missing: 'number' } },
    )
    expect(evaluated.value).toBe('0')
  })

  it('rejects arbitrary scripts and invalid characters', () => {
    const config: FormulaConfig = { expression: 'window.alert(1)', result_type: 'number' }
    const issues = validateFormula(config, {})
    expect(issues.length).toBeGreaterThan(0)
  })
})
