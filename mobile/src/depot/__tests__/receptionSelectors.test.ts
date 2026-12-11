import { receptionRows, remainingCount, scanDecision } from '../receptions/selectors'
import type { PackageView } from '../receptions/types'

const pkg = (patch: Partial<PackageView> = {}): PackageView => ({
  id: 'P1', receptionId: 'R1', barcode: 'B-1', reference: null, description: null, presence: 'expected', condition: 'unknown', status: 'pending', comment: null, checkedAt: null, version: 1, local: null, ...patch,
})
const pending = (presence: 'received' | 'missing', condition: 'intact' | 'damaged' | 'unknown' = 'intact') => ({ kind: 'pending' as const, operationId: 'O', proposed: { presence, condition, comment: null } })
const conflict = { kind: 'conflict' as const, operationId: 'O', proposed: { presence: 'received' as const, condition: 'intact' as const, comment: null }, server: {}, message: null }

describe('un scan en réception', () => {
  it('seul un colis encore attendu, sans rien en attente, se constate d’un geste', () => {
    expect(scanDecision(pkg())).toBe('receive')
  })

  it('un constat refusé par le serveur se refait : le colis est toujours attendu', () => {
    expect(scanDecision(pkg({ local: { kind: 'rejected', operationId: 'O', message: null } }))).toBe('receive')
  })

  it('jamais par-dessus un constat existant, en attente ou en conflit', () => {
    expect(scanDecision(pkg({ presence: 'received', condition: 'damaged' }))).toBe('already')
    expect(scanDecision(pkg({ presence: 'missing' }))).toBe('already')
    expect(scanDecision(pkg({ local: pending('received') }))).toBe('already')
    expect(scanDecision(pkg({ local: conflict }))).toBe('already')
  })
})

describe('la liste d’une réception', () => {
  const todo = pkg({ id: 'A' })
  const queued = pkg({ id: 'B', local: pending('received') })
  const queuedDamaged = pkg({ id: 'C', local: pending('received', 'damaged') })
  const missing = pkg({ id: 'D', presence: 'missing' })
  const clash = pkg({ id: 'E', local: conflict })
  const ids = (rows: PackageView[]) => rows.map((row) => row.id)
  const all = [todo, queued, queuedDamaged, missing, clash]

  it('« tout », « à constater », « anomalies »', () => {
    expect(ids(receptionRows(all, 'all'))).toEqual(['A', 'B', 'C', 'D', 'E'])
    expect(ids(receptionRows(all, 'todo'))).toEqual(['A', 'E'])
    expect(ids(receptionRows(all, 'issues'))).toEqual(['C', 'D', 'E'])
  })

  it('le reste à constater ne compte pas ce qui attend l’envoi', () => {
    expect(remainingCount(all)).toBe(2)
  })
})
