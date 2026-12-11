import { nextBreak } from '@/driver/activities/nextBreak'
import type { ActivityState, ActivityView, Reminder } from '@/driver/activities/types'

const reminder = (patch: Partial<Reminder> = {}): Reminder => ({ afterMinutes: 240, durationMinutes: 45, workedWithoutBreakMinutes: 60, shortBreakMinutes: 0, due: false, provisional: false, ...patch })
const view = (type: string) => ({ type }) as ActivityView
const state = (open: string[]) => ({ settings: { work: 'work', break: 'break' }, open: open.map(view) }) as unknown as ActivityState

describe('la prochaine pause', () => {
  it('dit le temps qui reste avant la pause recommandée', () => {
    expect(nextBreak(reminder(), state(['work']))).toEqual({ inMinutes: 180, durationMinutes: 45, provisional: false })
  })

  it('reprend le provisoire du compteur', () => {
    expect(nextBreak(reminder({ provisional: true }), state(['work']))?.provisional).toBe(true)
  })

  it('rien hors service, en pause, une fois due, ou sans règle', () => {
    expect(nextBreak(reminder(), state([]))).toBeNull()
    expect(nextBreak(reminder(), state(['work', 'break']))).toBeNull()
    expect(nextBreak(reminder({ due: true, workedWithoutBreakMinutes: 300 }), state(['work']))).toBeNull()
    expect(nextBreak(null, state(['work']))).toBeNull()
  })
})
