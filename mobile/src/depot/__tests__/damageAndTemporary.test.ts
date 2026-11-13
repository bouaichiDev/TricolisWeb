import { anomalyNote, damageCauses, damageProblem } from '@/depot/receptions/damage'
import type { PackageView } from '@/depot/receptions/types'
import { isTemporaryLocation, temporaryLabel } from '@/depot/stock/temporary'
import type { Referentials } from '@/offline/transport'

const CAUSES = [
  { code: 'crushed', label: 'Écrasé', requiresComment: false },
  { code: 'other', label: 'Autre', requiresComment: true },
]
const referentials = (settings: Record<string, unknown>, statuses: Referentials['statuses'] = []): Referentials => ({ statuses, transitions: [], settings })
const damaged = (extra: { causeCode?: string | null; comment?: string | null } = {}) => ({ presence: 'received' as const, condition: 'damaged' as const, comment: null, ...extra })
const pkg = (extra: Partial<PackageView> = {}): PackageView => ({
  id: 'P1', receptionId: 'R1', barcode: 'B-1', reference: null, description: null, presence: 'received', condition: 'damaged',
  status: 'checked', comment: 'x', checkedAt: '2026-11-13T08:00:00Z', version: 2, local: null, ...extra,
})

describe('causes de dommage', () => {
  it('lit les causes servies, et rien d’un cache d’avant cette version', () => {
    expect(damageCauses(referentials({ receptions: { damageCauses: [...CAUSES, { label: 'sans code' }] } }))).toEqual(CAUSES)
    expect(damageCauses(referentials({}))).toEqual([])
    expect(damageCauses(null)).toEqual([])
  })

  it('exige une cause connue pour un colis endommagé, et un commentaire quand elle l’exige', () => {
    expect(damageProblem(damaged(), CAUSES)).toBe('Choisissez la cause du dommage.')
    expect(damageProblem(damaged({ causeCode: 'inconnue' }), CAUSES)).toBe('Choisissez la cause du dommage.')
    expect(damageProblem(damaged({ causeCode: 'other', comment: ' ' }), CAUSES)).toBe('Précisez le dommage : le commentaire est obligatoire pour la cause « Autre ».')
    expect(damageProblem(damaged({ causeCode: 'other', comment: 'Palette renversée' }), CAUSES)).toBeNull()
    expect(damageProblem(damaged({ causeCode: 'crushed' }), CAUSES)).toBeNull()
    expect(damageProblem(damaged({ causeCode: 'crushed' }), [])).toMatch(/^Les causes de dommage ne sont pas encore sur l’appareil/)
    expect(damageProblem({ presence: 'received', condition: 'intact', comment: null }, [])).toBeNull()
  })

  it('sans liste (commande), seule la cause est exigée : le serveur revérifie', () => {
    expect(damageProblem(damaged())).toBe('Choisissez la cause du dommage.')
    expect(damageProblem(damaged({ causeCode: 'other' }))).toBeNull()
  })
})

describe('suite donnée au dommage sur la ligne', () => {
  it('montre l’anomalie servie, ou annonce celle que le serveur ouvrira', () => {
    const anomaly = { id: 'A1', type: 'damaged', label: 'Endommagé', status: 'open' }
    const pending = { kind: 'pending' as const, operationId: 'O1', proposed: damaged({ causeCode: 'crushed' }) }

    expect(anomalyNote(pkg({ anomaly }))).toEqual({ text: 'Anomalie ouverte : Endommagé', served: true })
    expect(anomalyNote(pkg({ anomaly: null, local: pending }))).toEqual({ text: 'Une anomalie « endommagé » sera ouverte pour le responsable.', served: false })
    expect(anomalyNote(pkg({ anomaly, local: { ...pending, proposed: { presence: 'received', condition: 'intact', comment: null } } }))?.served).toBe(true)
    expect(anomalyNote(pkg({ condition: 'intact' }))).toBeNull()
    expect(anomalyNote(pkg({ presence: 'missing', condition: 'unknown', local: { ...pending, proposed: { presence: 'missing', condition: 'unknown', comment: null } } }))).toBeNull()
  })
})

describe('emplacement temporaire', () => {
  const served = referentials({ storage: { temporaryLocationStatuses: ['temporary'] } }, [{ source: 'stock_location', code: 'temporary', label: 'Zone tampon', position: 40, requiresReason: false }])
  const location = (status?: string) => ({ id: 'L9', depotId: 'D1', code: '#QUAI-1', barcode: null, zone: null, ...(status ? { status } : {}) })

  it('reconnaît un emplacement d’attente par son statut servi', () => {
    expect(isTemporaryLocation(served, location('temporary'))).toBe(true)
    expect(isTemporaryLocation(served, location('active'))).toBe(false)
    expect(isTemporaryLocation(served, location())).toBe(false)
    expect(isTemporaryLocation(referentials({}), location('temporary'))).toBe(false)
    expect(isTemporaryLocation(served, null)).toBe(false)
  })

  it('prend le libellé du référentiel, sinon celui de l’application', () => {
    expect(temporaryLabel(served, location('temporary'))).toBe('Zone tampon')
    expect(temporaryLabel(null, location('temporary'))).toBe('Temporaire')
  })
})
