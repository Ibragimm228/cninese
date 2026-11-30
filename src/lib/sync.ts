import type { HskLevel } from '../data/types'
import { addDays, dayKey } from './date'
import { comparePreferences, readPreferences } from './preferences'
import { migrateWords } from './srs'
import { hasCompletedOnboarding, useApp, type AppState } from './store'
import { advanceWallet, compareWallet, readWallet, walletVersion, type WalletVersion } from './wallet'

const API = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '')
const KEY = 'moli-session'
const STASH = 'moli-account-progress:'
const GUEST_STASH = 'moli-guest-progress'
const STALE = 'progress changed on another device'
/** Fired on `window` when someone signs in or out. */
export const SESSION_EVENT = 'moli-session'

/** Accounts exist only when the site was built with a server address. */
export const syncAvailable = !!API

export type Session = { token: string; name: string; accountId?: string; legacyUsername?: string }
export type LeagueRow = { name: string; xp: number; me: boolean; rank: number }
export type WeeklyLeague = { week: string; tier: number; movement: number; rows: LeagueRow[] }
export type QuestStatus = { day: string; xp: number; lesson: boolean; claimed: boolean; reward: number }

export function session(): Session | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null')
  } catch {
    return null
  }
}

function legacyOwner(name: string) {
  return `legacy:${name.replace(/[A-Z]/g, (letter) => letter.toLowerCase())}`
}

function sessionOwner(s: Session) {
  return s.accountId ?? (s.name ? legacyOwner(s.name) : 'legacy')
}

async function call<T>(path: string, init: RequestInit = {}, authenticated = true): Promise<T> {
  const s = authenticated ? session() : null
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(s ? { Authorization: `Bearer ${s.token}` } : {}) },
  })
  if (res.status === 401 && s && session()?.token === s.token) {
    localStorage.removeItem(KEY)
    owner = undefined
    syncBase = 0
    accountPreferencesPending = false
    if (!useApp.getState().localAccountId) applyUploadState({ localAccountId: sessionOwner(s) })
    setUploadFailed(false)
    window.dispatchEvent(new Event(SESSION_EVENT))
  }
  if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? `HTTP ${res.status}`)
  return (res.status === 204 ? undefined : await res.json()) as T
}

function snapshot() {
  const { localAccountId: _, ...progress } = useApp.getState()
  return progress
}
type SavedProgress = { state: (Partial<AppState> & { economyUpdatedAt?: number }) | null; updatedAt: number; accountId?: string }

function mergeRecords<T>(local: Record<string, T>, remote: Record<string, T> | undefined, combine: (a: T, b: T) => T) {
  const merged = { ...local }
  for (const [key, value] of Object.entries(remote ?? {})) {
    merged[key] = Object.hasOwn(local, key) ? combine(local[key], value) : value
  }
  return merged
}

const latestDay = (a: string | null, b?: string | null) => b && b > (a ?? '') ? b : a

function mergedStreak(lastActiveDay: string | null, xpByDay: AppState['xpByDay'], ...sources: Partial<Pick<AppState, 'lastActiveDay' | 'streak'>>[]) {
  let streak = 0
  let studyDays = 0
  for (let day = lastActiveDay; day; day = addDays(day, -1)) {
    for (const source of sources) {
      if (source.lastActiveDay === day && source.streak) streak = Math.max(streak, studyDays + source.streak)
    }
    if (!(xpByDay[day] > 0)) break
    studyDays++
  }
  return Math.max(streak, studyDays)
}

function longestStudyRun(xpByDay: AppState['xpByDay']): number {
  let best = 0
  let length = 0
  let previous: string | undefined
  for (const day of Object.keys(xpByDay).sort()) {
    if (xpByDay[day] <= 0) continue
    length = previous && addDays(previous, 1) === day ? length + 1 : 1
    best = Math.max(best, length)
    previous = day
  }
  return best
}

function mergeWordProgress(a: AppState['words'][string], b: AppState['words'][string]) {
  const latest = b.lastSeen > a.lastSeen || (b.lastSeen === a.lastSeen && b.fsrs.reps > a.fsrs.reps) ? b : a
  const correct = Math.max(a.correct, b.correct)
  const wrong = Math.max(a.wrong, b.wrong)
  const lapses = Math.max(a.lapses, b.lapses)
  return correct === latest.correct && wrong === latest.wrong && lapses === latest.lapses
    ? latest
    : { ...latest, correct, wrong, lapses }
}

