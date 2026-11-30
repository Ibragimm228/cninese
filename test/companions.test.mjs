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
const { claimChest, passwordResetAvailable, progressUploadFailed, pull, push, requestPasswordReset, resetLocalProgress, resetPassword, session, signIn, signOut, subscribeProgressUpload, upgradeLegacyAccount } = await vite.ssrLoadModule('/src/lib/sync.ts')
const { addDays, dayKey } = await vite.ssrLoadModule('/src/lib/date.ts')
const { review } = await vite.ssrLoadModule('/src/lib/srs.ts')
const { companionFor, companions } = await vite.ssrLoadModule('/src/data/companions.ts')
const { dialogueReactions } = await vite.ssrLoadModule('/src/data/dialogues.ts')
const { comparePreferences } = await vite.ssrLoadModule('/src/lib/preferences.ts')
const { clipLegacyName } = await vite.ssrLoadModule('/src/lib/auth.ts')
const get = useApp.getState

test('onboarding is required on first visit and completion persists all setup choices', async () => {
  assert.equal(get().onboarded, false)
  get().setTheme('void')
  get().setCompanion('anya')
  const key = 'moli-progress'
  const draft = localStorage.getItem(key)
  await useApp.persist.rehydrate()
  assert.equal(get().onboarded, false)

  get().finishOnboarding('  Ли  ', 50, 3)
  const completed = localStorage.getItem(key)
  get().reset()
  localStorage.setItem(key, completed)
  await useApp.persist.rehydrate()
  const { onboarded, name, theme, companionId, dailyGoal, hskLevel } = get()
  assert.deepEqual({ onboarded, name, theme, companionId, dailyGoal, hskLevel },
    { onboarded: true, name: 'Ли', theme: 'void', companionId: 'anya', dailyGoal: 50, hskLevel: 3 })

  get().reset()
  localStorage.setItem(key, draft)
  await useApp.persist.rehydrate()
  assert.equal(get().onboarded, false)
})

test('legacy completion is respected even with default settings and zero XP', async () => {
  get().reset()
  localStorage.setItem('moli-progress', JSON.stringify({
    version: 3, state: { onboarded: true, dailyGoal: 30, companionId: 'chrollo', theme: 'moli' },
  }))
  await useApp.persist.rehydrate()
  assert.equal(get().onboarded, true)
  assert.equal(get().hskLevel, null)
})

test('any saved learning activity bypasses setup even without a completed lesson', async () => {
  const activity = {
    toneAccuracy: { 3: { correct: 0, total: 1 } },
    characterAccuracy: { 人: { correct: 0, total: 1 } },
    stats: { charsWritten: 1 },
    stories: { 'story-1': true },
    xpByDay: { '2026-11-29': 15 },
    achievements: { writer: 123 },
    bestStreak: 1,
    streak: 1,
    lastActiveDay: '2026-11-29',
    reviewDrift: { at: 123, s: 0 },
  }

  for (const [field, value] of Object.entries(activity)) {
    get().reset()
    localStorage.setItem('moli-progress', JSON.stringify({
      version: 3, state: { onboarded: false, [field]: value },
    }))
    await useApp.persist.rehydrate()
    assert.equal(get().onboarded, true, field)
    assert.deepEqual(get()[field], value, field)
  }
})

test('wallet IDs are generated and persisted without secure Web Crypto APIs', async (t) => {
  const key = 'moli-wallet-device'
  t.after(() => localStorage.removeItem(key))
  const { advanceWallet, initialWallet } = await vite.ssrLoadModule('/src/lib/wallet.ts?without-random-uuid')
  const { advanceWallet: advanceWithoutCrypto } = await vite.ssrLoadModule('/src/lib/wallet.ts?without-crypto')
  let webCrypto = { getRandomValues: (bytes) => bytes.fill(0xab) }
  t.mock.getter(globalThis, 'crypto', () => webCrypto)

  const first = advanceWallet(initialWallet)
  assert.equal(first.walletDeviceId, 'ab'.repeat(16))
  assert.equal(localStorage.getItem(key), first.walletDeviceId)
  assert.equal(advanceWallet(first).walletDeviceId, first.walletDeviceId)

  localStorage.removeItem(key)
  webCrypto = undefined
  const fallback = advanceWithoutCrypto(initialWallet)
  assert.match(fallback.walletDeviceId, /^[a-f0-9]{32}$/)
  assert.equal(localStorage.getItem(key), fallback.walletDeviceId)
})

test('old saves keep their XP, streak and name and get the default companion', async () => {
  const lastActiveDay = dayKey()
  localStorage.setItem('moli-progress', JSON.stringify({
    version: 1,
    state: { name: 'Ли', streak: 3, xp: 45, lastActiveDay },
  }))
  await useApp.persist.rehydrate()
  assert.equal(get().name, 'Ли')
  assert.equal(get().xp, 45)
  assert.equal(get().onboarded, true)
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
  useApp.setState({ companionId: 'anya' })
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
  const localHearts = [get().hearts, get().heartsUpdatedAt]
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
  assert.deepEqual([get().lastActiveDay, get().streak, get().bestStreak], [today, 2, 4])
  assert.deepEqual([get().hearts, get().heartsUpdatedAt], localHearts)
  assert.deepEqual([get().name, get().companionId, get().theme, get().onboarded, get().dailyGoal, get().settings.sound],
    ['Local', 'anya', 'poster', true, 60, false])
  assert.deepEqual(get().localLeague, { week: today, tier: 2, movement: 1 })
  assert.equal(remote.state.chestDay, firstDay)
  assert.equal(get().gems, 340)
  assert.equal(get().chestReceipt, 2)
  await push()
  assert.equal(get().gems, 340)
})

