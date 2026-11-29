import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const storage = new Map()
Object.defineProperty(globalThis, 'window', {
  configurable: true,
  value: {
    dispatchEvent: () => {},
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
  },
})

const { localStorage } = window
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: localStorage })
const vite = await createServer({
  configFile: false,
  define: { 'import.meta.env.VITE_API_URL': JSON.stringify('https://example.test') },
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, ws: false },
  appType: 'custom',
})
after(() => vite.close())
const { useApp } = await vite.ssrLoadModule('/src/lib/store.ts')
const { claimChest, progressUploadFailed, pull, push, signIn, subscribeProgressUpload } = await vite.ssrLoadModule('/src/lib/sync.ts')
const { addDays, dayKey } = await vite.ssrLoadModule('/src/lib/date.ts')
const { review } = await vite.ssrLoadModule('/src/lib/srs.ts')
const { companionFor, companions } = await vite.ssrLoadModule('/src/data/companions.ts')
const { dialogueReactions } = await vite.ssrLoadModule('/src/data/dialogues.ts')
const get = useApp.getState

test('old saves keep their XP, streak and name and get the default companion', async () => {
  const lastActiveDay = dayKey()
  localStorage.setItem('moli-progress', JSON.stringify({
    version: 1,
    state: { name: 'Ли', streak: 3, xp: 45, lastActiveDay },
  }))
  await useApp.persist.rehydrate()
  assert.equal(get().name, 'Ли')
  assert.equal(get().xp, 45)
  assert.equal(get().streak, 3)
  assert.equal(companionFor(get().companionId), companions[0])
})

test('selection persists independently and uses the existing lesson streak', async () => {
  get().reset()
  get().setCompanion('ichigo')
  const saved = localStorage.getItem('moli-progress')
  get().setCompanion('kuroko')
  localStorage.setItem('moli-progress', saved)
  await useApp.persist.rehydrate()
  assert.equal(get().companionId, 'ichigo')
  assert.equal(get().streak, 0)

  const result = { xp: 15, correct: 3, total: 3, seconds: 20 }
  const first = get().completeLesson(result)
  assert.equal(first.streakExtended, true)
  assert.equal(first.streak, 1)
  const second = get().completeLesson(result)
  assert.equal(second.streakExtended, false)
  assert.equal(second.streak, 1)
  assert.equal(second.goalReached, true)
  assert.equal(get().companionId, 'ichigo')
})

test('a stored removed companion falls back to the default without losing progress', async () => {
  get().reset()
  localStorage.setItem('moli-progress', JSON.stringify({
    version: 1,
    state: { companionId: 'vazira', name: 'Ли', xp: 45, streak: 3 },
  }))
  await useApp.persist.rehydrate()
  assert.equal(get().companionId, companions[0].id)
  assert.equal(get().name, 'Ли')
  assert.equal(get().xp, 45)
  assert.equal(get().streak, 3)
})

test('a synced removed companion falls back to the default without losing server progress', async (t) => {
  get().reset()
  get().setCompanion('anya')
  localStorage.setItem('moli-session', JSON.stringify({ token: 'test-session' }))
  t.after(() => localStorage.removeItem('moli-session'))
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url, 'https://example.test/api/progress')
    return Response.json({ state: { companionId: 'vazira', xp: 45, streak: 3, words: {
      'w-g0w': { reps: 2, ease: 2.6, interval: 3, due: 1795942800000, lastSeen: 1795683600000, correct: 3, wrong: 1, lapses: 1 },
    } }, updatedAt: 1 })
  })
  await pull()
  assert.equal(get().companionId, companions[0].id)
  assert.equal(get().xp, 45)
  assert.equal(get().streak, 3)
  assert.equal(get().words['w-g0w'].fsrs.stability, 3)
  assert.equal(get().words['w-g0w'].due, 1795942800000)
})

