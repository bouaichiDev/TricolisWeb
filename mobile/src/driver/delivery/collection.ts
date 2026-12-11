import type { TargetOperation } from '@/offline/outbox'

export const COLLECT = 'tour.collection.declare'

/** L'encaissement attendu sur un service, tel que le serveur le sert (`StopRows`) : montants en unités de la devise. */
export interface CollectionRow {
  id: string
  expected: number
  currency: string
  beneficiary: string | null
  reference: string | null
  /** Déclaré par un chauffeur, pas encore validé au back-office. */
  declared: number
  validated: number
  remaining: number
  settled: boolean
  declarations: { id: string; amount: number; method: string; status: string; declaredAt: string | null }[]
}

export interface CollectionView extends CollectionRow {
  /** Déclarations saisies sur l'appareil, pas encore reçues par le serveur. */
  pending: number
  /** Ce qui reste à encaisser, une fois retiré ce que l'appareil a déjà déclaré. */
  remainingHere: number
  /** Le dernier refus du serveur (message), s'il y en a un. */
  refused: string | null
}

const cents = (value: number) => Math.round(value * 100)

/**
 * L'encaissement vu de l'appareil : rien n'y est jamais validé. Une déclaration en attente diminue ce qui reste à encaisser, pour ne pas déclarer deux fois la même
 * somme, sans jamais s'ajouter à ce qui est validé : seul le back-office valide, après réception.
 */
export function collectionView(row: CollectionRow | null | undefined, operations: readonly TargetOperation[], serviceId: string): CollectionView | null {
  if (row == null) return null
  const mine = operations.filter((operation) => operation.type === COLLECT && operation.payload.orderServiceId === serviceId)
  const pending = mine.filter((operation) => operation.status === 'pending').reduce((total, operation) => total + cents(Number(operation.payload.amount) || 0), 0) / 100
  const last = mine.at(-1)

  return {
    ...row,
    pending,
    remainingHere: Math.max(0, cents(row.remaining) - cents(pending)) / 100,
    refused: last?.status === 'rejected' || last?.status === 'conflict' ? (last.result?.message ?? '') : null,
  }
}

/** Un montant saisi (« 12,50 ») : deux décimales au plus, jamais arrondi en silence. `null` s'il n'est pas lisible. */
export function parseAmount(text: string): number | null {
  const normalized = text.trim().replace(/\s/g, '').replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null
  const value = Number(normalized)
  return value > 0 ? value : null
}

export function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat('fr-FR', { style: 'currency', currency }).format(amount)
  } catch {
    return `${amount.toFixed(2).replace('.', ',')} ${currency}`
  }
}
