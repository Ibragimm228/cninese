export type PitchFrame = { t: number; hz: number | null; level: number }

type PitchWasm = { memory: WebAssembly.Memory; buffer(): number; capacity(): number; level(): number; detect_pitch(n: number, sampleRate: number): number }
let wasm: PitchWasm | null = null
let loading: Promise<void> | null = null

/** Loads the C++ pitch tracker (native/pitch.cpp); the TypeScript version below stays as the fallback. */
export function loadPitchWasm(): Promise<void> {
  loading ??= WebAssembly.instantiateStreaming(fetch(`${import.meta.env.BASE_URL}wasm/pitch.wasm`))
    .then(({ instance }) => { wasm = instance.exports as unknown as PitchWasm })
    .catch(() => {})
  return loading
}

export function detectPitch(buf: Float32Array, sampleRate: number): { hz: number | null; level: number } {
  if (!wasm || buf.length > wasm.capacity()) return detectPitchJs(buf, sampleRate)
  new Float32Array(wasm.memory.buffer, wasm.buffer(), buf.length).set(buf)
  const hz = wasm.detect_pitch(buf.length, sampleRate)
  return { hz: hz > 0 ? hz : null, level: wasm.level() }
}

function detectPitchJs(buf: Float32Array, sampleRate: number): { hz: number | null; level: number } {
  let rms = 0
  for (let i = 0; i < buf.length; i++) rms += buf[i] * buf[i]
  rms = Math.sqrt(rms / buf.length)
  if (rms < 0.012) return { hz: null, level: rms }
  const minLag = Math.floor(sampleRate / 500)
  const maxLag = Math.floor(sampleRate / 70)
  let best = -1
  let bestCorr = 0
  const n = buf.length - maxLag
  for (let lag = minLag; lag <= maxLag; lag++) {
    let c = 0
    let e1 = 0
    let e2 = 0
    for (let i = 0; i < n; i++) {
      c += buf[i] * buf[i + lag]
      e1 += buf[i] * buf[i]
      e2 += buf[i + lag] * buf[i + lag]
    }
    const norm = c / Math.sqrt(e1 * e2 || 1)
    if (norm > bestCorr) {
      bestCorr = norm
      best = lag
    }
  }
  if (bestCorr < 0.55 || best < 0) return { hz: null, level: rms }
  return { hz: sampleRate / best, level: rms }
}

export async function recordPitch(ms: number, onFrame: (f: PitchFrame) => void, signal?: AbortSignal): Promise<PitchFrame[]> {
  signal?.throwIfAborted()
  void loadPitchWasm()
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  })
  let ctx: AudioContext | undefined
  try {
    signal?.throwIfAborted()
    const audio = ctx = new AudioContext()
    const an = audio.createAnalyser()
    an.fftSize = 2048
    audio.createMediaStreamSource(stream).connect(an)
    const silence = audio.createGain()
    silence.gain.value = 0
    an.connect(silence).connect(audio.destination)
    const buf = new Float32Array(an.fftSize)
    const frames: PitchFrame[] = []
    const start = performance.now()
    await new Promise<void>((resolve) => {
      let frame = 0
      const stop = () => {
        cancelAnimationFrame(frame)
        clearTimeout(timer)
        signal?.removeEventListener('abort', stop)
        resolve()
      }
      const timer = setTimeout(stop, ms)
      signal?.addEventListener('abort', stop, { once: true })
      const tick = () => {
        an.getFloatTimeDomainData(buf)
        const f = { t: performance.now() - start, ...detectPitch(buf, audio.sampleRate) }
        frames.push(f)
        onFrame(f)
        frame = requestAnimationFrame(tick)
      }
      tick()
    })
    return frames
  } finally {
    stream.getTracks().forEach((track) => track.stop())
    void ctx?.close()
  }
}

/** Trim silence, convert to semitones relative to the speaker's median, normalise to 0..1 over time. */
export function contour(frames: PitchFrame[]): { x: number; y: number }[] {
  const voiced = frames.filter((f) => f.hz)
  if (voiced.length < 4) return []
  const t0 = voiced[0].t
  const t1 = voiced[voiced.length - 1].t || t0 + 1
  const semis = voiced.map((f) => 12 * Math.log2(f.hz! / 100))
  const sorted = [...semis].sort((a, b) => a - b)
  const med = sorted[Math.floor(sorted.length / 2)]
  const smooth = semis.map((_, i) => {
    const w = semis.slice(Math.max(0, i - 2), i + 3).sort((a, b) => a - b)
    return w[Math.floor(w.length / 2)]
  })
  return voiced.map((f, i) => ({ x: (f.t - t0) / (t1 - t0 || 1), y: Math.max(-1, Math.min(1, (smooth[i] - med) / 6)) }))
}

const REF: Record<number, (x: number) => number> = {
  1: () => 0.55,
  2: (x) => -0.35 + 0.95 * x,
  3: (x) => (x < 0.55 ? -0.2 - 0.6 * (x / 0.55) : -0.8 + 0.7 * ((x - 0.55) / 0.45)),
  4: (x) => 0.7 - 1.5 * x,
}

const halfThirdContour = (x: number) => -0.2 - 0.6 * Math.min(1, x / 0.55)
const toneContour = (tone: number, halfThird: boolean) => tone === 3 && halfThird ? halfThirdContour : REF[tone]

export function referenceContour(tone: number, n = 40, halfThird = false) {
  const f = toneContour(tone, halfThird) ?? (() => 0)
  return Array.from({ length: n }, (_, i) => ({ x: i / (n - 1), y: f(i / (n - 1)) }))
}

/** Classify a user contour by slope/shape; returns best-matching tone and a 0..100 score for the target. */
export function scoreContour(points: { x: number; y: number }[], target: number, halfThird = false) {
  if (points.length < 4) return { best: null as number | null, score: 0 }
  const errs = [1, 2, 3, 4].map((tone) => {
    const f = toneContour(tone, halfThird && target === 3)
    const pts = points.map((p) => p.y)
    const mean = pts.reduce((a, b) => a + b, 0) / pts.length
    const refMean = points.reduce((a, p) => a + f(p.x), 0) / points.length
    const e = points.reduce((a, p) => a + (p.y - mean - (f(p.x) - refMean)) ** 2, 0) / points.length
    return { tone, e }
  })
  errs.sort((a, b) => a.e - b.e)
  const tErr = errs.find((x) => x.tone === target)!.e
  return { best: errs[0].tone, score: Math.round(Math.max(0, Math.min(100, 100 - tErr * 160))) }
}
