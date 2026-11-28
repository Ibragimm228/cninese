import { addDays, dayKey } from './date'

export type Accuracy = { correct: number; total: number }

export function tally(rows: Record<string, Accuracy>, key: string, ok: boolean) {
  const previous = rows[key]
  return { ...rows, [key]: { correct: (previous?.correct ?? 0) + Number(ok), total: (previous?.total ?? 0) + 1 } }
}

export function activityWeeks(xp: Record<string, number>, today = new Date()) {
  const end = dayKey(today)
  const start = addDays(end, -77 - ((today.getDay() + 6) % 7))
  return Array.from({ length: 12 }, (_, week) =>
    Array.from({ length: 7 }, (_, weekday) => {
      const day = addDays(start, week * 7 + weekday)
      return { day, xp: day <= end ? xp[day] ?? 0 : null }
    }),
  )
}
