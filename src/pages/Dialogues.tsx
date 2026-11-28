import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../components/Button'
import { Companion3D, type Companion3DHandle } from '../components/Companion3D'
import { MicIcon } from '../components/icons'
import { SpeakButton } from '../components/SpeakButton'
import { companionFor } from '../data/companions'
import { hskLevels } from '../data/curriculum'
import { dialogues, dialogueReactions, type Dialogue } from '../data/dialogues'
import type { HskLevel } from '../data/types'
import { canRecognize, listenOnce, matchesSpeech } from '../lib/recognition'
import { useApp } from '../lib/store'

export default function Dialogues() {
  const [level, setLevel] = useState<HskLevel>(1)
  const [scene, setScene] = useState<Dialogue | null>(null)
  return (
    <main className="layout-page layout-wide layout-standalone">
      <Link to="/practice" className="layout-back text-sm font-bold text-ink-soft">← Практика</Link>
      <h1 className="page-title mb-5 mt-4">Мини-диалоги<span>.</span></h1>
      {scene ? <Scene key={scene.id} scene={scene} exit={() => setScene(null)} /> : (
        <>
          <div role="group" aria-label="Уровень HSK" className="layout-tabs mb-6 flex flex-wrap gap-2">
            {hskLevels.map((choice) => (
              <button key={choice} type="button" aria-pressed={choice === level} onClick={() => setLevel(choice)}
                className={`rounded-full border border-paper-3 px-4 py-2 text-sm font-bold ${choice === level ? 'bg-ink text-paper' : 'bg-card'}`}>HSK {choice}</button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {dialogues.filter((item) => item.level === level).map((item, i) => (
              <button key={item.id} type="button" onClick={() => setScene(item)}
                className="row-card rounded-2xl border-2 border-paper-3 bg-card p-5 text-left">
                <span className="text-xs font-black uppercase tracking-widest text-ink-soft">Сцена 0{i + 1}</span>
                <span className="mt-2 block font-display text-2xl font-bold">{item.title}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </main>
  )
}

function Scene({ scene, exit }: { scene: Dialogue; exit: () => void }) {
  const id = useApp((s) => s.companionId)
  const companion = companionFor(id)
  const reactions = dialogueReactions[companion.id]
  const actor = useRef<Companion3DHandle>(null)
  const request = useRef<ReturnType<typeof listenOnce> | null>(null)
  const [step, setStep] = useState(0)
  const [outcome, setOutcome] = useState<'right' | 'wrong' | null>(null)
  const [listening, setListening] = useState(false)
  const [message, setMessage] = useState('')
  const current = scene.turns[step]
  const canSpeak = canRecognize()
  useEffect(() => () => { const active = request.current; request.current = null; active?.stop() }, [])

  const stop = () => {
    const active = request.current
    request.current = null
    active?.stop()
    setListening(false)
  }

  function answer(ok: boolean) {
    setMessage('')
    setOutcome(ok ? 'right' : 'wrong')
    actor.current?.react(ok ? 'happy' : 'sad', ok && step === scene.turns.length - 1)
  }

  async function listen() {
    if (request.current) return stop()
    window.speechSynthesis?.cancel()
    const active = listenOnce()
    request.current = active
    setListening(true)
    setMessage('')
    const heard = await active.result
    if (request.current !== active) return
    request.current = null
    setListening(false)
    if (heard.error) {
      setMessage(heard.error === 'denied' ? 'Доступ к микрофону запрещён. Выбери реплику ниже.'
        : heard.error === 'silent' ? 'Ничего не расслышал. Повтори или выбери реплику.'
          : 'Распознавание недоступно. Выбери реплику ниже.')
      return
    }
    const target = current.replies[current.correct]
    answer(matchesSpeech(heard.alternatives, target.hanzi, target.pinyin))
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-2xl font-bold">{scene.title}</h2>
        <button type="button" onClick={exit} className="layout-target text-sm font-bold text-ink-soft underline underline-offset-4">К списку сцен</button>
      </div>
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="relative flex min-h-36 flex-col overflow-hidden rounded-2xl border-2 border-paper-3 bg-paper-2 p-4 md:min-h-80">
          <p className="z-10 w-fit rounded-full border border-paper-3 bg-card px-3 py-1 text-xs font-bold">{companion.name}</p>
          <span aria-hidden="true" className="pointer-events-none absolute right-4 top-2 font-brush text-7xl opacity-15">{companion.glyph}</span>
          <Companion3D ref={actor} ids={[companion.id]} className="absolute inset-x-0 bottom-0 h-full w-full" interactive={false} lite />
        </div>
        {!current ? (
          <section className="rounded-2xl border-2 border-paper-3 bg-card p-5">
            <h3 className="font-display text-2xl font-bold">Сцена завершена</h3>
            <p className="my-4 text-sm text-ink-soft">Ты ответил на все реплики.</p>
            <div className="flex flex-wrap gap-3">
              <Button onClick={() => { setStep(0); setOutcome(null) }}>Повторить</Button>
              <Button variant="paper" onClick={exit}>Другой диалог</Button>
            </div>
          </section>
        ) : (
          <section className="min-w-0 rounded-2xl border-2 border-paper-3 bg-card p-4 sm:p-5">
            <p className="mb-2 text-xs font-bold uppercase tracking-widest text-ink-soft">Кадр {step + 1} / {scene.turns.length}</p>
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <p lang="zh-CN" className="font-hanzi text-2xl font-bold">{current.prompt.hanzi}</p>
                <p className="mt-1 text-sm font-semibold">{current.prompt.pinyin}</p>
                <p className="text-sm text-ink-soft">{current.prompt.ru}</p>
              </div>
              <SpeakButton size="sm" text={current.prompt.hanzi} />
            </div>
            {outcome && (
              <div className="mt-3 rounded-xl border border-paper-3 bg-paper p-3">
                <div className="flex items-start justify-between gap-2">
                  <div role="status">
                    <p><strong lang="zh-CN">{reactions[outcome].hanzi}</strong> <span className="text-sm">{reactions[outcome].pinyin}</span></p>
                    <p className="text-sm text-ink-soft">{reactions[outcome].ru} {outcome === 'wrong' && current.hint}</p>
                  </div>
                  <SpeakButton size="sm" text={reactions[outcome].hanzi} />
                </div>
              </div>
            )}
            {outcome === 'right' ? (
              <Button className="mt-4" variant="jade" onClick={() => { setOutcome(null); setStep(step + 1) }}>
                {step + 1 < scene.turns.length ? 'Следующая реплика' : 'Завершить сцену'}
              </Button>
            ) : (
              <>
                <div className="mt-4 grid gap-2">
                  {current.replies.map((reply, i) => (
                    <button key={reply.hanzi} type="button" onClick={() => { stop(); answer(i === current.correct) }}
                      className="row-card rounded-xl border-2 border-paper-3 bg-paper px-3 py-2 text-left">
                      <span lang="zh-CN" className="block font-hanzi text-base font-bold">{reply.hanzi}</span>
                      <span className="block text-sm">{reply.pinyin} · {reply.ru}</span>
                    </button>
                  ))}
                </div>
                {canSpeak && <Button className="mt-3" variant="ink" onClick={() => void listen()}><MicIcon size={18} /> {listening ? 'Отменить запись' : 'Произнести реплику'}</Button>}
                {(message || listening || !canSpeak) && <p className="mt-3 text-sm text-ink-soft" role="status">{listening ? 'Слушаю…' : message || 'Распознавание речи недоступно в этом браузере.'}</p>}
              </>
            )}
          </section>
        )}
      </div>
    </>
  )
}
