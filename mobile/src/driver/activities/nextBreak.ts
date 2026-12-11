import type { ActivityState, Reminder } from './types'

export interface NextBreak {
  inMinutes: number
  durationMinutes: number
  provisional: boolean
}

/** Dans combien de temps la pause sera recommandée (`breakReminder`, une règle d'entreprise, pas une validation légale) : seulement en service, hors pause, avant le seuil. */
export function nextBreak(reminder: Reminder | null, { settings, open }: Pick<ActivityState, 'settings' | 'open'>): NextBreak | null {
  if (reminder === null || reminder.due) return null
  const onDuty = open.some((view) => view.type === settings.work)
  const onBreak = open.some((view) => view.type === settings.break)
  const inMinutes = reminder.afterMinutes - reminder.workedWithoutBreakMinutes
  if (!onDuty || onBreak || inMinutes <= 0) return null
  return { inMinutes, durationMinutes: reminder.durationMinutes, provisional: reminder.provisional }
}
