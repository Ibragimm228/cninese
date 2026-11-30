import confetti from 'canvas-confetti'
import clsx from 'clsx'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Button } from '../components/Button'
import { CompanionCelebration, LessonBuddy, type LessonBuddyHandle } from '../components/Companion'
import { ExerciseView, type ExResult } from '../components/exercises'
import { AchievementIcon, BoltIcon, CheckIcon, ClockIcon, CloseIcon, FlameIcon, GemIcon, HeartIcon } from '../components/icons'
import { achievements } from '../data/achievements'
import { advancedLevelFromId, getLesson, getUnit } from '../data/course'
import type { HskLevel } from '../data/types'
import { exerciseWordIds, generateLesson, generatePractice, wordDrill, type Exercise, type PracticeMode } from '../lib/exercises'
import { toneOf } from '../lib/pinyin'
import { isUnlocked, learnedWords, weakWords } from '../lib/progress'
import { sfx } from '../lib/sounds'
import { hasChineseVoice } from '../lib/speech'
import { MAX_HEARTS, REFILL_COST, useApp, type CompletionOutcome } from '../lib/store'
import { themedMotion } from '../lib/theme'
import { useCourseLevel, useSavedCourse } from '../lib/useCourse'

const PRAISE = ['Отлично!', 'Верно!', 'Великолепно!', '太棒了！', 'Так держать!', 'Супер!', '很好！']

const focusPanel = (node: HTMLElement | null) => node?.focus({ preventScroll: true })

export function LessonRoute() {
  const { id = '' } = useParams()
  return <CourseLesson key={id} id={id} />
}

function CourseLesson({ id }: { id: string }) {
  const level = advancedLevelFromId(id)
  useCourseLevel(level ?? 1)
  useSavedCourse(useApp.getState())
  const lesson = getLesson(id)
  const lessons = useApp((s) => s.lessons)
  const exercises = useMemo(() => (lesson ? generateLesson(lesson, { voice: hasChineseVoice(), progress: useApp.getState() }) : []), [lesson])
  const [repeat] = useState(() => !!lesson && !!useApp.getState().lessons[lesson.id])
  const unit = lesson ? getUnit(lesson.unitId) : undefined
  const exitTo = unit ? `/learn?hsk=${unit.level}` : '/learn'
  if (!lesson || !unit || !isUnlocked({ lessons }, lesson.id)) return <Navigate to={exitTo} replace />
  return (
    <LessonPlayer
      key={lesson.id}
      exercises={exercises}
      lessonId={lesson.id}
      courseLevel={unit.level}
      xp={repeat ? 5 : lesson.kind === 'test' ? 25 : 15}
      accent={unit.color}
      exitTo={exitTo}
    />
  )
}

export function PracticeRoute() {
  const { mode = 'review' } = useParams()
  const [params] = useSearchParams()
  const wordId = mode === 'mistakes' ? params.get('word') : null
  const words = useApp((s) => s.words)
  useSavedCourse({ words })
  const exercises = useMemo(() => {
    const m = mode as PracticeMode
    const state = useApp.getState()
    const pool = m === 'mistakes' ? weakWords(state) : learnedWords(state)
    if (wordId) {
      const word = pool.find((item) => item.id === wordId)
      return word ? wordDrill(word) : []
    }
    return generatePractice(m, pool, { voice: hasChineseVoice(), progress: state })
  }, [mode, wordId])
  if (!exercises.length && wordId) return <Navigate to="/stats" replace />
  return <LessonPlayer key={wordId ?? mode} exercises={exercises} xp={wordId ? 5 : 10} practice accent="#8b5cf6" exitTo={wordId ? '/stats' : '/practice'} />
}

type Phase = 'play' | 'results' | 'streak' | 'achievements'

