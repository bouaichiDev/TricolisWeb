import type { CostType } from '@/modules/resources/types/cost'
import type { ResourceType } from '@/modules/resources/types/resource'

/** Ligne d’une estimation ; `quantity` et `amount` sont nuls quand la ligne est exclue du total. */
export interface TourCostLine {
  resourceType: ResourceType
  resourceId: string
  costType: CostType
  quantity: string | null
  rate: string
  amount: string | null
}

/** Coût et marge estimés — `TourCostResource`. Montants à deux décimales, en chaînes. */
export interface TourCostEstimate {
  total: string
  currency: string
  revenue: string | null
  margin: string | null
  lines: TourCostLine[]
  warnings: string[]
}
