import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, ws: false },
  appType: 'custom',
})
after(() => vite.close())
const { allWords, allSentences, hskLevels, lessons, lessonById, sentenceById, tokenWord, units, wordById, wordsByLevel } =
  await vite.ssrLoadModule('/src/data/curriculum.ts')
const { buildExam, examScale, examScore } = await vite.ssrLoadModule('/src/lib/exam.ts')
const { themedMotion } = await vite.ssrLoadModule('/src/lib/theme.ts')
const { handwritingDeck, handwritingReviews, strokeFeedback } = await vite.ssrLoadModule('/src/lib/handwriting.ts')
const { dialogues, dialogueReactions } = await vite.ssrLoadModule('/src/data/dialogues.ts')
const { companions } = await vite.ssrLoadModule('/src/data/companions.ts')
const { pronunciation } = await vite.ssrLoadModule('/src/data/pronunciation.ts')
const { isHalfThird, pronunciationReviews, scorePhrase } = await vite.ssrLoadModule('/src/lib/pronunciation.ts')
const { referenceContour, scoreContour } = await vite.ssrLoadModule('/src/lib/pitch.ts')

test('pronunciation reviews grade only the syllables of each word', () => {
  assert.deepEqual(pronunciationReviews('准备考试', ['准备', '考试'], [true, false, true, true]), [
    { word: '准备', ok: false }, { word: '考试', ok: true },
  ])
  assert.deepEqual(pronunciationReviews('喝茶', ['茶'], [false, true]), [{ word: '茶', ok: true }])
})

test('handwriting selects complete learned HSK 1–3 words within the deck limit and has a starter deck', () => {
  const words = ['中国', '游泳', '图书馆'].map((hanzi, i) => wordsByLevel[i + 1].find((word) => word.hanzi === hanzi))
  const deck = handwritingDeck([...words, words[0]], 8)
  assert.deepEqual(deck.map(({ char }) => char), [...'中国游泳图书馆'])
  assert.equal(deck[4].word, words[2])
  assert.deepEqual(handwritingDeck(words, 6).map(({ char }) => char), [...'中国游泳'])
  assert.ok(handwritingDeck([]).length > 0)
  assert.deepEqual(strokeFeedback({ strokeNum: 0, isBackwards: true, mistakesOnStroke: 1 }), { number: 1, backwards: true, showHint: false })
  assert.deepEqual(strokeFeedback({ strokeNum: 0, isBackwards: false, mistakesOnStroke: 2 }), { number: 1, backwards: false, showHint: true })
})

test('two handwriting words with a shared character both get reviewed', () => {
  const words = [
    wordsByLevel[1].find((word) => word.hanzi === '中国'),
    wordsByLevel[3].find((word) => word.hanzi === '国家'),
  ]
  const deck = handwritingDeck(words, 4)
  assert.deepEqual(deck.map(({ char }) => char), [...'中国国家'])
  const attempts = new Map(deck.map((_, i) => [i, true]))
  assert.deepEqual(handwritingReviews(deck, attempts), words.map(({ id }) => ({ id, ok: true })))
})

test('handwriting reviews only complete words, including repeated characters', () => {
  const word = wordsByLevel[1].find((item) => item.hanzi === '谢谢')
  const deck = handwritingDeck([word])
  assert.deepEqual(deck.map(({ char }) => char), [...word.hanzi])
  assert.deepEqual(handwritingReviews(deck, new Map([[0, true]])), [])
  assert.deepEqual(handwritingReviews(handwritingDeck([word], 1), new Map([[0, true]])), [])
  assert.deepEqual(handwritingReviews(deck, new Map([[0, true], [1, false]])), [{ id: word.id, ok: false }])
  assert.deepEqual(handwritingReviews(deck, new Map([[0, true], [1, true]])), [{ id: word.id, ok: true }])
})

