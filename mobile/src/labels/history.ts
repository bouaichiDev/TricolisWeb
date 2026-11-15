import type { Db } from '@/offline/db'
import { Outbox } from '@/offline/outbox'

import type { LabelContent, LabelFormat, PrintReason } from './document'

export const LABEL_PRINT = 'label.print'

/**
 * L'historique des impressions, écrit sur l'appareil puis envoyé : sujet, code imprimé, format, motif, destination et
 * résultat réel (`dispatched` : remis au service d'impression ; `failed` : refusé, avec la raison). Jamais un colis.
 */
export class LabelHistory {
  private readonly outbox: Outbox

  constructor(db: Db) {
    this.outbox = new Outbox(db)
  }

  record(depotId: string, content: LabelContent, format: LabelFormat, reason: PrintReason, destination: string, outcome: 'dispatched' | 'failed', error: string | null = null): Promise<string> {
    return this.outbox.enqueue(undefined, {
      type: LABEL_PRINT, target: { type: content.kind, id: content.subjectId },
      payload: { depotId, kind: content.kind, subjectId: content.subjectId, code: content.code, format, reason, destination, outcome, error },
    })
  }
}
