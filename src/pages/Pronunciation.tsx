import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../components/Button'
import { MicIcon, SpeakerIcon } from '../components/icons'
import { hskLevels, wordByHanzi } from '../data/curriculum'
import { pronunciation } from '../data/pronunciation'
import type { FoundationLevel } from '../data/types'
import { toneOf } from '../lib/pinyin'
import { recordPitch, referenceContour } from '../lib/pitch'
import { isHalfThird, pronunciationReviews, scorePhrase } from '../lib/pronunciation'
import { speak } from '../lib/speech'
import { useApp } from '../lib/store'

const toPath = (points: { x: number; y: number }[]) =>
  points.map((p, i) => `${i ? 'L' : 'M'}${8 + p.x * 164} ${47 - p.y * 38}`).join(' ')

export default function Pronunciation() {
  const [level, setLevel] = useState<FoundationLevel>(1)
  return (
    <main className="layout-page layout-focus layout-standalone">
      <Link to="/practice" className="layout-back text-sm font-bold text-ink-soft">← Практика</Link>
      <h1 className="page-title mb-5 mt-4">Произношение<span>.</span></h1>
      <p className="layout-lede mb-5 text-ink-2">Сравни мелодию своего голоса с эталоном. Оценка примерная: тренажёр слушает высоту тона, а не проверяет отдельные звуки.</p>
      <div role="group" aria-label="Уровень HSK" className="layout-tabs mb-6 flex flex-wrap gap-2">
        {hskLevels.map((choice) => (
          <button key={choice} type="button" aria-pressed={choice === level} onClick={() => setLevel(choice)}
            className={`rounded-full border border-paper-3 px-4 py-2 text-sm font-bold ${choice === level ? 'bg-ink text-paper' : 'bg-card'}`}>HSK {choice}</button>
        ))}
      </div>
      <PitchSession key={level} level={level} />
    </main>
  )
}

function PitchSession({ level }: { level: FoundationLevel }) {
  const [index, setIndex] = useState(0)
  const [result, setResult] = useState<ReturnType<typeof scorePhrase> | null>(null)
  const [recording, setRecording] = useState(false)
  const [message, setMessage] = useState('')
  const [saved, setSaved] = useState(false)
  const request = useRef<AbortController | null>(null)
  const supported = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof AudioContext !== 'undefined'
  const drills = pronunciation[level]
  const drill = drills[index]
  const syllables = (drill.spoken ?? drill.pinyin).split(' ')
  const clear = result?.every((item) => item.result !== null) ?? false
  const rate = useApp((s) => s.settings.speechRate)
  useEffect(() => () => request.current?.abort(), [])

  async function record() {
    if (request.current) return request.current.abort()
    const active = new AbortController()
    request.current = active
    setRecording(true)
    setResult(null)
    setMessage('')
    window.speechSynthesis?.cancel()
    try {
      const frames = await recordPitch(900 + syllables.length * 600, () => {}, active.signal)
      if (active.signal.aborted) return
      const analysis = scorePhrase(frames, syllables)
      setResult(analysis)
      if (analysis.some((item) => item.result === null)) setMessage('Не все слоги слышны. Повтори фразу чуть медленнее, с маленькими паузами между слогами.')
    } catch (error) {
      if (!active.signal.aborted) setMessage(error instanceof DOMException && error.name === 'NotAllowedError'
        ? 'Доступ к микрофону запрещён. Разреши его в настройках сайта или послушай эталон.'
        : 'Микрофон недоступен. Проверь устройство или продолжай без записи.')
    } finally {
      if (!active.signal.aborted) setRecording(false)
      if (request.current === active) request.current = null
    }
  }

  function goNext() {
    if (recording) return
    if (clear && !saved && result) {
      const store = useApp.getState()
      const hits = result.map((item, i) => item.result?.best === toneOf(syllables[i]) && item.result.score >= 65)
      for (const { word: text, ok } of pronunciationReviews(drill.hanzi, drill.words, hits)) {
        const word = wordByHanzi.get(text)
        if (word) store.recordWord(word.id, ok)
      }
      hits.forEach((ok, i) => store.recordTone(toneOf(syllables[i]), ok))
    }
    if (index === drills.length - 1) {
      setSaved(true)
      return
    }
    setIndex(index + 1)
    setResult(null)
    setMessage('')
  }

  return (
    <section className="rounded-3xl border-2 border-paper-3 bg-card p-4 sm:p-7">
      <p className="text-sm font-semibold text-ink-soft">Задание {index + 1} / {drills.length}</p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-hanzi text-4xl font-bold sm:text-6xl">{drill.hanzi}</h2>
          <p className="mt-2 text-lg">{drill.pinyin} · {drill.ru}</p>
          {drill.spoken && <p className="mt-1 text-sm text-ink-soft">В этой фразе произносим: {drill.spoken}</p>}
        </div>
        <Button variant="sky" disabled={recording} onClick={() => void speak(drill.hanzi, rate * .8)}><SpeakerIcon size={18} /> Эталон</Button>
      </div>
      <p className="mb-2 mt-6 text-xs font-bold uppercase tracking-wide text-ink-soft"><span className="text-sky">Эталон</span> / <span className="text-ink">твой голос</span></p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {syllables.map((syllable, i) => {
          const tone = toneOf(syllable)
          const block = result?.[i]
          return (
            <div key={i} className="min-w-0 rounded-xl border border-paper-3 bg-paper p-2">
              <p className="flex flex-wrap justify-between gap-1 text-sm font-semibold"><span>{syllable} · {tone}</span><span>{block?.result ? `${block.result.score}%` : block ? '—' : ''}</span></p>
              <svg viewBox="0 0 180 94" className="w-full" aria-hidden="true">
                <path d="M8 47h164" className="stroke-paper-3" />
                <path d={toPath(referenceContour(tone, 40, isHalfThird(syllables, i)))} className="stroke-sky" fill="none" strokeWidth="8" opacity=".55" strokeLinecap="round" />
                {!!block?.points.length && <path d={toPath(block.points)} className="stroke-ink" fill="none" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />}
              </svg>
            </div>
          )
        })}
      </div>
      <p className="mt-5 min-h-6 text-sm text-ink-2" role="status">
        {recording ? 'Запись… произнеси всю фразу.' : saved ? 'Сессия завершена.' : !supported ? 'Запись недоступна. Эталоны и разбор тонов можно смотреть без микрофона.' : message || 'Произнеси фразу один раз, в комфортном темпе.'}
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Button variant={recording ? 'wrong' : 'ink'} disabled={!supported || saved}
          onClick={() => { if (recording) { request.current?.abort(); request.current = null; setRecording(false) } else void record() }}><MicIcon size={18} /> {recording ? 'Отмена' : result ? 'Записать снова' : 'Записать'}</Button>
        {saved ? <Button variant="jade" onClick={() => { setResult(null); setMessage(''); setIndex(0); setSaved(false) }}>Ещё раз</Button>
          : <Button variant="jade" disabled={recording} onClick={goNext}>{clear ? 'Сохранить' : 'Пропустить'} {index + 1 === drills.length ? 'и завершить' : 'и дальше'}</Button>}
      </div>
    </section>
  )
}
