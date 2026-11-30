import { advancedLevelFromId, getCourse, getSentence, getSentenceToken, getUnit, getWord, getWordUnit } from '../data/course'
import { allSentences, allWords } from '../data/curriculum'
import type { HskLevel, Lesson, Sentence, Word } from '../data/types'
import { distinctToneChoices, stripTones, toneOf } from './pinyin'
import { priorityWords, wordsBeforeLesson, type ReviewProgress } from './progress'
import { priorityChange } from './srs'

export type Exercise = { key: string } & (
  | { type: 'intro'; word: Word }
  | { type: 'choice'; word: Word; options: Word[]; direction: 'zh-ru' | 'ru-zh' }
  | { type: 'listen'; word: Word; options: Word[] }
  | { type: 'match'; words: Word[] }
  | { type: 'tone'; word: Word; options: string[] }
  | { type: 'build'; sentence: Sentence; direction: 'ru-zh' | 'zh-ru' | 'listen'; tiles: string[]; answer: string[] }
  | { type: 'fill'; sentence: Sentence; blank: number; options: Word[] }
  | { type: 'write'; word: Word }
  | { type: 'speak'; hanzi: string; audio?: string; pinyin: string; ru: string; wordIds: string[] }
)

export type ExerciseType = Exercise['type']

let keySeq = 0
const k = (p: string) => `${p}-${++keySeq}`

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

const sample = <T,>(arr: T[], n: number) => shuffle(arr).slice(0, n)

