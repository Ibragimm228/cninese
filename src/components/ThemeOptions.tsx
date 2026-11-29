import clsx from 'clsx'
import { useApp } from '../lib/store'
import { isTheme, themes } from '../lib/theme'

export function ThemeOptions() {
  const theme = useApp((s) => isTheme(s.theme) ? s.theme : 'moli')
  const setTheme = useApp((s) => s.setTheme)
  return (
    <div className="grid grid-cols-2 gap-3" role="group" aria-label="Тема оформления">
      {themes.map(({ id, name, hanzi, mood, swatch }) => {
        const active = id === theme
        return (
          <button key={id} type="button" aria-pressed={active} onClick={() => setTheme(id)}
            className={clsx('min-w-0 rounded-2xl border-2 p-3 text-left sm:p-4',
              active ? 'border-ink bg-paper-2' : 'border-paper-3 bg-card hover:border-ink-soft')}>
            <span className="relative mb-2 grid h-12 place-items-center rounded-lg sm:h-16" aria-hidden="true"
              style={{ background: swatch[0], color: swatch[1] }}>
              <span className="font-hanzi text-3xl font-black">{hanzi}</span>
              <span className="absolute right-2 bottom-2 flex gap-1">
                {swatch.slice(2).map((color) => <i key={color} className="size-2 rounded-full" style={{ background: color }} />)}
              </span>
            </span>
            <span className="flex items-center justify-between gap-1 font-display text-xs font-bold sm:text-sm">
              {name}{active && <span aria-hidden="true">✓</span>}
            </span>
            <span className="mt-1 block text-xs leading-snug text-ink-soft">{mood}</span>
          </button>
        )
      })}
    </div>
  )
}
