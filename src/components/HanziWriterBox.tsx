import HanziWriter from 'hanzi-writer'
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'

export type HanziWriterHandle = { animate: () => void; quiz: () => void; demo: () => void; hint: (stroke: number) => void }

type StrokeAttempt = {
  isBackwards: boolean
  strokeNum: number
  mistakesOnStroke: number
  drawnPath: { pathString: string }
}

type Props = {
  char: string
  size?: number
  mode?: 'animate' | 'quiz' | 'static'
  loop?: boolean
  color?: string
  showGrid?: boolean
  onQuizComplete?: (mistakes: number) => void
  onMistake?: (stroke: StrokeAttempt) => void
  onCorrectStroke?: (stroke: StrokeAttempt) => void
  onReady?: (count: number) => void
  onError?: () => void
  showOutline?: boolean
  ref?: Ref<HanziWriterHandle>
}

export function HanziWriterBox({
  char,
  size = 240,
  mode = 'animate',
  loop = false,
  color = '#121110',
  showGrid = true,
  onQuizComplete,
  onMistake,
  onCorrectStroke,
  onReady,
  onError,
  showOutline = true,
  ref,
}: Props) {
  const el = useRef<HTMLDivElement>(null)
  const writer = useRef<HanziWriter | null>(null)
  const [error, setError] = useState(false)
  const cbs = useRef({ onQuizComplete, onMistake, onCorrectStroke, onReady, onError })
  cbs.current = { onQuizComplete, onMistake, onCorrectStroke, onReady, onError }
  const quizOptions = useRef({
    acceptBackwardsStrokes: false,
    onMistake: (stroke: StrokeAttempt) => cbs.current.onMistake?.(stroke),
    onCorrectStroke: (stroke: StrokeAttempt) => cbs.current.onCorrectStroke?.(stroke),
    onComplete: (summary: { totalMistakes: number }) => cbs.current.onQuizComplete?.(summary.totalMistakes),
  })

  useEffect(() => {
    const target = el.current
    if (!target) return
    let active = true
    target.innerHTML = ''
    setError(false)
    const w = HanziWriter.create(target, char, {
      width: size,
      height: size,
      padding: size * 0.06,
      strokeColor: color,
      radicalColor: '#e63b2e',
      outlineColor: '#e0d7c5',
      drawingColor: '#121110',
      highlightColor: '#22a06b',
      drawingWidth: Math.max(14, size / 14),
      strokeAnimationSpeed: 1.1,
      delayBetweenStrokes: 180,
      showOutline,
      showCharacter: mode !== 'quiz',
      showHintAfterMisses: 2,
      highlightOnComplete: true,
      onLoadCharDataSuccess: (data) => { if (active) cbs.current.onReady?.(data.strokes.length) },
      onLoadCharDataError: () => {
        if (!active) return
        setError(true)
        cbs.current.onError?.()
      },
    })
    writer.current = w
    if (mode === 'animate') {
      if (loop) void w.loopCharacterAnimation()
      else void w.animateCharacter()
    }
    if (mode === 'quiz') {
      void w.quiz(quizOptions.current).catch(() => {})
    }
    return () => {
      active = false
      w.cancelQuiz()
      writer.current = null
      target.innerHTML = ''
    }
  }, [char, size, mode, loop, color, showOutline])

  useImperativeHandle(ref, () => {
    const quiz = () => {
      void writer.current?.hideCharacter().catch(() => {})
      void writer.current?.quiz(quizOptions.current).catch(() => {})
    }
    return {
      animate: () => void writer.current?.animateCharacter(),
      quiz,
      hint: (stroke) => void writer.current?.highlightStroke(stroke).catch(() => {}),
      demo: () => {
        const w = writer.current
        if (!w) return
        w.cancelQuiz()
        void w.animateCharacter().then(() => {
          setTimeout(() => { if (writer.current === w) quiz() }, 500)
        }).catch(() => {})
      },
    }
  })

  return (
    <div className="relative" style={{ width: size, height: size }}>
      {showGrid && (
        <svg className="pointer-events-none absolute inset-0" width={size} height={size} aria-hidden>
          <rect x="1" y="1" width={size - 2} height={size - 2} fill="none" stroke="#e0d7c5" strokeWidth="2" rx="10" />
          <path
            d={`M0 0 L${size} ${size} M${size} 0 L0 ${size} M${size / 2} 0 V${size} M0 ${size / 2} H${size}`}
            stroke="#e0d7c5"
            strokeDasharray="6 6"
            strokeWidth="1.2"
          />
        </svg>
      )}
      <div ref={el} className="relative touch-none" />
      {error && (
        <div className="absolute inset-0 grid place-items-center font-hanzi text-ink" style={{ fontSize: size * 0.7 }}>
          {char}
        </div>
      )}
    </div>
  )
}