test('a stale lesson upload preserves the whole newer preference bundle on retry', async (t) => {
  get().reset()
  t.after(() => {
    localStorage.removeItem('moli-session')
    localStorage.removeItem('moli-sync-base')
  })
  let remote = { state: null, updatedAt: 0 }
  t.mock.method(globalThis, 'fetch', async (url, { method, body } = {}) => {
    if (url.endsWith('/api/login')) return Response.json({ token: 'test-prefs', name: 'Test' })
    assert.ok(url.endsWith('/api/progress'))
    if (method !== 'PUT') return Response.json(remote)
    const { base, state } = JSON.parse(body)
    if (base !== remote.updatedAt) return Response.json({ error: 'progress changed on another device' }, { status: 409 })
    remote = { state, updatedAt: base + 1 }
    return Response.json({ updatedAt: remote.updatedAt })
  })
  await signIn('login', 'Test', 'example')
  const baseline = get()
  for (const [method, args] of [
    ['finishOnboarding', ['Student', 40, 2]],
    ['setHskLevel', [4]], ['setDailyGoal', [70]], ['setName', ['Updated']],
    ['setTheme', ['void']], ['setCompanion', ['anya']],
  ]) {
    const previous = get().prefsRev
    get()[method](...args)
    assert.equal(get().prefsRev, previous + 1)
  }
  const keys = ['name', 'dailyGoal', 'hskLevel', 'theme', 'companionId', 'prefsRev', 'prefsAt', 'prefsDeviceId']
  const prefs = Object.fromEntries(keys.map((key) => [key, get()[key]]))
  remote = { state: { ...remote.state, ...prefs }, updatedAt: 2 }
  useApp.setState(baseline)
  localStorage.setItem('moli-sync-base', '2')
  get().completeLesson({ lessonId: 'u1-l1', xp: 15, total: 1, correct: 1, seconds: 10 })
  assert.equal(get().prefsRev, baseline.prefsRev)
  await push()
  for (const key of keys) {
    assert.equal(get()[key], prefs[key], key)
    assert.equal(remote.state[key], prefs[key], key)
  }
  assert.equal(remote.state.lessons['u1-l1'].times, 1)
})

test('a stale tab cannot upload a theme change with the other tab’s newer sync base', async (t) => {
  get().reset()
  t.after(() => {
    localStorage.removeItem('moli-session')
    localStorage.removeItem('moli-sync-base')
  })
  let remote = { state: null, updatedAt: 0 }
  const bases = []
  t.mock.method(globalThis, 'fetch', async (url, { method, body } = {}) => {
    if (url.endsWith('/api/login')) return Response.json({ token: 'test-stale-tab', name: 'Test' })
    assert.ok(url.endsWith('/api/progress'))
    if (method !== 'PUT') return Response.json(remote)
    const { base, state } = JSON.parse(body)
    bases.push(base)
    if (base !== remote.updatedAt) return Response.json({ error: 'progress changed on another device' }, { status: 409 })
    remote = { state, updatedAt: base + 1 }
    return Response.json({ updatedAt: remote.updatedAt })
  })
  await signIn('login', 'Test', 'example')
  const today = dayKey()
  const card = review(undefined, true, Date.now())
  remote = { state: { ...remote.state, xp: 15, xpByDay: { [today]: 15 },
    lessons: { 'u1-l1': { times: 1, bestAccuracy: 1, lastAt: card.lastSeen } },
    words: { 'w-g0w': card } }, updatedAt: 2 }
  localStorage.setItem('moli-sync-base', '2')
  get().setTheme('void')
  await push()
  assert.deepEqual(bases, [0, 1, 2])
  assert.equal(remote.state.theme, 'void')
  assert.equal(remote.state.xp, 15)
  assert.equal(remote.state.lessons['u1-l1'].times, 1)
  assert.deepEqual(remote.state.words['w-g0w'], card)
})

test('sign-in uses the existing account’s preferences instead of the guest onboarding choices', async (t) => {
  get().reset()
  get().finishOnboarding('Guest', 70, 4)
  get().setTheme('void')
  get().setCompanion('anya')
  const prefs = {
    name: 'Account', dailyGoal: 45, hskLevel: 2, theme: 'manga', companionId: 'ichigo',
    prefsRev: 1, prefsAt: 1, prefsDeviceId: 'account',
  }
  t.after(() => localStorage.removeItem('moli-session'))
  const uploads = []
  t.mock.method(globalThis, 'fetch', async (url, { method, body } = {}) => {
    if (url.endsWith('/api/login')) return Response.json({ token: 'test-account-prefs', name: 'Test' })
    assert.ok(url.endsWith('/api/progress'))
    if (method !== 'PUT') return Response.json({ state: { ...prefs, xp: 50 }, updatedAt: 2 })
    uploads.push(JSON.parse(body))
    return Response.json({ updatedAt: 3 })
  })
  await signIn('login', 'Test', 'example')
  assert.equal(get().xp, 50)
  assert.equal(uploads.length, 0)
  for (const [key, value] of Object.entries(prefs)) assert.equal(get()[key], value, key)
})

