export const hskCourseLevels = [1, 2, 3, 4, 5, 6] as const
export type HskLevel = typeof hskCourseLevels[number]
export type FoundationLevel = 1 | 2 | 3
export type AdvancedLevel = Exclude<HskLevel, FoundationLevel>

export type Word = {
  id: string
  hanzi: string
  pinyin: string
  ru: string
  sense?: string
  audio?: string
  note?: string
}

export type Sentence = {
  id: string
  tokens: string[]
  ru: string
}

export type Unit = {
  id: string
  index: number
  level: HskLevel
  title: string
  subtitle: string
  hanzi: string
  color: string
  shadow: string
  words: Word[]
  sentences: Sentence[]
  tip: { title: string; body: string }
}

export type Lesson = {
  id: string
  unitId: string
  index: number
  title: string
  kind: 'learn' | 'review' | 'test'
  newWordIds: string[]
  sentenceIds: string[]
}
