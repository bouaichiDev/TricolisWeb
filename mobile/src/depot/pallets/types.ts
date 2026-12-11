import type { TargetOperation } from '@/offline/outbox'

export const PALLET_CREATE = 'pallet.create'
export const PALLET_ADD = 'pallet.package.add'
export const PALLET_REMOVE = 'pallet.package.remove'
export const PALLET_STORE = 'pallet.store'
export const PALLET_TYPES = [PALLET_CREATE, PALLET_ADD, PALLET_REMOVE, PALLET_STORE]

/** Une palette active du dépôt (`DepotPallets::row`). */
export interface PalletRow {
  [key: string]: unknown
  id: string
  reference: string
  depotId: string
  status: string
  locationId: string | null
  locationCode: string | null
  packageIds: string[]
  weight: number
  volume: number
  overWeight: boolean
  overVolume: boolean
  version: number
}

/** Ce que l'agent voit : la palette du serveur recouverte de ses gestes encore sur l'appareil. */
export interface PalletView extends PalletRow {
  /** Gestes pas encore acceptés par le serveur. */
  waiting: number
  /** Le dernier geste refusé ou en conflit, et pourquoi. */
  problem: { kind: 'rejected' | 'conflict'; operationId: string; message: string | null } | null
  /** Créée sur l'appareil, pas encore connue du serveur. */
  local: boolean
}

export type PalletOperation = TargetOperation
