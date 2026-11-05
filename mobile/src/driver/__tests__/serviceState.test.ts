import { serviceState } from '@/driver/delivery/serviceState'
import type { ServiceView } from '@/driver/delivery/types'
import type { Referentials } from '@/offline/transport'

const referentials = {
  statuses: [],
  transitions: [
    { source: 'order_service', from: 'planned', to: 'failed' },
    { source: 'order_service', from: 'planned', to: 'in_progress' },
    { source: 'order_service', from: 'in_progress', to: 'completed' },
  ],
  settings: { delivery: { serviceStarted: 'in_progress', serviceFinal: ['completed', 'failed'] } },
} as unknown as Referentials

const service = (patch: Partial<ServiceView> = {}) => ({
  id: 'S', status: 'planned', timed: true, execution: null, pendingStart: null, pendingEnd: null, pendingStatus: null, proof: null, refused: null, pendingClaims: 0, claimRefused: null, ...patch,
}) as ServiceView

const state = (subject: ServiceView, context: Partial<Parameters<typeof serviceState>[1]> = {}) =>
  serviceState(subject, { reached: true, locked: false, referentials, outcomes: ['completed', 'failed'], ...context })

describe('l’action principale d’une prestation', () => {
  it('démarrer, tant qu’elle ne l’est pas', () => {
    expect(state(service())).toMatchObject({ main: 'start', shown: 'planned', offered: ['failed'] })
  })

  it('pas avant d’être arrivé', () => {
    expect(state(service(), { reached: false })).toMatchObject({ main: null, canClose: false, noOutcome: false })
  })

  it('terminer, une fois démarrée, hors ligne compris ; le statut suit le référentiel', () => {
    expect(state(service({ pendingStart: '2026-11-04T08:00:00Z' }))).toMatchObject({ main: 'end', shown: 'in_progress', startedAt: '2026-11-04T08:00:00Z', offered: ['completed'] })
    expect(state(service({ execution: { startedAt: '2026-11-04T08:00:00Z', endedAt: null, durationMinutes: null } }))).toMatchObject({ main: 'end' })
  })

  it('terminer reste proposé hors de l’arrêt, pas pendant une clôture', () => {
    const started = service({ execution: { startedAt: '2026-11-04T08:00:00Z', endedAt: null, durationMinutes: null } })

    expect(state(started, { reached: false }).main).toBe('end')
    expect(state(started, { locked: true, reached: false }).main).toBeNull()
  })

  it('l’issue ensuite, une fois terminée ou sans chronométrage', () => {
    expect(state(service({ timed: false }))).toMatchObject({ main: 'close', canClose: true })
    expect(state(service({ status: 'in_progress', execution: { startedAt: '2026-11-04T08:00:00Z', endedAt: '2026-11-04T08:30:00Z', durationMinutes: 30 } }))).toMatchObject({ main: 'close', duration: 30 })
  })

  it('rien à faire sur une prestation finale', () => {
    expect(state(service({ status: 'completed' }))).toMatchObject({ final: true, main: null, canClose: false })
  })

  it('une issue en attente d’envoi ferme le choix', () => {
    expect(state(service({ timed: false, pendingStatus: 'failed' }))).toMatchObject({ shown: 'failed', main: null, canClose: false, noOutcome: false })
  })

  it('dit quand aucune issue n’est configurée', () => {
    expect(state(service({ timed: false, status: 'unknown' }))).toMatchObject({ canClose: false, noOutcome: true })
  })

  it('calcule la durée réelle des heures de l’appareil tant que le serveur ne l’a pas donnée', () => {
    expect(state(service({ pendingStart: '2026-11-04T08:00:00Z', pendingEnd: '2026-11-04T08:45:00Z' })).duration).toBe(45)
  })
})
