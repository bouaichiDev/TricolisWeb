import { fr } from '@/i18n/fr'
import type { Referentials } from '@/offline/transport'

import type { StockLocationRow } from './types'

const SOURCE = 'stock_location'

/**
 * Un emplacement d'attente (quai, zone tampon) : son statut est parmi ceux que l'API signale
 * (`settings.storage.temporaryLocationStatuses`). On y range comme ailleurs ; l'agent le sait.
 * Sans ces réglages (cache d'avant cette version), rien n'est signalé.
 */
export function isTemporaryLocation(referentials: Referentials | null, location: StockLocationRow | null): boolean {
  const served = (referentials?.settings.storage as { temporaryLocationStatuses?: unknown } | undefined)?.temporaryLocationStatuses
  return location?.status !== undefined && Array.isArray(served) && served.includes(location.status)
}

/** Le libellé du statut au référentiel (« Temporaire » réglable au back-office), sinon le texte de l'application. */
export function temporaryLabel(referentials: Referentials | null, location: StockLocationRow): string {
  return referentials?.statuses.find((status) => status.source === SOURCE && status.code === location.status)?.label ?? fr.depot.store.temporary
}
