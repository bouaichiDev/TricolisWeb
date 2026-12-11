import { api } from '@/shared/api/client'
import type { ApiResource } from '@/shared/api/types'

export interface EstimatedStop {
  stopId: string
  arrivalAt: string | null
  serviceStartAt?: string | null
  departureAt?: string | null
  waitingSeconds?: number | null
  serviceSeconds?: number | null
  window?: { from: string | null; to: string | null } | null
  leg?: { departureAt?: string | null; distanceMeters: number | null; durationSeconds: number | null }
}

export interface RouteEstimate {
  provider?: string | null
  geometry?: [number, number][]
  start?: { name: string | null; lat: number | null; lng: number | null }
  end?: { leg?: EstimatedStop['leg'] | null } | null
  breaks?: {
    atStopId: string | null
    seconds: number
    before?: 'drive' | 'service'
    workBeforeSeconds?: number
    workLimitSeconds?: number
  }[]
  stale: boolean
  queued: boolean
  complete: boolean
  summary: {
    distanceMeters: number; drivingSeconds: number; endAt: string | null
    departureAt?: string | null; serviceSeconds?: number; waitingSeconds?: number
    breakSeconds?: number; totalSeconds?: number
  } | null
  stops: EstimatedStop[]
  alerts: { code: string; stopId: string | null }[]
}

export interface OptimizationMetrics {
  sequence: string[]
  distanceMeters: number
  drivingSeconds: number
  lateStops: number
  durationSeconds?: number
  violations?: Record<string, number>
}

interface OptimizationProposal {
  id: string
  expiresAt: string
  current: OptimizationMetrics
  proposed: OptimizationMetrics
  gains: { improved: boolean }
}

export const routePlanningApi = {
  estimate: (id: string) =>
    api.get<ApiResource<RouteEstimate>>(`/tours/${id}/route-estimate`, { query: { live: 1 } }).then((r) => r.data),
  recalculate: (id: string) =>
    api.post<ApiResource<RouteEstimate>>(`/tours/${id}/route-estimate/recalculate`).then((r) => r.data),
  propose: (id: string, lockedStopIds: string[]) =>
    api.post<ApiResource<OptimizationProposal>>(`/tours/${id}/optimization-proposals`, { lockedStopIds }).then((r) => r.data),
  accept: (id: string, proposalId: string) =>
    api.post<ApiResource<OptimizationProposal>>(`/tours/${id}/optimization-proposals/${proposalId}/accept`, { confirm: true }).then((r) => r.data),
}
