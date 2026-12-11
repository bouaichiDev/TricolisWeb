import { api } from '@/shared/api/client'
import type { ApiCollection, ApiResource } from '@/shared/api/types'
import type { MobileDevice, MobileDeviceFilters } from '../types/mobileDevice'

export const mobileDevicesApi = {
  list: (filters: MobileDeviceFilters) =>
    api.get<ApiCollection<MobileDevice>>('/mobile-devices', { query: { ...filters } }),

  revoke: (id: string) =>
    api.post<ApiResource<MobileDevice>>(`/mobile-devices/${id}/revoke`).then((r) => r.data),
}
