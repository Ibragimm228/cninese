import { useApp } from './store'

let ctx: AudioContext | null = null
function ac() {
  if (!ctx) {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!C) return null
    ctx = new C()
  }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
  return ctx
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'sine', gain = 0.18) {
  const c = ac()
  if (!c) return
  const o = c.createOscillator()
  const g = c.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, c.currentTime + start)
  g.gain.setValueAtTime(0, c.currentTime + start)
  g.gain.linearRampToValueAtTime(gain, c.currentTime + start + 0.015)
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur)
  o.connect(g).connect(c.destination)
  o.start(c.currentTime + start)
  o.stop(c.currentTime + start + dur + 0.05)
}

export const feedbackAllowed = (enabled: boolean, reducedMotion: boolean) => enabled && !reducedMotion
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const enabled = () => feedbackAllowed(useApp.getState().settings.sound, reduced())
function pulse(ms: number) {
  if (feedbackAllowed(useApp.getState().settings.haptics ?? true, reduced())) navigator.vibrate?.(ms)
}

export const sfx = {
  correct() {
    pulse(12)
    if (!enabled()) return
    tone(660, 0, 0.10, 'sine', 0.05)
    tone(880, 0.055, 0.14, 'sine', 0.04)
  },
  wrong() {
    pulse(22)
    if (!enabled()) return
    tone(294, 0, 0.08, 'sine', 0.04)
    tone(247, 0.055, 0.13, 'sine', 0.035)
  },
  tap() {
    if (!enabled()) return
    tone(660, 0, 0.06, 'sine', 0.025)
  },
  complete() {
    if (!enabled()) return
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5]
    notes.forEach((n, i) => tone(n, i * 0.06, 0.23, 'sine', 0.045))
  },
  combo() {
    if (!enabled()) return
    tone(880, 0, 0.08, 'sine', 0.04)
    tone(1175, 0.05, 0.13, 'sine', 0.035)
  },
}
