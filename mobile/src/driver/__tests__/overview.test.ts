import type { StopView } from '@/driver/delivery/types'
import type { TruckInventory } from '@/driver/returns/types'
import { loadingCounters, pickActiveTour, stopProgress, tourCounters, tourPhase } from '@/driver/tours/overview'
import type { DriverTourView } from '@/driver/tours/repository'
import type { Referentials } from '@/offline/transport'

const referentials = {
  statuses: [], transitions: [],
  settings: {
    loading: { ready: 'prepared', loaded: 'loaded' }, preparation: { pending: 'pending', ready: 'prepared' },
    delivery: { delivered: 'delivered', outcomes: ['delivered', 'refused', 'not_delivered'] },
    completion: { target: 'completed', closedStops: ['completed', 'skipped'] },
    returns: { returnable: ['loaded', 'refused', 'not_delivered'], unloaded: 'unloaded', returned: 'returned', departedTourStatuses: ['in_progress'], terminalTourStatuses: ['completed', 'cancelled'] },
  },
} as unknown as Referentials

const tour = (id: string, patch: Partial<DriverTourView> = {}) => ({ id, number: id, date: '2026-11-04', status: 'planned', departing: false, closing: false, lines: [], actualStartAt: null, ...patch }) as unknown as DriverTourView
const TODAY = '2026-11-04'

describe('la phase d’une tournée', () => {
  it.each([
    ['à charger', tour('a'), 'toLoad'],
    ['départ écrit sur l’appareil', tour('a', { departing: true }), 'onRoad'],
    ['partie', tour('a', { actualStartAt: '2026-11-04T07:00:00Z' }), 'onRoad'],
    ['statut qui dit partie', tour('a', { status: 'in_progress' }), 'onRoad'],
    ['retour seul, même terminée', tour('a', { status: 'completed', returnOnly: true }), 'returnOnly'],
    ['terminée', tour('a', { status: 'completed', actualStartAt: '2026-11-04T07:00:00Z' }), 'finished'],
  ])('%s', (_name, subject, phase) => {
    expect(tourPhase(subject, referentials)).toBe(phase)
  })
})

describe('la tournée à continuer', () => {
  it('celle qui roule d’abord, puis celle du jour à charger, puis un retour à finir ; jamais une terminée', () => {
    const road = tour('road', { status: 'in_progress', date: '2026-11-03' })
    const today = tour('today')
    const old = tour('old', { date: '2026-11-01' })
    const back = tour('back', { status: 'completed', returnOnly: true })
    const done = tour('done', { status: 'completed' })

    expect(pickActiveTour([done, back, old, today, road], referentials, TODAY)?.id).toBe('road')
    expect(pickActiveTour([done, back, old, today], referentials, TODAY)?.id).toBe('today')
    expect(pickActiveTour([done, back, old], referentials, TODAY)?.id).toBe('old')
    expect(pickActiveTour([done, back], referentials, TODAY)?.id).toBe('back')
    expect(pickActiveTour([done], referentials, TODAY)).toBeNull()
  })
})

describe('l’avancement des arrêts', () => {
  const stop = (sequence: number, status: string, waiting: StopView['waiting'] = null) => ({ id: `s${sequence}`, sequence, status, waiting }) as unknown as StopView

  it('sépare ce que le serveur a et ce qui attend l’envoi, et donne l’arrêt suivant', () => {
    expect(stopProgress([stop(1, 'completed'), stop(2, 'arrived', 'complete'), stop(3, 'pending'), stop(4, 'pending')], referentials)).toMatchObject({ total: 4, done: 1, waiting: 1, next: { id: 's3' } })
    expect(stopProgress([stop(1, 'skipped')], referentials)).toMatchObject({ total: 1, done: 1, waiting: 0, next: null })
  })

  it('sans règle servie, rien n’est déclaré terminé', () => {
    expect(stopProgress([stop(1, 'completed')], null)).toMatchObject({ total: 1, done: 0, next: { id: 's1' } })
  })
})

describe('les colis du tableau de bord', () => {
  const line = (shown: string, pending = false, extra: Record<string, unknown> = {}) => ({ shown, pending, ...extra }) as never
  const inventory = {
    lines: [line('loaded'), line('loaded', true), line('delivered'), line('refused'), line('not_delivered', true), line('unloaded'), line('loaded', false, { custody: 'stranded' })],
    groups: { toReturn: [line('refused'), line('not_delivered', true)], toDeliver: [], exceptions: [], unloaded: [], returned: [] },
    delivered: 1, remaining: [], stranded: [], codes: { loaded: 'loaded', delivered: 'delivered' },
  } as unknown as TruckInventory

  it('compte chargés, livrés, non livrés, à retourner, et ce qui attend l’envoi ; jamais un colis resté chez le précédent', () => {
    expect(tourCounters(inventory, referentials)).toEqual({ loaded: 2, delivered: 1, notDelivered: 2, toReturn: 2, pending: 2 })
  })
})

describe('les compteurs du chargement', () => {
  const line = (shown: string, extra: Record<string, unknown> = {}) => ({ shown, local: null, ...extra })
  const conflict = { kind: 'conflict', operationId: 'x', proposed: 'loaded', server: {}, message: null }

  it('chargés, manquants, en anomalie, sans compter ce qui est resté chez le précédent ni ce qui est déjà livré', () => {
    const subject = tour('a', { lines: [line('loaded'), line('prepared'), line('pending'), line('damaged'), line('pending', { local: conflict }), line('loaded', { custody: 'stranded' }), line('delivered'), line('returned')] as never })

    expect(loadingCounters(subject, referentials)).toEqual({ loaded: 1, missing: 2, anomalies: 2, stranded: 1 })
  })

  it('sans référentiel, seul un refus local dit l’anomalie', () => {
    const subject = tour('a', { lines: [line('damaged'), line('pending', { local: conflict })] as never })

    expect(loadingCounters(subject, null)).toEqual({ loaded: 0, missing: 1, anomalies: 1, stranded: 0 })
  })
})