test('dialogues have three complete scenes per level, valid reply branches and localized companion reactions', () => {
  assert.equal(new Set(dialogues.map((scene) => scene.id)).size, dialogues.length)
  assert.deepEqual(hskLevels.map((level) => dialogues.filter((scene) => scene.level === level).length), [3, 3, 3])
  function assertLine({ hanzi, pinyin, ru }) {
    assert.match(hanzi, /\p{Script=Han}/u)
    assert.match(pinyin, /[āáǎàēéěèīíǐìōóǒòūúǔù]/)
    assert.match(ru, /\p{Script=Cyrillic}/u)
  }
  for (const scene of dialogues) {
    assert.ok(scene.turns.length >= 2)
    const levelWords = wordsByLevel[scene.level].filter((word) => word.hanzi.length > 1)
    const prompts = scene.turns.map(({ prompt }) => prompt.hanzi)
    assert.ok(levelWords.some((word) => prompts.some((text) => text.includes(word.hanzi))), scene.id)
    for (const { prompt, replies, correct, hint } of scene.turns) {
      assert.equal(new Set(replies.map(({ hanzi }) => hanzi)).size, 2)
      assert.ok(replies[correct])
      assert.ok(hint)
      for (const line of [prompt, ...replies]) assertLine(line)
    }
  }
  assert.deepEqual(Object.keys(dialogueReactions).sort(), companions.map(({ id }) => id).sort())
  for (const { right, wrong } of Object.values(dialogueReactions)) {
    assertLine(right)
    assertLine(wrong)
  }
})

test('pronunciation drills reference course words and segment two pitch contours around a pause', () => {
  for (const level of hskLevels) for (const drill of pronunciation[level]) {
    assert.equal((drill.spoken ?? drill.pinyin).split(' ').length, [...drill.hanzi].length)
    for (const hanzi of drill.words) {
      assert.ok(drill.hanzi.includes(hanzi))
      assert.ok(hskLevels.some((l) => l <= level && wordsByLevel[l].some((word) => word.hanzi === hanzi)), hanzi)
    }
  }
  const frames = Array.from({ length: 41 }, (_, i) => ({
    t: i * 10,
    hz: i < 18 ? 160 : i < 23 ? null : 120 * 2 ** ((i - 23) / 40),
    level: i < 18 || i >= 23 ? .1 : 0,
  }))
  const scored = scorePhrase(frames, ['zhōng', 'guó'])
  assert.deepEqual(scored.map(({ result }) => result?.best), [1, 2])
  assert.deepEqual(scorePhrase([], ['zhōng', 'guó']).map(({ result }) => result), [null, null])
})

test('a third tone before a different tone is scored against a low contour without a rise', () => {
  const syllables = ['zhǔn', 'bèi', 'kǎo', 'shì']
  assert.deepEqual(syllables.map((_, i) => isHalfThird(syllables, i)), [true, false, true, false])
  assert.equal(isHalfThird(['nǐ', 'hǎo'], 0), false)
  assert.equal(isHalfThird(['nǐ', 'hǎo'], 1), false)

  const reference = referenceContour(3, 40, true)
  assert.ok(reference.every((point, i) => i === 0 || point.y <= reference[i - 1].y))
  assert.ok(referenceContour(3).at(-1).y > reference.at(-1).y)
  const frames = Array.from({ length: 81 }, (_, i) => {
    const x = i / 37
    const hz = i < 38 ? 176 * 2 ** (-.32 * Math.min(1, x / .55)) : i < 43 ? null : 176 * 2 ** (-(i - 43) / 75)
    return { t: i * 10, hz, level: hz ? .1 : 0 }
  })
  const first = scorePhrase(frames, syllables.slice(0, 2))[0]
  assert.equal(first.result.best, 3)
  assert.ok(first.result.score > scoreContour(first.points, 3).score)
})

test('alternative lesson motion uses short tweens and respects reduced motion', () => {
  assert.equal(themedMotion('moli'), undefined)
  for (const theme of ['void', 'poster', 'manga']) {
    const { enter, transition } = themedMotion(theme)
    assert.equal(transition.type, 'tween')
    assert.ok(transition.duration >= .15 && transition.duration <= .4)
    assert.ok(enter.y >= 0 && enter.y <= 8 && enter.scale >= .98 && enter.scale <= 1)
    const reduced = themedMotion(theme, true)
    assert.equal(reduced.transition.duration, 0)
    assert.equal(reduced.enter.y, 0)
    assert.equal(reduced.enter.scale, 1)
  }
})

