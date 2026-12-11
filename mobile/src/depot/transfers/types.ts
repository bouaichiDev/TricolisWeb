export const TRANSFER_CREATE = 'depot.transfer.create'
export const TRANSFER_PACKAGE = 'depot.transfer.package'
export const TRANSFER_LOAD = 'depot.transfer.load'
export const TRANSFER_SHIP = 'depot.transfer.ship'
export const TRANSFER_CANCEL = 'depot.transfer.cancel'
export const TRANSFER_TYPES = [TRANSFER_CREATE, TRANSFER_PACKAGE, TRANSFER_LOAD, TRANSFER_SHIP, TRANSFER_CANCEL]

export type TransferStatus = 'preparing' | 'shipped' | 'cancelled'
export type TransferLineStatus = 'planned' | 'loaded' | 'shipped'

/** Un colis d'un transfert ; à l'arrivée, ce que la réception générée en dit (`presence`, `condition`). */
export interface TransferLine {
  id: string | null
  packageId: string
  barcode: string | null
  aliases: string[]
  status: TransferLineStatus
  locationCode: string | null
  loadedAt?: string | null
  arrival: { presence: string; condition: string } | null
}

/** Un transfert tel que le serveur le sert (`DepotTransferRows`). */
export interface TransferRow {
  [key: string]: unknown
  id: string
  reference: string
  status: TransferStatus
  received: boolean
  direction: 'out' | 'in' | null
  fromDepotId: string
  fromDepotName: string | null
  toDepotId: string
  toDepotName: string | null
  transport: string | null
  shippedAt: string | null
  receptionIds: string[]
  version: number
  lines: TransferLine[]
}

export interface TransferView extends TransferRow {
  waiting: number
  problem: { kind: 'rejected' | 'conflict'; operationId: string; message: string | null } | null
  local: boolean
}

export interface TransferDepot {
  [key: string]: unknown
  id: string
  name: string
}
