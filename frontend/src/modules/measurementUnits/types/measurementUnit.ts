/** Dimension d'une unité de mesure : ce qu'elle mesure. */
export type UnitDimension = 'weight' | 'volume' | 'length' | 'count' | 'time'

export const UNIT_DIMENSIONS: UnitDimension[] = ['weight', 'volume', 'length', 'count', 'time']

/** Unité de mesure — `MeasurementUnitResource`. Une unité système est en lecture seule. */
export interface MeasurementUnit {
  id: string
  organizationId: string
  code: string
  name: string
  symbol: string
  dimension: UnitDimension
  isSystem: boolean
  status: string
}

/** `code` et `dimension` ne se modifient pas : `UpdateMeasurementUnitRequest`. */
export interface MeasurementUnitPayload {
  code?: string
  name?: string
  symbol?: string
  dimension?: UnitDimension
  status?: string
}

export interface MeasurementUnitFilters {
  page: number
  perPage: number
  search?: string
  sort?: string
  direction?: 'asc' | 'desc'
}