test('pull extends a higher-XP local streak with the next server study day', async (t) => {
  const today = dayKey()
  const yesterday = addDays(today, -1)
  t.after(() => localStorage.removeItem('moli-session'))
  const uploads = []
  t.mock.method(globalThis, 'fetch', async (url, { method, body } = {}) => {
    if (url.endsWith('/api/login')) return Response.json({ token: 'test-streak', name: 'Test' })
    assert.ok(url.endsWith('/api/progress'))
    if (method !== 'PUT') return Response.json({ state: {
      xp: 15, xpByDay: { [today]: 15 }, lastActiveDay: today, streak: 1, bestStreak: 1,
    }, updatedAt: 1 })
    uploads.push(JSON.parse(body).state)
    return Response.json({ updatedAt: 2 })
  })
  for (const [daysBack, expectedStreak] of [[2, 3], [3, 3], [4, 2]]) {
    get().reset()
    useApp.setState({
      xp: 30, xpByDay: { [yesterday]: 15, [addDays(today, -daysBack)]: 15 },
      lastActiveDay: yesterday, streak: daysBack === 4 ? 1 : 2, bestStreak: 2,
    })
    await signIn('login', 'Test', 'example')
    const saved = uploads.at(-1)
    assert.deepEqual([saved.lastActiveDay, saved.streak, saved.bestStreak], [today, expectedStreak, expectedStreak])
    assert.equal(saved.xp, 45)
    assert.equal(get().streak, expectedStreak)
  }
})

test('sign-in cannot revive an expired streak and spend a freeze bought after expiry', async (t) => {
  get().reset()
  const today = dayKey()
  const lastDay = addDays(today, -2)
  const earlierDay = addDays(today, -3)
  useApp.setState({
    xp: 30, xpByDay: { [lastDay]: 15, [earlierDay]: 15 },
    lastActiveDay: lastDay, streak: 2, bestStreak: 2,
  })
  assert.equal(get().buyFreeze(), true)
  assert.equal(get().streak, 0)
  t.after(() => localStorage.removeItem('moli-session'))
  t.mock.method(globalThis, 'fetch', async (url, { method, body } = {}) => {
    if (url.endsWith('/api/login')) return Response.json({ token: 'test-expired-streak', name: 'Test' })
    assert.ok(url.endsWith('/api/progress'))
    if (method !== 'PUT') return Response.json({ state: {
      xp: 15, xpByDay: { [earlierDay]: 15 }, lastActiveDay: earlierDay, streak: 1, bestStreak: 1,
    }, updatedAt: 1 })
    assert.equal(JSON.parse(body).state.streak, 0)
    return Response.json({ updatedAt: 2 })
  })
  await signIn('login', 'Test', 'example')
  get().syncStreak()
  assert.deepEqual([get().lastActiveDay, get().streak, get().bestStreak, get().freezes], [lastDay, 0, 2, 1])
})

test('sync preserves a pending streak for a pre-bought freeze and recovers a longer historical run', async (t) => {
  get().reset()
  assert.equal(get().buyFreeze(), true)
  const today = dayKey()
  const lastDay = addDays(today, -2)
  const oldRun = [-10, -9, -8].map((days) => addDays(today, days))
  useApp.setState({
    xp: 45, xpByDay: { [lastDay]: 15, [oldRun[0]]: 15, [oldRun[2]]: 15 },
    lastActiveDay: lastDay, streak: 1, bestStreak: 1,
  })
  t.after(() => localStorage.removeItem('moli-session'))
  t.mock.method(globalThis, 'fetch', async (url, { method, body } = {}) => {
    if (url.endsWith('/api/login')) return Response.json({ token: 'test-pending-freeze', name: 'Test' })
    assert.ok(url.endsWith('/api/progress'))
    if (method !== 'PUT') return Response.json({ state: {
      xp: 15, xpByDay: { [oldRun[1]]: 15 }, lastActiveDay: oldRun[1], streak: 1, bestStreak: 1,
    }, updatedAt: 1 })
    const saved = JSON.parse(body).state
    assert.deepEqual([saved.streak, saved.bestStreak, saved.freezes], [1, 3, 1])
    return Response.json({ updatedAt: 2 })
  })
  await signIn('login', 'Test', 'example')
  get().syncStreak()
  assert.deepEqual([get().lastActiveDay, get().streak, get().bestStreak, get().freezes], [addDays(today, -1), 1, 3, 0])
})

test('the latest preference edit wins regardless of how many edits each device made', () => {
  const earlier = { prefsAt: 10, prefsRev: 9, prefsDeviceId: 'b' }
  const later = { prefsAt: 20, prefsRev: 1, prefsDeviceId: 'a' }
  assert.ok(comparePreferences(later, earlier) > 0)
  assert.ok(comparePreferences({ ...earlier, prefsAt: 20 }, later) > 0)
})

