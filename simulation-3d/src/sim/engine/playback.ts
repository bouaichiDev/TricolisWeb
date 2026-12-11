/**
 * Lecture d'un scénario, sous forme de réducteur pur (testable sans DOM).
 *
 * - `playing` : enchaîne les étapes jusqu'à la fin ;
 * - `stepping` : joue l'étape courante puis se met en pause (étape
 *   suivante/précédente, clic sur la timeline pendant une pause) ;
 * - `paused` : figé.
 * `progress` (0 → 1) est l'avancement de l'animation de l'étape `index`.
 */
export type Mode = 'playing' | 'stepping' | 'paused'
export type Speed = 1 | 2 | 4

export interface PlaybackState {
  index: number
  progress: number
  mode: Mode
  speed: Speed
  stepCount: number
  finished: boolean
}

export type PlaybackAction =
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'toggle' }
  | { type: 'next' }
  | { type: 'prev' }
  | { type: 'goto'; index: number }
  | { type: 'restart' }
  | { type: 'speed'; speed: Speed }
  | { type: 'tick'; dt: number; durations: number[] }
  | { type: 'load'; stepCount: number }

export const initialPlayback = (stepCount: number): PlaybackState => ({
  index: 0, progress: 0, mode: 'paused', speed: 1, stepCount, finished: false,
})

const clampIndex = (s: PlaybackState, i: number) => Math.max(0, Math.min(i, s.stepCount - 1))

export function playbackReducer(s: PlaybackState, a: PlaybackAction): PlaybackState {
  switch (a.type) {
    case 'load':
      return { ...initialPlayback(a.stepCount), speed: s.speed }
    case 'play':
      if (s.finished) return { ...s, index: 0, progress: 0, mode: 'playing', finished: false }
      return { ...s, mode: 'playing' }
    case 'pause':
      return { ...s, mode: 'paused' }
    case 'toggle':
      return playbackReducer(s, { type: s.mode === 'playing' ? 'pause' : 'play' })
    case 'next':
      if (s.index >= s.stepCount - 1) return { ...s, progress: 1, mode: 'paused', finished: true }
      return { ...s, index: s.index + 1, progress: 0, mode: s.mode === 'playing' ? 'playing' : 'stepping', finished: false }
    case 'prev':
      return { ...s, index: clampIndex(s, s.index - 1), progress: 0, mode: s.mode === 'playing' ? 'playing' : 'stepping', finished: false }
    case 'goto':
      return { ...s, index: clampIndex(s, a.index), progress: 0, mode: s.mode === 'playing' ? 'playing' : 'stepping', finished: false }
    case 'restart':
      return { ...s, index: 0, progress: 0, mode: 'playing', finished: false }
    case 'speed':
      return { ...s, speed: a.speed }
    case 'tick':
      return tick(s, a.dt, a.durations)
  }
}

function tick(s: PlaybackState, dt: number, durations: number[]): PlaybackState {
  if (s.mode === 'paused' || s.stepCount === 0) return s
  let { index, progress } = s
  let budget = dt * s.speed
  while (budget > 0) {
    const duration = Math.max(durations[index] ?? 1, 1)
    const remaining = (1 - progress) * duration
    if (budget < remaining) {
      progress += budget / duration
      break
    }
    budget -= remaining
    if (s.mode === 'stepping') return { ...s, index, progress: 1, mode: 'paused' }
    if (index >= s.stepCount - 1) return { ...s, index, progress: 1, mode: 'paused', finished: true }
    index += 1
    progress = 0
  }
  return { ...s, index, progress }
}

/** Avancement global du scénario (0 → 1), pondéré par la durée des étapes. */
export function overallProgress(s: PlaybackState, durations: number[]): number {
  const total = durations.reduce((a, b) => a + b, 0)
  if (!total) return 0
  const done = durations.slice(0, s.index).reduce((a, b) => a + b, 0) + (durations[s.index] ?? 0) * s.progress
  return Math.min(done / total, 1)
}