test('a rejected progress upload is reported and a successful retry clears it', async (t) => {
  get().reset()
  t.after(() => localStorage.removeItem('moli-session'))
  let rejectUpload = false
  t.mock.method(globalThis, 'fetch', async (url, { method } = {}) => {
    if (url.endsWith('/api/login')) return Response.json({ token: 'test-upload', name: 'Test' })
    assert.ok(url.endsWith('/api/progress'))
    if (method !== 'PUT') return Response.json({ state: null, updatedAt: 0 })
    return rejectUpload
      ? Response.json({ error: 'snapshot is too large' }, { status: 413 })
      : Response.json({ updatedAt: 2 })
  })
  const statuses = []
  t.after(subscribeProgressUpload(() => statuses.push(progressUploadFailed())))
  await signIn('login', 'Test', 'example')
  get().recordWord('w-g0w', true)
  rejectUpload = true
  await assert.rejects(push(), /snapshot is too large/)
  assert.equal(get().words['w-g0w'].correct, 1)
  rejectUpload = false
  await push()
  assert.deepEqual(statuses, [true, false])
})

test('retrying a failed upload merges reviews even if the other device saves again', async (t) => {
  get().reset()
  t.after(() => {
    localStorage.removeItem('moli-session')
    localStorage.removeItem('moli-sync-base')
  })
  const attempts = []
  let remote = { state: null, updatedAt: 0 }
  let unavailable = false
  const today = dayKey()
  const firstDay = addDays(today, -1)
  let anotherRemoteCard
  t.mock.method(globalThis, 'fetch', async (url, { method, body } = {}) => {
    if (url.endsWith('/api/login')) return Response.json({ token: 'test-retry', name: 'Test' })
    assert.ok(url.endsWith('/api/progress'))
    if (method !== 'PUT') return Response.json(remote)
    const snapshot = JSON.parse(body)
    attempts.push(snapshot)
    if (unavailable) return Response.json({ error: 'server unavailable' }, { status: 503 })
    if (snapshot.base === 2) {
      remote.state.words['w-extra'] = anotherRemoteCard
      remote.updatedAt++
    }
    if (snapshot.base !== remote.updatedAt) {
      return Response.json({ error: 'progress changed on another device' }, { status: 409 })
    }
    const chestReceipt = remote.state?.chestReceipt ?? null
    const chestDay = remote.state?.chestDay ?? null
    const chestBonus = chestReceipt && !snapshot.state.chestReceipt && !snapshot.state.chestDay ? 40 : 0
    remote = { state: { ...snapshot.state, gems: snapshot.state.gems + chestBonus, chestReceipt, chestDay }, updatedAt: remote.updatedAt + 1 }
    return Response.json({ updatedAt: remote.updatedAt, chestBonus, chestReceipt, chestDay })
  })
  await signIn('login', 'Test', 'example')
  get().completeLesson({ lessonId: 'u1-l1', xp: 15, correct: 1, total: 1, seconds: 10 })
  useApp.setState({
    gems: 300, name: 'Local', companionId: 'anya', theme: 'poster', dailyGoal: 60,
    settings: { ...get().settings, sound: false }, localLeague: { week: today, tier: 2, movement: 1 },
    stories: { 'local-story': true }, achievements: { shared: 20, local: 40 }, bestStreak: 4,
    toneAccuracy: { 1: { correct: 2, total: 2 } }, characterAccuracy: { '好': { correct: 1, total: 1 } },
  })
  get().recordWord('w-g0w', true)
  get().recordWord('w-shared', false)
  get().recordWord('w-shared', false)
  get().recordWord('w-shared', true)
  const card = get().words['w-g0w']
  const lastSeen = get().words['w-shared'].lastSeen
  const cardFromRemote = review(undefined, false, lastSeen + 1)
  anotherRemoteCard = review(undefined, true, lastSeen + 2)
  unavailable = true
  await assert.rejects(push(), /server unavailable/)
  unavailable = false
  remote = {
    state: {
      xp: get().xp, xpByDay: { [firstDay]: get().xp, [today]: 10 }, lastActiveDay: firstDay, streak: 1, bestStreak: 1,
      words: { 'w-remote': cardFromRemote, 'w-shared': cardFromRemote },
      lessons: {
        'u1-l1': { times: 2, bestAccuracy: 0.5, lastAt: lastSeen + 2 },
        'u1-l2': { times: 1, bestAccuracy: 0.5, lastAt: lastSeen - 86_400_000 },
      },
      reviewDrift: { at: lastSeen + 2, s: -0.1 },
      stories: { 'remote-story': true }, achievements: { shared: 10, remote: 30 },
      toneAccuracy: { 1: { correct: 1, total: 3 }, 2: { correct: 1, total: 1 } },
      characterAccuracy: { '好': { correct: 0, total: 1 }, '学': { correct: 1, total: 1 } },
      stats: { ...get().stats, totalCorrect: 0, totalAnswers: 7 },
      hearts: 3, heartsUpdatedAt: get().heartsUpdatedAt + 1,
      name: 'Remote', companionId: 'ichigo', theme: 'void', onboarded: false, dailyGoal: 10,
      settings: { ...get().settings, sound: true }, localLeague: { week: today, tier: 1, movement: 0 },
      chestDay: firstDay, chestReceipt: 2, gems: 540,
    },
    updatedAt: 2,
  }
  await push()

  const mergedWords = { 'w-g0w': card, 'w-shared': { ...cardFromRemote, correct: 1, wrong: 2, lapses: 2 }, 'w-remote': cardFromRemote, 'w-extra': anotherRemoteCard }
  assert.equal(progressUploadFailed(), false)
  assert.deepEqual(attempts.slice(-3).map(({ base }) => base), [1, 2, 3])
  assert.deepEqual(remote.state.words, mergedWords)
  assert.deepEqual(get().words, mergedWords)
  assert.equal(get().xp, 30)
  assert.deepEqual(get().xpByDay, { [today]: 15, [firstDay]: 15 })
  assert.deepEqual(Object.keys(remote.state.lessons).sort(), ['u1-l1', 'u1-l2'])
  assert.deepEqual(get().lessons['u1-l1'], { times: 2, bestAccuracy: 1, lastAt: lastSeen + 2 })
  assert.deepEqual(get().reviewDrift, { at: lastSeen + 2, s: -0.1 })
  assert.deepEqual(get().stories, { 'local-story': true, 'remote-story': true })
  assert.deepEqual(get().achievements, { shared: 10, local: 40, remote: 30 })
  assert.deepEqual(get().toneAccuracy, { 1: { correct: 1, total: 3 }, 2: { correct: 1, total: 1 } })
  assert.deepEqual(get().characterAccuracy, { '好': { correct: 1, total: 1 }, '学': { correct: 1, total: 1 } })
  assert.deepEqual([get().stats.totalCorrect, get().stats.totalAnswers], [2, 7])
  assert.deepEqual([get().lastActiveDay, get().streak, get().bestStreak], [today, 1, 4])
  assert.deepEqual([get().hearts, get().heartsUpdatedAt], [3, remote.state.heartsUpdatedAt])
  assert.deepEqual([get().name, get().companionId, get().theme, get().onboarded, get().dailyGoal, get().settings.sound],
    ['Local', 'anya', 'poster', true, 60, false])
  assert.deepEqual(get().localLeague, { week: today, tier: 2, movement: 1 })
  assert.equal(remote.state.chestDay, firstDay)
  assert.equal(get().gems, 340)
  assert.equal(get().chestReceipt, 2)
  await push()
  assert.equal(get().gems, 340)
})