test('saving unchanged preferences does not change state or claim a newer edit', () => {
  get().reset()
  get().finishOnboarding('Student', 40, 2)
  get().setTheme('void')
  get().setCompanion('anya')
  const before = get()
  get().setName(' Student ')
  get().setDailyGoal(40)
  get().setHskLevel(2)
  get().setTheme('void')
  get().setCompanion('anya')
  get().finishOnboarding('Student', 40, 2)
  assert.equal(get(), before)
})

test('pull preserves and uploads offline reader words when the server has the same XP', async (t) => {
  get().reset()
  const accountId = 'reader-sync-account'
  let remote = { xp: 15, words: { 'server-word': review(undefined, true, Date.now()) } }
  let updatedAt = 10
  const uploads = []
  t.after(() => localStorage.removeItem('moli-session'))
  t.mock.method(globalThis, 'fetch', async (url, { method, body } = {}) => {
    if (url.endsWith('/api/login')) return Response.json({ token: 'reader-sync', name: 'Learner', accountId })
    assert.ok(url.endsWith('/api/progress'))
    if (method !== 'PUT') return Response.json({ state: remote, updatedAt, accountId })
    const payload = JSON.parse(body)
    uploads.push(payload)
    remote = payload.state
    return Response.json({ updatedAt: ++updatedAt })
  })
  await signIn('login', 'reader@example.com', 'new-password')
  get().addReviewWord('offline-reader-word')
  await useApp.persist.rehydrate()
  await pull()
  assert.equal(get().xp, 15)
  assert.deepEqual(Object.keys(get().words).sort(), ['offline-reader-word', 'server-word'])
  assert.equal(uploads[0].base, 10)
  assert.deepEqual(Object.keys(uploads[0].state.words).sort(), ['offline-reader-word', 'server-word'])
  await pull()
  assert.equal(uploads.length, 1)
})

test('account requests send email credentials, migrate legacy logins and require a successful all-device logout', async (t) => {
  get().reset()
  get().setName('Display name')
  t.after(() => localStorage.removeItem('moli-session'))
  let logoutUnavailable = true
  let mailEnabled = false
  const paths = []
  t.mock.method(globalThis, 'fetch', async (url, { method, body, headers } = {}) => {
    const path = new URL(url).pathname
    paths.push(path)
    const payload = body && JSON.parse(body)
    if (path === '/api/register') {
      assert.deepEqual(payload, { email: 'User@Example.com', password: 'new-password', name: 'Display name' })
      assert.equal(headers.Authorization, undefined)
      return Response.json({ token: 'registered', name: 'Display name' })
    }
    if (path === '/api/upgrade-legacy') {
      assert.deepEqual(payload, { name: 'OldName', password: 'oldpwd', email: 'legacy@example.com', newPassword: 'new-password' })
      assert.equal(headers.Authorization, undefined)
      return Response.json({ token: 'legacy', name: 'OldName' })
    }
    if (path === '/api/auth/options') return Response.json({ passwordReset: mailEnabled })
    if (path === '/api/password-reset/request') {
      assert.deepEqual(payload, { email: 'legacy@example.com' })
      return new Response(null, { status: 204 })
    }
    if (path === '/api/password-reset/finish') {
      assert.deepEqual(payload, { token: 'ab'.repeat(32), password: 'reset-password' })
      return new Response(null, { status: 204 })
    }
    if (path === '/api/logout-all') {
      assert.equal(headers.Authorization, 'Bearer legacy')
      return logoutUnavailable ? new Response(null, { status: 503 }) : new Response(null, { status: 204 })
    }
    assert.equal(path, '/api/progress')
    return method === 'PUT' ? Response.json({ updatedAt: 1 }) : Response.json({ state: null, updatedAt: 0 })
  })
  assert.equal(await passwordResetAvailable(), false)
  mailEnabled = true
  assert.equal(await passwordResetAvailable(), true)
  await signIn('register', 'User@Example.com', 'new-password')
  await upgradeLegacyAccount('OldName', 'oldpwd', 'legacy@example.com', 'new-password')
  await requestPasswordReset('legacy@example.com')
  await resetPassword('ab'.repeat(32), 'reset-password')
  await assert.rejects(signOut(true), /HTTP 503/)
  assert.equal(session().token, 'legacy')
  logoutUnavailable = false
  await signOut(true)
  assert.equal(session(), null)
  assert.equal(paths.filter((path) => path === '/api/logout-all').length, 2)
})

