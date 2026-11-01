import type { Db } from '@/offline/db'
import { MediaStore } from '@/offline/media'
import { Outbox } from '@/offline/outbox'

import { isUnloaded, unloadable } from './inventory'
import { newer, SUBMIT, UNLOAD } from './overlay'
import type { TruckInventory, TruckLine, UnloadInput } from './types'

export const MAX_PHOTOS = 5

/**
 * Le retour au dépôt, écrit sur l'appareil : chaque colis déchargé (état
 * constaté, motif, photos envoyées avant lui et gardées jusqu'à l'accusé),
 * puis la fin du déchargement, envoyée après eux. Rien n'est appliqué au
 * cache : le serveur décidera, le dépôt confirmera.
 */
export class ReturnCommands {
  private readonly outbox: Outbox
  private readonly media: MediaStore

  constructor(private readonly db: Db) {
    this.outbox = new Outbox(db)
    this.media = new MediaStore(db)
  }

  /**
   * Décharger un colis ; déjà déchargé sur l'appareil (double appui), l'opération
   * existante est rendue, sans doublon. Une opération acceptée ne retient un
   * nouveau déchargement que tant que le serveur dit le colis déchargé ou
   * retourné : de nouveau dans le camion (re-préparé, rechargé), c'est un nouveau cycle.
   */
  async unload(inventory: TruckInventory, line: TruckLine, input: UnloadInput): Promise<string> {
    const { codes, tour } = inventory
    const condition = codes.conditions.find((entry) => entry.code === input.condition)
    const reason = input.reason?.trim() || null
    if (condition === undefined) throw new Error('Choisissez l’état du colis.')
    if (condition.requiresReason && reason === null) throw new Error(`Précisez le motif : il est obligatoire pour « ${condition.label} ».`)
    if (input.photos.length > MAX_PHOTOS) throw new Error(`${MAX_PHOTOS} photos au plus.`)

    const target = { type: 'tour', id: tour.id }
    return this.db.transaction(async (tx) => {
      const mine = (await this.outbox.forTarget(tx, target, ['pending', 'accepted', 'conflict']))
        .filter((operation) => operation.type === UNLOAD && operation.payload.servicePackageId === line.id)
      const pending = mine.find((operation) => operation.status === 'pending')
      if (pending) return pending.operationId
      const accepted = mine.filter((operation) => operation.status === 'accepted')
      // L'écran peut être en retard sur la réponse du serveur.
      const { preparation } = accepted.reduce(newer, line)
      if (accepted.length > 0 && (preparation === codes.unloaded || preparation === codes.returned)) return accepted.at(-1)!.operationId
      if (isUnloaded(line, codes)) throw new Error('Ce colis est déjà déchargé.')
      if (!unloadable(line, codes)) throw new Error('Ce colis n’est pas dans le camion.')

      // Un déchargement en conflit est tranché par ce nouveau déchargement.
      for (const conflict of mine.filter((operation) => operation.status === 'conflict')) await this.outbox.resolve(tx, conflict.operationId)
      const id = await this.outbox.enqueue(tx, {
        type: UNLOAD, target,
        payload: { tourId: tour.id, servicePackageId: line.id, condition: condition.code, reason, photoSha256s: input.photos.map((file) => file.sha256) },
      })
      for (const file of input.photos) await this.media.add(tx, { sha256: file.sha256, path: file.path, operationId: id })
      return id
    })
  }

  /**
   * Terminer le déchargement : seulement une fois la tournée partie (le serveur
   * le refuserait), motif exigé s'il reste des colis dans le camion. Elle dépend des déchargements en attente — jamais appliquée avant
   * eux ; un déchargement refusé la fait refuser, à refaire après vérification.
   */
  async submit(inventory: TruckInventory, reason: string | null): Promise<string> {
    const text = reason?.trim() || null
    if (!inventory.departed) throw new Error('Cette tournée n’est pas encore partie : le déchargement se déclare après le départ.')
    if (inventory.remaining.length > 0 && text === null) throw new Error('Des colis restent dans le camion : précisez le motif.')

    const target = { type: 'tour', id: inventory.tour.id }
    return this.db.transaction(async (tx) => {
      const pending = await this.outbox.forTarget(tx, target, ['pending'])
      const already = pending.find((operation) => operation.type === SUBMIT)
      if (already) return already.operationId
      return this.outbox.enqueue(tx, {
        type: SUBMIT, target, dependsOn: pending.filter((operation) => operation.type === UNLOAD).map((operation) => operation.operationId),
        payload: { tourId: inventory.tour.id, reason: text },
      })
    })
  }
}
