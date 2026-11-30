import { useSearchParams } from 'react-router-dom'
import { hskCourseLevels, type HskLevel } from '../data/types'

export function useLevelParam(fallback: HskLevel) {
  const [params, setParams] = useSearchParams()
  const level = hskCourseLevels.find((value) => String(value) === params.get('hsk')) ?? fallback
  return [level, (value: HskLevel) => setParams({ hsk: String(value) }, { preventScrollReset: true, replace: true })] as const
}

export function CourseLevelPicker({ level, select }: { level: HskLevel; select: (level: HskLevel) => void }) {
  return (
    <div className="layout-tabs mb-5 flex flex-wrap gap-2" role="group" aria-label="Уровень HSK">
      {hskCourseLevels.map((value) => (
        <button key={value} type="button" aria-pressed={value === level} onClick={() => select(value)}
          className={`rounded-full border border-paper-3 px-4 py-2 text-sm font-bold ${value === level ? 'bg-ink text-paper' : 'bg-card text-ink-soft'}`}>
          HSK {value}
        </button>
      ))}
    </div>
  )
}
