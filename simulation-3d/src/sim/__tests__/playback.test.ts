import { describe, expect, it } from 'vitest'
import { initialPlayback, overallProgress, playbackReducer as r, type PlaybackState } from '../engine/playback'

const durations = [1000, 2000, 1000]
const tick = (s: PlaybackState, dt: number) => r(s, { type: 'tick', dt, durations })
const start = () => r(initialPlayback(3), { type: 'play' })

describe('moteur de lecture', () => {
  it('démarre en pause et n’avance pas sans lecture', () => {
    const s = initialPlayback(3)
    expect(tick(s, 500)).toEqual(s)
  })

  it('enchaîne les étapes en lecture', () => {
    let s = tick(start(), 500)
    expect(s).toMatchObject({ index: 0, progress: 0.5 })
    s = tick(s, 1000)
    expect(s.index).toBe(1)
    expect(s.progress).toBeCloseTo(0.25)
  })

  it('met en pause puis reprend au même point', () => {
    let s = r(tick(start(), 300), { type: 'pause' })
    s = tick(s, 5000)
    expect(s.progress).toBeCloseTo(0.3)
    s = tick(r(s, { type: 'play' }), 200)
    expect(s.progress).toBeCloseTo(0.5)
  })

  it('applique la vitesse ×2 et ×4', () => {
    const x2 = tick(r(start(), { type: 'speed', speed: 2 }), 250)
    const x4 = tick(r(start(), { type: 'speed', speed: 4 }), 125)
    expect(x2.progress).toBeCloseTo(0.5)
    expect(x4.progress).toBeCloseTo(0.5)
  })

  it('« étape suivante » en pause joue l’étape puis s’arrête', () => {
    let s = r(initialPlayback(3), { type: 'next' })
    expect(s).toMatchObject({ index: 1, progress: 0, mode: 'stepping' })
    s = tick(s, 5000)
    expect(s).toMatchObject({ index: 1, progress: 1, mode: 'paused' })
  })

  it('revient en arrière et saute à une étape', () => {
    let s = r(r(initialPlayback(3), { type: 'goto', index: 2 }), { type: 'prev' })
    expect(s.index).toBe(1)
    s = r(s, { type: 'goto', index: 99 })
    expect(s.index).toBe(2)
    s = r(s, { type: 'goto', index: -4 })
    expect(s.index).toBe(0)
  })

  it('termine le scénario puis recommence', () => {
    let s = tick(start(), 10_000)
    expect(s).toMatchObject({ index: 2, progress: 1, mode: 'paused', finished: true })
    expect(overallProgress(s, durations)).toBe(1)
    s = r(s, { type: 'restart' })
    expect(s).toMatchObject({ index: 0, progress: 0, mode: 'playing', finished: false })
  })

  it('relance depuis le début après la fin avec « lecture »', () => {
    const s = r(tick(start(), 10_000), { type: 'play' })
    expect(s).toMatchObject({ index: 0, progress: 0, mode: 'playing' })
  })

  it('calcule l’avancement global pondéré', () => {
    const s = { ...initialPlayback(3), index: 1, progress: 0.5 }
    expect(overallProgress(s, durations)).toBeCloseTo(0.5)
  })

  it('conserve la vitesse au chargement d’un autre scénario', () => {
    const s = r(r(start(), { type: 'speed', speed: 4 }), { type: 'load', stepCount: 7 })
    expect(s).toMatchObject({ speed: 4, stepCount: 7, index: 0, mode: 'paused' })
  })
})
