import { fr } from '@/i18n/fr'
import type { Referentials } from '@/offline/transport'

import type { Finding, PackageView } from './types'

const t = fr.depotReception.damage

/** Une cause codée de dommage, servie par l'API (`settings.receptions.damageCauses`). */
export interface DamageCause {
  code: string
  label: string
  /** La cause ne dit pas assez à elle seule (« Autre ») : le commentaire est obligatoire. */
  requiresComment: boolean
}

/** Les causes servies ; aucune tant que l'appareil n'a pas synchronisé cette version des référentiels. */
export function damageCauses(referentials: Referentials | null): DamageCause[] {
  const served = (referentials?.settings.receptions as { damageCauses?: unknown } | undefined)?.damageCauses
  if (!Array.isArray(served)) return []
  return served.flatMap((entry: unknown) => {
    const cause = entry as Partial<DamageCause> | null
    return typeof cause?.code === 'string' ? [{ code: cause.code, label: typeof cause.label === 'string' ? cause.label : cause.code, requiresComment: cause.requiresComment === true }] : []
  })
}

/**
 * Ce qui manque à un constat avant l'envoi, ou `null` : un colis endommagé porte sa cause, et
 * un commentaire quand la cause l'exige. Sans liste de causes (`causes` absent), seule la cause est
 * exigée : le serveur revérifie de toute façon.
 */
export function damageProblem(found: Finding, causes?: DamageCause[]): string | null {
  if (found.condition !== 'damaged') return null
  if (causes !== undefined && causes.length === 0) return t.causesMissing
  if (!found.causeCode) return t.causeRequired
  const cause = causes?.find((entry) => entry.code === found.causeCode)
  if (causes !== undefined && cause === undefined) return t.causeRequired
  if (cause?.requiresComment && (found.comment ?? '').trim() === '') return t.commentRequired(cause.label)
  return null
}

/**
 * Ce qu'une ligne dit de la suite donnée au dommage : l'anomalie servie par le serveur
 * (tant qu'elle n'est pas résolue), sinon, pour un constat « endommagé » encore sur
 * l'appareil, l'annonce de celle que le serveur ouvrira.
 */
export function anomalyNote(pkg: PackageView): { text: string; served: boolean } | null {
  if (pkg.local?.kind === 'pending') {
    return pkg.local.proposed.condition === 'damaged' ? { text: t.anomalyHint, served: false } : pkg.anomaly ? { text: t.anomalyOpen(pkg.anomaly.label), served: true } : null
  }
  return pkg.anomaly ? { text: t.anomalyOpen(pkg.anomaly.label), served: true } : null
}
