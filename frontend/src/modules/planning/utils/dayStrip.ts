import { toOrganizationInput } from '@/shared/utils/timeZone'

import type { DaySpan } from '../types/availability'

const DAY_MINUTES = 1440

/** Les minutes de l'instant dans le jour demandé, bornées à 0 et 24 h pour ce qui déborde. */
function minuteOf(iso: string, day: string): number {
  const local = toOrganizationInput(iso)
  const date = local.slice(0, 10)
  if (date < day) return 0
  if (date > day) return DAY_MINUTES

  return Number(local.slice(11, 13)) * 60 + Number(local.slice(14, 16))
}

/** Position d'un intervalle sur la barre d'un jour, en pourcentage ; `null` s'il ne touche pas le jour. */
export function dayBar(span: DaySpan, day: string): { left: number; width: number } | null {
  const from = minuteOf(span.from, day)
  const to = minuteOf(span.to, day)
  if (to <= from) return null

  return { left: (from / DAY_MINUTES) * 100, width: ((to - from) / DAY_MINUTES) * 100 }
}