test('all three HSK lists have distinct entries and working lessons and sentences', () => {
  assert.deepEqual(hskLevels.map((level) => wordsByLevel[level].length), [150, 150, 300])
  const official = hskLevels.flatMap((level) => wordsByLevel[level])
  assert.equal(new Set(official.map((w) => w.id)).size, 600)
  assert.equal(new Set(official.map((w) => [w.hanzi, w.pinyin.replaceAll(' ', ''), w.sense].join('|'))).size, 600)
  assert.equal(wordById.size, allWords.length)
  assert.equal(sentenceById.size, allSentences.length)
  assert.equal(lessonById.size, lessons.length)
  assert.equal(wordById.get('w-jdd').hanzi, '我')
  assert.equal(lessonById.get('u1-l1').unitId, 'u1')
  for (const word of official) {
    assert.ok(word.ru && /^[a-züāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ\s…'’]+$/iu.test(word.pinyin), word.hanzi + ' ' + word.pinyin)
  }
  for (const unit of units) {
    const track = lessons.filter((lesson) => lesson.unitId === unit.id)
    assert.deepEqual(track.slice(-2).map((l) => l.kind), ['review', 'test'])
    assert.deepEqual(track.flatMap((l) => l.newWordIds), unit.words.map((w) => w.id))
    for (const id of track.flatMap((l) => l.sentenceIds)) assert.ok(sentenceById.has(id), id)
  }
  for (const s of allSentences) {
    for (const token of s.tokens) assert.ok(tokenWord(token), s.id + ': ' + token)
  }
})

test('HSK 3 distinguishes the moon from the comparative marker', () => {
  assert.equal(tokenWord('月亮').ru, 'луна')
  assert.match(tokenWord('越').ru, /чем…, тем…/)
})

test('the weekly schedule sentence refers to every week, not every day', () => {
  assert.equal(sentenceById.get('hsk2-u5-s2').ru, 'Я каждую неделю очень занят')
})

test('polyphonic entries have separate audio contexts and the exam uses them', (t) => {
  const words = hskLevels.flatMap((level) => wordsByLevel[level])
  for (const [hanzi, readings] of Object.entries({
    长: { cháng: '很长', zhǎng: '长大' },
    还: { hái: '还没', huán: '还钱' },
    只: { zhī: '一只猫', zhǐ: '只喝水' },
    过: { guo: '去过北京', guò: '过马路' },
  })) {
    const entries = words.filter((word) => word.hanzi === hanzi)
    assert.deepEqual(Object.fromEntries(entries.map((word) => [word.pinyin, word.audio])), readings)
  }
  t.mock.method(Math, 'random', () => 0)
  const listening = buildExam(2, true).find((q) => q.section === 'listen' && q.answer === '长')
  assert.equal(listening?.audio, '很长')
  assert.ok(!listening.options.includes('很'))
})

test('mock exams have unique choices and level-specific scoring, with writing at HSK 3', () => {
  assert.deepEqual(hskLevels.map((level) => examScale[level].pass), [120, 120, 180])
  for (const level of hskLevels) {
    for (const voice of [false, true]) {
      const questions = buildExam(level, voice)
      assert.equal(questions.filter((q) => q.section === 'listen').length, voice ? 12 : 0)
      assert.equal(questions.filter((q) => q.section === 'read').length, 16)
      assert.equal(questions.filter((q) => q.section === 'write').length, level === 3 ? 6 : 0)
      for (const q of questions) {
        if (q.section === 'write') assert.ok(q.hanzi.includes('＿＿') && q.hint)
        else {
          assert.equal(new Set(q.options).size, 4)
          assert.ok(q.options.includes(q.answer))
        }
      }
      assert.equal(examScore(level, questions, questions.map((q) => q.answer)), examScale[level].max)
      assert.equal(examScore(level, questions, []), 0)
    }
  }
})
