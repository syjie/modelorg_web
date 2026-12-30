import { compareFormulaNumbers } from './formula'

const DECIMAL_TEXT = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/

export function decimalText(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : undefined
  }
  if (typeof value === 'bigint') return value.toString()
  const text = String(value).trim()
  return DECIMAL_TEXT.test(text) ? text : undefined
}

export function isDecimalText(value: string): boolean {
  return DECIMAL_TEXT.test(value.trim())
}

export function compareDecimalText(left: unknown, right: unknown): number | null {
  const leftText = decimalText(left)
  const rightText = decimalText(right)
  if (leftText === undefined || rightText === undefined) return null
  return compareFormulaNumbers(leftText, rightText)
}

function decimalParts(value: unknown): { coefficient: bigint; scale: number } | null {
  const text = decimalText(value)
  if (text === undefined) return null
  const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(text)
  if (!match) return null
  const [, sign, integer, fraction = '', exponentText = '0'] = match
  if (!integer && !fraction) return null
  const exponent = Number(exponentText)
  if (!Number.isFinite(exponent) || Math.abs(exponent) > 1000) return null
  const digits = `${integer}${fraction}`.replace(/^0+(?=\d)/, '')
  if (digits.length > 1000) return null
  let coefficient = BigInt(digits || '0')
  if (sign === '-') coefficient = -coefficient
  let scale = fraction.length - exponent
  if (scale < 0) {
    coefficient *= 10n ** BigInt(-scale)
    scale = 0
  }
  return { coefficient, scale }
}

export function addDecimalText(
  left: unknown,
  right: unknown,
  subtract = false,
): string | undefined {
  const leftValue = left === undefined || left === null || left === ''
    ? { coefficient: 0n, scale: 0 }
    : decimalParts(left)
  const rightValue = right === undefined || right === null || right === ''
    ? { coefficient: 0n, scale: 0 }
    : decimalParts(right)
  if (!leftValue || !rightValue) return undefined
  const scale = Math.max(leftValue.scale, rightValue.scale)
  const leftCoefficient = leftValue.coefficient *
    10n ** BigInt(scale - leftValue.scale)
  const rightCoefficient = rightValue.coefficient *
    10n ** BigInt(scale - rightValue.scale)
  const coefficient = subtract
    ? leftCoefficient - rightCoefficient
    : leftCoefficient + rightCoefficient
  if (scale === 0) return coefficient.toString()
  const negative = coefficient < 0n
  const digits = (negative ? -coefficient : coefficient)
    .toString().padStart(scale + 1, '0')
  const point = digits.length - scale
  const text = `${digits.slice(0, point)}.${digits.slice(point)}`
    .replace(/0+$/, '').replace(/\.$/, '')
  return `${negative && text !== '0' ? '-' : ''}${text}`
}
