import type { TargetOperation } from '@/offline/outbox'

import { collectionView, COLLECT, parseAmount } from '../collection'

const row = { id: 'C1', expected: 120, currency: 'CHF', beneficiary: 'IKEA', reference: 'FAC-1', declared: 20, validated: 50, remaining: 50, settled: false, declarations: [] }
const op = (amount: number, status: TargetOperation['status'], message: string | null = null) =>
  ({ operationId: `o${amount}${status}`, type: COLLECT, status, payload: { orderServiceId: 'SV1', amount }, occurredAt: '2026-11-05T10:00:00Z', result: message === null ? null : { message } }) as unknown as TargetOperation

describe('l’encaissement vu de l’appareil', () => {
  it('une déclaration en attente réduit le restant, sans jamais devenir validée', () => {
    const view = collectionView(row, [op(30, 'pending')], 'SV1')!

    expect(view).toMatchObject({ pending: 30, remainingHere: 20, validated: 50, declared: 20, settled: false })
  })

  it('jamais de restant négatif ; une autre prestation ne compte pas', () => {
    expect(collectionView(row, [op(80, 'pending')], 'SV1')!.remainingHere).toBe(0)
    expect(collectionView(row, [op(30, 'pending')], 'AUTRE')!.pending).toBe(0)
  })

  it('un refus du serveur se dit ; sans encaissement attendu, rien', () => {
    expect(collectionView(row, [op(30, 'conflict', 'Montant supérieur au restant')], 'SV1')!.refused).toBe('Montant supérieur au restant')
    expect(collectionView(null, [], 'SV1')).toBeNull()
  })

  it('un montant saisi : deux décimales au plus, jamais arrondi', () => {
    expect(parseAmount('12,50')).toBe(12.5)
    expect(parseAmount(' 120 ')).toBe(120)
    expect(parseAmount('12,505')).toBeNull()
    expect(parseAmount('0')).toBeNull()
    expect(parseAmount('-3')).toBeNull()
    expect(parseAmount('abc')).toBeNull()
  })
})
