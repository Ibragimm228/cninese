import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { achievements } from '../data/achievements'
import type { CompanionId } from '../data/companions'
import type { HskLevel } from '../data/types'
import { addDays, dayKey } from './date'
import { CHEST_GEMS, dailyQuests, FREEZE_COST, MAX_FREEZES, settleLocalLeague } from './motivation'
import { advancePreferences, initialPreferences, readPreferences } from './preferences'
import { baseRecall, migrateWords, newProgress, review, updateDrift, type Answer, type ReviewDrift, type WordProgress } from './srs'
import { tally, type Accuracy } from './stats'
import type { ThemeId } from './theme'
import { advanceWallet, initialWallet, MAX_HEARTS, readWallet } from './wallet'

export { MAX_HEARTS } from './wallet'
const HEART_REGEN_MS = 20 * 60 * 1000
export const REFILL_COST = 350
export const STORY_XP = 15

export type LessonRecord = { times: number; bestAccuracy: number; lastAt: number }

export type Settings = {
  sound: boolean
  haptics?: boolean
  showPinyin: boolean
  speechRate: number
}

export type Stats = {
  lessonsCompleted: number
  perfectLessons: number
  totalCorrect: number
  totalAnswers: number
  charsWritten: number
  tonesCorrect: number
  secondsSpent: number
}

export type AppState = typeof initialWallet & typeof initialPreferences & {
  localAccountId: string | null
  onboarded: boolean
  xp: number
  xpByDay: Record<string, number>
  streak: number
  bestStreak: number
  lastActiveDay: string | null
  lessons: Record<string, LessonRecord>
  stories: Record<string, true>
  localLeague: { week: string; tier: number; movement: number }
  words: Record<string, WordProgress>
  reviewDrift: ReviewDrift | null
  achievements: Record<string, number>
  settings: Settings
  stats: Stats
  toneAccuracy: Record<string, Accuracy>
  characterAccuracy: Record<string, Accuracy>
}

export type LessonResult = {
  lessonId?: string
  storyId?: string
  xp: number
  correct: number
  total: number
  seconds: number
}

export type CompletionOutcome = {
  streakExtended: boolean
  streak: number
  goalReached: boolean
  newAchievements: string[]
  gemsEarned: number
}

type Actions = {
  setName: (name: string) => void
  finishOnboarding: (name: string, goal: number, level: HskLevel) => void
  setHskLevel: (level: HskLevel) => void
  setDailyGoal: (goal: number) => void
  setCompanion: (id: CompanionId) => void
  setTheme: (theme: ThemeId) => void
  setSettings: (s: Partial<Settings>) => void
  recordWord: (wordId: string, answer: Answer) => void
  recordTone: (tone: number, ok: boolean) => void
  recordCharacter: (hanzi: string, ok: boolean) => void
  addReviewWord: (wordId: string) => void
  completeStory: (storyId: string, seconds: number) => boolean
  loseHeart: () => void
  regenHearts: () => void
  refillHearts: () => boolean
  buyFreeze: () => boolean
  openChest: () => boolean
  settleLeague: (week: string) => void
  addStat: (key: keyof Stats, n?: number) => void
  completeLesson: (r: LessonResult) => CompletionOutcome
  syncStreak: () => void
  reset: () => void
}

const initial: AppState = {
  localAccountId: null,
  ...initialPreferences,
  onboarded: false,
  xp: 0,
  xpByDay: {},
  streak: 0,
  bestStreak: 0,
  lastActiveDay: null,
  ...initialWallet,
  heartsUpdatedAt: Date.now(),
  lessons: {},
  stories: {},
  localLeague: { week: '', tier: 1, movement: 0 },
  words: {},
  reviewDrift: null,
  achievements: {},
  toneAccuracy: {},
  characterAccuracy: {},
  settings: { sound: true, haptics: true, showPinyin: true, speechRate: 0.85 },
  stats: {
    lessonsCompleted: 0,
    perfectLessons: 0,
    totalCorrect: 0,
    totalAnswers: 0,
    charsWritten: 0,
    tonesCorrect: 0,
    secondsSpent: 0,
  },
}

function unlockAchievements(s: AppState): string[] {
  return achievements.filter((a) => !s.achievements[a.id] && a.check(s)).map((a) => a.id)
}

