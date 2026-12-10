import { Unlink } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useTrailerList } from '@/modules/trailers/hooks/useTrailers'
import { ApiError } from '@/shared/api/client'
import { AsyncSelect } from '@/shared/components/form/AsyncSelect'
import { SectionCard } from '@/shared/components/layout/SectionCard'
import { Button } from '@/shared/components/ui/button'
import { usePermission } from '@/shared/hooks/usePermission'

import { useAttachTrailer, useDetachTrailer } from '../hooks/useTourTrailers'
import type { Tour } from '../types/tour'
import { CLOSED_TOUR_STATUSES } from '../utils/closedStatuses'
import { CombinationFigures } from './CombinationFigures'
import { NetCapacities } from './NetCapacities'
import { TourEquipmentList } from './TourEquipmentList'

/** Le message à montrer : celui du serveur sur `trailerId`, tel quel, sinon le message général. */
const messageOf = (error: unknown, fallback: string) =>
  error instanceof ApiError ? (error.errors.trailerId?.[0] ?? error.message) : fallback

/**
 * Ensemble roulant d'une tournée : véhicule et remorques attelées.
 *
 * Les capacités et dimensions sont celles calculées par le serveur ; l'attelage
 * et le dételage ne sont proposés qu'avec `tours.update`, et un refus (422) est
 * affiché mot pour mot — c'est le serveur qui connaît les règles d'attelage.
 */
export function TourCombinationPanel({ tour }: { tour: Tour }) {
  const { t } = useTranslation()
  const canEdit = usePermission('tours.update') && !CLOSED_TOUR_STATUSES.includes(tour.status)
  const canListTrailers = usePermission('trailers.view')
  const [selected, setSelected] = useState('')
  const [error, setError] = useState<string | null>(null)

  const trailers = useTrailerList({ page: 1, perPage: 100, sort: 'code', direction: 'asc' }, canListTrailers)
  const attach = useAttachTrailer(tour.id)
  const detach = useDetachTrailer(tour.id)

  const combination = tour.combination
  if (!combination) {
    return (
      <SectionCard title={t('tours.combination.title')}>
        <p className="text-sm text-muted-foreground">{t('tours.combination.noVehicle')}</p>
      </SectionCard>
    )
  }

  const attached = combination.trailers
  const attachedIds = attached.map((trailer) => trailer.id)
  const available = (trailers.data?.data ?? [])
    .filter((trailer) => !attachedIds.includes(trailer.id))
    .map((trailer) => ({ value: trailer.id, label: `${trailer.code} · ${trailer.registrationNumber}` }))

  const run = (mutate: () => Promise<unknown>) => {
    setError(null)
    mutate().catch((failure: unknown) => setError(messageOf(failure, t('errors.unexpected'))))
  }

  return (
    <SectionCard title={t('tours.combination.title')} description={t('tours.combination.hint')}>
      <div className="flex flex-col gap-4">
        <CombinationFigures combination={combination} />
        <NetCapacities capacities={tour.capacities ?? {}} />

        <ul className="flex flex-col gap-2">
          {attached.length === 0 ? (
            <li className="text-sm text-muted-foreground">{t('tours.combination.noTrailer')}</li>
          ) : null}
          {attached.map((trailer) => (
            <li key={trailer.id} className="flex items-center justify-between gap-2 rounded-lg border p-2 text-sm">
              <span>
                {trailer.code} · {trailer.registrationNumber}
              </span>
              {canEdit ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={detach.isPending}
                  onClick={() => run(() => detach.mutateAsync(trailer.id))}
                >
                  <Unlink className="size-4" aria-hidden />
                  {t('tours.combination.detach')}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>

        {canEdit ? (
          <div className="flex items-end gap-2">
            <div className="min-w-64">
              <AsyncSelect
                label={t('tours.combination.trailer')}
                value={selected}
                onChange={setSelected}
                options={available}
                isLoading={trailers.isLoading}
              />
            </div>
            <Button
              type="button"
              disabled={selected === '' || attach.isPending}
              onClick={() =>
                run(async () => {
                  await attach.mutateAsync(selected)
                  setSelected('')
                })
              }
            >
              {t('tours.combination.attach')}
            </Button>
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <TourEquipmentList tour={tour} canEdit={canEdit} />
      </div>
    </SectionCard>
  )
}
