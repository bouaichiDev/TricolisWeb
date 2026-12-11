import { orientScan, scanRoute, type ScanSources } from '@/driver/scan/orient'
import type { DriverTourView } from '@/driver/tours/repository'
import type { Referentials } from '@/offline/transport'

const referentials = {
  statuses: [], transitions: [],
  settings: {
    loading: { ready: 'prepared', loaded: 'loaded' }, preparation: { pending: 'pending', ready: 'prepared' },
    delivery: { delivered: 'delivered', outcomes: ['delivered', 'refused', 'not_delivered'] },
    returns: { returnable: ['loaded', 'refused', 'not_delivered'], unloaded: 'unloaded', returned: 'returned', departedTourStatuses: ['in_progress'], terminalTourStatuses: ['completed', 'cancelled'] },
  },
} as unknown as Referentials

const line = (barcode: string, shown: string, extra: Record<string, unknown> = {}) => ({ id: barcode, package: { barcode }, stop: { id: 'S1', sequence: 3, name: 'Client' }, shown, local: null, ...extra })
const tour = (id: string, lines: ReturnType<typeof line>[], patch: Partial<DriverTourView> = {}) => ({ id, number: `T-${id}`, status: 'planned', actualStartAt: null, departing: false, closing: false, lines, ...patch }) as unknown as DriverTourView
const onRoad = { status: 'in_progress', actualStartAt: '2026-11-04T07:00:00Z' }

const orient = (code: string, tours: DriverTourView[], extra: Partial<ScanSources> = {}) => orientScan(code, { tours, restitution: null, referentials, ...extra })

describe('le scanner, tournée pas partie', () => {
  it('un colis prêt mène au chargement', () => {
    expect(orient('A-1', [tour('1', [line('A-1', 'prepared')])])).toMatchObject({ kind: 'load', tour: { id: '1' }, transfer: false })
  })

  it('reconnaît le code sans tenir compte de la casse ni des espaces', () => {
    expect(orient(' a-1 ', [tour('1', [line('A-1', 'prepared')])]).kind).toBe('load')
  })

  it('un colis pas prêt est signalé', () => {
    expect(orient('A-1', [tour('1', [line('A-1', 'pending')])]).kind).toBe('notReady')
  })

  it('un colis déjà chargé est dit chargé', () => {
    expect(orient('A-1', [tour('1', [line('A-1', 'loaded')])]).kind).toBe('loaded')
  })

  it('un colis du même camion se reprend au chargement', () => {
    expect(orient('A-1', [tour('1', [line('A-1', 'loaded', { custody: 'transfer' })])])).toMatchObject({ kind: 'load', transfer: true })
  })

  it('un colis resté chez le précédent ne mène à aucun geste', () => {
    expect(orient('A-1', [tour('1', [line('A-1', 'loaded', { custody: 'stranded' })])]).kind).toBe('stranded')
  })
})

describe('le scanner, tournée partie', () => {
  it('un colis chargé mène à son arrêt', () => {
    expect(orient('A-1', [tour('1', [line('A-1', 'loaded')], onRoad)])).toMatchObject({ kind: 'deliver', stopId: 'S1', sequence: 3 })
  })

  it('un départ en attente d’envoi compte comme parti', () => {
    expect(orient('A-1', [tour('1', [line('A-1', 'loaded')], { departing: true })]).kind).toBe('deliver')
  })

  it('une clôture écrite ferme les arrêts : le camion', () => {
    expect(orient('A-1', [tour('1', [line('A-1', 'loaded')], { ...onRoad, closing: true })]).kind).toBe('unload')
  })

  it('un colis replanifié, sans arrêt, se décharge', () => {
    expect(orient('A-1', [tour('1', [line('A-1', 'loaded', { replanned: true, stop: { id: null, sequence: null, name: null } })], onRoad)]).kind).toBe('unload')
  })

  it('un colis refusé se décharge', () => {
    expect(orient('A-1', [tour('1', [line('A-1', 'refused')], onRoad)]).kind).toBe('unload')
  })

  it('un colis pas chargé, encore possible, retourne au chargement', () => {
    expect(orient('A-1', [tour('1', [line('A-1', 'prepared')], onRoad)])).toMatchObject({ kind: 'load', transfer: false })
  })

  it('un colis livré ou déchargé ne demande plus rien', () => {
    expect(orient('A-1', [tour('1', [line('A-1', 'delivered')], onRoad)]).kind).toBe('settled')
    expect(orient('A-1', [tour('1', [line('A-1', 'unloaded')], onRoad)]).kind).toBe('settled')
    expect(orient('A-1', [tour('1', [line('A-1', 'returned')], onRoad)]).kind).toBe('settled')
  })
})

