import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { PermissionGuard } from '@/app/guards/PermissionGuard'
import { ErrorState } from '@/shared/components/feedback/ErrorState'
import { SectionCard } from '@/shared/components/layout/SectionCard'
import { Button } from '@/shared/components/ui/button'
import { formatDateTime } from '@/shared/utils/format'

import { routePlanningApi, type OptimizationMetrics } from '../api/routePlanning.api'
import { useRecalculateRoute, useRouteEstimate } from '../hooks/useRouteEstimate'
import { tourKeys } from '../hooks/useTours'
import type { Tour } from '../types/tour'

export function TourRoutePlanning({ tour }: { tour: Pick<Tour, 'id' | 'stops'> }) {
  const { t, i18n } = useTranslation()
  const client = useQueryClient()
  const [locked, setLocked] = useState<string[]>([])
  const estimate = useRouteEstimate(tour.id)
  const recalculate = useRecalculateRoute()
  const propose = useMutation({
    mutationFn: () => routePlanningApi.propose(tour.id, locked),
  })
  const accept = useMutation({
    mutationFn: (id: string) => routePlanningApi.accept(tour.id, id),
    onSuccess: () => {
      propose.reset()
      return client.invalidateQueries({ queryKey: tourKeys.all })
    },
  })
  const stopLabel = (id: string) => {
    const stop = tour.stops?.find((item) => item.id === id)
    return stop?.addressLabel || (stop ? t('tours.routePlanning.stop', { number: stop.sequence }) : id)
  }
  // Même lecture que l'en-tête de la carte (« 10 h 27 min ») : « 627 min » ne se lit pas d'un coup d'œil.
  const minutes = (seconds: number) => {
    const total = Math.round(seconds / 60)
    return total >= 60 ? `${Math.floor(total / 60)} h ${String(total % 60).padStart(2, '0')} min` : t('tours.minutes', { count: total })
  }
  const km = (meters: number) =>
    new Intl.NumberFormat(i18n.language, { style: 'unit', unit: 'kilometer', maximumFractionDigits: 1 }).format(meters / 1000)
  const data = estimate.data
  const proposal = propose.data
  const busy = recalculate.isPending || propose.isPending || accept.isPending

  function comparison(title: string, metrics: OptimizationMetrics) {
    return (
      <div>
        <h4 className="font-medium">{title}</h4>
        <p>{km(metrics.distanceMeters)} · {minutes(metrics.drivingSeconds)}</p>
        {metrics.durationSeconds != null && <p>Durée totale · {minutes(metrics.durationSeconds)}</p>}
        {metrics.violations && Object.values(metrics.violations).some((value) => value > 0) && (
          <p className="text-destructive">Contraintes non respectées</p>
        )}
        <p>{t('tours.routePlanning.lateStops', { count: metrics.lateStops })}</p>
        <ol className="list-decimal pl-5">
          {metrics.sequence.map((id) => <li key={id}>{stopLabel(id)}</li>)}
        </ol>
      </div>
    )
  }

  return (
    <SectionCard title={t('tours.routePlanning.title')}>
      <div className="flex flex-col gap-4 text-sm">
        {estimate.isPending && <p role="status">{t('tours.routePlanning.loading')}</p>}
        {estimate.error && <ErrorState error={estimate.error} onRetry={() => void estimate.refetch()} />}
        {data && (
          <>
            {data.stale && <p role="status">{t(data.queued ? 'tours.routePlanning.queued' : 'tours.routePlanning.stale')}</p>}
            {data.queued && (
              <Button type="button" variant="outline" className="self-start" disabled={estimate.isFetching} onClick={() => void estimate.refetch()}>
                {t('tours.routePlanning.refresh')}
              </Button>
            )}
            {data.summary && (
              <div>
                <p>{km(data.summary.distanceMeters)} · {minutes(data.summary.drivingSeconds)}</p>
                <p>{data.summary.endAt
                  ? t('tours.routePlanning.finish', { time: formatDateTime(data.summary.endAt) })
                  : t('tours.routePlanning.finishUnknown')}</p>
                {!data.complete && <p>{t('tours.routePlanning.partial')}</p>}
              </div>
            )}
            {data.alerts.length > 0 && (
              <ul className="list-disc pl-5">
                {data.alerts.map((alert, index) => (
                  <li key={index}>
                    {alert.stopId ? `${stopLabel(alert.stopId)} · ` : ''}
                    {t(`tours.routePlanning.alerts.${alert.code}`, { defaultValue: t('tours.routePlanning.alert') })}
                  </li>
                ))}
              </ul>
            )}
            {data.stops.length > 0 && (
              <ol className="divide-y">
                {data.stops.map((stop) => (
                  <li key={stop.stopId} className="flex flex-wrap justify-between gap-2 py-2">
                    <span>{stopLabel(stop.stopId)}</span>
                    <span>{formatDateTime(stop.arrivalAt) || t('tours.notComputed')}</span>
                  </li>
                ))}
              </ol>
            )}
          </>
        )}
        <PermissionGuard permission="tours.update">
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={() => recalculate.mutate(tour.id)}>
              {t('tours.routePlanning.recalculate')}
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => { accept.reset(); propose.mutate() }}>
              {t('tours.routePlanning.propose')}
            </Button>
          </div>
          {!!tour.stops?.length && (
            <fieldset className="flex flex-wrap gap-3" disabled={busy}>
              <legend className="mb-2">{t('tours.routePlanning.locked')}</legend>
              {tour.stops.map((stop) => (
                <label key={stop.id} className="inline-flex items-center gap-2">
                  <input type="checkbox" checked={locked.includes(stop.id)} onChange={(event) => {
                    const checked = event.target.checked
                    setLocked((ids) => checked ? [...ids, stop.id] : ids.filter((id) => id !== stop.id))
                    propose.reset()
                    accept.reset()
                  }} />
                  {stopLabel(stop.id)}
                </label>
              ))}
            </fieldset>
          )}
          {recalculate.error && <ErrorState error={recalculate.error} />}
          {propose.error && <ErrorState error={propose.error} />}
          {accept.error && <ErrorState error={accept.error} />}
          {accept.isSuccess && <p role="status">{t('tours.routePlanning.applied')}</p>}
          {proposal && (
            <div className="space-y-3 rounded-md border p-4">
              <div className="grid gap-4 sm:grid-cols-2">
                {comparison(t('tours.routePlanning.current'), proposal.current)}
                {comparison(t('tours.routePlanning.proposed'), proposal.proposed)}
              </div>
              <p>{t('tours.routePlanning.expires', { time: formatDateTime(proposal.expiresAt) })}</p>
              {proposal.gains.improved ? (
                <Button type="button" disabled={busy} onClick={() => accept.mutate(proposal.id)}>
                  {t('tours.routePlanning.accept')}
                </Button>
              ) : <p>{t('tours.routePlanning.noGain')}</p>}
            </div>
          )}
        </PermissionGuard>
      </div>
    </SectionCard>
  )
}
