import { useQuery } from '@tanstack/react-query'

import { driversApi } from '@/modules/drivers/api/drivers.api'
import { driverKeys } from '@/modules/drivers/hooks/useDrivers'
import { providersApi } from '@/modules/providers/api/providers.api'
import { providerKeys } from '@/modules/providers/hooks/useProviders'
import { toursApi } from '@/modules/tours/api/tours.api'
import { tourKeys } from '@/modules/tours/hooks/useTours'
import { usePermissions } from '@/shared/hooks/usePermission'

const STALE = 5 * 60 * 1000

/**
 * Les listes proposées s'arrêtent à 100 lignes, et aucune recherche asynchrone n'existe pour un filtre :
 * au-delà, on le dit au lieu de laisser croire que la liste est complète.
 */
const truncation = (data?: { data: unknown[]; meta: { total: number } }) =>
  data !== undefined && data.meta.total > data.data.length ? { shown: data.data.length, total: data.meta.total } : null

/** Les chauffeurs proposés, ceux du fournisseur choisi s'il y en a un. */
export function useDriverOptions(providerId?: string) {
  const filters = { page: 1, perPage: 100, sort: 'name', direction: 'asc' as const, providerId }
  const query = useQuery({ queryKey: driverKeys.list(filters), queryFn: () => driversApi.list(filters), staleTime: STALE })

  return {
    isLoading: query.isPending,
    truncated: truncation(query.data),
    options: (query.data?.data ?? []).map((driver) => ({ value: driver.id, label: driver.name, hint: driver.code })),
  }
}

/**
 * Les fournisseurs proposés. Pas sans `providers.view` : `drivers.view` suffit à
 * l'écran, et demander quand même donnerait un 403 à chaque ouverture.
 */
export function useFilterProviderOptions() {
  const { has } = usePermissions()
  const enabled = has('providers.view')
  const filters = { page: 1, perPage: 100 }
  const query = useQuery({ queryKey: providerKeys.list(filters), queryFn: () => providersApi.list(filters), enabled, staleTime: STALE })

  return {
    enabled,
    isLoading: enabled && query.isPending,
    truncated: truncation(query.data),
    options: (query.data?.data ?? []).map((provider) => ({ value: provider.id, label: provider.name, hint: provider.code })),
  }
}

/** Les tournées de la période. Même règle : pas sans `tours.view`. */
export function useFilterTourOptions(from: string, to: string) {
  const { has } = usePermissions()
  const enabled = has('tours.view')
  const filters = { page: 1, perPage: 100, tourDateFrom: from, tourDateTo: to }
  const query = useQuery({ queryKey: tourKeys.list(filters), queryFn: () => toursApi.list(filters), enabled, staleTime: STALE })

  return {
    enabled,
    isLoading: enabled && query.isPending,
    truncated: truncation(query.data),
    options: (query.data?.data ?? []).map((tour) => ({ value: tour.id, label: tour.tourNumber })),
  }
}