function mergeProgress(local: AppState, remote: NonNullable<SavedProgress['state']>): Partial<AppState> {
  const xpByDay = mergeRecords(local.xpByDay, remote.xpByDay, Math.max)
  const lastActiveDay = latestDay(local.lastActiveDay, remote.lastActiveDay)
  const accuracy = <T extends { total: number }>(a: T, b: T) => b.total > a.total ? b : a
  const localWallet = readWallet(local)
  const remoteWallet = readWallet(remote)
  const walletOrder = compareWallet(remoteWallet, localWallet)
  const wallet = walletOrder > 0 ? remoteWallet : localWallet
  const alreadyExpired = lastActiveDay && (
    (walletOrder <= 0 && local.lastActiveDay === lastActiveDay && local.streak === 0) ||
    (walletOrder >= 0 && remote.lastActiveDay === lastActiveDay && remote.streak === 0)
  )
  const streak = alreadyExpired ? 0 : mergedStreak(lastActiveDay, xpByDay, local, remote)
  const remotePrefs = readPreferences(remote)
  return {
    onboarded: local.onboarded || hasCompletedOnboarding(remote),
    ...(comparePreferences(remotePrefs, local) > 0 ? remotePrefs : readPreferences(local)),
    words: mergeRecords(local.words, migrateWords(remote.words ?? {}), mergeWordProgress),
    reviewDrift: remote.reviewDrift && remote.reviewDrift.at > (local.reviewDrift?.at ?? 0) ? remote.reviewDrift : local.reviewDrift,
    xpByDay,
    xp: Math.max(local.xp, remote.xp ?? 0, Object.values(xpByDay).reduce((total, xp) => total + xp, 0)),
    lessons: mergeRecords(local.lessons, remote.lessons, (a, b) => ({
      times: Math.max(a.times, b.times), bestAccuracy: Math.max(a.bestAccuracy, b.bestAccuracy), lastAt: Math.max(a.lastAt, b.lastAt),
    })),
    lastActiveDay,
    streak,
    bestStreak: Math.max(streak, longestStudyRun(xpByDay), local.bestStreak, remote.bestStreak ?? 0),
    stories: { ...remote.stories, ...local.stories },
    achievements: mergeRecords(local.achievements, remote.achievements, Math.min),
    stats: { ...local.stats, ...mergeRecords(local.stats, remote.stats, Math.max) },
    toneAccuracy: mergeRecords(local.toneAccuracy, remote.toneAccuracy, accuracy),
    characterAccuracy: mergeRecords(local.characterAccuracy, remote.characterAccuracy, accuracy),
    ...wallet,
  }
}

type ChestUpdate = Partial<WalletVersion> & { chestDay?: string | null; chestReceipt?: number | null; chestBonus?: number }

function reconcileChest(current: AppState, sent: WalletVersion, update: ChestUpdate) {
  const chestDay = latestDay(current.chestDay, update.chestDay)
  const chestReceipt = update.chestReceipt ?? current.chestReceipt
  const bonus = update.chestBonus ?? 0
  if (!bonus && chestDay === current.chestDay && chestReceipt === current.chestReceipt) return
  const received = readWallet(update)
  const version = compareWallet(current, sent) === 0 && compareWallet(received, current) > 0
    ? walletVersion(received)
    : advanceWallet({ ...current, walletRev: Math.max(current.walletRev, received.walletRev) })
  return { gems: current.gems + bonus, chestDay, chestReceipt, ...version }
}
let timer: ReturnType<typeof setTimeout> | undefined
/** Whose progress this tab holds; another tab may have signed in as someone else since. */
let owner = session()?.token
let syncBase = 0
let accountPreferencesPending = false

let writes = Promise.resolve()
let uploadFailed = false
let applyingUpload = false
const uploadListeners = new Set<() => void>()

export const progressUploadFailed = () => uploadFailed

