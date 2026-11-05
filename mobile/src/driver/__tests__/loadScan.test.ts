import type { LineView } from '@/depot/tours/types'
import { custodyOf, isStranded } from '@/driver/tours/custody'
import { loadVerdict, transferCount } from '@/driver/tours/loadScan'
import type { Referentials } from '@/offline/transport'

const referentials = {
  statuses: [], transitions: [],
  settings: { loading: { ready: 'prepared', loaded: 'loaded' }, delivery: { outcomes: ['delivered', 'refused'] }, returns: { unloaded: 'unloaded', returned: 'returned', terminalTourStatuses: ['completed'] } },
} as unknown as Referentials

const PENDING = { kind: 'pending', operationId: 'x', status: 'loaded', comment: null } as const
const line = (shown: string, extra: Record<string, unknown> = {}) => ({ shown, local: null, ...extra }) as unknown as LineView
const codes = { ready: 'prepared', loaded: 'loaded' }
const verdict = (subject: LineView, open = true) => loadVerdict(subject, { open, codes, referentials })

describe('la garde du colis', () => {
  it('lit seulement les deux valeurs du contrat', () => {
    expect(custodyOf({ custody: 'transfer' })).toBe('transfer')
    expect(custodyOf({ custody: 'stranded' })).toBe('stranded')
    expect(custodyOf({ custody: null })).toBeNull()
    expect(custodyOf({})).toBeNull()
    expect(custodyOf({ custody: 'autre' })).toBeNull()
    expect(isStranded({ custody: 'stranded' })).toBe(true)
    expect(isStranded({ custody: 'transfer' })).toBe(false)
  })
})

describe('ce qu’un scan fait au chargement', () => {
  it.each([[true], [false]])('un colis chargé à transférer part au serveur, tournée ouverte ou partie (%s)', (open) => {
    expect(verdict(line('loaded', { custody: 'transfer' }), open)).toBe('transfer')
  })

  it('un transfert déjà scanné, en attente d’envoi, ne repart pas', () => {
    expect(verdict(line('loaded', { custody: 'transfer', local: PENDING }))).toBe('already')
  })

  it.each([[true], [false]])('un colis resté chez le précédent ne s’écrit jamais (%s)', (open) => {
    expect(verdict(line('loaded', { custody: 'stranded' }), open)).toBe('stranded')
  })

  it('un colis déjà chargé est signalé, sans garde particulière', () => {
    expect(verdict(line('loaded'))).toBe('already')
    expect(verdict(line('loaded'), false)).toBe('already')
  })

  it('tournée ouverte : seul un colis prêt se charge', () => {
    expect(verdict(line('prepared'))).toBe('load')
    expect(verdict(line('pending'))).toBe('notReady')
  })

  it('tournée partie : ce qui peut remonter se charge, le reste est refusé', () => {
    expect(verdict(line('pending'), false)).toBe('load')
    expect(verdict(line('delivered'), false)).toBe('notReloadable')
  })
})

describe('les colis à reprendre', () => {
  const tour = (patch: Record<string, unknown>, lines: LineView[]) => ({ status: 'in_progress', departing: false, closing: false, lines, ...patch })
  const lines = [line('loaded', { custody: 'transfer' }), line('loaded', { custody: 'transfer', local: PENDING }), line('loaded', { custody: 'stranded' }), line('loaded')]

  it('compte ceux qui restent à scanner', () => {
    expect(transferCount(tour({}, lines), referentials)).toBe(1)
  })

  it('ne propose plus rien en retour seul, en clôture, ou tournée terminée', () => {
    expect(transferCount(tour({ returnOnly: true }, lines), referentials)).toBe(0)
    expect(transferCount(tour({ closing: true }, lines), referentials)).toBe(0)
    expect(transferCount(tour({ status: 'completed' }, lines), referentials)).toBe(0)
  })
})