test('a stale review upload keeps the other device’s newer purchase and guest chest balance together', async (t) => {
  get().reset()
  t.after(() => {
    localStorage.removeItem('moli-session')
    localStorage.removeItem('moli-sync-base')
  })
  let remote = { state: null, updatedAt: 0 }
  t.mock.method(globalThis, 'fetch', async (url, { method, body } = {}) => {
    if (url.endsWith('/api/login')) return Response.json({ token: 'test-wallet', name: 'Test' })
    if (method !== 'PUT') return Response.json(remote)
    const { base, state } = JSON.parse(body)
    if (base !== remote.updatedAt) return Response.json({ error: 'progress changed on another device' }, { status: 409 })
    remote = { state, updatedAt: base + 1 }
    return Response.json({ updatedAt: remote.updatedAt, chestDay: state.chestDay, economyUpdatedAt: state.economyUpdatedAt })
  })
  await signIn('login', 'Test', 'example')
  const baselineWallet = get().economyUpdatedAt
  get().completeLesson({ lessonId: 'u1-l1', xp: 30, total: 1, correct: 1, seconds: 10 })
  const afterLesson = get().economyUpdatedAt
  assert.ok(afterLesson > baselineWallet)
  assert.equal(get().openChest(), true)
  const afterChest = get().economyUpdatedAt
  assert.ok(afterChest > afterLesson)
  assert.equal(get().buyFreeze(), true)
  const afterPurchase = get().economyUpdatedAt
  assert.ok(afterPurchase > afterChest)
  const wallet = { chestDay: get().chestDay, chestReceipt: null, gems: get().gems, freezes: get().freezes, economyUpdatedAt: afterPurchase }
  remote = { state: { ...remote.state, ...wallet }, updatedAt: 2 }

  get().reset()
  get().recordWord('w-g0w', true)
  assert.equal(get().economyUpdatedAt, baselineWallet)
  await push()
  for (const key of Object.keys(wallet)) {
    assert.equal(get()[key], wallet[key], key)
    assert.equal(remote.state[key], wallet[key], key)
    assert.equal(JSON.parse(localStorage.getItem('moli-progress')).state[key], wallet[key], key)
  }
  assert.equal(remote.state.words['w-g0w'].correct, 1)
})

