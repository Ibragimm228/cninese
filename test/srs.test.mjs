import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createEmptyCard, default_maximum_interval, fsrs, Rating, State } from 'ts-fsrs'
import { createServer } from 'vite'

const storage = new Map()
const localStorage = { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) }
Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage } })
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: localStorage })
const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, ws: false }, appType: 'custom' })
after(() => vite.close())
const { baseRecall, driftAt, migrateWords, newProgress, review, strength, updateDrift } = await vite.ssrLoadModule('/src/lib/srs.ts')
const { useApp } = await vite.ssrLoadModule('/src/lib/store.ts')
const { generatePractice } = await vite.ssrLoadModule('/src/lib/exercises.ts')
const { dueWords, weakWords, reviewForecast } = await vite.ssrLoadModule('/src/lib/progress.ts')
const { allWords } = await vite.ssrLoadModule('/src/data/curriculum.ts')
const now = new Date(2026, 10, 29, 12).getTime()
const day = 86_400_000
const scheduler = fsrs()

test('rehydrates SM-2 cards without moving their due date or losing their statistics', async () => {
  const old = { reps: 3, interval: 8, ease: 2.6, due: now + day, lastSeen: now - 7 * day, correct: 8, wrong: 2, lapses: 2 }
  const lapsed = { ...old, due: now - 1, reps: 0, interval: 0 }
  const fresh = { ...old, correct: 0, wrong: 0, lapses: 0, reps: 0, interval: 0 }
  localStorage.setItem('moli-progress', JSON.stringify({ version: 1, state: { words: { old, lapsed, fresh }, xp: 25 } }))
  await useApp.persist.rehydrate()
  const state = useApp.getState()
  const { fsrs: memory, fsrsReviewedAt, reps: legacyReps, interval: legacyInterval, ease: legacyEase, ...counts } = state.words.old
  const { due, lastSeen, correct, wrong, lapses } = old
  assert.deepEqual(counts, { due, lastSeen, correct, wrong, lapses })
  assert.equal(memory.state, State.Review)
  assert.equal(memory.stability, 8)
  assert.equal(fsrsReviewedAt, lastSeen)
  assert.ok(legacyReps >= 2 && legacyInterval > 0 && Number.isFinite(legacyEase))
  assert.equal(state.words.lapsed.fsrs.state, State.Relearning)
  assert.equal(state.words.fresh.fsrs.state, State.New)
  assert.equal(state.xp, 25)
  assert.equal(JSON.parse(localStorage.getItem('moli-progress')).version, 3)
})

test('caps oversized SM-2 schedules even if they already passed through the first FSRS migration', () => {
  let old = { reps: 0, ease: 2.5, interval: 0, due: now, lastSeen: now, correct: 0, wrong: 0, lapses: 0 }
  for (let i = 1; i <= 40; i++) {
    const interval = i === 1 ? 1 : i === 2 ? 3 : Math.round(old.interval * old.ease)
    old = { ...old, reps: i, correct: i, interval, due: now + interval * day, ease: Math.min(3, old.ease + .05) }
  }
  assert.ok(old.due > Number.MAX_SAFE_INTEGER)
  const transitional = { ...old, fsrs: { ...review(undefined, true, now).fsrs, state: State.Review, stability: old.interval, scheduled_days: old.interval } }
  for (const word of [old, transitional]) {
    const card = migrateWords({ long: word }).long
    assert.equal(card.due, now + default_maximum_interval * day)
    assert.equal(card.fsrs.scheduled_days, default_maximum_interval)
    assert.equal(review(card, true, card.due).correct, 41)
  }
})

test('uses the official default FSRS intervals for Again, Good, and clean Easy on mature cards', () => {
  const empty = createEmptyCard(now)
  assert.equal(review(undefined, false, now).due, +scheduler.next(empty, now, Rating.Again).card.due)
  const first = review(undefined, true, now)
  const officialFirst = scheduler.next(empty, now, Rating.Good).card
  assert.equal(first.due, +officialFirst.due)
  assert.equal(review(undefined, 'easy', now).due, first.due)
  const mature = review(first, true, first.due)
  const officialMature = scheduler.next(officialFirst, first.due, Rating.Good).card
  assert.equal(mature.fsrs.state, State.Review)
  const easy = review(mature, 'easy', mature.due)
  assert.equal(easy.due, +scheduler.next(officialMature, mature.due, Rating.Easy).card.due)
  assert.equal(easy.correct, 3)
  assert.ok(easy.due > review(mature, true, mature.due).due)
  assert.equal(baseRecall(newProgress(now), now), 0)
})

test('new, reviewed and migrated cards still permit a finite due date in an old SM-2 client', () => {
  const legacyNext = (card) => {
    const reps = card.reps + 1
    const interval = reps === 1 ? 1 : reps === 2 ? 3 : Math.round(card.interval * card.ease)
    const due = now + interval * day
    return JSON.parse(JSON.stringify({ ...card, reps, interval, due }))
  }
  const learning = review(undefined, true, now)
  const mature = review(learning, true, learning.due)
  const { reps, ease, interval, ...transitional } = mature
  assert.equal(legacyNext(transitional).due, null)
  const migrated = migrateWords({ broken: legacyNext(transitional) }).broken
  for (const card of [newProgress(now), learning, mature, migrated]) {
    const fromOldBuild = legacyNext(card)
    assert.ok(fromOldBuild.due > now)
    assert.equal(fromOldBuild.fsrs.stability, card.fsrs.stability)
  }
})

