import { wordsByLevel } from '../data/curriculum'
import type { Word } from '../data/types'

type Card = { char: string; word: Word }
const hanCharacters = (word: Word) => [...word.hanzi].filter((char) => /^\p{Script=Han}$/u.test(char))

export function handwritingDeck(words: Word[], limit = 8) {
  if (limit <= 0) return []
  const sources = words.length ? words : wordsByLevel[1].filter((word) => ['一', '人', '大', '中', '你'].includes(word.hanzi))
  const seen = new Set<string>()
  const deck: Card[] = []
  for (const word of sources) {
    const chars = hanCharacters(word)
    if (!chars.length || seen.has(word.id) || deck.length + chars.length > limit) continue
    seen.add(word.id)
    deck.push(...chars.map((char) => ({ char, word })))
    if (deck.length === limit) break
  }
  return deck
}

export function handwritingReviews(deck: Card[], attempts: ReadonlyMap<number, boolean>) {
  const words = new Map<string, { expected: number; attempts: number; ok: boolean }>()
  deck.forEach(({ word }, index) => {
    const ok = attempts.get(index)
    if (ok === undefined) return
    const review = words.get(word.id) ?? { expected: hanCharacters(word).length, attempts: 0, ok: true }
    review.attempts++
    review.ok &&= ok
    words.set(word.id, review)
  })
  return [...words].flatMap(([id, review]) => review.attempts === review.expected ? [{ id, ok: review.ok }] : [])
}

export function strokeFeedback(stroke: { isBackwards: boolean; strokeNum: number; mistakesOnStroke: number }) {
  return {
    number: stroke.strokeNum + 1,
    backwards: stroke.isBackwards,
    showHint: stroke.mistakesOnStroke >= 2,
  }
}
