import { Ban, Pencil } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { SectionCard } from '@/shared/components/layout/SectionCard'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { usePermission } from '@/shared/hooks/usePermission'
import { formatMoment } from '@/shared/utils/timeZone'

import { useCancelUnavailability, useUnavailabilities } from '../hooks/useAvailability'
import type { Unavailability } from '../types/availability'
import type { ResourceType } from '../types/resource'
import { apiMessage } from '../utils/apiMessage'
import { UnavailabilityDialog } from './UnavailabilityDialog'

const STAMP: Intl.DateTimeFormatOptions = { dateStyle: 'short', timeStyle: 'short' }

interface UnavailabilityListProps {
  resourceType: ResourceType
  resourceId: string
}

/**
 * Indisponibilités d'une ressource, annulées comprises (barrées, jamais effacées).
 *
 * Déclarer, modifier et annuler exigent `resources.availability.manage`.
 */
export function UnavailabilityList({ resourceType, resourceId }: UnavailabilityListProps) {
  const { t, i18n } = useTranslation()
  const canManage = usePermission('resources.availability.manage')

  // `undefined` : fermé ; `null` : déclaration ; sinon, modification.
  const [dialog, setDialog] = useState<Unavailability | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)

  const list = useUnavailabilities(resourceType, resourceId)
  const cancel = useCancelUnavailability(resourceType, resourceId)
  const rows = list.data ?? []
  const when = (iso: string) => formatMoment(iso, i18n.language, STAMP) ?? iso

  return (
    <SectionCard
      title={t('resources.availability.unavailability.title')}
      description={t('resources.availability.unavailability.hint')}
      actions={
        canManage ? (
          <Button type="button" size="sm" onClick={() => setDialog(null)}>
            {t('resources.availability.unavailability.declare')}
          </Button>
        ) : undefined
      }
    >
      <ul className="flex flex-col gap-2">
        {rows.length === 0 && !list.isPending ? (
          <li className="text-sm text-muted-foreground">{t('resources.availability.unavailability.empty')}</li>
        ) : null}

        {rows.map((row) => (
          <li key={row.id} className="flex items-center justify-between gap-2 rounded-lg border p-2 text-sm">
            <div className={row.cancelledAt === null ? 'flex flex-col' : 'flex flex-col line-through opacity-60'}>
              <span className="font-medium">
                {row.reason?.name ?? row.reasonId}{' '}
                {row.cancelledAt !== null ? <Badge variant="outline">{t('resources.availability.unavailability.cancelledTag')}</Badge> : null}
              </span>
              <span className="text-muted-foreground">
                {t('resources.availability.unavailability.range', { from: when(row.startsAt), to: when(row.endsAt) })}
              </span>
              {row.comment ? <span className="text-muted-foreground">{row.comment}</span> : null}
            </div>

            {canManage && row.cancelledAt === null ? (
              <span className="flex gap-1">
                <Button type="button" variant="ghost" size="icon" aria-label={t('common.edit')} onClick={() => setDialog(row)}>
                  <Pencil className="size-4" aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t('resources.availability.unavailability.cancel')}
                  disabled={cancel.isPending}
                  onClick={() => {
                    setError(null)
                    cancel.mutate(row.id, { onError: (failure) => setError(apiMessage(failure, t('errors.unexpected'))) })
                  }}
                >
                  <Ban className="size-4 text-destructive" aria-hidden />
                </Button>
              </span>
            ) : null}
          </li>
        ))}
      </ul>

      {error ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <UnavailabilityDialog
        open={dialog !== undefined}
        onOpenChange={(open) => {
          if (!open) setDialog(undefined)
        }}
        resourceType={resourceType}
        resourceId={resourceId}
        editing={dialog ?? null}
      />
    </SectionCard>
  )
}
