import { api } from '@/shared/api/client'
import type { ApiResource } from '@/shared/api/types'

/** Un quai de dépôt (écart 9) : actif, il se choisit à la fin de préparation d'une tournée. */
export interface DepotDock {
  id: string
  code: string
  name: string
  status: 'active' | 'inactive'
}

/** Quais d'un dépôt : on les crée, renomme ou désactive ; on ne les supprime pas. */
export const docksApi = {
  list: (depotId: string) => api.get<ApiResource<DepotDock[]>>(`/depots/${depotId}/docks`).then((r) => r.data),

  create: (depotId: string, input: { code: string; name: string }) =>
    api.post<ApiResource<DepotDock>>(`/depots/${depotId}/docks`, input).then((r) => r.data),

  update: (depotId: string, id: string, input: Partial<Pick<DepotDock, 'name' | 'status'>>) =>
    api.patch<ApiResource<DepotDock>>(`/depots/${depotId}/docks/${id}`, input).then((r) => r.data),
}
