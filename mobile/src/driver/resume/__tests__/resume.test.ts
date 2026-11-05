import type { Referentials } from '@/offline/transport'

import type { ServiceView, StopView } from '../../delivery/types'
import { chronoReading } from '../chrono'
import type { ActivityDraft } from '../drafts'
import { activityHref, bootTarget, resumePlan } from '../resumable'

const service = (patch: Partial<ServiceView> = {}): ServiceView => ({
  id: 'S1', number: null, name: 'Montage', status: 'planned', requestedFrom: null, requestedTo: null, instructions: null, contacts: [], timed: true, execution: null,
  pendingStatus: null, pendingStart: null, pendingEnd: null, proof: null, refused: null, pendingClaims: 0, claimRefused: null, ...patch,
})
const stop = (services: ServiceView[], id = 'ST1'): StopView => ({ id, tourId: 'T1', sequence: 1, status: 'arrived', address: { name: 'Client' }, services, lines: [] }) as unknown as StopView
const tours = (...stops: StopView[]) => [{ tourId: 'T1', tourNumber: 'T-MOI', stops }]
const draft = (patch: Partial<ActivityDraft> = {}): ActivityDraft => ({ kind: 'execution', serviceId: 'S1', tourId: 'T1', stopId: 'ST1', orderId: null, step: null, data: {}, updatedAt: '2026-11-05T10:00:00Z', ...patch })
const referentials = { settings: { delivery: { serviceFinal: ['done'] } } } as unknown as Referentials

describe('ce qu’il y a à reprendre', () => {
  it('une prestation commencée hors ligne, pas encore envoyée : provisoire, avec son début', () => {
    const plan = resumePlan(tours(stop([service({ pendingStart: '2026-11-05T09:00:00Z' })])), [], referentials)

    expect(plan.activities).toHaveLength(1)
    expect(plan.activities[0]).toMatchObject({ serviceId: 'S1', startedAt: '2026-11-05T09:00:00Z', provisional: true, sheet: null })
  })

  it('une prestation confirmée par le serveur n’est plus provisoire', () => {
    const plan = resumePlan(tours(stop([service({ execution: { startedAt: '2026-11-05T09:00:00Z', endedAt: null, durationMinutes: null } as never })])), [], referentials)

    expect(plan.activities[0].provisional).toBe(false)
  })

  it('finie depuis un autre appareil, ou dans un état final : rien à reprendre', () => {
    const ended = service({ execution: { startedAt: '2026-11-05T09:00:00Z', endedAt: '2026-11-05T10:00:00Z', durationMinutes: 60 } as never })
    const closed = service({ id: 'S2', pendingStart: '2026-11-05T09:00:00Z', status: 'done' })

    expect(resumePlan(tours(stop([ended, closed])), [], referentials).activities).toEqual([])
  })

  it('un formulaire laissé ouvert se rouvre, sur la prestation en cours', () => {
    const plan = resumePlan(tours(stop([service({ pendingStart: '2026-11-05T09:00:00Z' })])), [draft()], referentials)

    expect(plan.activities[0].sheet).toBe('execution')
    expect(activityHref(plan.activities[0])).toBe('/driver/stop/ST1?tour=T1&service=S1&sheet=execution')
  })

  it('un formulaire ouvert sans prestation en cours (preuve) se rouvre aussi', () => {
    const plan = resumePlan(tours(stop([service({ timed: false })])), [draft({ kind: 'proof' })], referentials)

    expect(plan.activities[0]).toMatchObject({ startedAt: null, sheet: 'proof' })
  })

  it('arrêt brutal juste après l’enregistrement : le brouillon sans objet ne rejoue pas le geste', () => {
    const plan = resumePlan(tours(stop([service({ pendingStart: '2026-11-05T09:00:00Z', pendingEnd: '2026-11-05T09:30:00Z' })])), [draft()], referentials)

    expect(plan.activities).toEqual([])
    expect(plan.settled).toHaveLength(1)
  })

  it('une prestation réaffectée ailleurs : le brouillon reste, à part, et n’interrompt pas l’arrivée', () => {
    const plan = resumePlan(tours(stop([])), [draft({ serviceId: 'AILLEURS' })], referentials)

    expect(plan.stale).toHaveLength(1)
    expect(plan.activities).toEqual([])
    expect(bootTarget(plan)).toBeNull()
  })

  it('une seule activité : directement son écran ; plusieurs : le choix', () => {
    const one = resumePlan(tours(stop([service({ pendingStart: '2026-11-05T09:00:00Z' })])), [], referentials)
    const two = resumePlan(tours(stop([service({ pendingStart: '2026-11-05T09:00:00Z' }), service({ id: 'S2', pendingStart: '2026-11-05T09:10:00Z' })])), [], referentials)

    expect(bootTarget(one)).toBe('/driver/stop/ST1?tour=T1&service=S1')
    expect(bootTarget(two)).toBe('/driver/resume')
    expect(two.activities.map(({ serviceId }) => serviceId)).toEqual(['S1', 'S2'])
  })
})

describe('le chronomètre', () => {
  const start = '2026-11-05T09:00:00.000Z'
  const at = (iso: string) => new Date(iso).getTime()

  it('recalcule le temps depuis le début enregistré, sans minuterie', () => {
    expect(chronoReading(start, at('2026-11-05T09:30:05.000Z'))).toEqual({ seconds: 1805, text: '00:30:05', anomaly: null })
    expect(chronoReading(start, at('2026-11-05T11:02:03.000Z')).text).toBe('02:02:03')
  })

  it('un changement de fuseau ne change rien : le début est un instant', () => {
    expect(chronoReading('2026-11-05T10:00:00+01:00', at('2026-11-05T09:10:00Z')).text).toBe('00:10:00')
  })

  it('début dans le futur (horloge reculée) : pas de durée négative, l’anomalie est dite', () => {
    expect(chronoReading(start, at('2026-11-05T08:00:00Z'))).toEqual({ seconds: 0, text: '--:--:--', anomaly: 'future' })
  })

  it('un petit écart d’horloge n’est pas une anomalie', () => {
    expect(chronoReading(start, at('2026-11-05T08:59:30Z'))).toEqual({ seconds: 0, text: '00:00:00', anomaly: null })
  })

  it('une durée invraisemblable ou une horloge qui s’écarte du serveur se signalent, sans rien corriger', () => {
    expect(chronoReading(start, at('2026-11-06T09:00:00Z')).anomaly).toBe('long')
    expect(chronoReading(start, at('2026-11-05T09:10:00Z'), 10 * 60_000)).toMatchObject({ text: '00:10:00', anomaly: 'skew' })
  })
})

describe('un début accepté, pas encore relu', () => {
  it('reste un début : l’envoi a réussi, la relecture a pu échouer', () => {
    const plan = resumePlan(tours(stop([service({ answeredStart: '2026-11-05T09:00:00Z' })])), [], referentials)

    expect(plan.activities[0]).toMatchObject({ startedAt: '2026-11-05T09:00:00Z', provisional: false })
  })
})