test('early successes count and update drift without advancing the FSRS learning step', (t) => {
  let clock = now
  t.mock.method(Date, 'now', () => clock)
  useApp.getState().reset()
  useApp.getState().recordWord('first', true)
  const before = useApp.getState()
  const first = before.words.first
  assert.equal(first.fsrs.state, State.Learning)
  clock += 10_000
  useApp.getState().recordWord('first', true)
  const after = useApp.getState()
  assert.deepEqual(after.words.first, { ...first, correct: 2 })
  assert.equal(after.stats.totalAnswers, 2)
  assert.equal(after.reviewDrift.at, clock)
  assert.notEqual(after.reviewDrift.s, before.reviewDrift.s)

  const wrong = review(first, false, clock)
  assert.equal(wrong.wrong, 1)
  assert.ok(wrong.due < first.due)
  assert.equal(review(after.words.first, true, first.due).fsrs.state, State.Review)
})

test('rebuilds stale FSRS memory after an old client grades a hybrid snapshot', () => {
  const fresh = newProgress(now)
  const firstGrade = { ...fresh, correct: 1, reps: 1, ease: 2.55, interval: 1, due: now + day, lastSeen: now }
  const { fsrsReviewedAt, ...withoutMarker } = firstGrade
  for (const hybrid of [firstGrade, withoutMarker]) {
    const card = migrateWords({ hybrid }).hybrid
    assert.equal(card.fsrs.state, State.Review)
    assert.equal(card.fsrs.reps, 1)
    assert.equal(card.correct, 1)
    assert.equal(card.due, firstGrade.due)
    assert.equal(review(card, true, card.due).fsrs.reps, 2)
    assert.deepEqual(migrateWords({ card }).card, card)
  }
  const early = review(review(undefined, true, now), true, now + 1000)
  assert.deepEqual(migrateWords({ early }).early, early)
})

test('server float rounding does not make FSRS memory look stale', () => {
  const card = {
    ...review(undefined, false, now),
    ease: 1.4723436324999999,
    fsrs: { ...review(undefined, false, now).fsrs, difficulty: 9.11062547, stability: 2.60724275 },
  }
  const roundTripped = JSON.parse(JSON.stringify(card).replace('1.4723436324999999', '1.4723436325'))
  assert.notEqual(roundTripped.ease, card.ease)
  for (const word of [roundTripped, { ...roundTripped, fsrsReviewedAt: undefined }]) {
    const hydrated = migrateWords({ word }).word
    assert.deepEqual(hydrated.fsrs, card.fsrs)
    assert.equal(hydrated.due, card.due)
  }
})

test('drift predicts before observing the label, shares state across words, and resets the following day', () => {
  const card = review(undefined, true, now - day)
  const p = baseRecall(card, now)
  const prefix = updateDrift(null, .8, false, now - 60_000)
  assert.ok(Math.abs(prefix.s + .064) < 1e-12)
  assert.ok(strength(card, prefix, now) < p)
  const run = (labels) => {
    let drift = prefix
    return labels.map((label, i) => {
      const t = now + i
      const prediction = strength(card, drift, t)
      drift = updateDrift(drift, baseRecall(card, t), label, t)
      return prediction
    })
  }
  assert.deepEqual(run([true, false, true]).slice(0, 2), run([true, true, false]).slice(0, 2))
  assert.notEqual(run([true, false, true])[2], run([true, true, false])[2])
  assert.equal(driftAt({ s: .2, at: now + 1 }, now), 0)
  assert.equal(driftAt(prefix, now + day), 0)

  useApp.getState().reset()
  useApp.getState().recordWord('first', true)
  useApp.getState().recordWord('second', true)
  const persisted = JSON.parse(localStorage.getItem('moli-progress')).state.reviewDrift
  assert.ok(Math.abs(persisted.s - .1536) < 1e-12)
})

test('practice chooses more urgent cards when drift is negative; the forecast only follows FSRS due dates', () => {
  const words = allWords.slice(0, 20)
  const card = review(undefined, true, now - day)
  const time = Date.now()
  const recent = { ...card, lastSeen: time, due: time + day }
  const urgent = { ...card, lastSeen: time - day, due: time - 1 }
  const progress = { words: Object.fromEntries(words.map(({ id }, i) => [id, i < 10 ? urgent : recent])) }
  const tired = { ...progress, reviewDrift: { at: time, s: -.2 } }
  const strong = { ...progress, reviewDrift: { at: time, s: .2 } }
  const prompts = (state) => generatePractice('review', words, { voice: false, progress: state })
    .filter((ex) => ex.type === 'choice' && state.words[ex.word.id].due < time).length
  assert.equal(prompts(tired), 9)
  assert.equal(prompts(strong), 3)
  assert.equal(dueWords(tired, time).length, 10)
  assert.equal(weakWords(tired, time).length, 10)
  assert.deepEqual(reviewForecast(tired, time), { now: 10, tomorrow: 10, week: 0 })
  assert.deepEqual(reviewForecast(tired, time), reviewForecast(strong, time))
})
