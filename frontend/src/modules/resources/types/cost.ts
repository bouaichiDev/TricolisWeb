import type { ResourceType } from './resource'

export type CostType = 'per_day' | 'per_tour' | 'per_km' | 'per_hour' | 'per_stop'

export const COST_TYPES: CostType[] = ['per_day', 'per_tour', 'per_km', 'per_hour', 'per_stop']

/** Coût daté d’une ressource — `ResourceCostResource`. `amount` a quatre décimales. */
export interface ResourceCost {
  id: string
  resourceType: ResourceType
  resourceId: string
  costType: CostType
  amount: string
  currencyCode: string
  validFrom: string | null
  validTo: string | null
  createdAt: string | null
}

/** Le type de coût ne se modifie pas : il n’est envoyé qu’à la création. */
export interface ResourceCostPayload {
  costType?: CostType
  amount: string
  currencyCode?: string | null
  validFrom?: string | null
  validTo?: string | null
}