test('signed-in chest credit does not undo a purchase made while the claim is in flight', async (t) => {
  get().reset()
  t.after(() => {
    localStorage.removeItem('moli-session')
    localStorage.removeItem('moli-sync-base')
  })
  const serverClock = Date.now() + 100
  t.mock.method(globalThis, 'fetch', async (url, { method } = {}) => {
    if (url.endsWith('/api/login')) return Response.json({ token: 'test-claim', name: 'Test' })
    if (url.endsWith('/api/chest/claim')) {
      assert.equal(get().buyFreeze(), true)
      return Response.json({ updatedAt: serverClock, economyUpdatedAt: serverClock, day: dayKey(), reward: 40, gems: 540 })
    }
    if (method !== 'PUT') return Response.json({ state: null, updatedAt: 0 })
    return Response.json({ updatedAt: 1 })
  })
  await signIn('login', 'Test', 'example')
  await claimChest()
  assert.deepEqual([get().gems, get().freezes, get().chestDay, get().chestReceipt], [340, 1, dayKey(), serverClock])
  assert.ok(get().economyUpdatedAt >= serverClock)
})

test('refilling hearts and consuming a freeze advance the persisted economy version', () => {
  get().reset()
  get().loseHeart()
  assert.equal(get().economyUpdatedAt, 0)
  assert.equal(get().refillHearts(), true)
  const refill = get().economyUpdatedAt
  assert.ok(refill > 0)
  useApp.setState({ freezes: 1, streak: 2, lastActiveDay: addDays(dayKey(), -2) })
  get().syncStreak()
  assert.equal(get().freezes, 0)
  assert.ok(get().economyUpdatedAt > refill)
  assert.equal(JSON.parse(localStorage.getItem('moli-progress')).state.economyUpdatedAt, get().economyUpdatedAt)
})

test('the companions have dialogue reactions and both rigged LODs', async () => {
  for (const { id } of companions) {
    const reactions = dialogueReactions[id]
    assert.ok(reactions.right.hanzi && reactions.wrong.pinyin)

    const triangles = []
    for (const suffix of ['', '-lite']) {
      const file = await readFile(new URL(`../public/models/${id}${suffix}.glb`, import.meta.url))
      assert.equal(file.toString('ascii', 0, 4), 'glTF')
      const model = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12)))
      for (const name of ['root', 'head', 'hand_L', 'hand_R', 'prop', 'eyes_happy', 'mouth_open']) {
        assert.ok(model.nodes.some((node) => node.name === name), `${name} is present in ${id}${suffix}`)
      }
      assert.ok(model.skins.length)
      triangles.push(model.meshes.flatMap((mesh) => mesh.primitives)
        .reduce((count, primitive) => count + model.accessors[primitive.indices].count / 3, 0))
    }
    assert.ok(triangles[1] < triangles[0] / 3)
  }
})
