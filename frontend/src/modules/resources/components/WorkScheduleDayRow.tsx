import { Plus, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'

import type { WorkSlot } from '../types/availability'

interface WorkScheduleDayRowProps {
  weekday: number
  /** Les plages du jour, avec leur rang dans la liste complète. */
  slots: { slot: WorkSlot; index: number }[]
  onAdd: () => void
  onChange: (index: number, next: Partial<WorkSlot>) => void
  onRemove: (index: number) => void
}

/** Un jour de la semaine et ses plages, saisies en heures murales. */
export function WorkScheduleDayRow({ weekday, slots, onAdd, onChange, onRemove }: WorkScheduleDayRowProps) {
  const { t } = useTranslation()
  const day = t(`resources.availability.weekdays.${weekday}`)

  return (
    <li className="flex flex-wrap items-center gap-2 rounded-lg border p-2">
      <span className="w-24 text-sm font-medium capitalize">{day}</span>

      <div className="flex flex-1 flex-wrap items-center gap-2">
        {slots.length === 0 ? (
          <span className="text-sm text-muted-foreground">{t('resources.availability.schedule.noSlot')}</span>
        ) : null}

        {slots.map(({ slot, index }, rank) => (
          <span key={index} className="flex items-center gap-1">
            <Input
              type="time"
              className="w-28"
              aria-label={t('resources.availability.schedule.start', { day, n: rank + 1 })}
              value={slot.startsAt}
              onChange={(e) => onChange(index, { startsAt: e.target.value })}
            />
            <span aria-hidden>–</span>
            <Input
              type="time"
              className="w-28"
              aria-label={t('resources.availability.schedule.end', { day, n: rank + 1 })}
              value={slot.endsAt}
              onChange={(e) => onChange(index, { endsAt: e.target.value })}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t('resources.availability.schedule.removeSlot', { day, n: rank + 1 })}
              onClick={() => onRemove(index)}
            >
              <X className="size-4" aria-hidden />
            </Button>
          </span>
        ))}
      </div>

      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label={t('resources.availability.schedule.addSlot', { day })}
        onClick={onAdd}
      >
        <Plus className="size-4" aria-hidden />
      </Button>
    </li>
  )
}
