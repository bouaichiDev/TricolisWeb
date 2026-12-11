import type { MeasurementUnit } from '@/modules/measurementUnits/types/measurementUnit'

/** Une compétence (permis, habilitation) ou un équipement (hayon, frigo). */
export type QualificationKind = 'skill' | 'equipment'

/** Ce qui porte l'aptitude : une personne ou un moyen de transport. */
export type QualificationTarget = 'person' | 'transport'

export const QUALIFICATION_KINDS: QualificationKind[] = ['skill', 'equipment']
export const QUALIFICATION_TARGETS: QualificationTarget[] = ['person', 'transport']

/** Aptitude — `QualificationResource`. */
export interface Qualification {
  id: string
  organizationId: string
  code: string
  name: string
  kind: QualificationKind
  target: QualificationTarget
  /** Nul : l'aptitude s'a ou ne s'a pas, sans niveau. */
  maxLevel: number | null
  valueUnitId: string | null
  valueUnit?: MeasurementUnit | null
  isSystem: boolean
  status: string
}

/** À la modification, seuls `name` et `status` partent : le reste est figé. */
export interface QualificationPayload {
  code?: string
  name?: string
  kind?: QualificationKind
  target?: QualificationTarget
  maxLevel?: number | null
  valueUnitId?: string | null
  status?: string
}

export interface QualificationFilters {
  page: number
  perPage: number
  search?: string
  kind?: string
  target?: string
  sort?: string
  direction?: 'asc' | 'desc'
}
