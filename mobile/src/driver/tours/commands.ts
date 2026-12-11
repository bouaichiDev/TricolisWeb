import type { LineView } from '@/depot/tours/types'
import type { Db } from '@/offline/db'
import { Outbox } from '@/offline/outbox'

import { COMPLETE_TOUR } from '../completion/overlay'
import type { CompletionView } from '../completion/types'
import { CLAIM } from '../delivery/overlay'

import { DEPART, type DriverTourView, LOAD } from './repository'

/**
 * Ce que le chauffeur fait au chargement, écrit sur l'appareil : rien n'est
 * appliqué au cache, le serveur décidera (un colis pas encore prêt revient en
 * conflit). Le code « chargé » accompagne l'opération pour l'affichage.
 */
export class DriverCommands {
  private readonly outbox: Outbox

  constructor(private readonly db: Db) {
    this.outbox = new Outbox(db)
  }

  /** Charger ; un conflit précédent sur cette ligne est tranché par ce nouveau chargement. */
  async load(tour: DriverTourView, line: LineView, loaded = 'loaded'): Promise<string> {
    return this.db.transaction(async (tx) => {
      if (line.local?.kind === 'conflict') await this.outbox.resolve(tx, line.local.operationId)
      return this.outbox.enqueue(tx, {
        type: LOAD, target: { type: 'tour', id: tour.id },
        payload: { tourId: tour.id, servicePackageId: line.id, status: loaded },
      })
    })
  }

  /**
   * Partir : enregistré après les chargements (l'outbox part dans l'ordre),
   * **sans en dépendre** — un chargement refusé ne doit pas faire perdre un
   * départ réel ; le serveur compte lui-même les colis non chargés.
   */
  async depart(tour: DriverTourView, partial: boolean, reason: string | null): Promise<string> {
    return this.outbox.enqueue(undefined, {
      type: DEPART, target: { type: 'tour', id: tour.id },
      payload: { tourId: tour.id, partial, reason: reason?.trim() || null },
    })
  }

  /**
   * Terminer la tournée : écrit sur l'appareil, jamais confirmé avant l'accusé.
   * `waitsFor` et non `dependsOn` : elle part après les gestes en attente de la
   * tournée, mais une livraison refusée ne l'emporte pas sans rien dire. Le serveur
   * juge l'état réel : une anomalie que le chauffeur n'a pas vue la fait refuser,
   * avec un message, et il recommence. Une réclamation ne la retient pas (comme la
   * fin d'un arrêt) : ses photos peuvent partir après, elle précède la clôture.
   * Après un refus du serveur, le chauffeur a lu ses anomalies : plus de liste.
   */
  async complete(view: CompletionView, reason: string | null): Promise<string> {
    const text = reason?.trim() || null
    const target = { type: 'tour', id: view.tourId }
    return this.db.transaction(async (tx) => {
      const mine = await this.outbox.forTarget(tx, target, ['pending', 'accepted'])
      const already = mine.find((operation) => operation.type === COMPLETE_TOUR)
      if (already) return already.operationId
      if (!view.offered || view.summary === null) throw new Error('Cette tournée ne peut plus être clôturée depuis cet écran.')
      if (view.summary.blocking.length > 0) throw new Error('Cette tournée ne peut pas être clôturée : voyez les points bloquants.')
      if (view.summary.requiresReason && text === null) throw new Error('Précisez le motif : il est obligatoire quand il reste des anomalies.')

      return this.outbox.enqueue(tx, {
        type: COMPLETE_TOUR, target,
        waitsFor: mine.filter((operation) => operation.status === 'pending' && operation.type !== CLAIM).map((operation) => operation.operationId),
        payload: { tourId: view.tourId, reason: text, acknowledgedAnomalies: view.state.kind === 'refused' ? null : Object.keys(view.summary.anomalies) },
      })
    })
  }

  /** Garder l'état du serveur : le conflit est tranché, rien n'est renvoyé. */
  async keepServerValue(operationId: string): Promise<void> {
    await this.outbox.resolve(undefined, operationId)
  }
}
