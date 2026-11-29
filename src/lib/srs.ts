import { createEmptyCard, default_maximum_interval, default_request_retention, default_w, forgetting_curve, fsrs, Rating, S_MAX, State, type Card, type CardInput, type Grade } from 'ts-fsrs'
import { dayKey } from './date'

const scheduler = fsrs()
const DAY = 86_400_000
const ALPHA = 0.08
const GAIN = 4
export const recallTarget = default_request_retention

export type WordProgress = {
  fsrs: Omit<Card, 'due' | 'last_review'>
  due: number
  lapses: number
  correct: number
  wrong: number
  lastSeen: number
}

type LegacyProgress = Omit<WordProgress, 'fsrs'> & { reps: number; ease: number; interval: number }
export type ReviewDrift = { s: number; at: number }
export type Answer = boolean | 'easy'

function cardInput(p: WordProgress): CardInput {
  return { ...p.fsrs, due: p.due, last_review: p.fsrs.state === State.New ? undefined : p.lastSeen }
}

function saveCard({ due, last_review, ...memory }: Card) {
  return { fsrs: memory, due: due.getTime(), lastSeen: last_review?.getTime() ?? 0 }
}

export function newProgress(now = Date.now()): WordProgress {
  return { ...saveCard(createEmptyCard(now)), lapses: 0, correct: 0, wrong: 0 }
}

export function migrateWords(words: Record<string, WordProgress | LegacyProgress>) {
  const now = Date.now()
  return Object.fromEntries(Object.entries(words).map(([id, word]) => {
    const rawDue = Number.isFinite(word.due) ? word.due : now
    const { lastSeen = Math.min(now, rawDue), correct = 0, wrong = 0, lapses = 0 } = word
    const due = Math.min(rawDue, (lastSeen || now) + default_maximum_interval * DAY)
    if ('fsrs' in word) {
      const { stability, scheduled_days } = word.fsrs
      return [id, { ...word, due, fsrs: {
        ...word.fsrs,
        stability: Math.min(stability, S_MAX),
        scheduled_days: Math.min(scheduled_days, default_maximum_interval),
      } }]
    }
    const { interval = 0, ease = 2.5, reps = 0 } = word
    const memory = newProgress(lastSeen).fsrs
    if (correct + wrong > 0) {
      memory.state = reps > 0 ? State.Review : correct ? State.Relearning : State.Learning
      memory.reps = correct + wrong
      memory.lapses = correct ? Math.min(lapses, wrong) : 0
      // FSRS stability is the number of days until retention falls to 90%.
      memory.stability = reps > 0 ? Math.min(S_MAX, Math.max(1, interval)) : default_w[Rating.Again - 1]
      memory.scheduled_days = Math.min(default_maximum_interval, Math.max(0, Math.round(interval)))
      memory.difficulty = Math.min(10, Math.max(1, 5 + (2.5 - ease) * 4))
    }
    return [id, { fsrs: memory, due, lastSeen, correct, wrong, lapses }]
  }))
}

export function review(p: WordProgress | undefined, answer: Answer, now = Date.now()): WordProgress {
  const current = p ?? newProgress(now)
  const grade: Grade = !answer ? Rating.Again : answer === 'easy' && current.fsrs.state === State.Review ? Rating.Easy : Rating.Good
  const { card } = scheduler.next(cardInput(current), now, grade)
  return {
    ...saveCard(card),
    correct: current.correct + Number(!!answer),
    wrong: current.wrong + Number(!answer),
    lapses: current.lapses + Number(!answer),
  }
}

export function baseRecall(p: WordProgress | undefined, now = Date.now()): number {
  if (!p?.fsrs || p.fsrs.state === State.New) return 0
  return forgetting_curve(default_w, Math.max(0, now - p.lastSeen) / DAY, p.fsrs.stability)
}

export function driftAt(drift: ReviewDrift | null | undefined, now: number): number {
  return drift && drift.at <= now && dayKey(new Date(drift.at)) === dayKey(new Date(now)) ? drift.s : 0
}

export function strength(p: WordProgress | undefined, drift?: ReviewDrift | null, now = Date.now()): number {
  if (!p?.fsrs || p.fsrs.state === State.New) return 0
  const raw = baseRecall(p, now)
  const bounded = Math.max(1e-6, Math.min(1 - 1e-6, raw))
  const s = driftAt(drift, now)
  return s ? 1 / (1 + Math.exp(-(Math.log(bounded / (1 - bounded)) + GAIN * s))) : raw
}

export function updateDrift(drift: ReviewDrift | null, predicted: number, correct: boolean, now: number): ReviewDrift {
  return { s: (1 - ALPHA) * driftAt(drift, now) + ALPHA * (Number(correct) - predicted), at: now }
}

export function priorityChange(drift?: ReviewDrift | null, now = Date.now()) {
  const s = driftAt(drift, now)
  return s <= -0.12 ? 1 : s >= 0.12 ? -1 : 0
}