export function hasCompletedOnboarding(s: Partial<AppState>) {
  return s.onboarded === true
    || (s.xp ?? 0) > 0 || (s.bestStreak ?? 0) > 0 || (s.streak ?? 0) > 0 || Boolean(s.lastActiveDay || s.reviewDrift)
    || Object.values(s.stats ?? {}).some((count) => count > 0)
    || [s.toneAccuracy, s.characterAccuracy, s.stories, s.xpByDay, s.words, s.lessons, s.achievements]
      .some((records) => Object.keys(records ?? {}).length > 0)
}

function preferenceSetters(set: (state: Partial<AppState>) => void, get: () => AppState): Pick<Actions, 'setName' | 'finishOnboarding' | 'setHskLevel' | 'setDailyGoal' | 'setCompanion' | 'setTheme'> {
  const update = (prefs: Partial<Pick<AppState, 'name' | 'dailyGoal' | 'hskLevel' | 'companionId' | 'theme'>>, finish = false) => {
    const current = get()
    const changed = (Object.keys(prefs) as (keyof typeof prefs)[]).some((key) => prefs[key] !== current[key])
    if (changed) set({ ...prefs, ...advancePreferences(current), ...(finish && { onboarded: true }) })
    else if (finish && !current.onboarded) set({ onboarded: true })
  }
  return {
    setName: (name) => update({ name: name.trim() || initial.name }),
    finishOnboarding: (name, dailyGoal, hskLevel) => update({ name: name.trim() || initial.name, dailyGoal, hskLevel }, true),
    setHskLevel: (hskLevel) => update({ hskLevel }),
    setDailyGoal: (dailyGoal) => update({ dailyGoal }),
    setCompanion: (companionId) => update({ companionId }),
    setTheme: (theme) => update({ theme }),
  }
}

