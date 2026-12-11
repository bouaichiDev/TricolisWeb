import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'

import type { CollectionFilters, PeriodField } from '../types/collection'

const TEXT_KEYS = ['search', 'customerId', 'orderId', 'driverId', 'providerId', 'status', 'from', 'to'] as const
const FLAG_KEYS = ['pendingReview', 'gap', 'possibleDuplicate'] as const

function read(params: URLSearchParams): CollectionFilters {
  const text = Object.fromEntries(TEXT_KEYS.map((key) => [key, params.get(key) ?? undefined]))
  const flags = Object.fromEntries(FLAG_KEYS.map((key) => [key, params.get(key) === '1' ? true : undefined]))
  const periodField: PeriodField = params.get('periodField') === 'declared_at' ? 'declared_at' : 'created_at'

  return { ...text, ...flags, periodField, page: Number(params.get('page') ?? 1) || 1, perPage: Number(params.get('perPage') ?? 25) || 25 }
}

function write(filters: CollectionFilters): URLSearchParams {
  const params = new URLSearchParams()
  for (const key of TEXT_KEYS) {
    const value = filters[key]
    if (value) params.set(key, value)
  }
  for (const key of FLAG_KEYS) if (filters[key]) params.set(key, '1')
  if (filters.periodField === 'declared_at') params.set('periodField', 'declared_at')
  if (filters.page > 1) params.set('page', String(filters.page))
  if (filters.perPage !== 25) params.set('perPage', String(filters.perPage))

  return params
}

/** Les filtres vivent dans l'URL ; en changer un ramène à la première page. */
export function useCollectionFilters() {
  const [params, setParams] = useSearchParams()
  const filters = useMemo(() => read(params), [params])

  return {
    filters,
    patch: (next: Partial<CollectionFilters>) => setParams(write({ ...filters, page: 1, ...next }), { replace: true }),
  }
}
