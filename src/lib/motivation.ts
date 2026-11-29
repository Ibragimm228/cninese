import { addDays, dayKey } from './date'
import type { AppState } from './store'

export const CHEST_GEMS = 40
export const FREEZE_COST = 200
export const MAX_FREEZES = 2

export function dailyQuests(state: AppState, day = dayKey()) {
  const xp = state.xpByDay[day] ?? 0
  const lesson = Object.values(state.lessons).some(({ lastAt }) => dayKey(new Date(lastAt)) === day)
  return [
    { label: 'Заработай 10 XP', progress: Math.min(10, xp), target: 10 },
    { label: 'Пройди урок курса', progress: Number(lesson), target: 1 },
    { label: 'Заработай 30 XP', progress: Math.min(30, xp), target: 30 },
  ]
}

export const leagueTiers = ['Бронзы', 'Нефрита', 'Золота'] as const
const opponents = ['Аня', 'Lǐ Wěi', 'Дмитрий', 'Мария К.', 'Wáng Fāng', 'Тимур', 'Олег', 'Zhāng Lì', 'Катя', 'Артём', 'Софья', 'Chén Jié', 'Ильяс', 'Полина']

export function weekStart(date = new Date()) {
  return addDays(dayKey(date), -((date.getDay() + 6) % 7))
}

export function localLeague(state: AppState, start: string, days: number) {
  let seed = Number(start.replaceAll('-', ''))
  const xp = Array.from({ length: 7 }, (_, n) => state.xpByDay[addDays(start, n)] ?? 0).reduce((a, b) => a + b, 0)
  return [
    ...opponents.map((name) => {
      seed = (seed * 9301 + 49297) % 233280
      return { name, xp: Math.round(seed / 233280 * 90 * days), me: false }
    }),
    { name: state.name, xp, me: true },
  ].sort((a, b) => b.xp - a.xp)
}

export function leagueMovement(rank: number, size: number, xp: number) {
  if (!xp) return 0
  if (rank <= 5) return 1
  return rank > size - 3 ? -1 : 0
}

export function nextLeagueTier(tier: number, rank: number, size: number, xp: number) {
  return Math.max(0, Math.min(leagueTiers.length - 1, tier + leagueMovement(rank, size, xp)))
}

export function settleLocalLeague(state: AppState, week: string) {
  const previous = state.localLeague
  if (!previous.week) return { week, tier: previous.tier, movement: 0 }
  if (previous.week >= week) return previous
  let tier = previous.tier
  for (let start = previous.week; start < week; start = addDays(start, 7)) {
    const rows = localLeague(state, start, 7)
    const rank = rows.findIndex((row) => row.me)
    tier = nextLeagueTier(tier, rank + 1, rows.length, rows[rank].xp)
  }
  return { week, tier, movement: tier - previous.tier }
}
