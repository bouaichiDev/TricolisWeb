import type { LocationRepository } from '@/depot/locations/repository'
import type { PalletRepository } from '@/depot/pallets/repository'
import { provisionalBarcode, PROVISIONAL } from '@/depot/provisional/commands'
import type { StockRepository } from '@/depot/stock/repository'
import type { Outbox } from '@/offline/outbox'

import type { LabelContent, LabelKind } from './document'

interface Sources {
  stock: Pick<StockRepository, 'detail'>
  pallets: Pick<PalletRepository, 'detail'>
  locations: Pick<LocationRepository, 'list'>
  outbox: Pick<Outbox, 'ofTypes'>
}

const kg = (value: unknown) => (typeof value === 'number' && value > 0 ? `${value.toLocaleString('fr-FR')} kg` : null)

/**
 * Le contenu d'une étiquette, lu sur l'appareil (hors ligne compris) : toujours le code que le serveur résout
 * (référence Tricolis du colis, identification provisoire, référence de palette, code-barres d'emplacement), et
 * seulement des informations déjà servies au dépôt. Rien n'est créé.
 */
export async function labelContent(kind: LabelKind, id: string, depotId: string, sources: Sources): Promise<LabelContent | null> {
  if (kind === 'package') {
    const pkg = await sources.stock.detail(id, depotId)
    if (pkg === null || pkg.barcode === null) return null
    return { kind, subjectId: id, code: pkg.barcode, title: 'Colis', lines: [pkg.order.customer.name, pkg.order.number ? `Commande ${pkg.order.number}` : null, pkg.reference, kg(pkg.weight)].filter((line): line is string => Boolean(line)) }
  }
  if (kind === 'provisional') {
    const entry = (await sources.outbox.ofTypes(undefined, [PROVISIONAL], ['pending', 'accepted', 'rejected', 'conflict'])).find((operation) => operation.payload.provisionalId === id)
    if (entry === undefined) return null
    const payload = entry.payload as Record<string, unknown>
    return { kind, subjectId: id, code: provisionalBarcode(id), title: 'Colis sans fiche — à rapprocher', lines: [payload.externalCode ? `Code externe ${String(payload.externalCode)}` : null, typeof payload.description === 'string' ? payload.description : null, kg(payload.weight)].filter((line): line is string => Boolean(line)) }
  }
  if (kind === 'pallet') {
    const pallet = await sources.pallets.detail(depotId, id)
    if (pallet === null) return null
    return { kind, subjectId: id, code: pallet.reference, title: 'Palette', lines: [`${pallet.packageIds.length} colis`, pallet.locationCode ? `Emplacement ${pallet.locationCode}` : null, kg(pallet.weight)].filter((line): line is string => Boolean(line)) }
  }
  const location = (await sources.locations.list(depotId)).find((row) => row.id === id)
  if (location === undefined) return null
  return { kind, subjectId: id, code: location.barcode ?? location.code, title: `Emplacement ${location.code}`, lines: [[location.zone, location.aisle, location.rack, location.level].filter(Boolean).join(' · ')].filter(Boolean) }
}
