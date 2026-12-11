import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/shared/components/ui/button'

import type { WorkSchedulePeriod, WorkSlot } from '../types/availability'
import { firstSlotProblem } from '../utils/slotOverlap'
import { ValidityFields } from './ValidityFields'
import { WorkScheduleDayRow } from './WorkScheduleDayRow'

const WEEK = [1, 2, 3, 4, 5, 6, 7]

interface WorkSchedulePeriodFormProps {
  /** La période à modifier ; `null` pour une nouvelle. */
  period: WorkSchedulePeriod | null
  isPending: boolean
  /** Refus du serveur, montré tel quel ; le contrôle d'écran passe avant. */
  serverError: string | null
  onSubmit: (payload: WorkSchedulePeriod) => void
}

/** Les plages par jour d'une période. Un chevauchement est refusé à l'écran, avant tout appel. */
export function WorkSchedulePeriodForm({ period, isPending, serverError, onSubmit }: WorkSchedulePeriodFormProps) {
  const { t } = useTranslation()

  const [validFrom, setValidFrom] = useState(period?.validFrom ?? '')
  const [validTo, setValidTo] = useState(period?.validTo ?? '')
  const [slots, setSlots] = useState<WorkSlot[]>(period?.slots ?? [])

  const problem = firstSlotProblem(slots)
  const message =
    problem === null
      ? serverError
      : t(`resources.availability.schedule.${problem.kind}`, {
          day: t(`resources.availability.weekdays.${problem.weekday}`),
        })

  // Le serveur propose 08:00–12:00 puis 13:00–17:00 : une journée coupée par la pause.
  const add = (weekday: number) =>
    setSlots((all) => [
      ...all,
      all.some((slot) => slot.weekday === weekday)
        ? { weekday, startsAt: '13:00', endsAt: '17:00' }
        : { weekday, startsAt: '08:00', endsAt: '12:00' },
    ])

  const change = (index: number, next: Partial<WorkSlot>) =>
    setSlots((all) => all.map((slot, i) => (i === index ? { ...slot, ...next } : slot)))

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <ValidityFields
          validFrom={validFrom}
          validTo={validTo}
          onChange={(next) => {
            if (next.validFrom !== undefined) setValidFrom(next.validFrom)
            if (next.validTo !== undefined) setValidTo(next.validTo)
          }}
        />
      </div>

      <ul className="flex flex-col gap-2">
        {WEEK.map((weekday) => (
          <WorkScheduleDayRow
            key={weekday}
            weekday={weekday}
            slots={slots.flatMap((slot, index) => (slot.weekday === weekday ? [{ slot, index }] : []))}
            onAdd={() => add(weekday)}
            onChange={change}
            onRemove={(index) => setSlots((all) => all.filter((_, i) => i !== index))}
          />
        ))}
      </ul>

      {message ? (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      ) : null}

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">{t('resources.availability.schedule.periodHint')}</span>
        <Button
          type="button"
          disabled={problem !== null || isPending}
          onClick={() =>
            onSubmit({ validFrom: validFrom === '' ? null : validFrom, validTo: validTo === '' ? null : validTo, slots })
          }
        >
          {t('common.save')}
        </Button>
      </div>
    </div>
  )
}
