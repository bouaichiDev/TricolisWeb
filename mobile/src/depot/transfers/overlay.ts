import type { TargetOperation } from '@/offline/outbox'

import { TRANSFER_CANCEL, TRANSFER_CREATE, TRANSFER_LOAD, TRANSFER_PACKAGE, TRANSFER_SHIP, type TransferLine, type TransferRow, type TransferView } from './types'

/** `TRF-` et les 8 derniers caractères de l'identifiant, comme le serveur (`DepotTransfer::referenceFor`). */
export const transferReference = (id: string) => `TRF-${id.slice(-8).toUpperCase()}`

/** Ce que l'appareil sait d'un colis qu'on ajoute (code, emplacement) : lu dans le stock servi. */
export type PackageInfo = (packageId: string) => { barcode: string | null; aliases: string[]; locationCode: string | null } | undefined

/** Un transfert créé sur l'appareil, en préparation, vide, avec la référence que le serveur lui donnera. */
export function localTransfer(operation: TargetOperation, depotNames: ReadonlyMap<string, string>): TransferRow {
  const id = String(operation.payload.transferId)
  const toDepotId = String(operation.payload.toDepotId)
  return {
    id, reference: transferReference(id), status: 'preparing', received: false, direction: 'out', fromDepotId: String(operation.payload.depotId), fromDepotName: null,
    toDepotId, toDepotName: depotNames.get(toDepotId) ?? null, transport: typeof operation.payload.transport === 'string' ? operation.payload.transport : null,
    shippedAt: null, receptionIds: [], version: 0, lines: [],
  }
}

/**
 * Le transfert vu par l'agent : contenu et état du serveur, recouverts des gestes en attente dans l'ordre (ajout,
 * retrait, chargement, expédition, annulation). L'expédition en attente montre les colis non chargés hors du transfert,
 * comme le serveur le fera. Rien n'est écrit dans le cache.
 */
export function overlayTransfer(row: TransferRow, operations: readonly TargetOperation[], info: PackageInfo): TransferView {
  const mine = operations.filter((operation) => operation.payload.transferId === row.id)
  let lines: TransferLine[] = row.lines.map((line) => ({ ...line }))
  let { status, transport } = row
  const packageOf = (operation: TargetOperation) => (typeof operation.payload.packageId === 'string' ? operation.payload.packageId : null)

  for (const operation of mine.filter((entry) => entry.status === 'pending')) {
    const packageId = packageOf(operation)
    if (operation.type === TRANSFER_PACKAGE && packageId !== null) {
      lines = lines.filter((line) => line.packageId !== packageId)
      if (operation.payload.present === true) {
        const known = info(packageId)
        lines.push({ id: null, packageId, barcode: known?.barcode ?? null, aliases: known?.aliases ?? [], status: 'planned', locationCode: known?.locationCode ?? null, arrival: null })
      }
    }
    if (operation.type === TRANSFER_LOAD && packageId !== null) lines = lines.map((line) => (line.packageId === packageId ? { ...line, status: 'loaded' } : line))
    if (operation.type === TRANSFER_SHIP) {
      status = 'shipped'
      lines = lines.filter((line) => line.status === 'loaded').map((line) => ({ ...line, status: 'shipped' }))
      transport = typeof operation.payload.transport === 'string' ? operation.payload.transport : transport
    }
    if (operation.type === TRANSFER_CANCEL) status = 'cancelled'
  }
  const last = mine.filter((entry) => entry.status === 'rejected' || entry.status === 'conflict').at(-1)

  return {
    ...row, status, transport, lines,
    waiting: mine.filter((entry) => entry.status === 'pending').length,
    problem: last ? { kind: last.status === 'conflict' ? 'conflict' : 'rejected', operationId: last.operationId, message: last.result?.message ?? null } : null,
    local: mine.some((entry) => entry.type === TRANSFER_CREATE && entry.status === 'pending'),
  }
}

/** Le colis est-il déjà dans un autre transfert en préparation (servi ou en attente) ? */
export function otherTransferOf(transfers: readonly TransferView[], transferId: string, packageId: string): TransferView | null {
  return transfers.find((transfer) => transfer.id !== transferId && transfer.status === 'preparing' && transfer.lines.some((line) => line.packageId === packageId)) ?? null
}
