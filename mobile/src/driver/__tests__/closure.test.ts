import { anomalyTarget, closureStats } from '@/driver/completion/closure'
import type { CompletionSummary } from '@/driver/completion/types'
import type { StopView } from '@/driver/delivery/types'

const summary = (patch: Partial<CompletionSummary> = {}): CompletionSummary => ({
  blocking: [], openStops: [], outcomes: [], anomalies: {}, returnStep: 'open', pendingOperations: 0, requiresReason: false, ...patch,
})
const stop = (services: number) => ({ services: Array.from({ length: services }, (_, index) => ({ id: `s${index}` })) }) as unknown as StopView

describe('la synthèse de la clôture', () => {
  it('compte les arrêts terminés et restants, les prestations finies et sans issue, ce qui reste dans le camion', () => {
    const subject = summary({
      openStops: [{ id: 'a', sequence: 2, name: null }],
      anomalies: { on_truck: ['B-1', 'B-2'], refused: ['B-3'], open_services: ['SRV-1'] },
    })

    expect(closureStats(subject, [stop(2), stop(1), stop(0)])).toEqual({ stopsDone: 2, stopsOpen: 1, servicesDone: 2, servicesOpen: 1, onTruck: 3 })
  })

  it('tout est fait', () => {
    expect(closureStats(summary(), [stop(1)])).toEqual({ stopsDone: 1, stopsOpen: 0, servicesDone: 1, servicesOpen: 0, onTruck: 0 })
  })
})

describe('ce qu’une anomalie permet de faire', () => {
  it.each([
    ['on_truck', 'truck'], ['refused', 'truck'], ['return_not_submitted', 'truck'], ['open_services', 'stops'], ['open_activities', 'activity'], ['missing', null],
  ] as const)('%s mène à %s', (type, target) => {
    expect(anomalyTarget(type)).toBe(target)
  })
})
