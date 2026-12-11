import { AliasCommands } from '@/depot/aliases/commands'
import { DepotClaimCommands } from '@/depot/claims/commands'
import { DepotStatsStore } from '@/depot/dashboard/stats'
import { InventoryRepository } from '@/depot/inventory/repository'
import { LocationRepository } from '@/depot/locations/repository'
import { PalletCommands } from '@/depot/pallets/commands'
import { PalletRepository } from '@/depot/pallets/repository'
import { PickupRepository } from '@/depot/pickups/repository'
import { ProvisionalCommands } from '@/depot/provisional/commands'
import { ReceptionCommands } from '@/depot/receptions/commands'
import { ReceptionRepository } from '@/depot/receptions/repository'
import { StockRepository } from '@/depot/stock/repository'
import { TransferRepository } from '@/depot/transfers/repository'
import type { PrinterAdapter } from '@/labels/adapters'
import type { LabelContent, LabelKind } from '@/labels/document'
import { LabelHistory } from '@/labels/history'
import { labelContent } from '@/labels/sources'
import type { Db } from '@/offline/db'
import { Outbox } from '@/offline/outbox'
import type { Settings } from '@/offline/settings'
import { API_URL } from '@/config'

import { depotStatsFetcher } from './depotStats'
import { printers } from './printing'

/** Les services du plancher du dépôt : palettes, emplacements, codes alternatifs, colis sans fiche, étiquettes. */
export interface DepotFloorServices {
  receptions: { repository: ReceptionRepository; commands: ReceptionCommands; claims: DepotClaimCommands }
  /** Tableau de bord du dépôt : en ligne, dernier tableau gardé hors ligne. */
  depotStats: DepotStatsStore
  pallets: { repository: PalletRepository; commands: PalletCommands }
  aliases: AliasCommands
  locations: LocationRepository
  provisional: ProvisionalCommands
  /** Le contenu d'une étiquette lu sur l'appareil (hors ligne compris). */
  labelContent: (kind: LabelKind, id: string, depotId: string) => Promise<LabelContent | null>
  printers: PrinterAdapter[]
  labelHistory: LabelHistory
  /** Retraits client, transferts entre dépôts, inventaires : lus et préparés hors ligne. */
  pickups: PickupRepository
  transfers: TransferRepository
  inventory: InventoryRepository
}

export function depotFloorServices(db: Db, settings: Settings, token: () => Promise<string | null>): DepotFloorServices {
  return {
    receptions: { repository: new ReceptionRepository(db), commands: new ReceptionCommands(db), claims: new DepotClaimCommands(db) },
    depotStats: new DepotStatsStore(settings, depotStatsFetcher(API_URL, token)),
    pallets: { repository: new PalletRepository(db), commands: new PalletCommands(db) },
    aliases: new AliasCommands(db),
    locations: new LocationRepository(db),
    provisional: new ProvisionalCommands(db),
    labelContent: (kind, id, depotId) => labelContent(kind, id, depotId, { stock: new StockRepository(db), pallets: new PalletRepository(db), locations: new LocationRepository(db), outbox: new Outbox(db) }),
    printers: printers(),
    labelHistory: new LabelHistory(db),
    pickups: new PickupRepository(db),
    transfers: new TransferRepository(db),
    inventory: new InventoryRepository(db),
  }
}
