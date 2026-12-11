import type { Db } from './db'

/** Ce qui rend une opération lisible, gardé avec elle : ni l'entité ni l'écran ne sont toujours encore là pour le dire. */
export interface OperationContext {
  parcel?: string
  order?: string
  customer?: string
  tour?: string
  reception?: string
  stop?: number
}

type Row = Record<string, unknown>

const text = (value: unknown) => (typeof value === 'string' && value !== '' ? value : undefined)

function compact(context: OperationContext): OperationContext {
  return Object.fromEntries(Object.entries(context).filter(([, value]) => value !== undefined))
}

interface Described {
  target?: { type: string; id?: string } | null
  payload: Record<string, unknown>
}

/**
 * Lit dans le cache ce que l'agent voyait au moment du geste. Une opération d'une
 * tournée réaffectée, d'un colis supprimé reste ainsi lisible une fois l'entité
 * retirée de l'appareil. Peu de lectures, par clé primaire.
 */
export async function operationContext(db: Db, { target, payload }: Described): Promise<OperationContext> {
  const row = async (type: string, id: unknown): Promise<Row | null> => {
    if (typeof id !== 'string') return null
    const found = await db.first<{ data: string }>('SELECT data FROM entities WHERE type = ? AND id = ? LIMIT 1', [type, id])
    return found === null ? null : (JSON.parse(found.data) as Row)
  }
  const context: OperationContext = {}

  const tourId = payload.tourId ?? (target?.type === 'tour' ? target.id : undefined)
  const tour = await row('tour', tourId)
  context.tour = text(tour?.number)

  if (typeof payload.servicePackageId === 'string') {
    const line = await row('tour_package', payload.servicePackageId) as { package?: { barcode?: string }; order?: { number?: string; customer?: { name?: string } } } | null
    context.parcel = text(line?.package?.barcode)
    context.order = text(line?.order?.number)
    context.customer = text(line?.order?.customer?.name)
    if (line === null) {
      const back = await row('tour_return', tourId) as { tourNumber?: string; lines?: { servicePackageId?: string; barcode?: string }[] } | null
      context.tour ??= text(back?.tourNumber)
      context.parcel = text(back?.lines?.find((entry) => entry.servicePackageId === payload.servicePackageId)?.barcode)
      // Un colis à restituer : sa tournée n'est plus sur l'appareil, seule cette ligne dit de quoi il s'agit.
      const restitution = await row('truckRestitution', payload.servicePackageId)
      context.tour ??= text(restitution?.tourNumber)
      context.parcel ??= text(restitution?.barcode)
    }
  }

  const stop = await row('tour_stop', payload.stopId)
  if (typeof stop?.sequence === 'number') context.stop = stop.sequence

  const receptionId = payload.receptionId ?? (target?.type === 'reception' ? target.id : undefined)
  context.reception = text((await row('reception', receptionId))?.displayNumber)
  if (typeof payload.receptionPackageId === 'string') context.parcel = text((await row('reception_package', payload.receptionPackageId))?.barcode)
  else if (typeof payload.packageBarcode === 'string') context.parcel ??= payload.packageBarcode

  const packageId = payload.packageId ?? (target?.type === 'package' ? target.id : undefined)
  if (typeof packageId === 'string') context.parcel = text((await row('package', packageId))?.barcode)

  return compact(context)
}
