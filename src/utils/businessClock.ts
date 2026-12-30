export interface BusinessClockSnapshot {
  now: Date
  location: string
}

const fallback: BusinessClockSnapshot = {
  now: new Date(0),
  location: 'Asia/Shanghai',
}

let current: BusinessClockSnapshot = fallback

export function setBusinessClock(value: unknown, location?: unknown) {
  if (typeof value !== 'string' || !value.trim()) return
  const parsed = new Date(value)
  if (!Number.isFinite(parsed.getTime())) return
  current = {
    now: parsed,
    location: typeof location === 'string' && location.trim()
      ? location.trim()
      : fallback.location,
  }
}

export function snapshotBusinessClock(): BusinessClockSnapshot {
  return { now: new Date(current.now.getTime()), location: current.location }
}
