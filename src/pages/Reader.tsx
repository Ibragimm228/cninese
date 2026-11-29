import clsx from 'clsx'
import { Suspense, use, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { Button } from '../components/Button'
import { CompanionArt } from '../components/CompanionArt'
import { CourseLevelPicker, useLevelParam } from '../components/CourseLevelPicker'
import { CloseIcon, SpeakerIcon } from '../components/icons'
import { companionFor } from '../data/companions'
import { stories, type Story } from '../data/stories'
import type { Word } from '../data/types'
import { isStoryWord, loadReaderCourses, readerCoursesReady, storyGlossary, storyText, storyTokens } from '../lib/reader'
import { hasChineseVoice, onVoicesChanged, speak } from '../lib/speech'
import { sfx } from '../lib/sounds'
import { STORY_XP, useApp } from '../lib/store'

export default function Reader() {
  const { id } = useParams()
  const [level, selectLevel] = useLevelParam(1)
  const completed = useApp((state) => state.stories)
  const story = stories.find((entry) => entry.id === id)
  if (id && !story) return <Navigate to="/practice/reader" replace />

  return (
    <main className="layout-page layout-wide layout-standalone">
      <Link to={story ? `/practice/reader?hsk=${story.level}` : '/practice'} className="layout-back text-sm font-bold text-ink-soft">
        {story ? '← Все истории' : '← Практика'}
      </Link>
      <h1 className="page-title mb-5 mt-4">{story?.title ?? 'Чтение'}<span>.</span></h1>
      {story ? (
        <Suspense fallback={<p role="status" className="text-ink-soft">Загружаем словарь…</p>}>
          <StoryReader key={story.id} story={story} />
        </Suspense>
      ) : (
        <>
          <p className="mb-5 max-w-prose text-ink-soft">Короткие истории спутников на китайском. Нажми на слово, чтобы посмотреть перевод.</p>
          <CourseLevelPicker level={level} select={selectLevel} />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {stories.filter((entry) => entry.level === level).map((entry) => {
              const companion = companionFor(entry.companion)
              return (
                <Link key={entry.id} to={`/practice/reader/${entry.id}`} className="row-card overflow-hidden rounded-3xl border-2 border-paper-3 bg-card">
                  <div className="relative flex h-28 items-center justify-center overflow-hidden" style={{ backgroundColor: companion.color, color: companion.ink }}>
                    <span aria-hidden="true" className="absolute left-4 font-brush text-7xl opacity-20">{companion.glyph}</span>
                    <CompanionArt companion={companion} className="h-full w-28" />
                  </div>
                  <div className="p-4">
                    <p className="text-xs font-semibold text-ink-soft">{companion.name} · HSK {entry.level}</p>
                    <h2 className="my-1 font-display text-xl font-bold">{entry.title}</h2>
                    <p className="text-sm font-bold text-jade-dark">{completed[entry.id] ? 'Прочитано' : `+${STORY_XP} XP →`}</p>
                  </div>
                </Link>
              )
            })}
          </div>
        </>
      )}
    </main>
  )
}

function StoryReader({ story }: { story: Story }) {
  if (!readerCoursesReady(story.level)) use(loadReaderCourses(story.level))
  const glossary = useMemo(() => storyGlossary(story), [story])
  const [selection, setSelection] = useState<Word | null>(null)
  const [step, setStep] = useState(0)
  const [answer, setAnswer] = useState<number | null>(null)
  const [earned, setEarned] = useState<number | null>(null)
  const started = useRef(Date.now())
  const words = useApp((state) => state.words)
  const completeStory = useApp((state) => state.completeStory)
  const known = [...glossary.values()].filter((word) => (words[word.id]?.correct ?? 0) > 0).length
  const companion = companionFor(story.companion)
  const question = story.questions[step]

  function advance() {
    if (answer !== question.answer || earned !== null) return
    if (step === story.questions.length - 1) {
      setSelection(null)
      setEarned(completeStory(story.id, Math.round((Date.now() - started.current) / 1000)) ? STORY_XP : 0)
      return
    }
    setStep(step + 1)
    setAnswer(null)
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"
      onKeyDown={(event) => { if (event.key === 'Escape') setSelection(null) }}>
      <article className="min-w-0 overflow-hidden rounded-3xl border-2 border-paper-3 bg-card">
        <header className="flex flex-wrap items-center gap-3 px-3 py-2 sm:px-5" style={{ backgroundColor: companion.color, color: companion.ink }}>
          <CompanionArt companion={companion} className="size-14 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold">Рассказчик · HSK {story.level}</p>
            <p className="font-display text-lg font-bold">{companion.name}</p>
          </div>
        </header>
        <div className="px-4 py-4 sm:px-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-ink-soft">Знакомые слова: {known} из {glossary.size}</p>
            <ReadAloud story={story} />
          </div>
          <div className="space-y-4">
            {story.paragraphs.map((paragraph, index) => (
              <p key={index} lang="zh-Hans" className="font-hanzi text-xl leading-10 sm:text-2xl">
                {storyTokens(paragraph).map((token, position) => {
                  const word = isStoryWord(token) ? glossary.get(token) : undefined
                  return word ? (
                    <button key={position} type="button" aria-pressed={selection?.id === word.id} onClick={() => setSelection(word)}
                      className="my-0.5 inline-flex min-h-10 min-w-8 items-center justify-center rounded-lg px-1 underline decoration-paper-3 decoration-dotted underline-offset-4 hover:bg-paper-2 aria-pressed:bg-ink aria-pressed:text-paper">
                      {token}
                    </button>
                  ) : <span key={position}>{token}</span>
                })}
              </p>
            ))}
          </div>
          {selection && <GlossaryCard key={selection.id} word={selection} close={() => setSelection(null)} />}
        </div>
      </article>
      <section aria-label="Понимание текста" className="rounded-3xl border-2 border-paper-3 bg-card p-4 sm:p-6">
        {earned !== null ? (
          <div role="status">
            <h2 className="font-display text-xl font-bold">История прочитана!</h2>
            <p className="my-3 text-ink-soft">{earned ? `+${earned} XP за верные ответы.` : 'За эту историю ты уже получил опыт.'}</p>
            <Link className="layout-back font-bold text-red" to={`/practice/reader?hsk=${story.level}`}>Другие истории →</Link>
          </div>
        ) : (
          <>
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-ink-soft">Вопрос {step + 1} из {story.questions.length}</p>
            <h2 className="mb-4 font-display text-xl font-bold">{question.prompt}</h2>
            <div className="grid gap-2">
              {question.options.map((option, index) => (
                <button key={option} type="button" aria-pressed={answer === index} disabled={answer === question.answer} onClick={() => {
                  setAnswer(index)
                  if (index === question.answer) sfx.correct()
                  else sfx.wrong()
                }}
                  className={clsx('min-h-11 rounded-xl border-2 px-3 py-2 text-left font-semibold', answer === index
                    ? answer === question.answer ? 'border-jade bg-jade-soft' : 'border-wrong bg-card'
                    : 'border-paper-3 bg-paper hover:border-ink')}>
                  {option}
                </button>
              ))}
            </div>
            {answer !== null && <p role="status" className="mt-3 text-sm text-ink-soft">{answer === question.answer ? 'Верно!' : 'Попробуй ещё раз. Подсказка есть в тексте.'}</p>}
            {answer === question.answer && (
              <Button className="mt-4" onClick={advance}>{step + 1 === story.questions.length ? 'Завершить' : 'Следующий вопрос'}</Button>
            )}
          </>
        )}
      </section>
    </div>
  )
}

function GlossaryCard({ word, close }: { word: Word; close: () => void }) {
  const added = useApp((state) => !!state.words[word.id])
  const addReviewWord = useApp((state) => state.addReviewWord)
  return (
    <aside aria-label="Словарь" className="fixed inset-x-4 bottom-[calc(var(--target-size)+1.5rem+env(safe-area-inset-bottom))] z-30 mx-auto max-w-sm rounded-2xl border-2 border-ink bg-card p-4 shadow-lg sm:inset-x-auto sm:right-6">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0" aria-live="polite">
          <p><span lang="zh-Hans" className="font-hanzi text-2xl font-bold">{word.hanzi}</span>{' '}<span className="text-sm font-semibold text-ink-soft">{word.pinyin}</span></p>
          <p className="mt-1 text-sm">{word.ru}</p>
        </div>
        <button type="button" className="grid size-11 shrink-0 place-items-center rounded-xl hover:bg-paper-2" aria-label="Закрыть словарь" onClick={close}><CloseIcon size={20} /></button>
      </div>
      {added ? <p className="mt-3 text-sm font-bold text-jade-dark" role="status">Уже в повторении</p> : (
        <Button variant="ink" className="mt-3" onClick={() => addReviewWord(word.id)}>В повторение</Button>
      )}
    </aside>
  )
}

function ReadAloud({ story }: { story: Story }) {
  const rate = useApp((state) => state.settings.speechRate)
  const available = useSyncExternalStore(onVoicesChanged, hasChineseVoice, () => false)
  const [playing, setPlaying] = useState(false)
  const request = useRef(0)
  useEffect(() => () => {
    if (request.current) window.speechSynthesis?.cancel()
    request.current = 0
  }, [])

  async function toggle() {
    const id = ++request.current
    if (playing) {
      window.speechSynthesis?.cancel()
      setPlaying(false)
      return
    }
    setPlaying(true)
    const text = storyText(story)
    await speak(text, rate, Math.max(15000, text.length * 800))
    if (request.current === id) setPlaying(false)
  }

  return (
    <button type="button" onClick={() => void toggle()} disabled={!available}
      className="flex min-h-11 items-center gap-2 rounded-xl border border-paper-3 bg-paper px-3 text-sm font-bold disabled:opacity-70">
      <SpeakerIcon size={18} />
      {playing ? 'Остановить чтение' : available ? 'Прослушать историю' : 'Нет китайского голоса'}
    </button>
  )
}
