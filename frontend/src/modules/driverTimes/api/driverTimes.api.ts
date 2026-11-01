import { api } from '@/shared/api/client'
import type { ApiCollection, ApiResource } from '@/shared/api/types'

import type {
  AddActivityPayload,
  CorrectActivityPayload,
  DriverDaySummary,
  DriverTimeFilters,
  DriverTimeHistoryEntry,
  DriverTimeRow,
  DriverTimesSettings,
} from '../types/driverTime'

/** `anomaly` part en `1` : la règle `boolean` du serveur refuse la chaîne `true`. */
export const driverTimesApi = {
  list: ({ anomaly, ...filters }: DriverTimeFilters) =>
    api.get<ApiCollection<DriverTimeRow>>('/driver-activities', {
      query: { ...filters, anomaly: anomaly ? 1 : undefined },
    }),

  settings: () =>
    api.get<ApiResource<DriverTimesSettings>>('/driver-activities/settings').then((r) => r.data),

  days: (driverId: string, from: string, to: string) =>
    api
      .get<ApiResource<{ days: DriverDaySummary[] }>>(`/drivers/${driverId}/activities`, { query: { from, to } })
      .then((r) => r.data.days),

  history: (id: string) =>
    api.get<ApiResource<DriverTimeHistoryEntry[]>>(`/driver-activities/${id}/history`).then((r) => r.data),

  correct: (id: string, payload: CorrectActivityPayload) =>
    api.patch<ApiResource<DriverTimeRow>>(`/driver-activities/${id}`, payload).then((r) => r.data),

  add: (driverId: string, payload: AddActivityPayload) =>
    api.post<ApiResource<DriverTimeRow>>(`/drivers/${driverId}/activities`, payload).then((r) => r.data),
}
