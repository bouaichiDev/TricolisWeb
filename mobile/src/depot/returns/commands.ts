import type { StockLocationRow } from '@/depot/stock/types'
import { EntityCache } from '@/offline/cache'
import type { Db } from '@/offline/db'
import { fr } from '@/i18n/fr'
import { MediaStore } from '@/offline/media'
import { Outbox } from '@/offline/outbox'

import { CLOSE, CONFIRM, overlayLines } from './overlay'
import { closeReport, isConfirmed } from './reconcile'
import { RETURN_TYPE } from './repository'
import type { ConfirmInput, ReturnLineRow, ReturnLineView, ReturnView, TourReturnRow } from './types'

export const MAX_PHOTOS = 5

/**
 * Le retour d'une tournée au dépôt, écrit sur l'appareil : chaque colis
 * confirmé physiquement (état, motif, emplacement, photos envoyées avant lui
 * et gardées jusqu'à l'accusé), puis la clôture, envoyée après eux. Rien
 * n'est appliqué au cache : le serveur décidera.
 */
export class DepotReturnCommands {
  private readonly outbox: Outbox
  private readonly media: MediaStore
  private readonly cache: EntityCache

  constructor(private readonly db: Db) {
    this.outbox = new Outbox(db)
    this.media = new MediaStore(db)
    this.cache = new EntityCache(db)
  }

  /**
   * Confirmer un colis ; déjà confirmé sur l'appareil (double appui), l'opération
   * existante est rendue, sans doublon. Une opération acceptée ne retient une
   * nouvelle confirmation que tant que le serveur dit le colis confirmé : de
   * nouveau dans le camion, ou déchargé de nouveau, c'est un nouveau cycle.
   */
  async confirm(view: ReturnView, line: ReturnLineView, input: ConfirmInput): Promise<string> {
    const { codes } = view
    const condition = codes.conditions.find((entry) => entry.code === input.condition)
    const reason = input.reason?.trim() || null
    if (condition === undefined) throw new Error('Choisissez l’état du colis.')
    if (condition.requiresReason && reason === null) throw new Error(`Précisez le motif : il est obligatoire pour « ${condition.label} ».`)
    if (input.photos.length > MAX_PHOTOS) throw new Error(`${MAX_PHOTOS} photos au plus.`)
    const locationCode = await this.location(view.depotId, input.locationCode)
    // Relue du cache : l'écran peut être en retard sur la réponse du serveur.
    const served = await this.cache.get<TourReturnRow>(RETURN_TYPE, view.id, `depot:${view.depotId}`)
    const row: ReturnLineRow = served?.lines?.find((entry) => entry.servicePackageId === line.servicePackageId) ?? line

    const target = { type: 'tour', id: view.id }
    return this.db.transaction(async (tx) => {
      const operations = await this.outbox.forTarget(tx, target, ['pending', 'accepted', 'conflict'])
      const mine = operations.filter((operation) => operation.type === CONFIRM && operation.payload.servicePackageId === line.servicePackageId)
      const pending = mine.find((operation) => operation.status === 'pending')
      if (pending) return pending.operationId
      const accepted = mine.filter((operation) => operation.status === 'accepted')
      if (accepted.length > 0 && isConfirmed(overlayLines([row], accepted, codes, served?.version ?? null)[0], codes)) return accepted.at(-1)!.operationId
      if (isConfirmed(line, codes)) throw new Error('Ce colis est déjà confirmé au dépôt.')
      if (!codes.known || ![...codes.returnable, codes.unloaded].includes(line.status)) throw new Error('Ce colis n’est pas attendu en retour.')
      if (operations.some((operation) => operation.type === CLOSE && operation.status === 'pending')) throw new Error('La clôture de ce retour attend l’envoi : plus rien ne se confirme.')

      // Une confirmation en conflit est tranchée par cette nouvelle confirmation.
      for (const conflict of mine.filter((operation) => operation.status === 'conflict')) await this.outbox.resolve(tx, conflict.operationId)
      const id = await this.outbox.enqueue(tx, {
        type: CONFIRM, target,
        payload: {
          tourId: view.id, servicePackageId: line.servicePackageId, condition: condition.code, reason, locationCode,
          photoSha256s: input.photos.map((file) => file.sha256),
        },
      })
      for (const file of input.photos) await this.media.add(tx, { sha256: file.sha256, path: file.path, operationId: id })
      return id
    })
  }

  /**
   * Clôturer le retour : motif exigé si des colis attendus ne sont ni
   * confirmés ni en attente ; refusée tant que le serveur ne la dit pas possible
   * (`closable`). Elle dépend des
   * confirmations en attente — jamais appliquée avant elles ; une
   * confirmation refusée la fait refuser, à refaire après vérification.
   */
  async close(view: ReturnView, reason: string | null): Promise<string> {
    const text = reason?.trim() || null
    const report = closeReport(view)
    if (report.blocked !== null) throw new Error(fr.depotReturns.close.blocked[report.blocked])
    if (report.missing.length > 0 && text === null) throw new Error('Des colis attendus ne sont pas confirmés : retrouvez-les, ou précisez le motif.')

    const target = { type: 'tour', id: view.id }
    return this.db.transaction(async (tx) => {
      const pending = await this.outbox.forTarget(tx, target, ['pending'])
      const already = pending.find((operation) => operation.type === CLOSE)
      if (already) return already.operationId
      return this.outbox.enqueue(tx, {
        type: CLOSE, target, dependsOn: pending.filter((operation) => operation.type === CONFIRM).map((operation) => operation.operationId),
        payload: { tourId: view.id, reason: text },
      })
    })
  }

  /**
   * L'emplacement saisi ou scanné, vérifié sur ceux du dépôt en cache (par
   * code-barres puis par code) ; sans emplacements en cache, le serveur
   * vérifiera. Rend le code de l'emplacement, ou rien.
   */
  private async location(depotId: string, typed: string | null): Promise<string | null> {
    const wanted = (typed ?? '').trim().toLowerCase()
    if (wanted === '') return null
    const locations = await this.cache.inScope<StockLocationRow>('stock_location', `depot:${depotId}`)
    if (locations.length === 0) return (typed ?? '').trim()
    const found = locations.find((location) => location.barcode?.toLowerCase() === wanted) ?? locations.find((location) => location.code.toLowerCase() === wanted)
    if (found === undefined) throw new Error(`L’emplacement ${(typed ?? '').trim()} n’existe pas dans ce dépôt, ou il est fermé.`)
    return found.code
  }
}
