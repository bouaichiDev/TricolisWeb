import { ALIAS } from '@/offline/codes'
import type { Db } from '@/offline/db'
import { Outbox } from '@/offline/outbox'

/**
 * Associer un code externe à un colis connu du dépôt, ou le désactiver, sur l'appareil : le code est reconnu tout de
 * suite (codes en attente recouvrant les codes servis), puis le serveur tranche (code déjà porté par un autre colis :
 * refus visible dans « À traiter »). Jamais de nouveau colis.
 */
export class AliasCommands {
  private readonly outbox: Outbox

  constructor(db: Db) {
    this.outbox = new Outbox(db)
  }

  associate(depotId: string, packageId: string, code: string): Promise<string> {
    const value = code.trim()
    if (value === '') return Promise.reject(new Error('Scannez ou saisissez le code à associer.'))
    return this.outbox.enqueue(undefined, { type: ALIAS, target: { type: 'package', id: packageId }, payload: { depotId, packageId, code: value } })
  }

  deactivate(depotId: string, packageId: string, code: string, reason: string): Promise<string> {
    if (reason.trim().length < 3) return Promise.reject(new Error('Indiquez pourquoi ce code est retiré.'))
    return this.outbox.enqueue(undefined, { type: ALIAS, target: { type: 'package', id: packageId }, payload: { depotId, packageId, code, active: false, reason: reason.trim() } })
  }
}