export function subscribeProgressUpload(listener: () => void) {
  uploadListeners.add(listener)
  return () => { uploadListeners.delete(listener) }
}

function setUploadFailed(failed: boolean) {
  if (failed === uploadFailed) return
  uploadFailed = failed
  uploadListeners.forEach((listener) => listener())
}

function applyUploadState(state: Partial<AppState>) {
  applyingUpload = true
  try {
    useApp.setState(state)
  } finally {
    applyingUpload = false
  }
}

function write(operation: () => Promise<void>) {
  const next = writes.then(operation)
  writes = next.catch(() => {})
  return next
}

export function push(): Promise<void> {
  return write(async () => {
    const token = owner
    if (!token || session()?.token !== token) return
    try {
      await upload()
    } catch (error) {
      if (owner === token) setUploadFailed(true)
      throw error
    }
  })
}

async function upload(): Promise<void> {
  const token = owner
  const s = session()
  if (!API || !token || s?.token !== token) return
  if (s.accountId && useApp.getState().localAccountId !== s.accountId) return
  let base = syncBase
  for (let attempt = 0; attempt < 3; attempt++) {
    const sent = walletVersion(useApp.getState())
    const body = { state: snapshot(), offset: timezoneOffset(), base }
    try {
      const result = await call<{ updatedAt: number } & ChestUpdate>('/api/progress', { method: 'PUT', body: JSON.stringify(body) })
      if (session()?.token !== token) return
      syncBase = result.updatedAt
      const chest = reconcileChest(useApp.getState(), sent, result)
      if (chest) applyUploadState(chest)
      if (s.accountId) localStorage.removeItem(STASH + s.accountId)
      setUploadFailed(false)
      return
    } catch (e) {
      if (attempt === 2 || !(e instanceof Error) || e.message !== STALE) throw e
      if (session()?.token !== token) return
      const { state, updatedAt } = await call<SavedProgress>('/api/progress')
      if (session()?.token !== token) return
      if (state) applyUploadState({
        ...mergeProgress(useApp.getState(), state),
        ...(accountPreferencesPending ? readPreferences(state) : {}),
      })
      accountPreferencesPending = false
      base = updatedAt
    }
  }
}

/** Takes the server copy unless this device is further along (a tie goes to the server), otherwise uploads this one. */
export async function pull(mergeOwnedProgress = false): Promise<void> {
  const s = session()
  if (!API || !s) return
  const { state, updatedAt, accountId } = await call<SavedProgress>('/api/progress')
  if (session()?.token !== s.token) return
  if (accountId) {
    const legacy = !s.accountId ? sessionOwner(s) : undefined
    if (legacy && !useApp.getState().localAccountId) applyUploadState({ localAccountId: legacy })
    const recovered = bindLocalProgress(accountId, legacy)
    if (legacy && recovered) mergeOwnedProgress = true
    if (!s.accountId) localStorage.setItem(KEY, JSON.stringify({ ...s, accountId }))
  }
  const dataOwner = accountId ?? s.accountId
  const hasStash = dataOwner && localStorage.getItem(STASH + dataOwner) !== null
  const current = useApp.getState()
  syncBase = updatedAt
  const remotePrefs = state && readPreferences(state)
  const preferAccount = accountPreferencesPending
  accountPreferencesPending = false
  const prefsOrder = remotePrefs ? (preferAccount ? 1 : comparePreferences(remotePrefs, current)) : 0
  if (state && !mergeOwnedProgress && !hasStash && (state.xp ?? 0) >= current.xp) {
    const { economyUpdatedAt, localAccountId: _, ...progress } = state
    const remoteWords = migrateWords(state.words ?? {})
    const words = mergeRecords(remoteWords, current.words, mergeWordProgress)
    applyUploadState({
      ...progress,
      onboarded: current.onboarded || hasCompletedOnboarding(state),
      words,
      reviewDrift: state.reviewDrift ?? null,
      ...readWallet({ ...state, economyUpdatedAt }),
      ...(remotePrefs && prefsOrder > 0 ? remotePrefs : prefsOrder < 0 || current.prefsRev
        ? readPreferences(current)
        : readPreferences({ ...current, ...state, hskLevel: state.hskLevel ?? current.hskLevel, theme: current.theme })),
    })
    if (prefsOrder < 0 || Object.entries(words).some(([id, word]) => word !== remoteWords[id])) await push()
  } else {
    if (state) applyUploadState({
      ...mergeProgress(current, state),
      ...(preferAccount ? readPreferences(state) : {}),
    })
    await push()
  }
}

