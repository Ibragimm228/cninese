import assert from 'node:assert/strict'
import { PassThrough } from 'node:stream'
import { after, test } from 'node:test'
import { createElement, Suspense } from 'react'
import { renderToPipeableStream } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { createServer } from 'vite'

const memory = new Map()
const storage = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => memory.set(key, value),
  removeItem: (key) => memory.delete(key),
}
Object.defineProperty(globalThis, 'window', {
  configurable: true,
  value: { localStorage: storage, addEventListener: () => {}, removeEventListener: () => {} },
})
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: storage,
})

const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, ws: false },
  appType: 'custom',
})
after(() => vite.close())

const { stories } = await vite.ssrLoadModule('/src/data/stories.ts')
const { companions } = await vite.ssrLoadModule('/src/data/companions.ts')
const { getCourse } = await vite.ssrLoadModule('/src/data/course.ts')
const { isStoryWord, loadReaderCourses, storyGlossary, storyText, storyTokens } = await vite.ssrLoadModule('/src/lib/reader.ts')
const { exerciseWordIds, generatePractice } = await vite.ssrLoadModule('/src/lib/exercises.ts')
const { dueWords } = await vite.ssrLoadModule('/src/lib/progress.ts')
const { STORY_XP, todayXp, useApp } = await vite.ssrLoadModule('/src/lib/store.ts')
const { CHEST_GEMS, nextLeagueTier, settleLocalLeague } = await vite.ssrLoadModule('/src/lib/motivation.ts')
const { activityWeeks } = await vite.ssrLoadModule('/src/lib/stats.ts')
const { wordDrill } = await vite.ssrLoadModule('/src/lib/exercises.ts')
const { reminderDue } = await vite.ssrLoadModule('/src/lib/pwa.ts')
const { feedbackAllowed } = await vite.ssrLoadModule('/src/lib/sounds.ts')

test('a lesson loads saved vocabulary from another level before generating its review', async () => {
  const { LessonRoute } = await vite.ssrLoadModule('/src/pages/Lesson.tsx')
  const { getWord } = await vite.ssrLoadModule('/src/data/course.ts')
  const { wordsBeforeLesson } = await vite.ssrLoadModule('/src/lib/progress.ts')
  const lesson = getCourse(1).lessons[0]
  const savedId = 'w4-' + Array.from('爱情', (char) => char.codePointAt(0).toString(36)).join('-')
  const app = useApp.getState()
  app.addReviewWord(savedId)
  try {
    assert.equal(getCourse(4), undefined)
    assert.equal(getWord(savedId), undefined)
    const tree = createElement(MemoryRouter, { initialEntries: ['/lesson/' + lesson.id] },
      createElement(Routes, null, createElement(Route, { path: '/lesson/:id', element: createElement(LessonRoute) })))
    const markup = await new Promise((resolve, reject) => {
      const output = new PassThrough()
      let html = ''
      output.on('data', (chunk) => { html += chunk })
      output.on('end', () => resolve(html))
      const renderer = renderToPipeableStream(createElement(Suspense, null, tree), {
        onAllReady: () => renderer.pipe(output),
        onError: reject,
      })
    })
    assert.match(markup, /Запомни это слово/)
    assert.ok(wordsBeforeLesson(lesson, useApp.getState()).some((word) => word.id === savedId))
  } finally {
    app.reset()
  }
})

