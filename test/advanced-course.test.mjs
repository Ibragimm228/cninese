import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, ws: false },
  appType: 'custom',
})
after(() => vite.close())

const {
  advancedLevelFromId, advancedLessonCount, getCourse, getLesson,
  getSentence, getSentenceToken, getUnit, getWord, getWordUnit, loadCourse,
} = await vite.ssrLoadModule('/src/data/course.ts')
const { allWords } = await vite.ssrLoadModule('/src/data/curriculum.ts')
const { exerciseWordIds, generateLesson, generatePractice } = await vite.ssrLoadModule('/src/lib/exercises.ts')
const { buildExam, examScore } = await vite.ssrLoadModule('/src/lib/exam.ts')
const { dueWords, isUnlocked, learnedWords, lessonStatus, wordsBeforeLesson } = await vite.ssrLoadModule('/src/lib/progress.ts')

test('advanced vocabulary is loaded per level; each published HSK list covers exactly its course track', async () => {
  const sources = [
    [4, 600, 10, 'c5b2dd3b27c78ae633a11b242704026fc8d6b3bf95a8854d308eab8a2246f6d9'],
    [5, 1300, 13, '66c08c3f07c7dc5fe45eaca4189a8b90cb8d13cd3bbe82a6301fdd5b30b0cbc4'],
    [6, 2500, 25, 'dd3b64e4001506a9f6e4cde3dc7c13008092d9d54dd9e5a80049a04c2f1de31f'],
  ]
  const identities = new Set(allWords.map((word) => word.id))
  let totalLessons = 0
  for (const [level, count, unitCount, fingerprint] of sources) {
    assert.equal(getCourse(level), undefined)
    const loading = loadCourse(level)
    assert.equal(loadCourse(level), loading)
    const { words, units, lessons } = await loading
    assert.equal(words.length, count)
    assert.equal(units.length, unitCount)
    const hanzi = words.map((word) => word.hanzi)
    assert.equal(new Set(hanzi).size, count)
    assert.equal(createHash('sha256').update(hanzi.join('\n')).digest('hex'), fingerprint)
    assert.deepEqual(new Set(units.flatMap((unit) => unit.words)), new Set(words))
    for (const word of words) {
      assert.ok(!identities.has(word.id), word.id)
      identities.add(word.id)
      assert.equal(advancedLevelFromId(word.id), level)
      assert.match(word.hanzi, /^\p{Script=Han}+$/u)
      assert.match(word.pinyin, /^[a-züāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜńňǹḿê '’-]+$/iu, word.hanzi)
      assert.match(word.ru, /\p{Script=Cyrillic}/u, word.hanzi)
      assert.equal(getWord(word.id), word)
    }
    assert.equal(new Set(lessons.map((lesson) => lesson.id)).size, lessons.length)
    for (const unit of units) {
      assert.equal(getUnit(unit.id), unit)
      assert.ok(unit.sentences.length > 0)
      const track = lessons.filter((lesson) => lesson.unitId === unit.id)
      assert.deepEqual(track.slice(-2).map((lesson) => lesson.kind), ['review', 'test'])
      assert.deepEqual(track.flatMap((lesson) => lesson.newWordIds), unit.words.map((word) => word.id))
      assert.deepEqual(track.filter((lesson) => lesson.kind === 'learn').flatMap((lesson) => lesson.sentenceIds),
        unit.sentences.map((sentence) => sentence.id))
      for (const lesson of [track[0], ...track.slice(-2)]) {
        assert.equal(getLesson(lesson.id), lesson)
        assert.ok(generateLesson(lesson, { voice: false }).length > 0)
      }
      for (const sentence of unit.sentences) {
        assert.equal(getSentence(sentence.id), sentence)
        for (const token of sentence.tokens) assert.ok(getSentenceToken(sentence.id, token), `${sentence.id}: ${token}`)
        assert.ok(sentence.tokens.some((token) => unit.words.some((word) => word.hanzi === token)), sentence.id)
      }
    }
    totalLessons += lessons.length
  }
  assert.equal(totalLessons, advancedLessonCount)
})

test('tone exercises skip syllables without four distinct choices', async () => {
  const { words, lessons } = await loadCourse(5)
  const unsupported = words.find((word) => word.hanzi === '嗯')
  const lesson = lessons.find((item) => item.newWordIds.includes(unsupported.id))
  const ordinary = allWords.find((word) => word.hanzi === '我')
  const practice = generatePractice('review', [unsupported, ordinary], { voice: false })
  const toneQuestions = practice.filter((item) => item.type === 'tone')
  assert.deepEqual(toneQuestions.map((item) => item.word.id), [ordinary.id])
  for (const item of [...toneQuestions, ...generateLesson(lesson, { voice: false }).filter((item) => item.type === 'tone')]) {
    assert.equal(new Set(item.options).size, 4)
  }
})

test('advanced placement, SRS and all three mock exam sections use the chosen level', async () => {
  for (const level of [4, 5, 6]) {
    const { lessons: [first, second], words } = await loadCourse(level)
    const fresh = { lessons: {} }
    assert.equal(lessonStatus(fresh, first), 'current')
    assert.equal(isUnlocked(fresh, first.id), true)
    assert.equal(isUnlocked(fresh, second.id), false)
    assert.equal(isUnlocked({ lessons: { [first.id]: {} } }, second.id), true)
    const w = getWord(first.newWordIds[0])
    const state = { words: { [w.id]: { due: 0, correct: 1 } } }
    assert.deepEqual(learnedWords(state), [w])
    assert.deepEqual(dueWords(state), [w])
    for (const voice of [true, false]) {
      const questions = buildExam(level, voice)
      assert.deepEqual(['listen', 'read', 'write'].map((section) => questions.filter((q) => q.section === section).length),
        [voice ? 12 : 0, 16, 6])
      for (const q of questions) {
        if (q.section === 'write') {
          assert.ok(words.some((word) => word.hanzi === q.answer))
          assert.ok(q.hint && q.hanzi.includes('＿＿'))
        } else {
          assert.equal(new Set(q.options).size, 4)
          assert.ok(q.options.includes(q.answer))
        }
      }
      assert.equal(examScore(level, questions, questions.map((q) => q.answer)), 300)
      assert.equal(examScore(level, questions, []), 0)
    }
  }
})

test('choosing HSK 2 or 3 does not require completing earlier levels', async () => {
  for (const level of [2, 3]) {
    const { lessons: [first, second] } = await loadCourse(level)
    const fresh = { lessons: {} }
    assert.equal(lessonStatus(fresh, first), 'current')
    assert.equal(isUnlocked(fresh, first.id), true)
    assert.equal(isUnlocked(fresh, second.id), false)
    assert.equal(isUnlocked({ lessons: { [first.id]: {} } }, second.id), true)
  }
})

test('a lesson only revisits earlier words in its level and vocabulary the learner has seen', async () => {
  const [seen] = getCourse(1).lessons[0].newWordIds
  for (const level of [2, 3]) {
    const { lessons: [first, second] } = await loadCourse(level)
    const fresh = { words: {} }
    assert.deepEqual(wordsBeforeLesson(first, fresh), [])
    for (const voice of [false, true]) {
      const exercises = generateLesson(first, { voice, progress: fresh })
      assert.deepEqual(exercises.filter((e) => e.type === 'intro').map((e) => e.word.id), first.newWordIds)
      const graded = exercises.filter((e) => e.type !== 'intro' && e.type !== 'build' && e.type !== 'fill')
      assert.ok(graded.length > 0)
      assert.ok(graded.flatMap((exercise) => exerciseWordIds(exercise)).every((id) => first.newWordIds.includes(id)))
    }

    const progress = { words: { [seen]: {} } }
    assert.deepEqual(wordsBeforeLesson(second, progress).map((word) => word.id), [seen, ...first.newWordIds])
  }
})

test('a direct HSK 3 start keeps sentence exercises without scheduling context words', () => {
  const course = getCourse(3)
  const lessons = [course.lessons[0], course.lessons.find((lesson) => lesson.kind === 'test')]
  for (const lesson of lessons) {
    const exercises = generateLesson(lesson, { voice: false, progress: { words: {} } })
    const sentences = exercises.filter((exercise) => exercise.type === 'build')
    assert.ok(sentences.length > 0, lesson.id)
    for (const exercise of sentences) assert.deepEqual(exerciseWordIds(exercise), [])
  }

  const sentence = getSentence(lessons[0].sentenceIds[0])
  const blank = 0
  const target = getSentenceToken(sentence.id, sentence.tokens[blank])
  assert.ok(target)
  assert.deepEqual(exerciseWordIds({ type: 'fill', sentence, blank }), [target.id])
})

test('course blanks never schedule unseen words from skipped levels', () => {
  const level = 3
  const course = getCourse(level)
  const lesson = course.lessons.find((l) => l.kind === 'test')
  const sentence = getSentence(lesson.sentenceIds[0])
  const tokens = sentence.tokens.map((token) => getSentenceToken(sentence.id, token))
  const skipped = tokens.findIndex((word) => getWordUnit(word?.id)?.level < level)
  const current = tokens.findIndex((word) => getWordUnit(word?.id)?.level === level)
  assert.ok(skipped >= 0 && current >= 0)
  const blank = (index) => ({ type: 'fill', sentence, blank: index })
  assert.deepEqual(exerciseWordIds(blank(skipped), { level, words: {} }), [])
  assert.deepEqual(exerciseWordIds(blank(skipped), { level, words: { [tokens[skipped].id]: {} } }), [tokens[skipped].id])
  assert.deepEqual(exerciseWordIds(blank(current), { level, words: {} }), [tokens[current].id])

  const fills = generateLesson(lesson, { voice: false, progress: { words: {} } }).filter((e) => e.type === 'fill')
  assert.ok(fills.length > 0)
  for (const ex of fills) {
    const word = getSentenceToken(ex.sentence.id, ex.sentence.tokens[ex.blank])
    assert.equal(getWordUnit(word.id).level, level)
  }
})
