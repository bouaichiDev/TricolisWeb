import { fr } from '@/i18n/fr'

/** Le refus définitif d'une opération trop ancienne (`OperationAge::TOO_OLD`). */
const TOO_OLD = 'too_old'

/** Le texte à montrer pour un refus du serveur : son message, sauf `too_old`, qui a un libellé clair sur l'appareil. */
export function refusalText(result: { code?: string | null; message?: string | null } | null | undefined): string | null {
  if (result?.code === TOO_OLD) return fr.depot.refusal.tooOld
  return result?.message ?? null
}
