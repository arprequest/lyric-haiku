// Dashboard date ranges. All days are UTC, written as "2026-01-31".

export const DAY = 24 * 60 * 60 * 1000
const RANGES = { 7: 7, 30: 30, 90: 90, all: null }

export const toDay = time => new Date(time).toISOString().slice(0, 10)

/** Number of days asked for by ?range=, or null for all time. Defaults to 7. */
export function rangeDays(request) {
  const range = new URL(request.url).searchParams.get('range')
  return Object.hasOwn(RANGES, range) ? RANGES[range] : 7
}

/** Every day from firstDay to lastDay, inclusive. */
export function listDays(firstDay, lastDay) {
  const days = []
  for (let time = Date.parse(firstDay); time <= Date.parse(lastDay); time += DAY) days.push(toDay(time))
  return days
}
