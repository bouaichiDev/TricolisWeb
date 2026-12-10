import { api } from '@/shared/api/client'
import type { ApiResource } from '@/shared/api/types'

import type { TourCostEstimate } from '../types/tourCost'

export const tourCostApi = {
  estimate: (tourId: string) =>
    api.get<ApiResource<TourCostEstimate>>(`/tours/${tourId}/cost-estimate`).then((r) => r.data),
}