test('saved course renders available words when an advanced dictionary is unavailable', async () => {
  const offline = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, ws: false },
    appType: 'custom',
    plugins: [{
      name: 'missing-advanced-dictionary',
      enforce: 'pre',
      resolveId(id) {
        if (id === './hsk6.txt?raw') return '\0missing-advanced-dictionary'
      },
      load(id) {
        if (id === '\0missing-advanced-dictionary') throw new Error('offline')
      },
    }],
  })
  try {
    const { useSavedCourse } = await offline.ssrLoadModule('/src/lib/useCourse.ts')
    const { getCourse } = await offline.ssrLoadModule('/src/data/course.ts')
    const { learnedWords } = await offline.ssrLoadModule('/src/lib/progress.ts')
    const basic = getCourse(1).words[0]
    const state = { words: { [basic.id]: {}, 'w4-test': {}, 'w6-test': {} } }
    const Dictionary = () => {
      useSavedCourse(state)
      return learnedWords(state).map((word) => word.hanzi).join(' ')
    }
    const markup = await new Promise((resolve, reject) => {
      const output = new PassThrough()
      let html = ''
      output.on('data', (chunk) => { html += chunk })
      output.on('end', () => resolve(html))
      const renderer = renderToPipeableStream(createElement(Suspense, null, createElement(Dictionary)), {
        onAllReady: () => renderer.pipe(output),
        onError: reject,
      })
    })
    assert.ok(markup.includes(basic.hanzi))
    assert.equal(getCourse(4).words.length, 600)
    assert.equal(getCourse(6), undefined)
  } finally {
    await offline.close()
  }
})

test('each companion story uses tappable vocabulary from its HSK level or earlier, with two comprehension questions', async () => {
  assert.equal(new Set(stories.map(({ id }) => id)).size, stories.length)
  assert.deepEqual([...new Set(stories.map(({ companion }) => companion))].sort(), companions.map(({ id }) => id).sort())
  const levels = [1, 2, 3, 4, 5, 6]
  assert.deepEqual(levels.map((level) => stories.filter((story) => story.level === level).length), [3, 3, 3, 2, 2, 2])
  for (const level of levels) {
    await loadReaderCourses(level)
    const allowed = new Set(levels.filter((l) => l <= level).flatMap((l) => getCourse(l).words))
    const target = new Set(getCourse(level).words)
    for (const story of stories.filter((entry) => entry.level === level)) {
      const glossary = storyGlossary(story)
      const tokens = story.paragraphs.flatMap(storyTokens).filter(isStoryWord)
      assert.ok(story.paragraphs.length >= 3)
      assert.match(storyText(story), /。/)
      assert.ok(!storyText(story).includes(' '))
      assert.ok(glossary.size >= 12, story.id)
      assert.ok([...glossary.values()].filter((word) => target.has(word)).length >= 2, story.id)
      for (const token of tokens) {
        const word = glossary.get(token)
        assert.ok(allowed.has(word), `${story.id}: ${token}`)
        assert.ok(word.pinyin && /\p{Script=Cyrillic}/u.test(word.ru), token)
      }
      assert.equal(story.questions.length, 2)
      for (const q of story.questions) {
        assert.match(q.prompt, /\p{Script=Cyrillic}/u)
        assert.equal(new Set(q.options).size, 3)
        assert.ok(q.options[q.answer])
      }
    }
  }
  assert.equal(storyGlossary(stories.find(({ id }) => id === 'butterfly-glass')).get('只').pinyin, 'zhī')
  assert.equal(storyGlossary(stories.find(({ id }) => id === 'quiet-game')).get('对').sense, 'предлог')
})

test('saving a reader word is idempotent, due immediately, and available to review even with only one word', async () => {
  const get = useApp.getState
  get().reset()
  const story = stories.find(({ id }) => id === 'lamp-in-the-window')
  await loadReaderCourses(story.level)
  const word = storyGlossary(story).get('便条')
  get().addReviewWord(word.id)
  const record = get().words[word.id]
  get().addReviewWord(word.id)
  assert.equal(get().words[word.id], record)
  assert.equal(record.correct, 0)
  assert.equal(get().stats.totalAnswers, 0)
  assert.deepEqual(dueWords(get()), [word])
  const practice = generatePractice('review', dueWords(get()), { voice: false })
  assert.ok(practice.length)
  assert.ok(practice.every((exercise) => exerciseWordIds(exercise).includes(word.id)))
})

