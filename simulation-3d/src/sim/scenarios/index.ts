import type { Scenario } from '../model/types'
import { damaged } from './damaged'
import { depotPickup } from './depotPickup'
import { failedDelivery } from './failedDelivery'
import { happyFlow } from './happy'
import { inventory } from './inventory'
import { missing } from './missing'
import { returnToDepot } from './returnToDepot'
import { services } from './services'
import { transfer } from './transfer'
import { undeclared } from './undeclared'
import { unknownBarcode } from './unknownBarcode'

/** Catalogue des scénarios, dans l'ordre du panneau gauche. */
export const SCENARIOS: Scenario[] = [
  happyFlow, unknownBarcode, undeclared, damaged, missing, transfer,
  failedDelivery, returnToDepot, depotPickup, inventory, services,
]

export const scenarioById = (id: string) => SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0]
