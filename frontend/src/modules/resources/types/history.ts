import type { CostType } from './cost'

/** Aptitude valable à la date lue — `ResourceHistory::qualifications()`. */
export interface HistoryQualification {
  qualificationId: string
  code: string
  name: string
  kind: 'skill' | 'equipment'
  level: number | null
  value: string | null
  unit: string | null
  validFrom: string | null
  validTo: string | null
}

export interface HistoryCost {
  id: string
  costType: CostType
  amount: string
  currencyCode: string
  validFrom: string | null
  validTo: string | null
}

/**
 * Une ressource à une date — `ResourceSnapshotResource`, plus la frise des versions.
 *
 * `capacities` : code d’unité => valeur à quatre décimales. `costs` reste vide
 * sans `resources.costs.view`. `beforeFirstVersion` : la date précède la première
 * version connue, les caractéristiques sont alors celles de cette première version.
 */
export interface ResourceHistoryView {
  at: string
  versioned: boolean
  characteristics: Record<string, string | number | boolean | null>
  qualifications: HistoryQualification[]
  capacities: Record<string, string>
  workSlots: unknown[]
  costs: HistoryCost[]
  versions: { validFrom: string }[]
  beforeFirstVersion: boolean
}
