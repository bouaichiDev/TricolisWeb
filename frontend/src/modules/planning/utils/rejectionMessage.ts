import type { TFunction } from 'i18next'

import type { PlanningRejection } from '../types/pool'

/**
 * Le texte d'un refus de planification.
 *
 * Pour `missing_qualification`, le serveur dit aussi quelles aptitudes
 * manquent et pourquoi (absente, niveau ou valeur trop bas, expirée) : les
 * taire laisserait chercher ce qu'il faut ajouter à la tournée.
 */
export function rejectionMessage(t: TFunction, refusal: PlanningRejection): string {
  const base = t(`planning.rejected.${refusal.reason}`, { defaultValue: refusal.reason })
  const missing = refusal.missing ?? []

  if (missing.length === 0) return base

  const names = missing.map((item) => `${item.name} (${t(`planning.missing.${item.reason}`)})`).join(', ')

  return `${base} ${t('planning.missing.list', { names })}`
}