describe('le scanner, retour', () => {
  it('en retour seul ou tournée terminée : le camion, jamais l’arrêt', () => {
    expect(orient('A-1', [tour('1', [line('A-1', 'loaded')], { status: 'completed', returnOnly: true })]).kind).toBe('unload')
    expect(orient('A-1', [tour('1', [line('A-1', 'refused')], { status: 'completed', actualStartAt: '2026-11-04T07:00:00Z' })]).kind).toBe('unload')
  })
})

describe('le scanner, cas particuliers', () => {
  it('un code inconnu', () => {
    expect(orient('ZZ', [tour('1', [line('A-1', 'prepared')])])).toEqual({ kind: 'unknown' })
    expect(orient('   ', [tour('1', [line('A-1', 'prepared')])])).toEqual({ kind: 'unknown' })
  })

  it('une tournée qui a encore un geste à faire passe devant celle où le colis est soldé', () => {
    expect(orient('A-1', [tour('1', [line('A-1', 'delivered')], onRoad), tour('2', [line('A-1', 'prepared')])])).toMatchObject({ kind: 'load', tour: { id: '2' } })
  })

  it('deux tournées à traiter : on ne choisit pas', () => {
    expect(orient('A-1', [tour('1', [line('A-1', 'prepared')]), tour('2', [line('A-1', 'prepared')])])).toEqual({ kind: 'ambiguous', tours: ['T-1', 'T-2'] })
  })

  it('un code en double dans une tournée : on ne choisit pas', () => {
    expect(orient('A-1', [tour('1', [line('A-1', 'prepared'), line('A-1', 'prepared', { id: 'other' })])])).toEqual({ kind: 'ambiguous', tours: ['T-1'] })
  })

  it('un colis à restituer mène à la restitution, jamais à sa tournée', () => {
    const found = { kind: 'ok', line: { id: 'X' } } as never

    expect(orient('X-1', [], { restitution: found })).toMatchObject({ kind: 'restitution' })
    expect(orient('X-1', [], { restitution: { kind: 'already', line: { id: 'X' } } as never }).kind).toBe('restitutionDone')
    expect(orient('X-1', [], { restitution: { kind: 'ambiguous' } }).kind).toBe('ambiguous')
    expect(orient('X-1', [], { restitution: { kind: 'unknown' } }).kind).toBe('unknown')
  })
})

describe('où mène un code lu', () => {
  const t = tour('1', [line('A-1', 'prepared')])
  const [l] = t.lines as never as [never]

  it.each([
    [{ kind: 'load', tour: t, line: l, transfer: false }, '/driver/tours/1'],
    [{ kind: 'loaded', tour: t, line: l }, '/driver/tours/1'],
    [{ kind: 'notReady', tour: t, line: l }, '/driver/tours/1'],
    [{ kind: 'deliver', tour: t, line: l, stopId: 'S1', sequence: 3 }, '/driver/stop/S1?tour=1'],
    [{ kind: 'unload', tour: t, line: l }, '/driver/truck/1'],
    [{ kind: 'restitution', line: l }, '/driver/restitution'],
    [{ kind: 'restitutionDone', line: l }, '/driver/restitution'],
  ] as const)('%#', (target, path) => {
    expect(scanRoute(target as never)).toBe(path)
  })

  it('nulle part quand il n’y a aucun geste à faire ici', () => {
    expect(scanRoute({ kind: 'stranded', tour: t, line: l })).toBeNull()
    expect(scanRoute({ kind: 'settled', tour: t, line: l })).toBeNull()
    expect(scanRoute({ kind: 'unknown' })).toBeNull()
    expect(scanRoute({ kind: 'ambiguous', tours: [] })).toBeNull()
  })
})
