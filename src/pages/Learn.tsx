import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Suspense, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { Button } from '../components/Button'
import { CompanionCard } from '../components/Companion'
import { CourseLevelPicker, useLevelParam } from '../components/CourseLevelPicker'
import { DailyQuests } from '../components/DailyQuests'
import { BookIcon, CheckIcon, StarIcon, TrophyIcon } from '../components/icons'
import { RightRail } from '../components/RightRail'
import { getWord, isAdvanced } from '../data/course'
import { lessons, units } from '../data/curriculum'
import type { HskLevel, Lesson, Unit } from '../data/types'
import { currentLessonIndex, lessonStatus, unitProgress, type LessonStatus } from '../lib/progress'
import { useApp } from '../lib/store'
import { themedMotion } from '../lib/theme'
import { useCourseLevel } from '../lib/useCourse'

const UNITS_PER_PAGE = 3

export default function Learn() {
  const s = useApp()
  const next = lessons[currentLessonIndex(s)]
  const [level, select] = useLevelParam(units.find((unit) => unit.id === next?.unitId)?.level ?? 4)
  if (!s.onboarded) return <Navigate to="/welcome" replace />
  return (
    <div className="learn-layout">
      <div className="learn-intro"><h1>你好, {s.name}<span>.</span></h1></div>
      <div className="learn-pet"><CompanionCard /></div>
      <div className="min-w-0 [grid-area:levels]">
        <CourseLevelPicker level={level} select={select} />
      </div>
      <Suspense fallback={<p className="learn-hero p-6" role="status">Загружаем HSK {level}…</p>}>
        <CourseTrack key={level} level={level} />
      </Suspense>
      <RightRail />
    </div>
  )
}

function CourseTrack({ level }: { level: HskLevel }) {
  const s = useApp()
  const [tipUnit, setTipUnit] = useState<Unit | null>(null)
  const [openLesson, setOpenLesson] = useState<string | null>(null)
  const { units: levelUnits, lessons: levelLessons } = useCourseLevel(level)
  const track = isAdvanced(level) ? levelLessons : lessons
  const next = track[currentLessonIndex(s, track)]
  const nextUnit = levelUnits.findIndex((unit) => unit.id === next?.unitId)
  const [page, setPage] = useState<number | null>(null)
  const start = isAdvanced(level) ? (page ?? Math.floor(Math.max(0, nextUnit) / UNITS_PER_PAGE)) * UNITS_PER_PAGE : 0
  const visible = isAdvanced(level) ? levelUnits.slice(start, start + UNITS_PER_PAGE) : levelUnits
  const completed = levelLessons.filter((lesson) => s.lessons[lesson.id]).length

  return (
    <>
      <section className="learn-hero" aria-label="Следующий шаг">
        <div className="learn-hero-grid" aria-hidden="true" />
        <span className="learn-hero-hanzi" aria-hidden="true">学</span>
        <div className="learn-hero-copy">
          <h2>{next ? next.title : isAdvanced(level) ? `Курс HSK ${level} пройден!` : 'Курс HSK 1–3 пройден!'}</h2>
          <Link className="editorial-cta" to={next ? `/lesson/${next.id}` : `/exam?hsk=${level}`}>
            {next ? 'К уроку' : 'Пробный экзамен'}
          </Link>
        </div>
        <span className="learn-hero-index" aria-hidden="true">学 / STUDY</span>
      </section>

      <div className="learn-track">
        <DailyQuests />
        <div className="track-heading">
          <h2>HSK {level}</h2>
          <span>{completed} / {levelLessons.length} уроков</span>
        </div>
        <Link className="layout-back mb-3 font-bold text-red" to={`/practice/reader?hsk=${level}`}>Чтение со спутниками →</Link>
        {isAdvanced(level) && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <label className="text-sm font-semibold">
              Юниты{' '}
              <select value={start / UNITS_PER_PAGE} onChange={(e) => setPage(Number(e.target.value))}
                className="min-h-11 rounded-xl border border-paper-3 bg-card px-3" aria-label="Группа юнитов">
                {Array.from({ length: Math.ceil(levelUnits.length / UNITS_PER_PAGE) }, (_, index) => (
                  <option key={index} value={index}>{index * UNITS_PER_PAGE + 1}–{Math.min(levelUnits.length, (index + 1) * UNITS_PER_PAGE)}</option>
                ))}
              </select>
            </label>
            <Link className="layout-back font-bold text-red" to={`/exam?hsk=${level}`}>Пробный экзамен →</Link>
          </div>
        )}
        {visible.map((unit) => (
          <UnitSection
            key={unit.id}
            unit={unit}
            list={levelLessons.filter((lesson) => lesson.unitId === unit.id)}
            onTip={() => setTipUnit(unit)}
            openLesson={openLesson}
            onToggle={(id) => setOpenLesson((open) => (open === id ? null : id))}
          />
        ))}
        <div className="my-16 text-center">
          <p className="font-brush text-7xl text-red">加油</p>
        </div>
      </div>
      <AnimatePresence>{tipUnit && <TipModal unit={tipUnit} onClose={() => setTipUnit(null)} />}</AnimatePresence>
    </>
  )
}