test('revoked or switched sessions cannot upload another account’s local progress', async (t) => {
  get().reset()
  get().setName('Guest')
  get().recordWord('guest-word', true)
  t.after(() => {
    localStorage.removeItem('moli-session')
    localStorage.removeItem('moli-account-progress:original')
    localStorage.removeItem('moli-account-progress:other')
  })
  const uploads = []
  let revoked = false
  let newerServer = false
  t.mock.method(globalThis, 'fetch', async (url, { method, body, headers } = {}) => {
    const path = new URL(url).pathname
    const payload = body && JSON.parse(body)
    if (path === '/api/login' || path === '/api/register') {
      const accountId = payload.email.split('@')[0]
      if (accountId === 'other') assert.equal(payload.name, undefined)
      return Response.json({ token: accountId, name: accountId, accountId })
    }
    assert.equal(path, '/api/progress')
    const accountId = headers.Authorization.split(' ')[1]
    if (revoked) return Response.json({ error: 'session expired' }, { status: 401 })
    if (method !== 'PUT') return Response.json(newerServer && accountId === 'original' ? {
      state: { xp: 30, xpByDay: { [dayKey()]: 30 }, words: { 'server-word': review(undefined, true, Date.now()) } },
      updatedAt: 2, accountId,
    } : { state: null, updatedAt: 0, accountId })
    assert.equal(Object.hasOwn(payload.state, 'localAccountId'), false)
    uploads.push([accountId, Object.keys(payload.state.words).sort()])
    return Response.json({ updatedAt: 1 })
  })
  await signIn('register', 'original@example.com', 'some-password')
  assert.deepEqual(uploads.at(-1), ['original', ['guest-word']])
  get().recordWord('private-word', true)
  revoked = true
  await assert.rejects(push(), /session expired/)
  assert.equal(session(), null)
  assert.equal(get().localAccountId, 'original')
  revoked = false
  await signIn('login', 'original@example.com', 'some-password')
  assert.deepEqual(uploads.at(-1), ['original', ['guest-word', 'private-word']])
  await signIn('register', 'other@example.com', 'some-password')
  assert.deepEqual(uploads.at(-1), ['other', []])
  get().recordWord('other-word', true)
  newerServer = true
  await signIn('login', 'original@example.com', 'some-password')
  assert.deepEqual(uploads.at(-1), ['original', ['guest-word', 'private-word', 'server-word']])
  assert.equal(localStorage.getItem('moli-account-progress:original'), null)
  await signIn('login', 'other@example.com', 'some-password')
  assert.deepEqual(uploads.at(-1), ['other', ['other-word']])
})

test('legacy usernames accept 24 Unicode code points without splitting astral characters', () => {
  const name = '学𠮷'.repeat(12)
  assert.equal(clipLegacyName(name), name)
  assert.equal(clipLegacyName(name + '𠮷'), name)
})

test('upgrading the same expired username account keeps its unsynced lessons', async (t) => {
  get().reset()
  const token = 'expired-legacy-token'
  localStorage.setItem('moli-session', JSON.stringify({ token, name: 'Learner' }))
  t.after(() => localStorage.removeItem('moli-session'))
  get().completeLesson({ lessonId: 'u1-l1', xp: 15, total: 1, correct: 1, seconds: 10 })
  const uploads = []
  t.mock.method(globalThis, 'fetch', async (url, { method, headers, body } = {}) => {
    const path = new URL(url).pathname
    if (path === '/api/upgrade-legacy') return Response.json({ token: 'upgraded', name: 'LEARNER', accountId: '7' })
    assert.equal(path, '/api/progress')
    if (headers.Authorization === `Bearer ${token}`) return Response.json({ error: 'session expired' }, { status: 401 })
    if (method !== 'PUT') return Response.json({ state: null, updatedAt: 0, accountId: '7' })
    uploads.push(JSON.parse(body).state)
    return Response.json({ updatedAt: 1 })
  })
  await assert.rejects(pull(), /session expired/)
  assert.equal(get().localAccountId, 'legacy:learner')
  await upgradeLegacyAccount('learner', 'oldpwd', 'learner@example.com', 'new-password')
  assert.equal(get().localAccountId, '7')
  assert.equal(uploads[0].lessons['u1-l1'].times, 1)
})

test('email login restores a verified legacy backup after another device upgrades the account', async (t) => {
  get().reset()
  const legacyKey = 'moli-account-progress:legacy:learner'
  const accountKey = 'moli-account-progress:upgraded-account'
  const sessionKey = 'moli-session'
  localStorage.setItem(sessionKey, JSON.stringify({ token: 'revoked-username-token', name: 'LEARNER' }))
  t.after(() => {
    for (const key of [legacyKey, accountKey, sessionKey, 'moli-account-progress:same-display-name']) localStorage.removeItem(key)
  })
  get().completeLesson({ lessonId: 'u1-l1', xp: 15, total: 1, correct: 1, seconds: 10 })
  const uploads = []
  t.mock.method(globalThis, 'fetch', async (url, { method, headers, body } = {}) => {
    if (url.endsWith('/api/login')) {
      return Response.json(JSON.parse(body).email === 'learner@example.com'
        ? { token: 'upgraded-token', name: 'Learner', accountId: 'upgraded-account', legacyUsername: 'Learner' }
        : { token: 'other-token', name: 'Learner', accountId: 'same-display-name' })
    }
    assert.ok(url.endsWith('/api/progress'))
    if (headers.Authorization === 'Bearer revoked-username-token') return new Response(null, { status: 401 })
    const accountId = headers.Authorization === 'Bearer upgraded-token' ? 'upgraded-account' : 'same-display-name'
    if (method !== 'PUT') return Response.json({ state: { xp: 100, words: {} }, updatedAt: 10, accountId })
    uploads.push(JSON.parse(body).state)
    return Response.json({ updatedAt: 11 })
  })
  await assert.rejects(pull(), /HTTP 401/)
  await signIn('login', 'unrelated@example.com', 'new-password')
  assert.deepEqual(get().lessons, {})
  assert.ok(localStorage.getItem(legacyKey))
  localStorage.setItem(accountKey, JSON.stringify({ lessons: { 'u1-l2': { times: 1, bestAccuracy: 1, lastAt: Date.now() } } }))
  await signIn('login', 'learner@example.com', 'new-password')
  assert.equal(get().localAccountId, 'upgraded-account')
  assert.deepEqual(Object.keys(uploads[0].lessons).sort(), ['u1-l1', 'u1-l2'])
  assert.equal(localStorage.getItem(legacyKey), null)
})

