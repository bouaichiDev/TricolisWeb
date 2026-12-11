import { api } from '@/shared/api/client'
import type { ApiCollection, ApiResource } from '@/shared/api/types'

import type { CheckPayload, DamageCause, DepotUser, Presence, Reception, ReceptionFilters, ReceptionPackage } from '../types/reception'

/**
 * Réceptions : lecture, constat, clôture. Aucune création — l'import crée la
 * réception et lie ses colis ; le back-office constate.
 */
export const receptionsApi = {
  list: (filters: ReceptionFilters) =>
    api.get<ApiCollection<Reception>>('/receptions', { query: { ...filters } }),

  get: (id: string) => api.get<ApiResource<Reception>>(`/receptions/${id}`).then((r) => r.data),

  packages: (id: string, presence?: Presence) =>
    api
      .get<ApiResource<ReceptionPackage[]>>(`/receptions/${id}/packages`, { query: { presence } })
      .then((r) => r.data),

  check: (id: string, payload: CheckPayload) =>
    api.post<ApiResource<ReceptionPackage>>(`/receptions/${id}/packages/check`, payload).then((r) => r.data),

  close: (id: string, partial: boolean, reason: string | null = null) =>
    api.post<ApiResource<Reception>>(`/receptions/${id}/close`, reason ? { partial, reason } : { partial }).then((r) => r.data),

  damageCauses: () => api.get<ApiResource<DamageCause[]>>('/receptions/damage-causes').then((r) => r.data),

  reopen: (id: string, reason: string) =>
    api.post<ApiResource<Reception>>(`/receptions/${id}/reopen`, { reason }).then((r) => r.data),
}

/** Agents rattachés à un dépôt (`depot_users.manage`). */
export const depotUsersApi = {
  list: (depotId: string) =>
    api.get<ApiResource<DepotUser[]>>(`/depots/${depotId}/users`).then((r) => r.data),

  add: (depotId: string, organizationUserId: string) =>
    api.post<ApiResource<DepotUser>>(`/depots/${depotId}/users`, { organizationUserId }).then((r) => r.data),

  remove: (depotId: string, id: string) => api.delete<void>(`/depots/${depotId}/users/${id}`),
}
