import type { Db } from '@/offline/db'
import { MediaStore } from '@/offline/media'
import { Outbox } from '@/offline/outbox'

import { CHECK, targets, versionAfter } from './overlay'
import type { Finding, PackageView, ReceptionView } from './types'

export const PHOTO = 'reception.package.photo'
export const CLOSE = 'reception.close'

export interface Photo {
  path: string
  sha256: string
}

/**
 * Ce que l'agent fait sur une réception, écrit sur l'appareil : chaque
 * commande enregistre ses opérations (et son média) dans une seule
 * transaction. Rien n'est appliqué au cache : le serveur décidera.
 */
export class ReceptionCommands {
  private readonly outbox: Outbox
  private readonly media: MediaStore

  constructor(private readonly db: Db) {
    this.outbox = new Outbox(db)
    this.media = new MediaStore(db)
  }

  /**
   * Constater un colis. La version envoyée est celle que l'agent a vue :
   * - un constat déjà en attente sur ce colis → on en dépend, avec la
   *   version qu'il produira une fois accepté (inchangée s'il est identique) ;
   * - un conflit sur ce colis → la version serveur montrée, et le conflit
   *   est tranché par ce nouveau constat.
   */
  async check(reception: ReceptionView, pkg: PackageView, found: Finding, photo?: Photo): Promise<string> {
    if (found.condition === 'damaged' && (found.comment ?? '').trim() === '') {
      throw new Error('Décrivez le dommage : le commentaire est obligatoire pour un colis abîmé.')
    }

    const target = { type: 'reception', id: reception.id }

    return this.db.transaction(async (tx) => {
      const mine = (await this.outbox.forTarget(tx, target, ['pending', 'conflict']))
        .filter((operation) => operation.type === CHECK && targets(operation, pkg))
      const pending = mine.filter((operation) => operation.status === 'pending').at(-1)
      const conflict = mine.filter((operation) => operation.status === 'conflict').at(-1)
      const serverVersion = Number((conflict?.result?.current as { version?: number } | undefined)?.version ?? pkg.version)

      if (conflict && !pending) await this.outbox.resolve(tx, conflict.operationId)

      const checkId = await this.outbox.enqueue(tx, {
        type: CHECK, target, dependsOn: pending ? [pending.operationId] : [],
        entityVersion: pending ? versionAfter(pkg, mine.filter((operation) => operation.status === 'pending')) : serverVersion,
        payload: { receptionId: reception.id, receptionPackageId: pkg.id, presence: found.presence, condition: found.condition, comment: found.comment },
      })

      if (photo) {
        const photoId = await this.outbox.enqueue(tx, {
          type: PHOTO, target, dependsOn: [checkId],
          payload: { receptionId: reception.id, receptionPackageId: pkg.id, mediaSha256: photo.sha256 },
        })
        await this.media.add(tx, { sha256: photo.sha256, path: photo.path, operationId: photoId })
      }

      return checkId
    })
  }

  /**
   * Clôturer. Sans constat en attente, la décision porte sur la version vue
   * (changée entre-temps : conflit). Avec des constats en attente, ils
   * changeront la réception avant elle : la clôture part sans version mais en
   * dépend — un constat en conflit ou rejeté fait rejeter la clôture, que
   * l'agent refait en connaissance de cause. Le serveur revérifie les colis
   * non constatés.
   */
  async close(reception: ReceptionView, partial: boolean): Promise<string> {
    const target = { type: 'reception', id: reception.id }

    return this.db.transaction(async (tx) => {
      const checks = (await this.outbox.forTarget(tx, target, ['pending'])).filter((operation) => operation.type === CHECK)
      return this.outbox.enqueue(tx, {
        type: CLOSE, target, dependsOn: checks.map((operation) => operation.operationId),
        entityVersion: reception.pendingOperations.length > 0 ? null : reception.version,
        payload: { receptionId: reception.id, partial },
      })
    })
  }

  /** Garder la valeur du serveur : le conflit est tranché, rien n'est renvoyé. */
  async keepServerValue(operationId: string): Promise<void> {
    await this.outbox.resolve(undefined, operationId)
  }
}