test('guest progress stays separate from an account backup and comes back on sign-out', async (t) => {
  get().reset()
  const key = 'moli-account-progress:guest-merge-account'
  const today = dayKey()
  get().completeLesson({ lessonId: 'u1-l1', xp: 15, total: 1, correct: 1, seconds: 10 })
  useApp.setState({ gems: 5, walletRev: 3 })
  localStorage.setItem(key, JSON.stringify({
    name: 'Saved learner', xp: 30, xpByDay: { [today]: 30 }, lastActiveDay: today, streak: 1, bestStreak: 1,
    gems: 50, walletRev: 1,
    lessons: { 'u1-l2': { times: 1, bestAccuracy: 1, lastAt: Date.now() } },
  }))
  t.after(() => {
    localStorage.removeItem('moli-session')
    localStorage.removeItem(key)
    localStorage.removeItem('moli-guest-progress')
  })
  const uploads = []
  t.mock.method(globalThis, 'fetch', async (url, { method, body } = {}) => {
    if (url.endsWith('/api/login')) return Response.json({ token: 'guest-merge-token', name: 'Saved learner', accountId: 'guest-merge-account' })
    if (url.endsWith('/api/logout')) return new Response(null, { status: 204 })
    assert.ok(url.endsWith('/api/progress'))
    if (method !== 'PUT') return Response.json({ state: null, updatedAt: 0, accountId: 'guest-merge-account' })
    uploads.push(JSON.parse(body).state)
    return Response.json({ updatedAt: 1 })
  })
  await signIn('login', 'learner@example.com', 'new-password')
  assert.deepEqual(Object.keys(uploads[0].lessons), ['u1-l2'])
  assert.deepEqual(uploads[0].xpByDay, { [today]: 30 })
  assert.equal(uploads[0].gems, 50)
  assert.equal(get().name, 'Saved learner')
  await signOut()
  assert.equal(session(), null)
  assert.equal(get().localAccountId, null)
  assert.deepEqual(Object.keys(get().lessons), ['u1-l1'])
  assert.deepEqual(get().xpByDay, { [today]: 15 })
  assert.equal(get().gems, 5)
  assert.equal(localStorage.getItem('moli-guest-progress'), null)
})

test('reset clears only the local owner’s backup and restores guest progress after an account reset', async (t) => {
  const accountId = 'reset-account'
  const guestKey = 'moli-guest-progress'
  const otherKey = 'moli-account-progress:other-reset-account'
  const accountKey = `moli-account-progress:${accountId}`
  const keys = [guestKey, otherKey, accountKey]
  const unrelated = 'unrelated-reset-test'
  t.after(() => {
    for (const key of [...keys, unrelated, 'moli-session']) localStorage.removeItem(key)
  })
  let expired = false
  t.mock.method(globalThis, 'fetch', async (url, { method } = {}) => {
    if (url.endsWith('/api/login')) return Response.json({ token: 'reset-token', name: 'Learner', accountId })
    if (url.endsWith('/api/logout')) return new Response(null, { status: 204 })
    assert.ok(url.endsWith('/api/progress'))
    if (expired) return Response.json({ error: 'session expired' }, { status: 401 })
    return method === 'PUT' ? new Response(null, { status: 503 }) : Response.json({ state: null, updatedAt: 0, accountId })
  })
  localStorage.setItem(unrelated, 'keep')
  for (const mode of ['signed-in', 'expired', 'guest']) {
    get().reset()
    expired = false
    const ownsProgress = mode !== 'guest'
    if (ownsProgress) await signIn('login', 'reset@example.com', 'new-password')
    if (mode === 'expired') {
      expired = true
      await assert.rejects(pull(), /session expired/)
      assert.equal(session(), null)
      assert.equal(get().localAccountId, accountId)
    }
    const progress = { xp: 30, lessons: { 'u1-l1': { times: 1, bestAccuracy: 1, lastAt: Date.now() } }, achievements: { first: 1 } }
    const guest = { xp: 20, lessons: { 'u1-l2': { times: 1, bestAccuracy: 1, lastAt: Date.now() } }, achievements: { guest: 1 } }
    useApp.setState(progress)
    const backup = JSON.stringify(progress)
    localStorage.setItem(accountKey, backup)
    localStorage.setItem(otherKey, backup)
    localStorage.setItem(guestKey, JSON.stringify(guest))
    await resetLocalProgress()
    assert.equal(session(), null)
    assert.equal(get().localAccountId, null)
    assert.equal(get().xp, ownsProgress ? guest.xp : 0)
    assert.deepEqual(get().lessons, ownsProgress ? guest.lessons : {})
    assert.deepEqual(get().achievements, ownsProgress ? guest.achievements : {})
    assert.equal(localStorage.getItem(guestKey), null)
    assert.equal(localStorage.getItem(accountKey), ownsProgress ? null : backup)
    assert.equal(localStorage.getItem(otherKey), backup)
    assert.equal(localStorage.getItem(unrelated), 'keep')
  }
})

