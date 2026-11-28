import { toneOf } from './pinyin'
import { contour, scoreContour, type PitchFrame } from './pitch'

export function scorePhrase(frames: PitchFrame[], syllables: string[]) {
  if (!syllables.length) return []
  const voiced = frames.filter((f) => f.hz !== null)
  if (!voiced.length) return syllables.map(() => ({ points: [], result: null }))
  const first = voiced[0].t
  const last = voiced[voiced.length - 1].t
  const beat = (last - first) / syllables.length
  const breaks = syllables.slice(1).map((_, i) => {
    const center = first + (i + 1) * beat
    const candidates = frames.filter((f) => Math.abs(f.t - center) <= beat * .24)
    return candidates.reduce(
      (best, f) => f.level < best.level ? f : best,
      { t: center, level: Number.POSITIVE_INFINITY },
    ).t
  })
  return syllables.map((syllable, i) => {
    const points = contour(frames.filter((f) => f.t >= (breaks[i - 1] ?? first) && f.t < (breaks[i] ?? (last + 1))))
    const tone = toneOf(syllable)
    return { points, result: points.length >= 4 && tone < 5 ? scoreContour(points, tone) : null }
  })
}
