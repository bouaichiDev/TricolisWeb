import type { WorkSlot } from '../types/availability'

export type SlotProblem = { kind: 'same'; weekday: number } | { kind: 'overlap'; weekday: number }

const minutes = (hm: string): number => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5))

/**
 * Premier défaut des plages, selon la règle du serveur (`WorkSlots`) : une plage dont la fin est
 * inférieure ou égale au début passe minuit et occupe aussi le début du lendemain (le dimanche
 * déborde sur le lundi) ; des bornes qui se touchent ne se chevauchent pas. Les plages incomplètes
 * sont ignorées : le serveur dira le reste.
 */
export function firstSlotProblem(slots: WorkSlot[]): SlotProblem | null {
  const byDay = new Map<number, [number, number][]>()

  const place = (weekday: number, from: number, to: number): boolean => {
    const taken = byDay.get(weekday) ?? []
    if (taken.some(([a, b]) => from < b && a < to)) return true
    byDay.set(weekday, [...taken, [from, to]])

    return false
  }

  for (const slot of slots) {
    if (slot.startsAt === '' || slot.endsAt === '') continue
    const start = minutes(slot.startsAt)
    const end = minutes(slot.endsAt)
    if (start === end) return { kind: 'same', weekday: slot.weekday }

    const next = (slot.weekday % 7) + 1
    const conflict =
      end > start
        ? place(slot.weekday, start, end) && slot.weekday
        : (place(slot.weekday, start, 1440) && slot.weekday) || (place(next, 0, end) && next)

    if (conflict) return { kind: 'overlap', weekday: conflict }
  }

  return null
}
