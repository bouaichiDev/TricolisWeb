import { PALLET_ADD, PALLET_CREATE, PALLET_REMOVE, PALLET_STORE, type PalletOperation, type PalletRow, type PalletView } from './types'

/** Une palette créée sur l'appareil : vide, sans emplacement, avec la référence que le serveur lui donnera. */
export function localPallet(operation: PalletOperation): PalletRow {
  const id = String(operation.payload.palletId)
  return {
    id, reference: palletReference(id), depotId: String(operation.payload.depotId), status: 'active', locationId: null, locationCode: null,
    packageIds: [], weight: 0, volume: 0, overWeight: false, overVolume: false, version: 0,
  }
}

/** `PAL-` et les 8 derniers caractères de l'identifiant, comme le serveur (`Pallet::referenceFor`). */
export const palletReference = (id: string) => `PAL-${id.slice(-8).toUpperCase()}`

/**
 * La palette vue par l'agent : contenu et emplacement du serveur, recouverts des gestes en attente, dans l'ordre.
 * Démontée en attente : elle disparaît de la liste. Rien n'est écrit dans le cache ; le serveur décidera.
 */
export function overlayPallet(row: PalletRow, operations: readonly PalletOperation[], codes: ReadonlyMap<string, string>): PalletView | null {
  const mine = operations.filter((operation) => operation.payload.palletId === row.id)
  let packageIds = [...row.packageIds]
  let { locationId, locationCode } = row
  for (const operation of mine.filter((entry) => entry.status === 'pending')) {
    const packageId = typeof operation.payload.packageId === 'string' ? operation.payload.packageId : null
    if (operation.type === PALLET_ADD && packageId !== null && !packageIds.includes(packageId)) packageIds = [...packageIds, packageId]
    if (operation.type === PALLET_REMOVE && packageId !== null) packageIds = packageIds.filter((id) => id !== packageId)
    if (operation.type === PALLET_STORE && operation.payload.dismantle === true) return null
    if (operation.type === PALLET_STORE && typeof operation.payload.locationId === 'string') {
      locationId = operation.payload.locationId
      locationCode = codes.get(locationId) ?? locationCode
    }
  }
  const last = mine.filter((entry) => entry.status === 'rejected' || entry.status === 'conflict').at(-1)

  return {
    ...row, packageIds, locationId, locationCode,
    waiting: mine.filter((entry) => entry.status === 'pending').length,
    problem: last ? { kind: last.status === 'conflict' ? 'conflict' : 'rejected', operationId: last.operationId, message: last.result?.message ?? null } : null,
    local: mine.some((entry) => entry.type === PALLET_CREATE && entry.status === 'pending'),
  }
}

/** Les gestes qui touchent un colis donné en attente : le colis est-il déjà en route vers une palette ? */
export function pendingPalletOf(operations: readonly PalletOperation[], packageId: string): string | null {
  const last = operations.filter((entry) => entry.status === 'pending' && entry.payload.packageId === packageId && [PALLET_ADD, PALLET_REMOVE].includes(entry.type)).at(-1)
  return last?.type === PALLET_ADD ? String(last.payload.palletId) : null
}