function bindLocalProgress(accountId: string, verifiedLegacyOwner?: string) {
  const current = useApp.getState()
  const currentOwner = current.localAccountId
  const ownStash = localStorage.getItem(STASH + accountId)
  const legacyStash = verifiedLegacyOwner && localStorage.getItem(STASH + verifiedLegacyOwner)
  const backup = ownStash ?? legacyStash
  const useCurrent = currentOwner === accountId || (currentOwner !== null && currentOwner === verifiedLegacyOwner)
  if (!useCurrent) {
    if (currentOwner) {
      stashLocalProgress(currentOwner)
    } else if (backup) {
      localStorage.setItem(GUEST_STASH, JSON.stringify(snapshot()))
    }
    if (currentOwner || backup) current.reset()
    if (backup) restoreLocalProgress(backup, accountId)
  }
  if (useApp.getState().localAccountId !== accountId) {
    applyUploadState({ localAccountId: accountId })
  }
  if (verifiedLegacyOwner && currentOwner === verifiedLegacyOwner && ownStash) {
    applyUploadState(mergeProgress(useApp.getState(), JSON.parse(ownStash)))
  }
  if (legacyStash && (useCurrent || ownStash)) {
    applyUploadState(mergeProgress(useApp.getState(), JSON.parse(legacyStash)))
  }
  if (verifiedLegacyOwner && (currentOwner === verifiedLegacyOwner || legacyStash)) {
    stashLocalProgress(accountId)
    localStorage.removeItem(STASH + verifiedLegacyOwner)
  }
  return useCurrent || !!backup
}

function stashLocalProgress(accountId: string) {
  localStorage.setItem(STASH + accountId, JSON.stringify(snapshot()))
}

function restoreLocalProgress(backup: string, localAccountId: string | null) {
  const recovered = JSON.parse(backup) as Partial<AppState>
  applyUploadState({
    ...recovered,
    ...readPreferences(recovered),
    words: migrateWords(recovered.words ?? {}),
    localAccountId,
  })
}

async function authenticate(path: string, credentials: Record<string, string>, existingAccount: boolean): Promise<Session> {
  const s = await call<Session>(path, { method: 'POST', body: JSON.stringify(credentials) }, false)
  const previous = session()
  if (previous && !useApp.getState().localAccountId) applyUploadState({ localAccountId: sessionOwner(previous) })
  const legacyUsername = s.legacyUsername ?? (path === '/api/upgrade-legacy' ? s.name : undefined)
  const mergeOwnedProgress = s.accountId
    ? bindLocalProgress(s.accountId, legacyUsername ? legacyOwner(legacyUsername) : undefined)
    : false
  localStorage.setItem(KEY, JSON.stringify(s))
  owner = s.token
  syncBase = 0
  accountPreferencesPending = existingAccount && !mergeOwnedProgress
  window.dispatchEvent(new Event(SESSION_EVENT))
  await pull(mergeOwnedProgress).catch(() => { if (owner === s.token) setUploadFailed(true) })
  return s
}

export function signIn(mode: 'login' | 'register', email: string, password: string): Promise<Session> {
  const local = useApp.getState()
  return authenticate(`/api/${mode}`, { email, password, ...(mode === 'register' && !local.localAccountId && !session() ? { name: local.name } : {}) }, mode === 'login')
}

export function upgradeLegacyAccount(name: string, password: string, email: string, newPassword: string): Promise<Session> {
  return authenticate('/api/upgrade-legacy', { name, password, email, newPassword }, true)
}

export async function passwordResetAvailable(): Promise<boolean> {
  if (!API) return false
  const options = await call<{ passwordReset: boolean }>('/api/auth/options', {}, false)
  return options.passwordReset
}

export function requestPasswordReset(email: string): Promise<void> {
  return call('/api/password-reset/request', { method: 'POST', body: JSON.stringify({ email }) }, false)
}

