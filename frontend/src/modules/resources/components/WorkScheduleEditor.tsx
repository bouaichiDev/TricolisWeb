import type { TFunction } from 'i18next'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ApiError } from '@/shared/api/client'
import { SectionCard } from '@/shared/components/layout/SectionCard'
import { Button } from '@/shared/components/ui/button'
import { usePermission } from '@/shared/hooks/usePermission'

import { useSaveWorkSchedule, useWorkSchedule } from '../hooks/useAvailability'
import type { WorkSchedulePeriod } from '../types/availability'
import type { ResourceType } from '../types/resource'
import { WorkSchedulePeriodForm } from './WorkSchedulePeriodForm'

interface WorkScheduleEditorProps {
  resourceType: ResourceType
  resourceId: string
}

/** Le texte d'une période, `toute l'année` quand elle est ouverte. */
function label(period: WorkSchedulePeriod, t: TFunction): string {
  if (period.validFrom === null && period.validTo === null) return t('resources.availability.schedule.openPeriod')

  return t('resources.availability.schedule.period', {
    from: period.validFrom ?? '…',
    to: period.validTo ?? '…',
  })
}

/** Les plages en clair : « lundi 08:00–12:00, mardi … ». */
function summary(period: WorkSchedulePeriod, t: TFunction): string {
  return period.slots.map((slot) => `${t(`resources.availability.weekdays.${slot.weekday}`)} ${slot.startsAt}–${slot.endsAt}`).join(', ')
}

/**
 * Horaires de travail d'une ressource, par période de validité.
 *
 * Écrire exige `resources.availability.manage`. Enregistrer remplace l'horaire de la
 * période choisie ; un refus du serveur (période ou plages qui se chevauchent) est
 * affiché mot pour mot.
 */
export function WorkScheduleEditor({ resourceType, resourceId }: WorkScheduleEditorProps) {
  const { t } = useTranslation()
  const canManage = usePermission('resources.availability.manage')

  const [editing, setEditing] = useState<WorkSchedulePeriod | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Change après chaque enregistrement ou choix : le formulaire repart de la période choisie.
  const [version, setVersion] = useState(0)

  const schedule = useWorkSchedule(resourceType, resourceId)
  const save = useSaveWorkSchedule(resourceType, resourceId)
  const periods = schedule.data ?? []

  const choose = (period: WorkSchedulePeriod | null) => {
    setEditing(period)
    setError(null)
    setVersion((count) => count + 1)
  }

  return (
    <SectionCard title={t('resources.availability.schedule.title')} description={t('resources.availability.schedule.hint')}>
      <div className="flex flex-col gap-4">
        <ul className="flex flex-wrap gap-2">
          {periods.length === 0 && !schedule.isPending ? (
            <li className="text-sm text-muted-foreground">{t('resources.availability.schedule.empty')}</li>
          ) : null}

          {periods.map((period) => (
            <li key={`${period.validFrom}|${period.validTo}`}>
              {canManage ? (
                <Button type="button" variant="outline" size="sm" onClick={() => choose(period)}>
                  {label(period, t)}
                </Button>
              ) : (
                <span className="text-sm">
                  {label(period, t)} : {summary(period, t)}
                </span>
              )}
            </li>
          ))}

          {canManage && periods.length > 0 ? (
            <li>
              <Button type="button" variant="ghost" size="sm" onClick={() => choose(null)}>
                {t('resources.availability.schedule.newPeriod')}
              </Button>
            </li>
          ) : null}
        </ul>

        {canManage ? (
          <WorkSchedulePeriodForm
            key={version}
            period={editing}
            isPending={save.isPending}
            serverError={error}
            onSubmit={(payload) => {
              setError(null)
              save.mutate(payload, {
                onSuccess: () => choose(null),
                onError: (failure) =>
                  setError(failure instanceof ApiError ? (failure.errors.slots?.[0] ?? failure.message) : t('errors.unexpected')),
              })
            }}
          />
        ) : null}
      </div>
    </SectionCard>
  )
}
