import clsx from 'clsx'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useCallback, useState, type FormEvent } from 'react'
import { Button } from '../components/Button'
import { CompanionPicker } from '../components/Companion'
import { CourseLevelPicker } from '../components/CourseLevelPicker'
import { Logo } from '../components/Logo'
import { ThemeOptions } from '../components/ThemeOptions'
import type { HskLevel } from '../data/types'
import { useApp } from '../lib/store'

const STEPS = [
  { label: 'Тема', glyph: '色', title: 'Выбери тему', hint: 'Нажми на карточку, чтобы сразу примерить оформление.' },
  { label: 'Спутник', glyph: '伴', title: 'Выбери спутника', hint: 'Он будет рядом на уроках и поддержит, если что-то не получится.' },
  { label: 'Учёба', glyph: '学', title: 'Настрой учёбу', hint: 'Если только начинаешь учить китайский, выбери HSK 1.' },
]

const GOALS = [
  { xp: 10, label: 'Легко' },
  { xp: 30, label: 'Нормально' },
  { xp: 50, label: 'Серьёзно' },
  { xp: 80, label: 'Интенсив' },
]

export default function Welcome() {
  const s = useApp()
  const [step, setStep] = useState(0)
  const [name, setName] = useState(s.name === 'Ученик' ? '' : s.name)
  const [goal, setGoal] = useState(s.dailyGoal)
  const [level, setLevel] = useState<HskLevel>(s.hskLevel ?? 1)
  const [direction, setDirection] = useState(1)
  const still = useReducedMotion()
  const current = STEPS[step]
  const last = step === STEPS.length - 1
  const focusHeading = useCallback((node: HTMLHeadingElement | null) => {
    if (step > 0 || direction < 0) node?.focus({ preventScroll: true })
  }, [step, direction])

  const move = (delta: number) => {
    setDirection(delta)
    setStep(step + delta)
    window.scrollTo(0, 0)
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (last) s.finishOnboarding(name, goal, level)
    else move(1)
  }

  return (
    <div className="focus-screen relative min-h-dvh bg-paper">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-(--layout-gutter) py-4">
        <Logo linked={false} />
        <p className="text-xs font-bold tracking-widest text-ink-soft">НАСТРОЙКА · 0{step + 1}/03</p>
      </header>
      <main className="mx-auto max-w-6xl px-(--layout-gutter) pb-8">
        <ol className="mb-5 grid grid-cols-3 gap-2 sm:mb-8" aria-label="Шаги настройки">
          {STEPS.map(({ label }, i) => (
            <li key={label} aria-current={i === step ? 'step' : undefined}
              className={clsx('border-t-4 pt-2 text-xs font-bold sm:text-sm', i <= step ? 'border-red text-ink' : 'border-paper-3 text-ink-soft')}>
              <span className="mr-1 font-mono">0{i + 1}</span>{label}
            </li>
          ))}
        </ol>
        <AnimatePresence initial={false} mode="wait" custom={direction}>
          <motion.form key={step} onSubmit={submit} aria-labelledby="setup-heading" custom={direction}
            variants={{
              enter: (dir: number) => ({ opacity: 0, x: still ? 0 : dir * 16 }),
              active: { opacity: 1, x: 0 },
              leave: (dir: number) => ({ opacity: 0, x: still ? 0 : -dir * 16 }),
            }}
            initial="enter" animate="active" exit="leave" transition={{ duration: still ? 0 : 0.2 }}
            className="grid gap-5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-x-10">
            <div className="relative isolate overflow-hidden rounded-2xl border border-paper-3 bg-paper-2 px-4 py-5 sm:px-6 md:p-8">
              <span aria-hidden="true" className="pointer-events-none absolute -right-2 -bottom-9 -z-10 font-hanzi text-[9rem] leading-none text-red/12 md:-bottom-17 md:text-[17rem]">{current.glyph}</span>
              <h1 id="setup-heading" tabIndex={-1} ref={focusHeading}
                className="font-display text-[clamp(1.6rem,5vw,3.6rem)] leading-[1.13] font-bold tracking-tight">{current.title}<span className="text-red">.</span></h1>
              <p className="mt-2 max-w-[28ch] text-sm text-ink-soft sm:mt-3 sm:text-base">{current.hint}</p>
            </div>
            <div className="min-w-0">
              {step === 0 && <ThemeOptions />}
              {step === 1 && <CompanionPicker />}
              {step === 2 && (
                <div className="rounded-2xl border border-paper-3 bg-card p-4 sm:p-5">
                  <p className="mb-2 text-sm font-bold">Уровень курса</p>
                  <CourseLevelPicker level={level} select={setLevel} />
                  <p className="mb-2 text-sm font-bold">Цель дня</p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Цель дня">
                    {GOALS.map((g) => (
                      <button key={g.xp} type="button" aria-pressed={goal === g.xp} onClick={() => setGoal(g.xp)}
                        className={clsx('rounded-xl border-2 px-2 py-2 text-xs', goal === g.xp ? 'border-ink bg-ink text-paper' : 'border-paper-3')}>
                        <strong className="block text-sm">{g.xp} XP</strong>{g.label}
                      </button>
                    ))}
                  </div>
                  <label className="mt-4 block text-sm font-bold">
                    Твоё имя <span className="font-normal text-ink-soft">(необязательно)</span>
                    <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={24}
                      autoComplete="given-name" placeholder="Ученик" className="mt-2 block w-full rounded-xl border border-paper-3 bg-paper px-3 py-2.5 text-base" />
                  </label>
                </div>
              )}
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-paper-3 pt-4 md:col-span-2">
              {step > 0 ? <Button type="button" variant="ghost" onClick={() => move(-1)}>Назад</Button> : <span />}
              <Button type="submit">{last ? 'Начать учиться' : 'Дальше'}</Button>
            </div>
          </motion.form>
        </AnimatePresence>
      </main>
    </div>
  )
}
