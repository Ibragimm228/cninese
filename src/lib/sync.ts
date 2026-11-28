import { companionFor } from '../data/companions'
import type { HskLevel } from '../data/types'
import { addDays, dayKey } from './date'
import { useApp } from './store'

const API = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '')
const KEY = 'moli-session'
const BASE = 'moli-sync-base'
const STALE = 'progress changed on another device'
/** Fired on `window` when someone signs in or out. */
export const SESSION_EVENT = 'moli-session'

/** Accounts exist only when the site was built with a server address. */
export const syncAvailable = !!API

export type Session = { token: string; name: string }
export type LeagueRow = { name: string; xp: number; me: boolean }

export function session(): Session | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null')
  } catch {
    return null
  }
}

export function weekKeys(): string[] {
  const d = new Date()
  const start = addDays(dayKey(d), -((d.getDay() + 6) % 7))
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const s = session()
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(s ? { Authorization: `Bearer ${s.token}` } : {}) },
  })
  if (res.status === 401 && s && !path.startsWith('/api/login')) localStorage.removeItem(KEY)
  if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? `HTTP ${res.status}`)
  return (res.status === 204 ? undefined : await res.json()) as T
}

const snapshot = () => JSON.parse(JSON.stringify(useApp.getState())) as Record<string, unknown>

let timer: ReturnType<typeof setTimeout> | undefined
/** Whose progress this tab holds; another tab may have signed in as someone else since. */
let owner = session()?.token

export async function push(): Promise<void> {
  if (!API || !owner || session()?.token !== owner) return
  try {
    const body = { state: snapshot(), week: weekKeys(), base: Number(localStorage.getItem(BASE) ?? 0) }
    const { updatedAt } = await call<{ updatedAt: number }>('/api/progress', { method: 'PUT', body: JSON.stringify(body) })
    localStorage.setItem(BASE, String(updatedAt))
  } catch (e) {
    // another device saved first: catch up with it instead of overwriting its lessons
    if (e instanceof Error && e.message === STALE) await pull()
    else throw e
  }
}

/** Takes the server copy unless this device is further along (a tie goes to the server), otherwise uploads this one. */
export async function pull(): Promise<void> {
  if (!API || !session()) return
  const { state, updatedAt } = await call<{ state: (Record<string, unknown> & { xp?: number }) | null; updatedAt: number }>('/api/progress')
  localStorage.setItem(BASE, String(updatedAt))
  const current = useApp.getState()
  if (state && (state.xp ?? 0) >= current.xp) {
    useApp.setState({
      ...state,
      theme: current.theme,
      companionId: companionFor(state.companionId ?? current.companionId).id,
    })
  } else await push()
}

export async function signIn(mode: 'login' | 'register', name: string, password: string): Promise<Session> {
  const s = await call<Session>(`/api/${mode}`, { method: 'POST', body: JSON.stringify({ name, password }) })
  localStorage.setItem(KEY, JSON.stringify(s))
  owner = s.token
  await pull()
  window.dispatchEvent(new Event(SESSION_EVENT))
  return s
}

export async function signOut(): Promise<void> {
  clearTimeout(timer)
  // save what has not been uploaded yet, because the local copy is cleared below
  await push().catch(() => {})
  if (session()?.token === owner) {
    await call('/api/logout', { method: 'POST' }).catch(() => {})
    localStorage.removeItem(KEY)
  }
  owner = undefined
  localStorage.removeItem(BASE)
  // the account's progress stays on the server and must not be left for the next person on this browser
  const { theme, reset } = useApp.getState()
  reset()
  useApp.setState({ theme })
  window.dispatchEvent(new Event(SESSION_EVENT))
}

export function leagueTable(week = weekKeys()[0]): Promise<LeagueRow[]> {
  return call<LeagueRow[]>(`/api/league?week=${week}`)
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
    // everything but the look of the site is saved, including the companion and settings
    const changed = (Object.keys(s) as (keyof typeof s)[]).some((k) => k !== 'theme' && s[k] !== prev[k])
    if (!session() || !changed) return
    clearTimeout(timer)
    timer = setTimeout(() => void push().catch(() => {}), 2500)
  })
}