test('story XP advances daily progress once and does not increase lesson counts, including after rehydration', async () => {
  const get = useApp.getState
  get().reset()
  assert.equal(get().completeStory('two-apples', 30), true)
  assert.equal(get().xp, STORY_XP)
  assert.equal(todayXp(get()), STORY_XP)
  assert.equal(get().streak, 1)
  assert.equal(get().stats.secondsSpent, 30)
  assert.equal(get().stats.lessonsCompleted, 0)
  assert.deepEqual(get().lessons, {})
  const saved = localStorage.getItem('moli-progress')
  get().reset()
  localStorage.setItem('moli-progress', saved)
  await useApp.persist.rehydrate()
  assert.equal(get().stories['two-apples'], true)
  assert.equal(get().completeStory('two-apples', 10), false)
  assert.equal(get().xp, STORY_XP)
})

test('daily chest requires course activity and XP and only pays once; freezes spend crystals', () => {
  const get = useApp.getState
  get().reset()
  get().completeStory('two-apples', 10)
  get().completeStory('small-dog', 10)
  assert.equal(get().openChest(), false)
  get().completeLesson({ lessonId: 'hsk1-u1-l1', xp: 15, correct: 2, total: 3, seconds: 10 })
  const before = get().gems
  assert.equal(get().openChest(), true)
  assert.equal(get().openChest(), false)
  assert.equal(get().gems, before + CHEST_GEMS)
  assert.equal(get().buyFreeze(), true)
  assert.equal(get().freezes, 1)
  assert.equal(get().gems, before + CHEST_GEMS - 200)
})

test('a finished league week promotes, demotes or holds, within the tier bounds', () => {
  const state = { ...useApp.getState(), localLeague: { week: '2026-11-02', tier: 1, movement: 0 } }
  for (const [xp, tier] of [[2000, 2], [1, 0], [0, 1]]) {
    const next = settleLocalLeague({ ...state, xpByDay: { '2026-11-03': xp } }, '2026-11-09')
    assert.deepEqual(next, { week: '2026-11-09', tier, movement: tier - 1 })
    assert.equal(settleLocalLeague({ ...state, localLeague: next }, next.week), next)
  }
  assert.equal(nextLeagueTier(2, 1, 15, 100), 2)
  assert.equal(nextLeagueTier(0, 15, 15, 100), 0)
})

test('accuracy keeps wrong attempts and the activity grid does not count future days', () => {
  const get = useApp.getState
  get().reset()
  get().recordTone(3, false)
  get().recordTone(3, true)
  get().recordCharacter('人', false)
  assert.deepEqual(get().toneAccuracy, { 3: { correct: 1, total: 2 } })
  assert.deepEqual(get().characterAccuracy, { 人: { correct: 0, total: 1 } })
  const weeks = activityWeeks({ '2026-11-10': 15, '2026-11-12': 20 }, new Date(2026, 10, 11))
  assert.equal(weeks.length, 12)
  assert.deepEqual(weeks.at(-1).slice(0, 4).map(({ xp }) => xp), [0, 15, 0, null])
})

test('the one-word drill asks only about the selected word in both directions', () => {
  const word = getCourse(1).words[0]
  const drill = wordDrill(word)
  assert.deepEqual(drill.map((ex) => ex.direction), ['zh-ru', 'ru-zh'])
  assert.ok(drill.every((ex) => ex.word === word && ex.options.length === 4))
})

test('a local reminder only fires at its opted-in time and once per date', () => {
  const now = new Date(2026, 10, 11, 19, 0, 35)
  assert.equal(reminderDue(now, '', null), false)
  assert.equal(reminderDue(now, '19:01', null), false)
  assert.equal(reminderDue(now, '19:00', null), true)
  assert.equal(reminderDue(now, '19:00', now.toDateString()), false)
})

test('answer feedback respects each setting and reduced motion', () => {
  assert.equal(feedbackAllowed(true, false), true)
  assert.equal(feedbackAllowed(false, false), false)
  assert.equal(feedbackAllowed(true, true), false)
})
