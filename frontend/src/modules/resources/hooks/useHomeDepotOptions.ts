import { useQueries, useQuery } from '@tanstack/react-query'

import { agenciesApi } from '@/modules/agencies/api/agencies.api'
import { depotsApi } from '@/modules/depots/api/depots.api'
import type { AsyncOption } from '@/shared/components/form/AsyncSelect'

/**
 * Tous les dépôts de l’organisation, pour choisir un dépôt de rattachement.
 *
 * L’API n’expose les dépôts que sous une agence : on lit les agences, puis les
 * dépôts de chacune. Le libellé porte l’agence, car deux agences peuvent avoir
 * un dépôt du même nom. Les clés rejoignent celles des sélecteurs de commande.
 */
export function useHomeDepotOptions() {
  const agencies = useQuery({
    queryKey: ['orders', 'scope', 'agencies', 'all'],
    queryFn: () => agenciesApi.list({ page: 1, perPage: 100 }),
    staleTime: 10 * 60 * 1000,
  })

  const list = agencies.data?.data ?? []
  const depots = useQueries({
    queries: list.map((agency) => ({
      queryKey: ['orders', 'scope', 'depots', agency.id],
      queryFn: () => depotsApi.list(agency.id, { perPage: 100 }),
      staleTime: 10 * 60 * 1000,
    })),
  })

  const options = list.flatMap((agency, index) =>
    (depots[index]?.data?.data ?? []).map(
      (depot): AsyncOption => ({ value: depot.id, label: depot.name, hint: `${depot.code} · ${agency.name}` }),
    ),
  )

  return { options, isLoading: agencies.isPending || depots.some((query) => query.isPending) }
}
