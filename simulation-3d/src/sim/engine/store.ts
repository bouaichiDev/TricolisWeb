/**
 * Horloge de lecture : applique le réducteur à chaque image (requestAnimationFrame).
 *
 * La scène 3D lit `store.state` directement dans sa boucle de rendu ;
 * l'interface s'abonne via `usePlayback(selector)` et ne se redessine que
 * lorsque la valeur sélectionnée change.
 */
import { useSyncExternalStore } from 'react'
import { initialPlayback, playbackReducer, type PlaybackAction, type PlaybackState } from './playback'

export class PlaybackStore {
  state: PlaybackState
  private durations: number[] = []
  private listeners = new Set<() => void>()
  private raf = 0
  private last = 0

  constructor(stepCount = 0) {
    this.state = initialPlayback(stepCount)
  }

  load(durations: number[], autoplay = false) {
    this.durations = durations
    this.state = playbackReducer(this.state, { type: 'load', stepCount: durations.length })
    if (autoplay) this.state = playbackReducer(this.state, { type: 'play' })
    this.emit()
    this.ensureLoop()
  }

  dispatch = (action: PlaybackAction) => {
    this.state = playbackReducer(this.state, action)
    this.emit()
    this.ensureLoop()
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }

  private emit() {
    for (const fn of this.listeners) fn()
  }

  private ensureLoop() {
    if (this.raf || this.state.mode === 'paused' || typeof requestAnimationFrame === 'undefined') return
    this.last = performance.now()
    const loop = (now: number) => {
      // Plafond : évite un saut après un onglet en arrière-plan, sans ralentir les machines lentes.
      const dt = Math.min(now - this.last, 250)
      this.last = now
      this.state = playbackReducer(this.state, { type: 'tick', dt, durations: this.durations })
      this.emit()
      this.raf = this.state.mode === 'paused' ? 0 : requestAnimationFrame(loop)
    }
    this.raf = requestAnimationFrame(loop)
  }

  dispose() {
    if (this.raf) cancelAnimationFrame(this.raf)
    this.raf = 0
    this.listeners.clear()
  }
}

export function usePlayback<T>(store: PlaybackStore, selector: (s: PlaybackState) => T): T {
  return useSyncExternalStore(store.subscribe, () => selector(store.state), () => selector(store.state))
}
