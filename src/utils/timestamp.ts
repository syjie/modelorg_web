const FRACTIONAL_TIMESTAMP = /\.(\d{1,9})(?=Z|[+-]\d{2}:\d{2}$)/

export function parseTimestampNanoseconds(value: unknown): bigint | null {
  if (typeof value !== 'string' || !value.trim()) return null
  const text = value.trim()
  const base = Date.parse(text)
  if (!Number.isFinite(base)) return null
  const fraction = FRACTIONAL_TIMESTAMP.exec(text)?.[1]
  const subMillisecond = fraction
    ? BigInt((fraction.slice(3) + '000000').slice(0, 6))
    : 0n
  return BigInt(base) * 1_000_000n + subMillisecond
}
