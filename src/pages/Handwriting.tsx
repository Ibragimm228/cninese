import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../components/Button'
import { HanziWriterBox, type HanziWriterHandle } from '../components/HanziWriterBox'
import { SpeakButton } from '../components/SpeakButton'
import { shuffle } from '../lib/exercises'
import { handwritingDeck, handwritingReviews, strokeFeedback } from '../lib/handwriting'
import { learnedWords } from '../lib/progress'
import { useApp } from '../lib/store'
import { useSavedCourse } from '../lib/useCourse'

const SPEED_SECONDS = 60

export default function Handwriting() {
  const words = useApp((s) => s.words)
  useSavedCourse({ words })
  const [run, setRun] = useState<{ speed: boolean; id: number } | null>(null)
  const sequence = useRef(0)
  return (
    <main className="layout-page layout-focus layout-standalone">
      <Link to="/practice" className="layout-back text-sm font-bold text-ink-soft">← Практика</Link>
      <h1 className="page-title mb-6 mt-4">Порядок черт<span>.</span></h1>
      {run ? <WritingRun key={run.id} speed={run.speed} onReset={() => setRun(null)} /> : (
        <section className="rounded-3xl border-2 border-paper-3 bg-card p-6">
          <p className="max-w-lg text-ink-2">Рисуй пальцем или мышью. Тренажёр проверит форму, порядок и направление каждой черты.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button variant="ink" onClick={() => setRun({ speed: false, id: ++sequence.current })}>Без таймера</Button>
            <Button variant="gold" onClick={() => setRun({ speed: true, id: ++sequence.current })}>Спринт · {SPEED_SECONDS} сек</Button>
          </div>
        </section>
      )}
    </main>
  )
}

function WritingRun({ speed, onReset }: { speed: boolean; onReset: () => void }) {
  const [deck] = useState(() => {
    const limit = speed ? 12 : 6
    const learned = handwritingDeck(shuffle(learnedWords(useApp.getState())), limit)
    return learned.length ? learned : handwritingDeck([], limit)
  })
  const [index, setIndex] = useState(0)
  const [attempt, setAttempt] = useState<{ mistakes: number; hinted: boolean } | null>(null)
  const [seconds, setSeconds] = useState(SPEED_SECONDS)
  const [deadline, setDeadline] = useState<number | null>(null)
  const [done, setDone] = useState(false)
  const [xp, setXp] = useState(0)
  const start = useRef(performance.now())
  const totals = useRef({ correct: 0, total: 0 })
  const attempts = useRef(new Map<number, boolean>())
  const completed = useRef(false)
  const resolved = useRef(false)
  const { char, word } = deck[index]

  function finish() {
    if (completed.current) return
    completed.current = true
    const { correct, total } = totals.current
    const points = correct * 2
    if (total) {
      const store = useApp.getState()
      for (const { id, ok } of handwritingReviews(deck, attempts.current)) store.recordWord(id, ok ? 'easy' : false)
      store.completeLesson({ xp: points, correct, total, seconds: Math.round((performance.now() - start.current) / 1000) })
    }
    setXp(points)
    setDone(true)
  }

  useEffect(() => {
    if (!deadline || done) return
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline - performance.now()) / 1000))
      setSeconds(left)
      if (left === 0) finish()
    }, 100)
    return () => clearInterval(timer)
  }, [deadline, done])

  function score(mistakes: number, hinted: boolean) {
    if (completed.current || resolved.current) return
    if (deadline && performance.now() >= deadline) {
      setSeconds(0)
      return finish()
    }
    resolved.current = true
    const ok = mistakes === 0 && !hinted
    totals.current.total++
    if (ok) totals.current.correct++
    attempts.current.set(index, ok)
    useApp.getState().recordCharacter(char, ok)
    useApp.getState().addStat('charsWritten')
    setAttempt({ mistakes, hinted })
  }

  function next() {
    if (index + 1 >= deck.length) return finish()
    resolved.current = false
    setAttempt(null)
    setIndex((i) => i + 1)
  }

  if (done) return (
    <section className="rounded-3xl border-2 border-paper-3 bg-card p-6">
      <h2 className="font-display text-2xl font-bold">{seconds === 0 ? 'Время вышло' : 'Готово'}</h2>
      <p className="mb-6 mt-2">{totals.current.correct} из {totals.current.total} без ошибок и подсказок · +{xp} XP</p>
      <Button variant="ink" onClick={onReset}>Ещё раз</Button>
    </section>
  )
  return (
    <section className="rounded-3xl border-2 border-paper-3 bg-card p-4 sm:p-6">
      <header className="mb-5 flex items-center justify-between gap-3 text-sm font-bold text-ink-soft">
        <span>Иероглиф {index + 1} из {deck.length}</span>
        {speed && <span className="tabular-nums">{seconds} сек</span>}
      </header>
      <StrokePad key={index} char={char} speed={speed} onReady={() => {
        if (speed) setDeadline((current) => current ?? performance.now() + SPEED_SECONDS * 1000)
      }} onComplete={score} onSkip={next}>
        <div>
          <p className="font-hanzi text-3xl font-bold">{word.hanzi}</p>
          <p className="mt-1">{word.pinyin} · {word.ru}</p>
        </div>
        <SpeakButton text={word.audio ?? word.hanzi} />
      </StrokePad>
      {attempt && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3" role="status">
          <p>{attempt.mistakes ? `Ошибок: ${attempt.mistakes}` : attempt.hinted ? 'С подсказкой' : 'Без ошибок!'}</p>
          <Button variant="jade" onClick={next}>{index + 1 >= deck.length ? 'Итог' : 'Следующий'}</Button>
        </div>
      )}
      {index > 0 && !attempt && <button className="layout-target mt-5 text-sm font-bold text-ink-soft" onClick={finish}>Завершить сессию</button>}
    </section>
  )
}

