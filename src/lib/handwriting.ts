import { wordsByLevel } from '../data/curriculum'
import type { Word } from '../data/types'

export function handwritingDeck(words: Word[], limit = 8) {
  if (limit <= 0) return []
  const sources = words.length ? words : wordsByLevel[1].filter((word) => ['一', '人', '大', '中', '你'].includes(word.hanzi))
  const deck = new Map<string, Word>()
  for (const word of sources) {
    for (const char of word.hanzi) {
      if (/^\p{Script=Han}$/u.test(char) && !deck.has(char)) deck.set(char, word)
      if (deck.size === limit) break
    }
    if (deck.size === limit) break
  }
  return Array.from(deck, ([char, word]) => ({ char, word }))
}

export function strokeFeedback(stroke: { isBackwards: boolean; strokeNum: number; mistakesOnStroke: number }) {
  return {
    number: stroke.strokeNum + 1,
    backwards: stroke.isBackwards,
    showHint: stroke.mistakesOnStroke >= 2,
  }
}