test('reauth uploads the study settings from the newer preference edit', async (t) => {
  get().reset()
  const older = { sound: true, haptics: false, showPinyin: true, speechRate: 0.85 }
  const newer = { sound: false, haptics: true, showPinyin: false, speechRate: 1.1 }
  const now = Date.now()
  const accountId = 'settings-account'
  useApp.setState({ localAccountId: accountId, settings: older, prefsAt: now })
  t.after(() => localStorage.removeItem('moli-session'))
  const uploads = []
  t.mock.method(globalThis, 'fetch', async (url, { method, body } = {}) => {
    if (url.endsWith('/api/login')) return Response.json({ token: 'settings-token', name: 'Test', accountId })
    assert.ok(url.endsWith('/api/progress'))
    if (method !== 'PUT') return Response.json({ state: {
      settings: newer, prefsAt: now + 1000, prefsRev: 1, prefsDeviceId: 'remote',
    }, updatedAt: 1, accountId })
    uploads.push(JSON.parse(body).state)
    return Response.json({ updatedAt: 2 })
  })
  await signIn('login', 'settings@example.com', 'new-password')
  assert.deepEqual(get().settings, newer)
  assert.deepEqual(uploads[0].settings, newer)
  const synchronized = get()
  get().setSettings(newer)
  assert.equal(get(), synchronized)
  get().setSettings({ showPinyin: true })
  assert.ok(get().prefsAt > synchronized.prefsAt)
  await signIn('login', 'settings@example.com', 'new-password')
  assert.deepEqual(uploads[1].settings, { ...newer, showPinyin: true })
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
    return Response.json({ updatedAt: remote.updatedAt, chestDay: state.chestDay,
      walletRev: state.walletRev, walletAt: state.walletAt, walletDeviceId: state.walletDeviceId })
  })
  await signIn('login', 'Test', 'example')
  const baselineWallet = get().walletRev
  get().completeLesson({ lessonId: 'u1-l1', xp: 30, total: 1, correct: 1, seconds: 10 })
  const afterLesson = get().walletRev
  assert.ok(afterLesson > baselineWallet)
  assert.equal(get().openChest(), true)
  const afterChest = get().walletRev
  assert.ok(afterChest > afterLesson)
  assert.equal(get().buyFreeze(), true)
  const afterPurchase = get().walletRev
  assert.ok(afterPurchase > afterChest)
  const { chestDay, gems, freezes, walletRev, walletAt, walletDeviceId } = get()
  const wallet = { chestDay, chestReceipt: null, gems, freezes, walletRev, walletAt, walletDeviceId }
  remote = { state: { ...remote.state, ...wallet }, updatedAt: 2 }

  get().reset()
  get().recordWord('w-g0w', true)
  assert.equal(get().walletRev, baselineWallet)
  await push()
  for (const key of Object.keys(wallet)) {
    assert.equal(get()[key], wallet[key], key)
    assert.equal(remote.state[key], wallet[key], key)
    assert.equal(JSON.parse(localStorage.getItem('moli-progress')).state[key], wallet[key], key)
  }
  assert.equal(remote.state.words['w-g0w'].correct, 1)
})

async function walletConflict(t, local, remote) {
  get().reset()
  t.after(() => {
    localStorage.removeItem('moli-session')
    localStorage.removeItem('moli-sync-base')
  })
  let saved = { state: null, updatedAt: 0 }
  t.mock.method(globalThis, 'fetch', async (url, { method, body } = {}) => {
    if (url.endsWith('/api/login')) return Response.json({ token: 'test-wallet-conflict', name: 'Test' })
    if (method !== 'PUT') return Response.json(saved)
    const { base, state } = JSON.parse(body)
    if (base !== saved.updatedAt) return Response.json({ error: 'progress changed on another device' }, { status: 409 })
    saved = { state, updatedAt: base + 1 }
    return Response.json({ updatedAt: saved.updatedAt, chestDay: state.chestDay, chestReceipt: state.chestReceipt,
      walletRev: state.walletRev, walletAt: state.walletAt, walletDeviceId: state.walletDeviceId })
  })
  await signIn('login', 'Test', 'example')
  useApp.setState(local)
  saved = { state: { ...saved.state, ...remote }, updatedAt: 2 }
  return async () => { await push(); return saved.state }
}

test('a stale lesson cannot combine refilled hearts with an earlier gem balance', async (t) => {
  const now = Date.now()
  const remote = { gems: 150, hearts: 5, heartsUpdatedAt: now, walletRev: 8, walletAt: now, walletDeviceId: 'refill-device' }
  const send = await walletConflict(t, { hearts: 4, heartsUpdatedAt: now - 100, walletRev: 6, walletAt: now, walletDeviceId: 'stale-device' }, remote)
  get().completeLesson({ lessonId: 'u1-l1', xp: 15, correct: 1, total: 1, seconds: 10 })
  assert.equal(get().walletRev, 7)
  const uploaded = await send()
  for (const [key, value] of Object.entries(remote)) assert.equal(uploaded[key], value, key)
  assert.equal(uploaded.xp, 15)
})

