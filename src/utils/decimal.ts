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

/** 十进制小数点移动，避免百分比换算经过浮点数。 */
export function shiftDecimalText(value: unknown, places: number): string | undefined {
  const parts = decimalParts(value)
  if (!parts) return undefined
  const scale = parts.scale - places
  if (scale <= 0) return (parts.coefficient * 10n ** BigInt(-scale)).toString()
  const negative = parts.coefficient < 0n
  const digits = (negative ? -parts.coefficient : parts.coefficient).toString().padStart(scale + 1, '0')
  const point = digits.length - scale
  const text = (digits.slice(0, point) + '.' + digits.slice(point)).replace(/0+$/, '').replace(/\.$/, '')
  return negative ? '-' + text : text
}

/** 按小数位四舍五入并保留展示末尾零。 */
export function formatDecimalText(value: unknown, scale: number, thousands = false): string | undefined {
  const parts = decimalParts(value)
  if (!parts || !Number.isInteger(scale) || scale < 0 || scale > 10) return undefined
  const negative = parts.coefficient < 0n
  let digits = negative ? -parts.coefficient : parts.coefficient
  if (parts.scale > scale) {
    const divisor = 10n ** BigInt(parts.scale - scale)
    digits = (digits + divisor / 2n) / divisor
  } else {
    digits *= 10n ** BigInt(scale - parts.scale)
  }
  const text = digits.toString().padStart(scale + 1, '0')
  const whole = scale === 0 ? text : text.slice(0, -scale)
  const grouped = thousands ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : whole
  return (negative && digits !== 0n ? '-' : '') + grouped + (scale ? '.' + text.slice(-scale) : '')
}

/** Render regular CNY amounts in financial Chinese numerals. */
export function formatChineseCurrency(value: unknown): string | undefined {
  const fixed = formatDecimalText(value, 2)
  if (!fixed) return undefined
  const negative = fixed.startsWith('-')
  const [integer, fraction] = fixed.replace('-', '').split('.')
  const digits = '零壹贰叁肆伍陆柒捌玖'
  const units = ['', '拾', '佰', '仟']
  const groupUnits = ['', '万', '亿', '兆', '京', '垓', '秭']
  const groups = integer.padStart(Math.ceil(integer.length / 4) * 4, '0').match(/.{4}/g) || []
  if (groups.length > groupUnits.length) return undefined
  let upper = ''
  let zero = false
  groups.forEach((group, index) => {
    const number = Number(group)
    if (number === 0) { if (upper) zero = true; return }
    if (upper && (zero || number < 1000)) upper += '零'
    zero = false
    let inner = '', pending = false
    group.split('').forEach((char, position) => {
      const digit = Number(char)
      if (!digit) { if (inner) pending = true; return }
      if (pending) inner += '零'
      pending = false
      inner += digits[digit] + units[3 - position]
    })
    upper += inner + groupUnits[groups.length - index - 1]
  })
  const jiao = Number(fraction[0]), fen = Number(fraction[1])
  return (negative ? '负' : '') + (upper || '零') + '元' + (jiao ? digits[jiao] + '角' : fen ? '零' : '') + (fen ? digits[fen] + '分' : jiao ? '' : '整')
}
