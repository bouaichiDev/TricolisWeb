import { api } from '@/shared/api/client'
import type { ApiResource } from '@/shared/api/types'

import type { ResourceHistoryView } from '../types/history'
import type { ResourceType } from '../types/resource'

/** Une ressource lue à une date passée ou à venir (`AAAA-MM-JJ`, fin de ce jour). */
export const resourceHistoryApi = {
  at: (type: ResourceType, id: string, at: string) =>
    api
      .get<ApiResource<ResourceHistoryView>>(`/resources/${type}/${id}/history`, { query: { at } })
      .then((r) => r.data),
}