test('a purchase after a claim but before UTC midnight beats the claimed wallet snapshot', async (t) => {
  const nextDay = '2026-11-24'
  const beforeMidnight = Date.parse(nextDay) - 2_000
  const claim = { gems: 540, freezes: 0, chestDay: nextDay, chestReceipt: beforeMidnight,
    walletRev: 3, walletAt: beforeMidnight, walletDeviceId: 'server' }
  const send = await walletConflict(t, claim, claim)
  t.mock.method(Date, 'now', () => beforeMidnight + 1_000)
  assert.equal(get().buyFreeze(), true)
  const uploaded = await send()
  assert.deepEqual([uploaded.gems, uploaded.freezes, uploaded.chestDay, uploaded.chestReceipt], [340, 1, nextDay, beforeMidnight])
  assert.deepEqual([uploaded.walletRev, uploaded.walletAt], [4, beforeMidnight + 1_000])
})

test('the device ID breaks equal revision and timestamp ties without mixing balances', async (t) => {
  const now = Date.now()
  const local = { walletRev: 4, walletAt: now, walletDeviceId: 'a', gems: 200, hearts: 5 }
  const remote = { ...local, walletDeviceId: 'b', gems: 550, hearts: 3 }
  const send = await walletConflict(t, local, remote)
  const uploaded = await send()
  assert.deepEqual([uploaded.walletDeviceId, uploaded.gems, uploaded.hearts], ['b', 550, 3])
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
      return Response.json({ updatedAt: serverClock, walletRev: 1, walletAt: serverClock, walletDeviceId: 'server',
        day: dayKey(), reward: 40, gems: 540 })
    }
    if (method !== 'PUT') return Response.json({ state: null, updatedAt: 0 })
    return Response.json({ updatedAt: 1 })
  })
  await signIn('login', 'Test', 'example')
  await claimChest()
  assert.deepEqual([get().gems, get().freezes, get().chestDay, get().chestReceipt], [340, 1, dayKey(), serverClock])
  assert.equal(get().walletRev, 2)
})

test('heart loss, regeneration, refills and consuming a freeze advance the persisted wallet revision', () => {
  get().reset()
  get().loseHeart()
  assert.equal(get().walletRev, 1)
  useApp.setState({ heartsUpdatedAt: Date.now() - 21 * 60_000 })
  get().regenHearts()
  assert.equal(get().walletRev, 2)
  get().loseHeart()
  assert.equal(get().refillHearts(), true)
  assert.equal(get().walletRev, 4)
  useApp.setState({ freezes: 1, streak: 2, lastActiveDay: addDays(dayKey(), -2) })
  get().syncStreak()
  assert.equal(get().freezes, 0)
  assert.equal(get().walletRev, 5)
  assert.equal(JSON.parse(localStorage.getItem('moli-progress')).state.walletRev, 5)
  assert.equal(get().walletDeviceId, localStorage.getItem('moli-wallet-device'))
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
      for (const name of ['root', 'head', 'hand_L', 'hand_R', 'prop', 'eyes_happy', 'mouth_open', 'eyes_open', 'iris', 'eyes_closed', 'mouth_rest']) {
        assert.ok(model.nodes.some((node) => node.name === name), `${name} is present in ${id}${suffix}`)
      }
      assert.ok(model.skins.length)
      const jointNames = new Set(model.skins.flatMap((skin) => skin.joints.map((joint) => model.nodes[joint].name)))
      for (const name of ['hips', 'spine', 'chest', 'neck', 'head', 'eyes', 'brows', 'prop',
        'upperarm_L', 'upperarm_R', 'forearm_L', 'forearm_R', 'hand_L', 'hand_R',
        'thigh_L', 'thigh_R', 'shin_L', 'shin_R', 'foot_L', 'foot_R']) {
        assert.ok(jointNames.has(name), `${name} is a skin joint in ${id}${suffix}`)
      }
      const body = model.meshes.find((mesh) => mesh.name === 'body')
      const bounds = body.primitives.map((primitive) => model.accessors[primitive.attributes.POSITION])
      const faceIndex = body.primitives.findIndex((primitive) => model.materials[primitive.material].extras?.kind === 'face')
      assert.ok(faceIndex >= 0, `${id}${suffix} has dedicated face shading`)
      const face = bounds[faceIndex]
      const floor = Math.min(...bounds.map((accessor) => accessor.min[1]))
      const heads = (face.max[1] - floor) / (face.max[1] - face.min[1])
      const target = { kuroko: 6.75, chrollo: 7, ichigo: 6.75, anya: 4.5 }[id]
      assert.ok(Math.abs(heads - target) < 0.35, `${id}${suffix} is ${heads.toFixed(2)} heads tall`)
      assert.ok(model.extensionsUsed.includes('KHR_draco_mesh_compression'))
      assert.ok(model.materials.some((material) => material.name === 'hair' && material.extras.outline))
      if (id === 'anya') assert.equal(model.materials.find((material) => material.name === 'ink_soft')?.alphaMode, 'BLEND')
      if (suffix) assert.ok(file.length < 600_000, `${id} lite stays under 600 kB`)
      triangles.push(model.meshes.flatMap((mesh) => mesh.primitives)
        .reduce((count, primitive) => count + model.accessors[primitive.indices].count / 3, 0))
    }
    assert.ok(triangles[1] < triangles[0] / 3)
  }
})