function UnitSection({
  unit,
  list,
  onTip,
  openLesson,
  onToggle,
}: {
  unit: Unit
  list: Lesson[]
  onTip: () => void
  openLesson: string | null
  onToggle: (id: string) => void
}) {
  const s = useApp()
  const progress = unitProgress(s, unit.id)

  return (
    <section className="unit-group">
      <div className="unit-heading">
        <div className="unit-stamp" style={{ color: unit.color }} aria-hidden="true">{unit.hanzi[0]}</div>
        <div>
          <p className="studio-label">Юнит {unit.index + 1}</p>
          <h3>{unit.title}</h3>
        </div>
        <button type="button" className="editorial-icon" onClick={onTip} aria-label={`Подсказка: ${unit.title}`} title="Подсказка"><BookIcon size={19} /></button>
      </div>
      <div className="unit-progress" role="progressbar" aria-label={`Прогресс: ${unit.title}`} aria-valuenow={Math.round(progress.ratio * 100)}>
        <span style={{ width: `${progress.ratio * 100}%`, background: unit.color }} />
      </div>
      <div>
        {list.map((lesson, index) => (
          <LessonRow key={lesson.id} lesson={lesson} index={index} status={lessonStatus(s, lesson)} open={openLesson === lesson.id} onToggle={() => onToggle(lesson.id)} />
        ))}
      </div>
    </section>
  )
}

function LessonRow({ lesson, index, status, open, onToggle }: { lesson: Lesson; index: number; status: LessonStatus; open: boolean; onToggle: () => void }) {
  const rec = useApp((s) => s.lessons[lesson.id])
  const theme = useApp((s) => s.theme)
  const transition = themedMotion(theme, useReducedMotion())?.transition
  const Icon = status === 'done' ? CheckIcon : lesson.kind === 'test' ? TrophyIcon : lesson.kind === 'review' ? BookIcon : StarIcon
  const description = status === 'locked' ? 'Пройди предыдущие уроки, чтобы открыть этот.'
    : lesson.kind === 'learn' ? `Новые слова: ${lesson.newWordIds.map((id) => getWord(id)!.hanzi).join(' · ')}`
    : lesson.kind === 'review' ? 'Закрепи все слова и фразы юнита.' : 'Финальная проверка юнита. Без подсказок!'

  return (
    <div className="lesson-row" data-status={status}>
      <button type="button" onClick={onToggle} aria-expanded={open}>
        <span className="lesson-number">{String(index + 1).padStart(2, '0')}</span>
        <span className="lesson-title">{lesson.title}</span>
        {status === 'current' && <span className="lesson-now">СЕЙЧАС</span>}
        <span className="lesson-status" aria-label={status === 'locked' ? 'Закрыт' : status === 'done' ? 'Пройден' : undefined}><Icon size={17} /></span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={transition ? { opacity: 0 } : { height: 0, opacity: 0 }}
            animate={transition ? { opacity: 1 } : { height: 'auto', opacity: 1 }}
            exit={transition ? undefined : { height: 0, opacity: 0 }}
            transition={transition ?? { duration: 0.22 }}
            className="overflow-hidden"
          >
            <div className="lesson-details">
              <p>{description}</p>
              {rec && <p>Лучшая точность: {Math.round(rec.bestAccuracy * 100)}%</p>}
              {status !== 'locked' && <Link className="editorial-cta" to={`/lesson/${lesson.id}`}>{status === 'done' ? 'Повторить +5 XP' : `Начать +${lesson.kind === 'test' ? 25 : 15} XP`}</Link>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function TipModal({ unit, onClose }: { unit: Unit; onClose: () => void }) {
  const theme = useApp((s) => s.theme)
  const panel = themedMotion(theme, useReducedMotion())
  return (
    <motion.div
      className={`fixed inset-0 z-50 grid place-items-center bg-ink/60 p-4 ${panel ? '' : 'backdrop-blur-sm'}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={panel?.transition}
      onClick={onClose}
    >
      <motion.div
        initial={panel?.enter ?? { y: 40, opacity: 0 }}
        animate={{ y: 0, scale: 1, opacity: 1 }}
        exit={panel?.enter ?? { y: 40, opacity: 0 }}
        transition={panel?.transition ?? { type: 'spring', damping: 22, stiffness: 260 }}
        className="relative w-full max-w-lg overflow-hidden rounded-[32px] bg-paper p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="pointer-events-none absolute -right-6 -top-10 font-brush text-[200px] leading-none opacity-10" style={{ color: unit.color }}>
          {unit.hanzi[0]}
        </span>
        <p className="studio-label text-red">Юнит {unit.index + 1}, грамматика</p>
        <h3 className="mt-2 font-display text-3xl font-bold">{unit.tip.title}</h3>
        <p className="mt-4 text-lg leading-relaxed text-ink-2">{unit.tip.body}</p>
        <div className="mt-6 grid grid-cols-3 gap-2 sm:grid-cols-4">
          {unit.words.slice(0, 8).map((w) => (
            <div key={w.id} className="rounded-2xl bg-paper-2 p-3 text-center">
              <div className="font-hanzi text-2xl font-semibold">{w.hanzi}</div>
              <div className="text-xs text-ink-soft">{w.pinyin}</div>
            </div>
          ))}
        </div>
        <Button variant="ink" className="mt-7 w-full" onClick={onClose}>Понятно</Button>
      </motion.div>
    </motion.div>
  )
}
