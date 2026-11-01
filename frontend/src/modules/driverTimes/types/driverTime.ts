/** Une anomalie calculée par le serveur (`ActivityAnomaly`) : une alerte, jamais une correction. */
export type ActivityAnomaly = 'long_break' | 'open_overnight'

export type ActivityTimeSource = 'backoffice' | 'device' | 'device_corrected' | 'server'

/** Une activité sur l'écran des temps — champs relevés sur `DriverActivityListResource`. */
export interface DriverTimeRow {
  id: string
  activityId: string
  type: string
  tourId: string | null
  startedAtDevice: string | null
  startedAt: string
  endedAtDevice: string | null
  endedAt: string | null
  officialStart: string
  officialEnd: string | null
  timeSource: ActivityTimeSource
  clockOffsetSeconds: number | null
  durationMinutes: number | null
  source: 'device' | 'backoffice'
  corrected: boolean
  correctionReason: string | null
  version: number
  anomaly: ActivityAnomaly | null
  driverId: string
  correctedBy: string | null
  correctedAt: string | null
  /** Le jour de son début officiel, au fuseau de l'organisation. */
  day: string
  driverName: string | null
  driverCode: string | null
  providerId: string | null
  providerName: string | null
  tourNumber: string | null
}

/** Filtres acceptés par `GET /driver-activities`, et eux seuls. */
export interface DriverTimeFilters {
  from: string
  to: string
  driverId?: string
  providerId?: string
  tourId?: string
  type?: string
  anomaly: boolean
  page: number
  perPage: number
}

export interface ActivityTypeSetting {
  code: string
  label: string
  exclusive: boolean
  role: 'work' | 'break' | null
}

/** Types, règle et seuil servis : l'écran n'écrit aucun code d'activité en dur. */
export interface DriverTimesSettings {
  types: ActivityTypeSetting[]
  breaks: { afterMinutes: number; durationMinutes: number }
  anomalies: { longBreakMinutes: number }
}

/** Un jour du résumé (`DriverDay`) : `minutes` par code d'activité. */
export interface DriverDaySummary {
  date: string
  minutes: Record<string, number>
  serviceMinutes: number
  drivingAndOtherMinutes: number
  openActivities: number
  shortBreakMinutes: number
  anomalyCount: number
  activityIds: string[]
  breakRule: {
    afterMinutes: number
    durationMinutes: number
    workedWithoutBreakMinutes: number
    due: boolean
    shortBreakMinutes: number
  }
}

/** Une entrée de l'historique (`DriverActivityHistoryResource`). */
export interface DriverTimeHistoryEntry {
  id: string
  action: string
  createdAt: string
  userId: string | null
  userName: string | null
  reason: string | null
  oldValues: Record<string, unknown> | null
  newValues: Record<string, unknown> | null
}

export interface CorrectActivityPayload {
  startedAt: string
  endedAt: string | null
  reason: string
}

export interface AddActivityPayload extends CorrectActivityPayload {
  type: string
}