export const useApp = create<AppState & Actions>()(
  persist(
    (set, get) => ({
      ...initial,
      ...preferenceSetters(set, get),
      setSettings: (s) => set((st) => ({ settings: { ...st.settings, ...s } })),
      addReviewWord: (wordId) =>
        set((st) => st.words[wordId] ? st : { words: { ...st.words, [wordId]: newProgress() } }),
      recordWord: (wordId, answer) =>
        set((st) => {
          const word = st.words[wordId]
          const now = Math.max(Date.now(), word?.lastSeen ?? 0, st.reviewDrift?.at ?? 0)
          const predicted = baseRecall(word, now)
          return {
            words: { ...st.words, [wordId]: review(word, answer, now) },
            reviewDrift: updateDrift(st.reviewDrift, predicted, !!answer, now),
            stats: {
              ...st.stats,
              totalAnswers: st.stats.totalAnswers + 1,
              totalCorrect: st.stats.totalCorrect + Number(!!answer),
            },
          }
        }),
      recordTone: (tone, ok) => set((st) => ({
        toneAccuracy: tally(st.toneAccuracy, String(tone), ok),
        stats: { ...st.stats, tonesCorrect: st.stats.tonesCorrect + Number(ok) },
      })),
      recordCharacter: (hanzi, ok) => set((st) => ({ characterAccuracy: tally(st.characterAccuracy, hanzi, ok) })),
      loseHeart: () =>
        set((st) => st.hearts > 0 ? {
          ...advanceWallet(st),
          hearts: st.hearts - 1,
          heartsUpdatedAt: st.hearts === MAX_HEARTS ? Date.now() : st.heartsUpdatedAt,
        } : st),
      regenHearts: () => {
        const st = get()
        if (st.hearts >= MAX_HEARTS) return
        const gained = Math.floor((Date.now() - st.heartsUpdatedAt) / HEART_REGEN_MS)
        if (gained <= 0) return
        const hearts = Math.min(MAX_HEARTS, st.hearts + gained)
        set({ ...advanceWallet(st), hearts, heartsUpdatedAt: hearts === MAX_HEARTS ? Date.now() : st.heartsUpdatedAt + gained * HEART_REGEN_MS })
      },
      refillHearts: () => {
        const st = get()
        if (st.gems < REFILL_COST || st.hearts >= MAX_HEARTS) return false
        set({ ...advanceWallet(st), gems: st.gems - REFILL_COST, hearts: MAX_HEARTS, heartsUpdatedAt: Date.now() })
        return true
      },
      buyFreeze: () => {
        get().syncStreak()
        const st = get()
        if (st.gems < FREEZE_COST || st.freezes >= MAX_FREEZES) return false
        set({ ...advanceWallet(st), gems: st.gems - FREEZE_COST, freezes: st.freezes + 1 })
        return true
      },
      openChest: () => {
        const state = get()
        const day = dayKey()
        if (state.chestDay === day || dailyQuests(state, day).some((q) => q.progress < q.target)) return false
        set({ ...advanceWallet(state), chestDay: day, gems: state.gems + CHEST_GEMS })
        return true
      },
      settleLeague: (week) => set((state) => {
        const next = settleLocalLeague(state, week)
        return next === state.localLeague ? state : { localLeague: next }
      }),
      addStat: (key, n = 1) => set((st) => ({ stats: { ...st.stats, [key]: st.stats[key] + n } })),
      syncStreak: () => {
        const st = get()
        if (!st.lastActiveDay || st.streak === 0) return
        const today = dayKey()
        const yesterday = addDays(today, -1)
        if (st.lastActiveDay === today || st.lastActiveDay === yesterday) return
        const missed = Math.round((new Date(today).getTime() - new Date(st.lastActiveDay).getTime()) / 86400000) - 1
        if (missed > 0 && missed <= st.freezes) {
          set({ ...advanceWallet(st), freezes: st.freezes - missed, lastActiveDay: yesterday })
        } else if (missed > 0) {
          set({ streak: 0 })
        }
      },
      completeStory: (storyId, seconds) => {
        if (get().stories[storyId]) return false
        get().completeLesson({ storyId, xp: STORY_XP, correct: 0, total: 0, seconds })
        return true
      },
      completeLesson: (r) => {
        get().syncStreak()
        const st = get()
        const today = dayKey()
        const streakExtended = st.lastActiveDay !== today
        const streak = streakExtended ? st.streak + 1 : st.streak
        const prevToday = st.xpByDay[today] ?? 0
        const todayXp = prevToday + r.xp
        const goalReached = prevToday < st.dailyGoal && todayXp >= st.dailyGoal
        const accuracy = r.total ? r.correct / r.total : 1
        const perfect = r.total > 0 && r.correct === r.total
        const gemsEarned = (r.storyId ? 0 : 5 + (perfect ? 10 : 0)) + (goalReached ? 20 : 0)
        const lessons = { ...st.lessons }
        if (r.lessonId) {
          const prev = lessons[r.lessonId]
          lessons[r.lessonId] = {
            times: (prev?.times ?? 0) + 1,
            bestAccuracy: Math.max(prev?.bestAccuracy ?? 0, accuracy),
            lastAt: Date.now(),
          }
        }
        const next: AppState = {
          ...st,
          xp: st.xp + r.xp,
          xpByDay: { ...st.xpByDay, [today]: todayXp },
          streak,
          bestStreak: Math.max(st.bestStreak, streak),
          lastActiveDay: today,
          gems: st.gems + gemsEarned,
          ...(gemsEarned ? advanceWallet(st) : {}),
          lessons,
          stories: r.storyId ? { ...st.stories, [r.storyId]: true } : st.stories,
          stats: {
            ...st.stats,
            lessonsCompleted: st.stats.lessonsCompleted + (r.storyId ? 0 : 1),
            perfectLessons: st.stats.perfectLessons + (perfect ? 1 : 0),
            secondsSpent: st.stats.secondsSpent + r.seconds,
          },
        }
        const newAchievements = unlockAchievements(next)
        const now = Date.now()
        next.achievements = { ...next.achievements, ...Object.fromEntries(newAchievements.map((id) => [id, now])) }
        set(next)
        return { streakExtended, streak, goalReached, newAchievements, gemsEarned }
      },
      reset: () => set({ ...initial, heartsUpdatedAt: Date.now(), onboarded: true }),
    }),
    {
      name: 'moli-progress',
      version: 3,
      migrate: (persisted) => {
        const saved = persisted as Partial<AppState> | undefined
        return { ...saved, words: migrateWords(saved?.words ?? {}) }
      },
      merge: (persisted, current) => {
        const { economyUpdatedAt, ...saved } = (persisted ?? {}) as Partial<AppState> & { economyUpdatedAt?: number }
        return { ...current, ...saved, ...readWallet({ ...current, ...saved, walletAt: saved.walletAt, economyUpdatedAt }),
          onboarded: hasCompletedOnboarding(saved),
          ...readPreferences(saved) }
      },
    },
  ),
)

export function todayXp(s: AppState) {
  return s.xpByDay[dayKey()] ?? 0
}
