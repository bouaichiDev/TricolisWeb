import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'

import type { PackageAnomalyFilters } from '../types/packageAnomaly'

const TEXT_KEYS = ['search', 'status', 'type', 'depotId', 'tourId', 'from', 'to'] as const

function read(params: URLSearchParams): PackageAnomalyFilters {
  const text = Object.fromEntries(TEXT_KEYS.map((key) => [key, params.get(key) ?? undefined]))

  return { ...text, page: Number(params.get('page') ?? 1) || 1, perPage: Number(params.get('perPage') ?? 25) || 25 }
}

function write(filters: PackageAnomalyFilters): URLSearchParams {
  const params = new URLSearchParams()
  for (const key of TEXT_KEYS) {
    const value = filters[key]
    if (value) params.set(key, value)
  }
  if (filters.page > 1) params.set('page', String(filters.page))
  if (filters.perPage !== 25) params.set('perPage', String(filters.perPage))

  return params
}

/** Les filtres vivent dans l'URL : le lien se partage, le précédent retrouve la liste. Changer un filtre ramène à la première page. */
export function usePackageAnomalyFilters() {
  const [params, setParams] = useSearchParams()
  const filters = useMemo(() => read(params), [params])

  return {
    filters,
    patch: (next: Partial<PackageAnomalyFilters>) => setParams(write({ ...filters, page: 1, ...next }), { replace: true }),
  }
}