function StrokePad({ char, speed, onReady, onComplete, onSkip, children }: {
  char: string; speed: boolean; onReady: () => void; onComplete: (mistakes: number, hinted: boolean) => void; onSkip: () => void; children: React.ReactNode
}) {
  const writer = useRef<HanziWriterHandle>(null)
  const hinted = useRef(false)
  const [size] = useState(() => Math.min(290, window.innerWidth - 76))
  const [total, setTotal] = useState(0)
  const [current, setCurrent] = useState(0)
  const [feedback, setFeedback] = useState<ReturnType<typeof strokeFeedback> | null>(null)
  const [wrongPath, setWrongPath] = useState('')
  const [failed, setFailed] = useState(false)
  return (
    <div className="grid items-start gap-5 sm:grid-cols-[auto_1fr]">
      <div className={`writer-pad mx-auto rounded-2xl border-2 bg-paper p-1 ${feedback ? 'border-wrong' : 'border-paper-3'}`}>
        <div className="relative" onPointerDown={() => setWrongPath('')}>
          <HanziWriterBox ref={writer} char={char} mode="quiz" showOutline={!speed} size={size}
            onReady={(count) => { setTotal(count); onReady() }} onError={() => setFailed(true)}
            onMistake={(stroke) => { setFeedback(strokeFeedback(stroke)); setWrongPath(stroke.drawnPath.pathString) }}
            onCorrectStroke={(stroke) => { setCurrent(stroke.strokeNum + 1); setFeedback(null); setWrongPath('') }}
            onQuizComplete={(mistakes) => onComplete(mistakes, hinted.current)} />
          {wrongPath && <svg aria-hidden="true" width={size} height={size} className="pointer-events-none absolute inset-0">
            <path d={wrongPath} fill="none" stroke="#e5484d" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="6 5" />
          </svg>}
        </div>
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">{children}</div>
        <p className="mt-4 text-sm" aria-live="polite">
          {failed ? 'Не удалось загрузить черты. Можно пропустить иероглиф.' : feedback
            ? `Черта ${feedback.number}: ${feedback.backwards ? 'начни с другого конца' : 'проверь форму и порядок'}.${feedback.showHint ? ' Правильная черта подсвечена.' : ''}`
            : current === total && total ? 'Все черты на месте.' : total ? `Черта ${current + 1} из ${total}` : 'Загружаем черты…'}
        </p>
        {failed ? <Button variant="ghost" className="mt-4" onClick={onSkip}>Пропустить</Button> : current < total && (
          <Button variant="ghost" className="mt-4" onClick={() => { hinted.current = true; writer.current?.hint(current) }}>Показать черту</Button>
        )}
      </div>
    </div>
  )
}
