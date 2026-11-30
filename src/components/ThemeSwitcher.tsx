import { useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import { flushSync } from 'react-dom'
import { useApp } from '../lib/store'
import { isTheme, themes, type ThemeId } from '../lib/theme'

export function ThemeSwitcher() {
  const theme = useApp((s) => (isTheme(s.theme) ? s.theme : 'moli'))
  const onboarded = useApp((s) => s.onboarded)
  const setTheme = useApp((s) => s.setTheme)
  const [open, setOpen] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const current = themes.find((t) => t.id === theme)!

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  useLayoutEffect(() => {
    if (!open) return
    const node = dialog.current
    node?.showModal()
    return () => node?.close()
  }, [open])

  const pick = (id: ThemeId, e: MouseEvent) => {
    if (id === theme) {
      setOpen(false)
      return
    }
    if (id === 'moli') {
      const root = document.documentElement
      root.style.setProperty('--reveal-x', e.detail ? `${e.clientX}px` : '50%')
      root.style.setProperty('--reveal-y', e.detail ? `${e.clientY}px` : '50%')
    }
    const apply = () => {
      setTheme(id)
      setOpen(false)
    }
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!document.startViewTransition || still) apply()
    else document.startViewTransition(() => {
      flushSync(apply)
      if (id === 'moli') return
      for (const animation of document.getAnimations()) {
        if (animation instanceof CSSAnimation && ['void-in', 'alt-fade', 'poster-wipe', 'manga-in'].includes(animation.animationName)) {
          animation.finish()
        }
      }
    })
  }

  return (
    <>
      <div className="theme-backdrop" aria-hidden="true"><i /></div>
      {onboarded && <button type="button" className="theme-fab" onClick={() => setOpen(true)} aria-label={`Сменить дизайн. Сейчас: ${current.name}`} title="Сменить дизайн">
        <span aria-hidden="true">{current.hanzi}</span>
      </button>}
      {onboarded && open && (
        <dialog ref={dialog} className="theme-sheet" aria-label="Выбор дизайна" onCancel={(event) => { event.preventDefault(); setOpen(false) }}>
          <header>
            <span>Дизайн</span>
            <button type="button" autoFocus onClick={() => setOpen(false)} aria-label="Закрыть">×</button>
          </header>
          <div className="theme-grid">
            {themes.map((t) => (
              <button key={t.id} type="button" className="theme-tile" data-id={t.id} aria-pressed={t.id === theme} onClick={(e) => pick(t.id, e)}
                style={{ '--t-bg': t.swatch[0], '--t-ink': t.swatch[1], '--t-accent': t.swatch[2] } as CSSProperties}>
                <em aria-hidden="true">{t.swatch.map((c) => <i key={c} style={{ background: c }} />)}</em>
                <b aria-hidden="true">{t.hanzi}</b>
                <span><strong>{t.name}</strong><small>{t.mood}</small></span>
              </button>
            ))}
          </div>
        </dialog>
      )}
    </>
  )
}
