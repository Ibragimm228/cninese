import { buildLessons, hskLevels, lessonById, lessons, sentenceById, tokenWord, units, unitOfWord, wordById, wordsByLevel } from './curriculum'
import type { AdvancedLevel, HskLevel, Lesson, Sentence, Unit, Word } from './types'

export const hskWordCounts = { 1: 150, 2: 150, 3: 300, 4: 600, 5: 1300, 6: 2500 } as const
export const advancedUnitCounts = { 4: 10, 5: 13, 6: 25 } as const
export const advancedLevels = [4, 5, 6] as const
export const advancedLessonCount = advancedLevels.reduce((sum, level) => sum + hskWordCounts[level] / 4 + 2 * advancedUnitCounts[level], 0)

const loaders = {
  4: () => import('./hsk4.txt?raw'),
  5: () => import('./hsk5.txt?raw'),
  6: () => import('./hsk6.txt?raw'),
}

type Course = { words: Word[]; units: Unit[]; lessons: Lesson[]; byHanzi: Map<string, Word> }
const courses = new Map<HskLevel, Course>()
for (const level of hskLevels) {
  const track = units.filter((unit) => unit.level === level)
  courses.set(level, {
    words: wordsByLevel[level],
    units: track,
    lessons: track.flatMap((unit) => lessons.filter((lesson) => lesson.unitId === unit.id)),
    byHanzi: new Map(wordsByLevel[level].map((word) => [word.hanzi, word])),
  })
}

const advancedUnits = new Map<string, Unit>()
const advancedLessons = new Map<string, Lesson>()
const advancedWords = new Map<string, Word>()
const advancedSentences = new Map<string, Sentence>()
const advancedWordUnits = new Map<string, Unit>()
const loads = new Map<AdvancedLevel, Promise<Course>>()
const colors = [['#6549b5', '#472e8e'], ['#19746c', '#15504b'], ['#b04449', '#803034']]
const contexts: Record<string, [string, string]> = {
  '得': ['необходимость', '我得走了'],
  '等': ['перечисление', '苹果、香蕉等水果'],
  '干': ['работа, действие', '干什么'],
  '行': ['согласие, возможность', '这样行吗'],
  '喂': ['кормление', '给猫喂食'],
}

export function isAdvanced(level: HskLevel): level is AdvancedLevel {
  return level >= 4
}

export const getCourse = (level: HskLevel) => courses.get(level)
export const getLesson = (id: string) => lessonById.get(id) ?? advancedLessons.get(id)
export const getUnit = (id: string) => units.find((u) => u.id === id) ?? advancedUnits.get(id)
export const getWord = (id: string) => wordById.get(id) ?? advancedWords.get(id)
export const getSentence = (id: string) => sentenceById.get(id) ?? advancedSentences.get(id)
export const getWordUnit = (id: string) => unitOfWord.get(id) ?? advancedWordUnits.get(id)

export function getCourseToken(token: string, level: HskLevel): Word | undefined {
  if (!isAdvanced(level)) return tokenWord(token)
  return courses.get(level)?.byHanzi.get(token) ?? tokenWord(token)
}

export const getSentenceToken = (id: string, token: string) => getCourseToken(token, advancedLevelFromId(id) ?? 1)

export function advancedLevelFromId(id: string): AdvancedLevel | undefined {
  const match = /^(?:hsk|w)([456])-/.exec(id)
  return match ? Number(match[1]) as AdvancedLevel : undefined
}

export function loadCourse(level: HskLevel): Promise<Course> {
  if (!isAdvanced(level)) return Promise.resolve(courses.get(level)!)
  const existing = loads.get(level)
  if (existing) return existing
  const load = Promise.all([loaders[level](), import('./advancedPhrases')]).then(([{ default: source }, { advancedPhrases }]) => {
    const words: Word[] = source.trim().split('\n').map((line) => {
      const [hanzi, pinyin, ru] = line.split('|')
      const [sense, audio] = contexts[hanzi] ?? []
      const code = Array.from(hanzi, (c) => c.codePointAt(0)!.toString(36)).join('-')
      return { id: `w${level}-${code}`, hanzi, pinyin: pinyin.trim(), ru, sense, audio }
    })
    const byHanzi = new Map(words.map((word) => [word.hanzi, word]))
    const examples = advancedPhrases[level].map(([title, text, ru]) => ({ title, tokens: text.split(' '), ru }))
    const introduced = new Set<string>()
    const grouped = examples.map(({ tokens }) => tokens.flatMap((t) => {
      const word = byHanzi.get(t)
      if (!word || introduced.has(t)) return []
      introduced.add(t)
      return [word]
    }))
    const remaining = words.filter((word) => !introduced.has(word.hanzi))
    const size = words.length / examples.length
    let offset = 0
    const track = examples.map(({ title, tokens, ru }, index): Unit => {
      const id = `hsk${level}-u${index + 1}`
      const [color, shadow] = colors[index % colors.length]
      const additions = grouped[index]
      const batch = [...additions, ...remaining.slice(offset, offset + size - additions.length)]
      offset += size - additions.length
      return {
        id, index, level, title, hanzi: additions[0]?.hanzi ?? batch[0].hanzi, color, shadow,
        subtitle: 'Слова и фраза в контексте',
        words: batch, sentences: [{ id: `${id}-s1`, tokens, ru }],
        tip: { title: 'Фраза юнита', body: `${tokens.join('')} — ${ru}` },
      }
    })
    const trackLessons = buildLessons(track, new Map(words.map((word) => [word.id, word])))
    const course = { words, units: track, lessons: trackLessons, byHanzi }
    for (const unit of track) {
      advancedUnits.set(unit.id, unit)
      for (const sentence of unit.sentences) advancedSentences.set(sentence.id, sentence)
      for (const word of unit.words) {
        advancedWords.set(word.id, word)
        advancedWordUnits.set(word.id, unit)
      }
    }
    for (const lesson of trackLessons) advancedLessons.set(lesson.id, lesson)
    courses.set(level, course)
    return course
  })
  loads.set(level, load)
  return load
}
