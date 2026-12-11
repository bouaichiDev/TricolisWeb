import { HttpResponse, http } from 'msw'

import { paginated } from '@/test/fixtures'
import { API, server } from '@/test/server'

import type { DriverDaySummary, DriverTimeHistoryEntry, DriverTimeRow, DriverTimesSettings } from '../types/driverTime'

export const DRIVER_ID = '01JQZ0000000000000DRIV01'
export const PROVIDER_ID = '01JQZ0000000000000PROV01'
export const TOUR_ID = '01JQZ0000000000000TOUR01'
export const ACTIVITY_ID = '01JQZ0000000000000ACTI01'

/** Formes relevées sur `DriverActivityListResource`, `DriverDay` et `DriverActivityHistoryResource`. */
export const row = (overrides: Partial<DriverTimeRow> = {}): DriverTimeRow => ({
  id: ACTIVITY_ID,
  activityId: '00000000-0000-4000-8000-000000000001',
  type: 'break',
  tourId: TOUR_ID,
  startedAtDevice: '2026-10-30T09:00:00+00:00',
  startedAt: '2026-10-30T09:05:00+00:00',
  endedAtDevice: null,
  endedAt: null,
  officialStart: '2026-10-30T09:00:00+00:00',
  officialEnd: null,
  timeSource: 'device',
  clockOffsetSeconds: null,
  durationMinutes: null,
  source: 'device',
  corrected: false,
  correctionReason: null,
  version: 1,
  anomaly: 'open_overnight',
  driverId: DRIVER_ID,
  correctedBy: null,
  correctedAt: null,
  day: '2026-10-30',
  driverName: 'Ali Ben Salah',
  driverCode: 'DRV-01',
  providerId: PROVIDER_ID,
  providerName: 'Transports Atlas',
  tourNumber: 'T-100',
  ...overrides,
})

export const settings: DriverTimesSettings = {
  types: [
    { code: 'work', label: 'Service', exclusive: false, role: 'work' },
    { code: 'break', label: 'Pause', exclusive: true, role: 'break' },
    { code: 'waiting', label: 'Attente', exclusive: true, role: null },
  ],
  breaks: { afterMinutes: 240, durationMinutes: 45 },
  anomalies: { longBreakMinutes: 120 },
}

export const daySummary = (overrides: Partial<DriverDaySummary> = {}): DriverDaySummary => ({
  date: '2026-10-30',
  minutes: { work: 480, break: 80, waiting: 25 },
  serviceMinutes: 30,
  drivingAndOtherMinutes: 345,
  openActivities: 1,
  shortBreakMinutes: 35,
  anomalyCount: 1,
  activityIds: [ACTIVITY_ID],
  breakRule: { afterMinutes: 240, durationMinutes: 45, workedWithoutBreakMinutes: 200, due: false, shortBreakMinutes: 15 },
  ...overrides,
})

export const history: DriverTimeHistoryEntry[] = [
  {
    id: 'log-1',
    action: 'driver_activity.corrected',
    createdAt: '2026-10-31T08:00:00+00:00',
    userId: 'user-1',
    userName: 'Nadia Responsable',
    reason: 'Fin de pause oubliée',
    oldValues: { officialStart: '2026-10-30T09:00:00+00:00', officialEnd: null, source: 'device', timeSource: 'device' },
    newValues: { officialStart: '2026-10-30T09:00:00+00:00', officialEnd: '2026-10-30T09:45:00+00:00', source: 'backoffice', timeSource: 'backoffice', reason: 'Fin de pause oubliée' },
  },
]

export const references = [
  http.get(`${API}/driver-activities/settings`, () => HttpResponse.json({ data: settings, meta: [] })),
  http.get(`${API}/drivers`, () => HttpResponse.json(paginated([{ id: DRIVER_ID, code: 'DRV-01', name: 'Ali Ben Salah', providerId: PROVIDER_ID }]))),
  http.get(`${API}/providers`, () => HttpResponse.json(paginated([{ id: PROVIDER_ID, code: 'TRANS-01', name: 'Transports Atlas' }]))),
  http.get(`${API}/tours`, () => HttpResponse.json(paginated([{ id: TOUR_ID, tourNumber: 'T-100' }]))),
]

/** La liste, et ce qu'elle a reçu ; le détail d'une activité, servi tel quel. */
export function serveTimes(rows: DriverTimeRow[] = [row()]) {
  const calls: URL[] = []

  server.use(
    ...references,
    http.get(`${API}/driver-activities`, ({ request }) => {
      calls.push(new URL(request.url))

      return HttpResponse.json(paginated(rows))
    }),
    http.get(`${API}/drivers/${DRIVER_ID}/activities`, () => HttpResponse.json({ data: { activities: rows, days: [daySummary()] }, meta: [] })),
    http.get(`${API}/driver-activities/${ACTIVITY_ID}/history`, () => HttpResponse.json({ data: history, meta: [] })),
  )

  return calls
}