function LessonPlayer({
  exercises,
  lessonId,
  courseLevel,
  xp,
  practice,
  accent,
  exitTo,
}: {
  exercises: Exercise[]
  lessonId?: string
  courseLevel?: HskLevel
  xp: number
  practice?: boolean
  accent: string
  exitTo: string
}) {
  const navigate = useNavigate()
  const { hearts, loseHeart, addReviewWord, recordWord, completeLesson, refillHearts, gems, theme } = useApp()
  const reduceMotion = useReducedMotion()
  const panel = themedMotion(theme, reduceMotion)
  const [queue, setQueue] = useState(exercises)
  const [idx, setIdx] = useState(0)
  const [pending, setPending] = useState<ExResult | null>(null)
  const [checked, setChecked] = useState<ExResult | null>(null)
  const [correct, setCorrect] = useState(0)
  const [answered, setAnswered] = useState(0)
  const [combo, setCombo] = useState(0)
  const [showCombo, setShowCombo] = useState(false)
  const [phase, setPhase] = useState<Phase>('play')
  const [outcome, setOutcome] = useState<CompletionOutcome | null>(null)
  const [confirmExit, setConfirmExit] = useState(false)
  const [praise, setPraise] = useState(PRAISE[0])
  const start = useRef(Date.now())
  const buddy = useRef<LessonBuddyHandle>(null)
  const primaryAction = useRef<HTMLButtonElement>(null)
  const [elapsed, setElapsed] = useState(0)

  const ex = queue[idx]
  const outOfHearts = !practice && hearts <= 0 && phase === 'play'
  const progress = phase === 'play' ? idx / queue.length : 1

  const onChange = useCallback((r: ExResult | null) => setPending(r), [])

  const finish = useCallback(() => {
    const seconds = Math.round((Date.now() - start.current) / 1000)
    setElapsed(seconds)
    const o = completeLesson({ lessonId, xp: xp + (answered > 0 && correct === answered ? 5 : 0), correct, total: answered, seconds })
    setOutcome(o)
    setPhase('results')
    sfx.complete()
    if (reduceMotion) return
    const colors = ['#e63b2e', '#f2b33d', '#22a06b', '#3d7bf7']
    if (theme !== 'moli') {
      confetti({ particleCount: 22, spread: 50, origin: { y: 0.68 }, colors })
      return
    }
    const end = Date.now() + 900
    ;(function frame() {
      confetti({ particleCount: 5, angle: 60, spread: 70, origin: { x: 0, y: 0.7 }, colors })
      confetti({ particleCount: 5, angle: 120, spread: 70, origin: { x: 1, y: 0.7 }, colors })
      if (Date.now() < end) requestAnimationFrame(frame)
    })()
  }, [completeLesson, lessonId, xp, answered, correct, reduceMotion, theme])

  const next = useCallback(() => {
    setChecked(null)
    setPending(null)
    if (idx + 1 >= queue.length) finish()
    else setIdx(idx + 1)
  }, [idx, queue.length, finish])

  const check = useCallback((override?: ExResult) => {
    const pending_ = override ?? pending
    if (!pending_ || !ex) return
    if (ex.type === 'intro') {
      addReviewWord(ex.word.id)
      next()
      return
    }
    // a skipped exercise is neither right nor wrong: nothing is scored or rescheduled
    if (pending_.skipped) {
      next()
      return
    }
    setChecked(pending_)
    setAnswered((a) => a + 1)
    if (ex.type === 'tone') useApp.getState().recordTone(toneOf(ex.word.pinyin), pending_.ok)
    const ids = exerciseWordIds(ex, courseLevel ? { level: courseLevel, words: useApp.getState().words } : undefined)
    buddy.current?.react(pending_.ok, pending_.ok ? combo + 1 : 0)
    if (pending_.ok) {
      sfx.correct()
      setCorrect((c) => c + 1)
      setPraise(PRAISE[Math.floor(Math.random() * PRAISE.length)])
      const nc = combo + 1
      setCombo(nc)
      if (nc >= 3 && nc % 3 === 0) {
        setShowCombo(true)
        setTimeout(() => setShowCombo(false), 1400)
      }
      ids.forEach((id) => recordWord(id, pending_.easy ? 'easy' : true))
    } else {
      sfx.wrong()
      setCombo(0)
      if (!practice) loseHeart()
      ids.forEach((id) => recordWord(id, false))
      setQueue((q) => [...q, { ...ex, key: `${ex.key}-retry${q.length}` }])
    }
  }, [pending, ex, next, combo, practice, courseLevel, addReviewWord, loseHeart, recordWord])

  useLayoutEffect(() => {
    if (checked && !outOfHearts && !confirmExit) primaryAction.current?.focus()
  }, [checked, outOfHearts, confirmExit])

  if (!queue.length)
    return (
      <div className="grid min-h-dvh place-items-center p-6 text-center">
        <div>
          <p className="font-brush text-8xl text-red">空</p>
          <p className="mt-4 font-display text-xl font-bold">Пока нечего повторять</p>
          <Button className="mt-6" onClick={() => navigate(exitTo)}>
            Назад
          </Button>
        </div>
      </div>
    )

  if (phase !== 'play' && outcome)
    return (
      <Results
        phase={phase}
        outcome={outcome}
        xp={xp + (answered > 0 && correct === answered ? 5 : 0)}
        accuracy={answered ? correct / answered : 1}
        seconds={elapsed}
        onNext={() => {
          if (phase === 'results' && outcome.streakExtended) setPhase('streak')
          else if (phase !== 'achievements' && outcome.newAchievements.length) setPhase('achievements')
          else navigate(exitTo)
        }}
      />
    )

  const isIntro = ex.type === 'intro'

  return (
    <div className="lesson-session flex min-h-dvh flex-col focus-screen bg-paper">
      <header className="lesson-header layout-page layout-wide flex items-center gap-4">
        <button
          onClick={() => setConfirmExit(true)}
          className="layout-target grid size-11 place-items-center rounded-xl text-ink-soft transition-colors hover:bg-paper-2 hover:text-ink"
          aria-label="Выйти"
        >
          <CloseIcon size={24} />
        </button>
        <div className="relative h-4 flex-1 overflow-hidden rounded-full bg-paper-3">
          <motion.div
            className="relative h-full rounded-full"
            style={{ background: accent, ...(panel && { originX: 0 }) }}
            animate={panel ? { scaleX: Math.max(.04, progress) } : { width: `${Math.max(4, progress * 100)}%` }}
            transition={panel?.transition ?? { type: 'spring', damping: 20, stiffness: 120 }}
            key={panel ? 'scale' : 'width'}
          >
            <span className="absolute inset-x-2 top-1 h-1 rounded-full bg-card/35" />
          </motion.div>
          <AnimatePresence>
            {showCombo && (
              <motion.span
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 grid place-items-center text-[10px] font-black uppercase tracking-widest text-white mix-blend-difference"
              >
                {combo} подряд!
              </motion.span>
            )}
          </AnimatePresence>
        </div>
        {practice ? (
          <span className="flex items-center gap-1 font-display font-bold text-plum">
            <BoltIcon size={22} /> ∞
          </span>
        ) : (
          <motion.span key={hearts} initial={panel ? { opacity: .55 } : { scale: 1.5 }} animate={{ opacity: 1, scale: 1 }} transition={panel?.transition} className="flex items-center gap-1.5 font-display text-lg font-bold text-wrong">
            <HeartIcon size={26} empty={hearts === 0} /> {hearts}
          </motion.span>
        )}
      </header>

      <AnimatePresence>
        {combo >= 3 && (
          <motion.div
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0 }}
            className="mx-auto w-full max-w-5xl px-4 md:px-8"
          >
            <span className="ml-14 inline-flex items-center gap-1 font-display text-xs font-bold uppercase tracking-widest text-[#f08a00]">
              <FlameIcon size={16} /> {combo} подряд
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="lesson-content layout-page layout-focus flex flex-1 flex-col">
        <AnimatePresence mode="wait">
          <motion.div
            key={ex.key}
            ref={focusPanel}
            tabIndex={-1}
            className="lesson-question"
            initial={panel?.enter ?? { opacity: 0, x: 40 }}
            animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
            exit={panel ? { opacity: 0, transition: { duration: reduceMotion ? 0 : .12 } } : { opacity: 0, x: -40 }}
            transition={panel?.transition ?? { duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          >
            <fieldset disabled={!!checked} className="min-w-0">
              <ExerciseView ex={ex} locked={!!checked} onChange={onChange} />
            </fieldset>
          </motion.div>
        </AnimatePresence>
      </main>

      <LessonBuddy ref={buddy} />

      <footer
        className={clsx(
          'fixed inset-x-0 bottom-0 z-20 border-t-2 transition-colors duration-200',
          !checked && 'border-paper-3 bg-paper',
          checked?.ok && 'border-transparent bg-jade-soft',
          checked && !checked.ok && 'border-transparent bg-wrong-soft',
        )}
      >
        <div className="lesson-actions layout-page layout-wide flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <AnimatePresence mode="wait">
            {checked ? (
              <motion.div
                key="fb"
                role="status"
                initial={panel ? { opacity: 0, y: panel.enter.y } : { opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={panel?.transition}
                className={clsx('flex items-center gap-4', checked.ok ? 'text-jade-dark' : 'text-wrong-dark')}
              >
                <motion.span
                  initial={panel ? { scale: panel.enter.scale } : { scale: 0, rotate: -30 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={panel?.transition ?? { type: 'spring', damping: 12 }}
                  className={clsx('hidden size-16 place-items-center rounded-full bg-card md:grid')}
                >
                  {checked.ok ? <CheckIcon size={36} /> : <CloseIcon size={32} />}
                </motion.span>
                <div>
                  <p className="font-display text-2xl font-bold">{checked.ok ? praise : 'Неверно'}</p>
                  {!checked.ok && checked.solution && (
                    <p className="mt-1 text-[15px]">
                      <span className="font-semibold">Правильный ответ:</span> <span className="font-hanzi">{checked.solution}</span>
                    </p>
                  )}
                  {checked.ok && checked.mistakes ? <p className="mt-1 text-sm">Ошибок по ходу: {checked.mistakes}</p> : null}
                </div>
              </motion.div>
            ) : (
              <motion.div key="skip">
                {!isIntro && ex.type !== 'match' && ex.type !== 'write' && (
                  <Button variant="ghost" onClick={() => check({ ok: false, solution: solutionOf(ex) })}>
                    Не знаю
                  </Button>
                )}
              </motion.div>
            )}
          </AnimatePresence>
          <Button
            ref={primaryAction}
            variant={checked ? (checked.ok ? 'jade' : 'wrong') : isIntro ? 'sky' : 'jade'}
            disabled={!checked && !pending}
            onClick={() => (checked ? next() : check())}
            className="w-full md:w-48"
          >
            {checked ? 'Продолжить' : isIntro || pending?.skipped ? 'Далее' : 'Проверить'}
          </Button>
        </div>
      </footer>

      <AnimatePresence>
        {confirmExit && (
          <Modal label="Подтверждение выхода" onClose={() => setConfirmExit(false)}>
            <p className="font-brush text-7xl text-red">等等</p>
            <h3 className="mt-2 font-display text-2xl font-bold">Подожди, не уходи!</h3>
            <p className="mt-2 text-ink-soft">Если выйдешь сейчас, прогресс урока будет потерян.</p>
            <Button variant="sky" className="mt-6 w-full" onClick={() => setConfirmExit(false)}>
              Продолжить урок
            </Button>
            <button className="mt-4 w-full py-2 font-bold uppercase tracking-wider text-wrong" onClick={() => navigate(exitTo)}>
              Выйти
            </button>
          </Modal>
        )}
        {outOfHearts && (
          <Modal label="Сердца закончились">
            <div className="flex justify-center gap-1">
              {Array.from({ length: MAX_HEARTS }).map((_, i) => (
                <HeartIcon key={i} size={36} empty />
              ))}
            </div>
            <h3 className="mt-4 font-display text-2xl font-bold">Сердца закончились</h3>
            <p className="mt-2 text-ink-soft">Они восстанавливаются со временем (одно за 20 минут). Или пополни их кристаллами.</p>
            <Button variant="sky" className="mt-6 flex w-full items-center justify-center gap-2" disabled={gems < REFILL_COST} onClick={() => refillHearts()}>
              Пополнить за <GemIcon size={18} /> {REFILL_COST}
            </Button>
            <Button variant="paper" className="mt-3 w-full" onClick={() => navigate('/practice/review')}>
              Тренировка без сердец
            </Button>
            <button className="mt-4 w-full py-2 font-bold uppercase tracking-wider text-ink-soft" onClick={() => navigate(exitTo)}>
              Закончить
            </button>
          </Modal>
        )}
      </AnimatePresence>
    </div>
  )
}

function solutionOf(ex: Exercise): string {
  switch (ex.type) {
    case 'choice':
      return ex.direction === 'zh-ru' ? ex.word.ru : `${ex.word.hanzi} (${ex.word.pinyin})`
    case 'listen':
    case 'tone':
      return `${ex.word.hanzi} (${ex.word.pinyin})`
    case 'build':
      return ex.direction === 'zh-ru' ? ex.sentence.ru : `${ex.sentence.tokens.join('')} — ${ex.sentence.ru}`
    case 'fill':
      return ex.sentence.tokens.join('')
    case 'speak':
      return `${ex.hanzi} (${ex.pinyin})`
    default:
      return ''
  }
}

function Modal({ children, label, onClose }: { children: React.ReactNode; label: string; onClose?: () => void }) {
  const theme = useApp((s) => s.theme)
  const panel = themedMotion(theme, useReducedMotion())
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const node = dialog.current
    node?.showModal()
    return () => node?.close()
  }, [])
  return (
    <motion.dialog
      ref={dialog}
      aria-label={label}
      className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none place-items-end bg-ink/50 text-ink open:grid md:place-items-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={panel?.transition}
      onClick={(event) => { if (event.target === event.currentTarget) onClose?.() }}
      onCancel={(event) => { event.preventDefault(); onClose?.() }}
    >
      <motion.div
        initial={panel?.enter ?? { y: 60 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        exit={panel?.enter ?? { y: 60 }}
        transition={panel?.transition ?? { type: 'spring', damping: 24, stiffness: 280 }}
        className="w-full max-w-md rounded-t-[32px] bg-paper p-8 text-center md:rounded-[32px]"
      >
        {children}
      </motion.div>
    </motion.dialog>
  )
}

function Results({
  phase,
  outcome,
  xp,
  accuracy,
  seconds,
  onNext,
}: {
  phase: Phase
  outcome: CompletionOutcome
  xp: number
  accuracy: number
  seconds: number
  onNext: () => void
}) {
  const streak = useApp((s) => s.streak)
  const theme = useApp((s) => s.theme)
  const panel = themedMotion(theme, useReducedMotion())
  const mm = Math.floor(seconds / 60)
  const ss = String(seconds % 60).padStart(2, '0')
  const acc = Math.round(accuracy * 100)
  return (
    <div className="flex min-h-dvh flex-col items-center justify-between focus-screen bg-paper px-6 py-10">
      <AnimatePresence mode="wait">
        {phase === 'results' && (
          <motion.div key="r" initial={panel?.enter ?? { opacity: 0 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: panel ? 0 : -20 }} transition={panel?.transition} className="flex w-full max-w-xl flex-1 flex-col items-center justify-center text-center">
            <motion.div
              initial={panel ? false : { scale: 0.3, rotate: -20, opacity: 0 }}
              animate={{ scale: 1, rotate: 0, opacity: 1 }}
              transition={{ type: 'spring', damping: 10, stiffness: 120 }}
              className="relative"
            >
              <span className="absolute inset-0 -z-10 m-auto size-48 rounded-full bg-gold/30 blur-2xl" />
              <span className="font-brush text-[140px] leading-none text-red md:text-[180px]">棒</span>
            </motion.div>
            <motion.h1 ref={focusPanel} tabIndex={-1} initial={panel ? false : { y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.25 }} className="mt-2 font-display text-3xl font-bold md:text-4xl">
              {acc === 100 ? 'Идеально! Без ошибок' : 'Урок пройден!'}
            </motion.h1>
            <p className="mt-2 text-ink-soft">bàng — «отлично, класс!»</p>
            <CompanionCelebration outcome={outcome} />
            <div className="mt-3 grid w-full grid-cols-3 gap-3">
              {[
                { label: 'Опыт', value: `+${xp}`, color: '#f2b33d', icon: <BoltIcon size={20} /> },
                { label: 'Точность', value: `${acc}%`, color: '#22a06b', icon: <CheckIcon size={20} className="text-white" /> },
                { label: 'Время', value: `${mm}:${ss}`, color: '#3d7bf7', icon: <ClockIcon size={20} className="text-white" /> },
              ].map((s, i) => (
                <motion.div
                  key={s.label}
                  initial={panel ? false : { y: 30, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ delay: 0.4 + i * 0.12, type: 'spring', damping: 16 }}
                  className="overflow-hidden rounded-2xl border-2"
                  style={{ borderColor: s.color, background: s.color }}
                >
                  <p className="flex items-center justify-center gap-1 py-1.5 text-[11px] font-bold uppercase tracking-widest text-white">{s.label}</p>
                  <p className="flex items-center justify-center gap-1.5 rounded-xl bg-paper py-4 font-display text-xl font-bold" style={{ color: s.color }}>
                    {s.value}
                  </p>
                </motion.div>
              ))}
            </div>
            <motion.p initial={panel ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.9 }} className="mt-6 flex items-center gap-2 font-semibold text-sky">
              <GemIcon size={20} /> +{outcome.gemsEarned} кристаллов
              {outcome.goalReached && <span className="ml-2 rounded-full bg-gold/30 px-3 py-1 text-sm text-gold-dark">Цель дня выполнена!</span>}
            </motion.p>
          </motion.div>
        )}
        {phase === 'streak' && (
          <motion.div key="s" initial={panel?.enter ?? { opacity: 0, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0 }} transition={panel?.transition} className="flex flex-1 flex-col items-center justify-center text-center">
            <motion.div animate={panel ? undefined : { scale: [1, 1.1, 1], rotate: [0, -4, 4, 0] }} transition={panel ? undefined : { repeat: Infinity, duration: 1.8 }}>
              <FlameIcon size={132} className="text-gold" />
            </motion.div>
            <motion.p initial={panel ? false : { scale: 2, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', damping: 10 }} className="font-display text-8xl font-black text-[#f08a00]">
              {streak}
            </motion.p>
            <h2 ref={focusPanel} tabIndex={-1} className="font-display text-2xl font-bold">{streak === 1 ? 'Серия началась!' : 'дней подряд!'}</h2>
            <p className="mt-2 max-w-sm text-ink-soft">Занимайся каждый день, чтобы серия не прервалась. Даже 5 минут в день творят чудеса.</p>
          </motion.div>
        )}
        {phase === 'achievements' && (
          <motion.div key="a" initial={panel?.enter ?? { opacity: 0 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={panel?.transition} className="flex flex-1 flex-col items-center justify-center text-center">
            <h2 ref={focusPanel} tabIndex={-1} className="font-display text-xs font-bold uppercase tracking-[0.3em] text-red">Новое достижение</h2>
            <div className="mt-6 flex flex-wrap justify-center gap-4">
              {outcome.newAchievements.map((id, i) => {
                const a = achievements.find((x) => x.id === id)!
                return (
                  <motion.div
                    key={id}
                    initial={{ rotateY: -65, scale: 0.88, opacity: 0 }}
                    animate={{ rotateY: 0, scale: 1, opacity: 1 }}
                    transition={{ delay: i * 0.12, type: 'spring', stiffness: 190, damping: 20 }}
                    className="w-48 rounded-3xl border-2 border-gold border-b-[6px] bg-card p-6"
                  >
                    <AchievementIcon symbol={a.icon} size={39} className="mx-auto text-ink" />
                    <p className="mt-3 font-display text-lg font-bold">{a.title}</p>
                    <p className="text-sm text-ink-soft">{a.desc}</p>
                  </motion.div>
                )
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <Button variant="jade" className="w-full max-w-md" onClick={onNext}>
        Продолжить
      </Button>
    </div>
  )
}
