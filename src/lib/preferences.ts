import { companionFor, type CompanionId } from '../data/companions'
import type { HskLevel } from '../data/types'
import { isTheme, type ThemeId } from './theme'
import { createDeviceId } from './wallet'

export type Settings = { sound: boolean; haptics?: boolean; showPinyin: boolean; speechRate: number }

export const initialPreferences = {
  name: 'Ученик',
  dailyGoal: 30,
  hskLevel: null as HskLevel | null,
  companionId: 'chrollo' as CompanionId,
  theme: 'moli' as ThemeId,
  settings: { sound: true, haptics: true, showPinyin: true, speechRate: 0.85 } as Settings,
  prefsRev: 0,
  prefsAt: 0,
  prefsDeviceId: '',
}

type Preferences = typeof initialPreferences
type PreferenceVersion = Pick<Preferences, 'prefsRev' | 'prefsAt' | 'prefsDeviceId'>

let deviceId: string | undefined
function preferencesDeviceId() {
  if (deviceId) return deviceId
  try {
    deviceId = localStorage.getItem('moli-prefs-device') || createDeviceId()
    localStorage.setItem('moli-prefs-device', deviceId)
  } catch {
    deviceId ??= createDeviceId()
  }
  return deviceId
}

export function advancePreferences(prefs: PreferenceVersion): PreferenceVersion {
  return { prefsRev: prefs.prefsRev + 1, prefsAt: Math.max(Date.now(), prefs.prefsAt + 1), prefsDeviceId: preferencesDeviceId() }
}

export function readPreferences(state: Partial<Preferences>): Preferences {
  return {
    name: state.name ?? initialPreferences.name,
    dailyGoal: state.dailyGoal ?? initialPreferences.dailyGoal,
    hskLevel: state.hskLevel ?? null,
    companionId: companionFor(state.companionId).id,
    theme: isTheme(state.theme) ? state.theme : initialPreferences.theme,
    settings: { ...initialPreferences.settings, ...state.settings },
    prefsRev: state.prefsRev ?? 0,
    prefsAt: state.prefsAt ?? 0,
    prefsDeviceId: state.prefsDeviceId ?? '',
  }
}

export function comparePreferences(a: PreferenceVersion, b: PreferenceVersion) {
  return a.prefsAt - b.prefsAt ||
    (a.prefsDeviceId < b.prefsDeviceId ? -1 : Number(a.prefsDeviceId > b.prefsDeviceId))
}