export function resetPassword(token: string, password: string): Promise<void> {
  return call('/api/password-reset/finish', { method: 'POST', body: JSON.stringify({ token, password }) }, false)
}

export function signOut(allDevices = false): Promise<void> {
  return endSession(allDevices, false)
}

export function resetLocalProgress(): Promise<void> {
  return endSession(false, true)
}

async function endSession(allDevices: boolean, resetProgress: boolean): Promise<void> {
  clearTimeout(timer)
  const token = session()?.token
  // save what has not been uploaded yet, because the local copy is cleared below
  if (token) await push().catch(() => {
    const { localAccountId } = useApp.getState()
    if (!resetProgress && localAccountId && (!session() || session()?.token === token)) stashLocalProgress(localAccountId)
  })
  if (allDevices && (!token || token !== session()?.token)) throw new Error('session expired')
  if (session()?.token && session()?.token !== token) return
  if (token && session()?.token === token) {
    const logout = call(allDevices ? '/api/logout-all' : '/api/logout', { method: 'POST' })
    if (allDevices) await logout
    else await logout.catch(() => {})
    if (session()?.token && session()?.token !== token) return
    localStorage.removeItem(KEY)
  }
  owner = undefined
  setUploadFailed(false)
  syncBase = 0
  accountPreferencesPending = false
  // the account's progress stays on the server and must not be left for the next person on this browser
  const { theme, reset, localAccountId } = useApp.getState()
  const guestBackup = !resetProgress || localAccountId ? localStorage.getItem(GUEST_STASH) : null
  if (resetProgress) {
    localStorage.removeItem(localAccountId ? STASH + localAccountId : GUEST_STASH)
  }
  reset()
  if (guestBackup) {
    restoreLocalProgress(guestBackup, null)
    localStorage.removeItem(GUEST_STASH)
  } else if (!resetProgress || token) {
    useApp.setState({ theme })
  }
  window.dispatchEvent(new Event(SESSION_EVENT))
}

export async function leagueTable(): Promise<WeeklyLeague> {
  await push()
  return call<WeeklyLeague>(`/api/league/weekly?offset=${timezoneOffset()}`)
}

const timezoneOffset = () => -new Date().getTimezoneOffset()

export function questStatus(): Promise<QuestStatus> {
  return call<QuestStatus>(`/api/quests?offset=${timezoneOffset()}`)
}

export function claimChest(): Promise<void> {
  const token = session()?.token
  clearTimeout(timer)
  return write(async () => {
    if (!token || session()?.token !== token) throw new Error('session changed')
    await upload()
    if (session()?.token !== token) throw new Error('session changed')
    const sent = walletVersion(useApp.getState())
    const { day, gems, reward, updatedAt, ...version } = await call<{
      day: string; gems: number; reward: number; updatedAt: number
    } & Partial<WalletVersion>>('/api/chest/claim', {
      method: 'POST',
      body: JSON.stringify({ day: dayKey(), offset: timezoneOffset(), base: syncBase }),
    })
    if (session()?.token !== token) throw new Error('session changed')
    syncBase = updatedAt
    const current = useApp.getState()
    const chestBonus = compareWallet(current, sent) === 0 ? gems - current.gems : reward
    const chest = reconcileChest(current, sent, { ...version, chestDay: day, chestReceipt: updatedAt, chestBonus })
    if (chest) useApp.setState(chest)
  })
}

export function submitExamResult(level: HskLevel, score: number): Promise<unknown> {
  return call('/api/exam', { method: 'POST', body: JSON.stringify({ level, score }) })
}

/** Uploads progress a moment after it changes, and catches up with the server on start. */
export function startSync() {
  if (!API) return
  void pull().catch(() => {})
  // the account changed in another tab: start again from what that tab stored
  window.addEventListener('storage', (e) => {
    if (e.key === KEY && session()?.token !== owner) location.reload()
  })
  useApp.subscribe((s, prev) => {
    const changed = (Object.keys(s) as (keyof typeof s)[]).some((k) => s[k] !== prev[k])
    if (applyingUpload || !session() || !changed) return
    clearTimeout(timer)
    timer = setTimeout(() => void push().catch(() => {}), 2500)
  })
}
