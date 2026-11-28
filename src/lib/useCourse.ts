import { use } from 'react'
import { advancedLevelFromId, getCourse, loadCourse } from '../data/course'
import type { AdvancedLevel, HskLevel } from '../data/types'
import type { AppState } from './store'

export function useCourseLevel(level: HskLevel) {
  return getCourse(level) ?? use(loadCourse(level))
}

const savedLoads = new Map<string, Promise<unknown>>()

export function useSavedCourse(progress: Pick<AppState, 'words'>) {
  const levels = [...new Set(Object.keys(progress.words).map(advancedLevelFromId).filter((l): l is AdvancedLevel => l !== undefined))].sort()
  if (levels.every(getCourse)) return
  const key = levels.join(',')
  let load = savedLoads.get(key)
  if (!load) {
    load = Promise.allSettled(levels.map(loadCourse))
    savedLoads.set(key, load)
  }
  use(load)
}
