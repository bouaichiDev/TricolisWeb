import { z } from 'zod'

import type { CorrectActivityPayload } from '../types/driverTime'
import { fromLocalInput } from '../utils/driverTimeFormat'

/**
 * Une correction, ou une activité oubliée : un motif toujours, une fin facultative
 * (vide, l'activité reste ouverte) qui suit le début. Le serveur revérifie, et lui
 * seul refuse un chevauchement ou une heure à venir.
 */
const period = {
  startedAt: z.string().min(1, 'validation.required'),
  endedAt: z.string(),
  reason: z.string().trim().min(1, 'driverTimes.form.reasonRequired').max(2000, 'validation.max'),
}

type Period = { startedAt: string; endedAt: string }
const ordered = (values: Period) => values.endedAt === '' || values.startedAt === '' || values.endedAt >= values.startedAt
const endRule = { message: 'driverTimes.form.endBeforeStart', path: ['endedAt'] }

export const correctActivitySchema = z.object(period).refine(ordered, endRule)
export type CorrectActivityValues = z.infer<typeof correctActivitySchema>

export const addActivitySchema = z
  .object({
    driverId: z.string().min(1, 'validation.required'),
    type: z.string().min(1, 'validation.required'),
    ...period,
  })
  .refine(ordered, endRule)
export type AddActivityValues = z.infer<typeof addActivitySchema>

export const ADD_ACTIVITY_DEFAULTS: AddActivityValues = { driverId: '', type: '', startedAt: '', endedAt: '', reason: '' }

export function toActivityPeriod(values: CorrectActivityValues): CorrectActivityPayload {
  return {
    startedAt: fromLocalInput(values.startedAt),
    endedAt: values.endedAt === '' ? null : fromLocalInput(values.endedAt),
    reason: values.reason.trim(),
  }
}
