import { advancedLevelFromId, getCourse, getWord } from '../data/course'
import { lessons, units } from '../data/curriculum'
import type { Lesson, Word } from '../data/types'
import type { AppState } from './store'

export type LessonStatus = 'done' | 'current' | 'locked'

function lessonTrack(id: string) {
  const level = advancedLevelFromId(id)
  return level ? getCourse(level)?.lessons ?? [] : lessons
}

export function currentLessonIndex(s: Pick<AppState, 'lessons'>, track = lessons): number {
  const i = track.findIndex((l) => !s.lessons[l.id])
  return i === -1 ? track.length : i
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

export function dueWords(s: Pick<AppState, 'words'>): Word[] {
  const now = Date.now()
  return Object.entries(s.words)
    .filter(([, p]) => p.due <= now)
    .sort((a, b) => a[1].due - b[1].due)
    .map(([id]) => getWord(id))
    .filter((w): w is Word => !!w)
}

const DAY_MS = 24 * 60 * 60 * 1000

/** How many words come up for review now, tomorrow and over the following week. */
export function reviewForecast(s: Pick<AppState, 'words'>) {
  const now = Date.now()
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

export function weakWords(s: Pick<AppState, 'words'>): Word[] {
  return Object.entries(s.words)
    .filter(([, p]) => p.wrong > 0)
    .sort((a, b) => b[1].wrong / (b[1].correct + 1) - a[1].wrong / (a[1].correct + 1))
    .map(([id]) => getWord(id))
    .filter((w): w is Word => !!w)
}

export function wordsBeforeLesson(lesson: Lesson): Word[] {
  const track = lessonTrack(lesson.id)
  const idx = track.indexOf(lesson)
  const ids = new Set<string>()
  for (const l of track.slice(0, idx)) l.newWordIds.forEach((id) => ids.add(id))
  return [...ids].map((id) => getWord(id)!).filter(Boolean)
}

export function currentUnit(s: Pick<AppState, 'lessons'>) {
  const idx = currentLessonIndex(s)
  const l = lessons[Math.min(idx, lessons.length - 1)]
  return units.find((u) => u.id === l.unitId)!
}
