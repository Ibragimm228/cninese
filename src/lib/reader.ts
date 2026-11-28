import { getCourse, loadCourse } from '../data/course'
import type { Story } from '../data/stories'
import { hskCourseLevels, type HskLevel, type Word } from '../data/types'

export const storyTokens = (paragraph: string) => paragraph.split(' ')
export const isStoryWord = (token: string) => /^\p{Script=Han}+$/u.test(token)
export const storyText = (story: Story) => story.paragraphs.map((p) => storyTokens(p).join('')).join('\n')

const courseLoads = new Map<HskLevel, Promise<unknown>>()

export function loadReaderCourses(level: HskLevel) {
  const existing = courseLoads.get(level)
  if (existing) return existing
  const load = Promise.all(hskCourseLevels.filter((value) => value <= level).map(loadCourse))
  courseLoads.set(level, load)
  return load
}

export function readerCoursesReady(level: HskLevel) {
  return hskCourseLevels.every((value) => value > level || getCourse(value))
}

export function storyGlossary(story: Story) {
  const vocabulary = new Map<string, Word>()
  const remaining = new Set(story.paragraphs.flatMap(storyTokens).filter(isStoryWord))
  const senses: Readonly<Record<string, string>> = { '只': 'сч. слово', ...story.senses }
  for (const level of hskCourseLevels) {
    if (level > story.level) break
    for (const word of getCourse(level)?.words ?? []) {
      if (!remaining.has(word.hanzi) || (senses[word.hanzi] && senses[word.hanzi] !== word.sense)) continue
      vocabulary.set(word.hanzi, word)
      remaining.delete(word.hanzi)
    }
  }
  return vocabulary
}
