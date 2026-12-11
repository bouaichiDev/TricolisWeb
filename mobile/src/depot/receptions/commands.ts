import type { Db } from '@/offline/db'
import { MediaStore } from '@/offline/media'
import { Outbox } from '@/offline/outbox'

import { distinctPhotos, type EntryMode, type Photo } from '../entryMode'

import { damageProblem } from './damage'
import { refusalProblem } from './refusalReasons'
import { REPORT } from './exceptions'
import { CHECK, targets, versionAfter } from './overlay'
import type { Finding, PackageView, ReceptionView } from './types'

export type { Photo }
export const PHOTO = 'reception.package.photo'
export const CLOSE = 'reception.close'

/** Ce qui justifie une clôture partielle : le motif, et la signature de l'agent. */
export interface CloseJustification {
  reason: string
  signature: Photo
}

/**
 * Ce que l'agent fait sur une réception, écrit sur l'appareil : chaque
 * commande enregistre ses opérations (et ses médias) dans une seule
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
   * Jusqu'à cinq photos, sans doublon : une opération chacune, qui dépend du constat.
   * Endommagé : la cause codée part avec le constat ; le serveur ouvre l'anomalie « endommagé ».
   */
  async check(reception: ReceptionView, pkg: PackageView, found: Finding, photos?: Photo | readonly Photo[], entryMode?: EntryMode): Promise<string> {
    const problem = damageProblem(found) ?? refusalProblem(found)
    if (problem !== null) throw new Error(problem)
    const cause = (found.condition === 'damaged' || found.condition === 'refused') && found.causeCode ? { causeCode: found.causeCode } : {}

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
        payload: { receptionId: reception.id, receptionPackageId: pkg.id, presence: found.presence, condition: found.condition, comment: found.comment, ...cause, ...(entryMode ? { entryMode } : {}) },
      })

      for (const photo of distinctPhotos(photos)) {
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
   * non constatés. Partielle : le motif et la signature (média envoyé avant elle).
   */
  async close(reception: ReceptionView, partial: boolean, justification?: CloseJustification): Promise<string> {
    const target = { type: 'reception', id: reception.id }

    return this.db.transaction(async (tx) => {
      const checks = (await this.outbox.forTarget(tx, target, ['pending'])).filter((operation) => operation.type === CHECK)
      const signed = partial && justification ? { reason: justification.reason.trim(), signatureSha256: justification.signature.sha256 } : {}
      const id = await this.outbox.enqueue(tx, {
        type: CLOSE, target, dependsOn: checks.map((operation) => operation.operationId),
        entityVersion: reception.pendingOperations.length > 0 ? null : reception.version,
        payload: { receptionId: reception.id, partial, ...signed },
      })
      if (partial && justification) await this.media.add(tx, { sha256: justification.signature.sha256, path: justification.signature.path, operationId: id })
      return id
    })
  }

  /**
   * Signaler un code scanné hors de la réception (« colis inconnu ») : rien n'est créé, le
   * responsable le traitera. Le serveur garde une exception ouverte par code : un second
   * signalement ne fait pas de doublon.
   */
  async reportUnknown(reception: ReceptionView, code: string, comment: string | null, photo?: Photo): Promise<string> {
    const target = { type: 'reception', id: reception.id }
    const text = comment?.trim() || null

    return this.db.transaction(async (tx) => {
      const id = await this.outbox.enqueue(tx, {
        type: REPORT, target,
        payload: { receptionId: reception.id, code: code.trim(), comment: text, ...(photo ? { photoSha256: photo.sha256 } : {}) },
      })
      if (photo) await this.media.add(tx, { sha256: photo.sha256, path: photo.path, operationId: id })
      return id
    })
  }

  /** Garder la valeur du serveur : le conflit est tranché, rien n'est renvoyé. */
  async keepServerValue(operationId: string): Promise<void> {
    await this.outbox.resolve(undefined, operationId)
  }
}
