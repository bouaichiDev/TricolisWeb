import { useTranslation } from 'react-i18next'

import type { ResourceDay } from '../types/availability'
import { dayBar } from '../utils/dayStrip'

const LAYERS = [
  { key: 'workSlots', color: 'bg-emerald-500/60', label: 'resources.availability.strip.work', top: 'top-0' },
  { key: 'unavailabilities', color: 'bg-destructive/70', label: 'resources.availability.strip.off', top: 'top-2' },
  { key: 'tours', color: 'bg-sky-500/70', label: 'resources.availability.strip.tour', top: 'top-4' },
] as const

/** Une ressource sur la journée : plages de travail, indisponibilités et tournées sur une barre de 24 h. */
export function ResourceDayRow({ resource, day }: { resource: ResourceDay; day: string }) {
  const { t } = useTranslation()
  const reasons = resource.unavailabilities.map((item) => item.reason).join(', ')

  return (
    <li
      className={resource.availableNow ? 'flex items-center gap-3 text-sm' : 'flex items-center gap-3 text-sm text-muted-foreground opacity-60'}
      data-available={resource.availableNow}
    >
      <span className="w-40 shrink-0 truncate" title={resource.name}>
        {resource.name} <span className="text-xs">({resource.code})</span>
      </span>

      <div className="relative h-6 flex-1 rounded bg-muted" title={reasons === '' ? undefined : reasons}>
        {LAYERS.flatMap(({ key, color, label, top }) =>
          resource[key].flatMap((span, index) => {
            const bar = dayBar(span, day)
            if (bar === null) return []

            return [
              <span
                key={`${key}-${index}`}
                title={t(label)}
                className={`absolute h-2 rounded-sm ${color} ${top}`}
                style={{ left: `${bar.left}%`, width: `${bar.width}%` }}
              />,
            ]
          }),
        )}
      </div>

      {resource.availableNow ? null : <span className="w-20 shrink-0 text-xs">{t('resources.availability.strip.unavailable')}</span>}
    </li>
  )
}
