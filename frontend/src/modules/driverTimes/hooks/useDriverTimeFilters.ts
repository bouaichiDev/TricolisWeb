import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'

import type { DriverTimeFilters } from '../types/driverTime'
import { localDate } from '../utils/driverTimeFormat'

const DEFAULT_DAYS = 7

function defaultPeriod(): { from: string; to: string } {
  const today = new Date()
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (DEFAULT_DAYS - 1))

  return { from: localDate(start), to: localDate(today) }
}

function read(params: URLSearchParams, period: { from: string; to: string }): DriverTimeFilters {
  return {
    from: params.get('from') ?? period.from,
    to: params.get('to') ?? period.to,
    driverId: params.get('driverId') ?? undefined,
    providerId: params.get('providerId') ?? undefined,
    tourId: params.get('tourId') ?? undefined,
    type: params.get('type') ?? undefined,
    anomaly: params.get('anomaly') === '1',
    page: Number(params.get('page') ?? 1) || 1,
    perPage: Number(params.get('perPage') ?? 25) || 25,
  }
}

function write(filters: DriverTimeFilters): URLSearchParams {
  const params = new URLSearchParams({ from: filters.from, to: filters.to })
  for (const key of ['driverId', 'providerId', 'tourId', 'type'] as const) {
    const value = filters[key]
    if (value) params.set(key, value)
  }
  if (filters.anomaly) params.set('anomaly', '1')
  if (filters.page > 1) params.set('page', String(filters.page))
  if (filters.perPage !== 25) params.set('perPage', String(filters.perPage))

  return params
}

/**
 * Les filtres de l'écran, portés par l'URL : un responsable partage un lien
 * « anomalies de la semaine », et le précédent du navigateur retrouve la liste
 * filtrée. Changer un filtre ramène à la première page.
 */
export function useDriverTimeFilters() {
  const [params, setParams] = useSearchParams()
  const period = useMemo(defaultPeriod, [])
  const filters = useMemo(() => read(params, period), [params, period])

  return {
    filters,
    patch: (next: Partial<DriverTimeFilters>) => setParams(write({ ...filters, page: 1, ...next }), { replace: true }),
  }
}
