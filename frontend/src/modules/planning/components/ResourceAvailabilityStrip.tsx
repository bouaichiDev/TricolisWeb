import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { ResourceType } from '@/modules/resources/types/resource'
import { Button } from '@/shared/components/ui/button'
import { usePermissions } from '@/shared/hooks/usePermission'
import { organizationDay } from '@/shared/utils/timeZone'

import { useResourceDay } from '../hooks/useResourceAvailability'
import { ResourceDayRow } from './ResourceDayRow'

/** Le type de ressource et la permission de lecture que le serveur exige en plus de la disponibilité. */
const TYPES: { type: ResourceType; permission: string }[] = [
  { type: 'driver', permission: 'drivers.view' },
  { type: 'vehicle', permission: 'vehicles.view' },
  { type: 'trailer', permission: 'trailers.view' },
  { type: 'handling_equipment', permission: 'handling_equipment.view' },
]

/**
 * Bandeau du jour : qui est disponible, par type de ressource.
 *
 * Suit la date du planning (aujourd'hui tant qu'aucune n'est choisie). Une ressource
 * indisponible est grisée, mais reste visible : l'exploitant voit pourquoi elle manque.
 * Le serveur n'a pas de filtre d'agence : toutes les ressources du type sont listées.
 */
export function ResourceAvailabilityStrip({ date }: { date: string }) {
  const { t } = useTranslation()
  const { has } = usePermissions()

  const offered = has('resources.availability.view') ? TYPES.filter((item) => has(item.permission)) : []
  const [chosen, setChosen] = useState<ResourceType>('driver')
  const type = offered.find((item) => item.type === chosen)?.type ?? offered[0]?.type

  const day = date === '' ? organizationDay() : date
  const query = useResourceDay(type ?? 'driver', day, type !== undefined)

  if (type === undefined) return null

  return (
    <section className="flex flex-col gap-3 rounded-lg border p-3" aria-label={t('resources.availability.strip.title')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-medium">
          {t('resources.availability.strip.title')} — {day}
        </h2>
        <div className="flex gap-1" role="group" aria-label={t('resources.availability.strip.type')}>
          {offered.map((item) => (
            <Button
              key={item.type}
              type="button"
              size="sm"
              variant={item.type === type ? 'default' : 'outline'}
              aria-pressed={item.type === type}
              onClick={() => setChosen(item.type)}
            >
              {t(`resources.availability.strip.types.${item.type}`)}
            </Button>
          ))}
        </div>
      </div>

      <ul className="flex max-h-56 flex-col gap-2 overflow-y-auto">
        {(query.data ?? []).map((resource) => (
          <ResourceDayRow key={resource.resourceId} resource={resource} day={day} />
        ))}
        {query.data?.length === 0 ? (
          <li className="text-sm text-muted-foreground">{t('resources.availability.strip.empty')}</li>
        ) : null}
      </ul>
    </section>
  )
}