export const ruWords = (ru: string) =>
  ru
    .replace(/[.,!?;:«»"]/g, '')
    .split(/\s+/)
    .filter(Boolean)

function conflicts(a: Word, b: Word) {
  return (
    a.id === b.id ||
    a.hanzi === b.hanzi ||
    a.ru === b.ru ||
    stripTones(a.pinyin).toLowerCase() === stripTones(b.pinyin).toLowerCase()
  )
}

function distractors(word: Word, n: number, pool: Word[] = allWords, context?: string): Word[] {
  const sameUnit = getWordUnit(word.id)?.words ?? []
  const candidates = [...new Set([...shuffle(pool), ...shuffle(sameUnit), ...shuffle(allWords)])]
  const out: Word[] = []
  for (const c of candidates) {
    if (out.length >= n) break
    if (context?.includes(c.hanzi) || conflicts(c, word) || out.some((o) => conflicts(o, c))) continue
    out.push(c)
  }
  return out
}

export const isSingleSyllable = (w: Word) => Array.from(w.hanzi).length === 1 && !w.pinyin.includes(' ')

function choice(word: Word, direction: 'zh-ru' | 'ru-zh', pool?: Word[]): Exercise {
  return { key: k('choice'), type: 'choice', word, direction, options: shuffle([word, ...distractors(word, 3, pool)]) }
}

export function wordDrill(word: Word) {
  return [choice(word, 'zh-ru'), choice(word, 'ru-zh')]
}

function listen(word: Word, pool?: Word[]): Exercise {
  return { key: k('listen'), type: 'listen', word, options: shuffle([word, ...distractors(word, 3, pool, word.audio)]) }
}

function toneExercises(words: Word[], count: number): Exercise[] {
  const exercises: Exercise[] = []
  for (const word of words) {
    if (!isSingleSyllable(word)) continue
    const tones = toneOf(word.pinyin) === 5 ? [5, 1, 2, 4] : [1, 2, 3, 4]
    const options = distinctToneChoices(word.pinyin, tones)
    if (!options) continue
    exercises.push({ key: k('tone'), type: 'tone', word, options })
    if (exercises.length === count) break
  }
  return exercises
}

function match(words: Word[]): Exercise {
  const uniq: Word[] = []
  for (const w of words) if (!uniq.some((u) => conflicts(u, w))) uniq.push(w)
  return { key: k('match'), type: 'match', words: uniq.slice(0, 5) }
}

function build(sentence: Sentence, direction: 'ru-zh' | 'zh-ru' | 'listen'): Exercise {
  if (direction === 'zh-ru') {
    const answer = ruWords(sentence.ru)
    const lowerAnswer = new Set(answer.map((w) => w.toLowerCase()))
    const others = shuffle(allSentences.filter((s) => s.id !== sentence.id).flatMap((s) => ruWords(s.ru)))
    const extra: string[] = []
    for (const w of others) {
      if (extra.length >= 3) break
      const lw = w.toLowerCase()
      if (!lowerAnswer.has(lw) && !extra.some((e) => e.toLowerCase() === lw)) extra.push(lw)
    }
    return { key: k('build'), type: 'build', sentence, direction, answer, tiles: shuffle([...answer, ...extra]) }
  }
  const answer = sentence.tokens
  const used = new Set(answer)
  const extra = sample(
    allWords.filter((w) => !used.has(w.hanzi) && Array.from(w.hanzi).length <= 2),
    direction === 'listen' ? 2 : 3,
  ).map((w) => w.hanzi)
  return { key: k('build'), type: 'build', sentence, direction, answer, tiles: shuffle([...answer, ...extra]) }
}

type LessonWordScope = { level: HskLevel; words?: ReviewProgress['words'] }

function canReviewFillWord(word: Word, scope?: LessonWordScope) {
  return !scope || getWordUnit(word.id)?.level === scope.level || !!scope.words?.[word.id]
}

function fill(sentence: Sentence, scope?: LessonWordScope): Exercise | null {
  if (sentence.tokens.length < 2) return null
  const candidates = sentence.tokens.map((t, i) => [t, i] as const).filter(([t]) => {
    const word = getSentenceToken(sentence.id, t)
    return word && word.ru.length > 0 && canReviewFillWord(word, scope)
  })
  if (!candidates.length) return null
  const [token, blank] = candidates[Math.floor(Math.random() * candidates.length)]
  const word = getSentenceToken(sentence.id, token)!
  const opts = distractors(word, 3).filter((d) => !sentence.tokens.includes(d.hanzi))
  return { key: k('fill'), type: 'fill', sentence, blank, options: shuffle([word, ...opts]) }
}

function write(word: Word): Exercise {
  return { key: k('write'), type: 'write', word }
}

function speakWord(word: Word): Exercise {
  return { key: k('speak'), type: 'speak', hanzi: word.hanzi, audio: word.audio, pinyin: word.pinyin, ru: word.ru, wordIds: [word.id] }
}

function speakSentence(sentence: Sentence): Exercise {
  const words = sentence.tokens.map((t) => getSentenceToken(sentence.id, t))
  return {
    key: k('speak'),
    type: 'speak',
    hanzi: sentence.tokens.join(''),
    pinyin: words.map((w) => w?.pinyin ?? '').filter(Boolean).join(' '),
    ru: sentence.ru,
    wordIds: [...new Set(words.map((w) => w?.id).filter((x): x is string => !!x))],
  }
}

export type GenOptions = { voice: boolean; progress?: ReviewProgress }

function reviewSample(words: Word[], count: number, opts: GenOptions, priorityCount = count) {
  if (!opts.progress) return sample(words, count)
  const priority = priorityWords(opts.progress, words)
  const chosen = priority.slice(0, priorityCount)
  const urgent = new Set(priority.map(({ id }) => id))
  const others = sample(words.filter(({ id }) => !urgent.has(id)), count - chosen.length)
  return [...chosen, ...others, ...priority.slice(chosen.length, count - others.length)]
}

function interleave<T>(main: T[], extra: T[]): T[] {
  const out = [...main]
  extra.forEach((item, i) => out.splice(Math.floor((i + 1) * main.length / (extra.length + 1)) + i, 0, item))
  return out
}

export function exerciseWordIds(ex: Exercise, scope?: LessonWordScope): string[] {
  switch (ex.type) {
    case 'match':
      return ex.words.map((w) => w.id)
    case 'speak':
      return ex.wordIds
    case 'build':
      return []
    case 'fill': {
      const word = getSentenceToken(ex.sentence.id, ex.sentence.tokens[ex.blank])
      return word && canReviewFillWord(word, scope) ? [word.id] : []
    }
    default:
      return [ex.word.id]
  }
}

export function generateLesson(lesson: Lesson, opts: GenOptions): Exercise[] {
  const unit = getUnit(lesson.unitId)!
  const scope = { level: unit.level, words: opts.progress?.words }
  const prev = wordsBeforeLesson(lesson, opts.progress)
  const sentences = lesson.sentenceIds.map((id) => getSentence(id)!)
  const out: Exercise[] = []
  const reviewCount = 2 + priorityChange(opts.progress?.reviewDrift)
  const reviewExercises = (words: Word[], pool: Word[]) =>
    reviewSample(words, reviewCount, opts).map((w) => opts.voice ? listen(w, pool) : choice(w, 'ru-zh', pool))

  if (lesson.kind === 'learn') {
    const fresh = lesson.newWordIds.map((id) => getWord(id)!)
    const pool = [...fresh, ...prev.slice(-12)]
    fresh.forEach((w, i) => {
      out.push({ key: k('intro'), type: 'intro', word: w })
      out.push(choice(w, i % 2 ? 'ru-zh' : 'zh-ru', pool))
    })
    for (const w of sample(fresh, 2)) out.push(opts.voice ? listen(w, pool) : choice(w, 'zh-ru', pool))
    out.push(match([...fresh, ...sample(prev, 2)]))
    const single = fresh.filter(isSingleSyllable)
    if (single.length) {
      out.push(...toneExercises(single, 1))
      out.push(write(single[single.length > 1 ? 1 : 0]))
    }
    for (const w of sample(fresh, 1)) out.push(choice(w, 'ru-zh', pool))
    sentences.slice(0, 2).forEach((s, i) => out.push(build(s, i % 2 ? 'zh-ru' : 'ru-zh')))
    if (sentences.length > 2) {
      const f = fill(sentences[2], scope)
      if (f) out.push(f)
    }
    return [...out.slice(0, fresh.length * 2), ...interleave(shuffle(out.slice(fresh.length * 2)), reviewExercises(prev, pool))]
  }

  const words = unit.words
  if (lesson.kind === 'review') {
    out.push(match(sample(words, 5)))
    for (const w of sample(words, 4)) out.push(choice(w, Math.random() > 0.5 ? 'zh-ru' : 'ru-zh', words))
    out.push(...toneExercises(shuffle(words), 2))
    sample(sentences, 3).forEach((s, i) => out.push(build(s, i % 2 ? 'zh-ru' : 'ru-zh')))
    for (const s of sample(sentences, 2)) {
      const f = fill(s, scope)
      if (f) out.push(f)
    }
    out.push(match(sample(words, 5)))
    return [out[0], ...interleave(shuffle(out.slice(1)), reviewExercises(words, words))]
  }

  for (const w of sample(words, 3)) out.push(choice(w, 'ru-zh', words))
  for (const w of sample(words, 2)) out.push(opts.voice ? listen(w, words) : choice(w, 'zh-ru', words))
  for (const w of sample(words.filter(isSingleSyllable), 2)) out.push(write(w))
  out.push(...toneExercises(shuffle(words), 1))
  sample(sentences, 5).forEach((s, i) => out.push(build(s, opts.voice && i === 4 ? 'listen' : i % 2 ? 'zh-ru' : 'ru-zh')))
  for (const s of sample(sentences, 2)) {
    const f = fill(s, scope)
    if (f) out.push(f)
  }
  out.push(match(sample(words, 5)))
  return shuffle(out)
}

export type PracticeMode = 'review' | 'mistakes' | 'listening' | 'writing' | 'sentences' | 'speaking'

export function generatePractice(mode: PracticeMode, words: Word[], opts: GenOptions): Exercise[] {
  const base = words.length ? words : allWords.slice(0, 12)
  const quota = 6 + 3 * priorityChange(opts.progress?.reviewDrift)
  const pick = reviewSample(base, 10, opts, quota)
  const out: Exercise[] = []
  const knownHanzi = new Set(base.map((w) => w.hanzi))
  const levels = [...new Set(base.map((word) => advancedLevelFromId(word.id)))]
  const source = [...allSentences, ...levels.flatMap((level) => level ? getCourse(level)?.units.flatMap((u) => u.sentences) ?? [] : [])]
  const sentences = source.filter((s) => s.tokens.every((t) => knownHanzi.has(t)))
  switch (mode) {
    case 'listening':
      if (!opts.voice) return generatePractice('review', words, opts)
      for (const w of pick.slice(0, 8)) out.push(listen(w, base))
      for (const s of sample(sentences, 3)) out.push(build(s, 'listen'))
      return shuffle(out)
    case 'speaking': {
      // longer words are recognised far more reliably than single syllables
      const long = base.filter((w) => !isSingleSyllable(w))
      for (const w of reviewSample(long.length >= 3 ? long : base, 6, opts, Math.ceil(quota * .6))) out.push(speakWord(w))
      for (const s of sample(sentences, 4)) out.push(speakSentence(s))
      return out
    }
    case 'writing': {
      const singles = base.filter(isSingleSyllable)
      for (const w of reviewSample(singles.length ? singles : allWords.filter(isSingleSyllable), 8, opts, Math.ceil(quota * .8))) out.push(write(w))
      return out
    }
    case 'sentences': {
      const ss = sentences.length >= 3 ? sentences : allSentences.slice(0, 8)
      sample(ss, 8).forEach((s, i) => out.push(build(s, i % 3 === 2 && opts.voice ? 'listen' : i % 2 ? 'zh-ru' : 'ru-zh')))
      for (const s of sample(ss, 3)) {
        const f = fill(s)
        if (f) out.push(f)
      }
      return shuffle(out)
    }
    default: {
      const prompts = pick.map((w, i) => i % 3 === 0 && opts.voice ? listen(w, base) : choice(w, i % 2 ? 'ru-zh' : 'zh-ru', base))
      out.push(...toneExercises(pick, 2))
      if (pick.length > 1) out.push(match(pick.slice(0, 5)))
      if (pick.length > 5) out.push(match(pick.slice(5, 10)))
      for (const s of sample(sentences, 2)) out.push(build(s, 'ru-zh'))
      return interleave(prompts, shuffle(out))
    }
  }
}
