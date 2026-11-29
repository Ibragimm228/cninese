import { State } from 'ts-fsrs'
import { advancedLevelFromId, getCourse, getLesson, getUnit, getWord } from '../data/course'
import { lessons, units } from '../data/curriculum'
import type { Lesson, Word } from '../data/types'
import type { AppState } from './store'
import { recallTarget, strength } from './srs'

export type LessonStatus = 'done' | 'current' | 'locked'

function lessonTrack(id: string) {
  const level = advancedLevelFromId(id)
  if (level) return getCourse(level)?.lessons ?? []
  const unit = getUnit(getLesson(id)?.unitId ?? id)
  return unit ? getCourse(unit.level)?.lessons ?? [] : []
}

export function currentLessonIndex(s: Pick<AppState, 'lessons'>, track = lessons): number {
  const i = track.findIndex((l) => !s.lessons[l.id])
  return i === -1 ? track.length : i
}

export function preferredHskLevel(s: Pick<AppState, 'lessons' | 'hskLevel'>) {
  const next = lessons[currentLessonIndex(s)]
  return s.hskLevel ?? (next ? getUnit(next.unitId)?.level : 4) ?? 4
}

export function lessonStatus(s: Pick<AppState, 'lessons'>, lesson: Lesson): LessonStatus {
  if (s.lessons[lesson.id]) return 'done'
  const track = lessonTrack(lesson.id)
  const idx = track.indexOf(lesson)
  return idx === currentLessonIndex(s, track) ? 'current' : 'locked'
}

export function isUnlocked(s: Pick<AppState, 'lessons'>, lessonId: string): boolean {
  const track = lessonTrack(lessonId)
  const idx = track.findIndex((l) => l.id === lessonId)
  return idx !== -1 && (!!s.lessons[lessonId] || idx <= currentLessonIndex(s, track))
}

export function unitProgress(s: Pick<AppState, 'lessons'>, unitId: string) {
  const ls = lessonTrack(unitId).filter((l) => l.unitId === unitId)
  const done = ls.filter((l) => s.lessons[l.id]).length
  return { done, total: ls.length, ratio: ls.length ? done / ls.length : 0 }
}

export function learnedWords(s: Pick<AppState, 'words'>): Word[] {
  return Object.keys(s.words).map(getWord).filter((w): w is Word => !!w)
}

export type ReviewProgress = Pick<AppState, 'words'> & Partial<Pick<AppState, 'reviewDrift'>>

export function dueWords(s: ReviewProgress, now = Date.now()): Word[] {
  return rankedWords(s, learnedWords(s), now).filter((row) => row.due <= now).map(({ word }) => word)
}

export function priorityWords(s: ReviewProgress, words: Word[], now = Date.now()): Word[] {
  return rankedWords(s, words, now).filter((row) => row.weak || row.due <= now).map(({ word }) => word)
}

function rankedWords(s: ReviewProgress, words: Word[], now: number) {
  return words.flatMap((word) => {
    const card = s.words[word.id]
    if (!card) return []
    const recall = strength(card, s.reviewDrift, now)
    const weak = !!card.fsrs && card.fsrs.state !== State.New && (recall < recallTarget
      || (card.wrong > 0 && (card.fsrs?.state === State.Learning || card.fsrs?.state === State.Relearning)))
    return [{ word, recall, weak, due: card.due }]
  }).sort((a, b) => a.recall - b.recall || a.due - b.due)
}

const DAY_MS = 24 * 60 * 60 * 1000

/** How many words come up for review now, tomorrow and over the following week. */
export function reviewForecast(s: Pick<AppState, 'words'>, now = Date.now()) {
  const all = Object.values(s.words)
  return {
    now: all.filter((p) => p.due <= now).length,
    tomorrow: all.filter((p) => p.due > now && p.due <= now + DAY_MS).length,
    week: all.filter((p) => p.due > now + DAY_MS && p.due <= now + 7 * DAY_MS).length,
  }
}

export function dueLabel(due: number): string {
  const days = Math.ceil((due - Date.now()) / DAY_MS)
  if (due <= Date.now()) return 'сейчас'
  if (days <= 1) return 'завтра'
  return `через ${days} дн.`
}

export function weakWords(s: ReviewProgress, now = Date.now()): Word[] {
  return rankedWords(s, learnedWords(s), now).filter((row) => row.weak).map(({ word }) => word)
}

export function wordsBeforeLesson(lesson: Lesson, progress?: Pick<AppState, 'words'>): Word[] {
  const track = lessonTrack(lesson.id)
  const idx = track.indexOf(lesson)
  const earlier = idx > 0 ? track.slice(0, idx).flatMap((l) => l.newWordIds) : []
  const ids = new Set([...Object.keys(progress?.words ?? {}), ...earlier])
  for (const id of lesson.newWordIds) ids.delete(id)
  return [...ids].map(getWord).filter((word): word is Word => !!word)
}

export function currentUnit(s: Pick<AppState, 'lessons'>) {
  const idx = currentLessonIndex(s)
  const l = lessons[Math.min(idx, lessons.length - 1)]
  return units.find((u) => u.id === l.unitId)!
}
