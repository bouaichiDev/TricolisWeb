import { fr } from '@/i18n/fr'
import type { Referentials } from '@/offline/transport'

import type { Finding } from './types'

const t = fr.depotRefusal

/** Un motif codé de refus, servi par l'API (`settings.receptions.refusalCauses`) ; la liste peut être vide. */
export interface RefusalCause {
  code: string
  label: string
}

export function refusalCauses(referentials: Referentials | null): RefusalCause[] {
  const served = (referentials?.settings.receptions as { refusalCauses?: unknown } | undefined)?.refusalCauses
  if (!Array.isArray(served)) return []
  return served.flatMap((entry: unknown) => {
    const cause = entry as Partial<RefusalCause> | null
    return typeof cause?.code === 'string' ? [{ code: cause.code, label: typeof cause.label === 'string' ? cause.label : cause.code }] : []
  })
}

/**
 * Ce qui manque à un refus avant l'envoi, ou `null` : le motif écrit (3 caractères au moins), et le
 * motif codé quand la liste en propose. Le serveur revérifie, droit `receptions.refuse` compris.
 */
export function refusalProblem(found: Finding, causes: RefusalCause[] = []): string | null {
  if (found.condition !== 'refused') return null
  if ((found.comment ?? '').trim().length < 3) return t.reasonRequired
  if (causes.length > 0 && !causes.some((cause) => cause.code === found.causeCode)) return t.causeRequired
  return null
}
