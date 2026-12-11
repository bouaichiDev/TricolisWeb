import { Clock3, Flag, RefreshCw, Route } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { ErrorState } from '@/shared/components/feedback/ErrorState'
import { Button } from '@/shared/components/ui/button'
import { formatDateTime } from '@/shared/utils/format'
import { useRecalculateRoute, useRouteEstimate } from '@/modules/tours/hooks/useRouteEstimate'
import type { Tour } from '@/modules/tours/types/tour'

export function duration(seconds: number | null | undefined) {
  if (seconds == null) return '—'
  const minutes = Math.round(seconds / 60)
  return minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min`
}

export function distance(meters: number | null | undefined) {
  return meters == null ? '—' : `${(meters / 1000).toLocaleString('fr', { maximumFractionDigits: 1 })} km`
}

export function MapRouteSummary({ id, editable, tour, onOptimize, onSelectAlert }: {
  id: string
  editable: boolean
  onOptimize: () => void
  tour?: Tour
  onSelectAlert?: (stopId: string) => void
}) {
  const { t } = useTranslation()
  const estimate = useRouteEstimate(id)
  const recalculate = useRecalculateRoute()
  const current = estimate.data?.stale ? undefined : estimate.data
  const summary = current?.summary

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 rounded-lg border bg-card">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 px-3 py-1.5 text-sm">
        <span className="font-semibold">{current?.provider === 'tomtom' ? 'TomTom · Estimation' : 'Estimation routière'}</span>
        <span className="inline-flex items-center gap-1.5"><Route className="size-4" />{distance(summary?.distanceMeters)}</span>
        <span className="inline-flex items-center gap-1.5"><Clock3 className="size-4" />{duration(summary?.drivingSeconds)} de conduite</span>
        <span className="inline-flex items-center gap-1.5"><Flag className="size-4" />Fin estimée {formatDateTime(summary?.endAt) || '—'}</span>
        {editable && <Button size="sm" className="ml-auto" disabled={recalculate.isPending} onClick={() => recalculate.mutate(id)}>
          <RefreshCw className={recalculate.isPending ? 'size-4 animate-spin' : 'size-4'} />
          {recalculate.isPending ? 'Calcul en cours…' : 'Recalculer distances et horaires'}
        </Button>}
        <Button size="sm" variant="outline" onClick={onOptimize}>{editable ? 'Optimiser l’ordre' : 'Voir le calcul'}</Button>
      </div>
      <details className="relative px-2 text-xs">
        <summary className="cursor-pointer rounded-md border bg-card px-2 py-1.5 font-medium">
          Détails · {current?.alerts.length ?? 0} alerte(s)
          {current && !current.complete ? ' · Estimation partielle' : ''}
          {estimate.data?.stale ? ' · Recalcul nécessaire' : ''}
        </summary>
        <div className="absolute right-1 z-[600] mt-1 w-[min(24rem,85vw)] rounded-lg border bg-card p-3 shadow-lg">
        <dl className="mt-2 flex flex-wrap gap-4 text-muted-foreground">
          <div><dt>Prestations</dt><dd>{duration(summary?.serviceSeconds)}</dd></div>
          <div><dt>Attente</dt><dd>{duration(summary?.waitingSeconds)}</dd></div>
          <div><dt>Pauses</dt><dd>{duration(summary?.breakSeconds)}</dd></div>
          <div><dt>Total estimé</dt><dd>{duration(summary?.totalSeconds)}</dd></div>
        </dl>
        {tour && (
          <dl className="mt-2 flex flex-wrap gap-4 text-muted-foreground">
            <div><dt>Chauffeur</dt><dd>{tour.driverName ?? 'Non affecté'}</dd></div>
            <div><dt>Véhicule</dt><dd>{tour.vehicleRegistration ?? 'Non affecté'}</dd></div>
            <div><dt>Poids planifié / capacité</dt><dd>{capacity(tour.load?.weightKg, tour.vehicleCapacity?.weight, 'kg')}</dd></div>
            <div><dt>Volume planifié / capacité</dt><dd>{capacity(tour.load?.volumeM3, tour.vehicleCapacity?.volume, 'm³')}</dd></div>
          </dl>
        )}
        {!!current?.alerts.length && <ul className="mt-2 space-y-1">
          {current.alerts.map((alert, index) => {
            const stop = tour?.stops?.find((entry) => entry.id === alert.stopId)
            const label = t(`tours.routePlanning.alerts.${alert.code}`, { defaultValue: alert.code })
            return <li key={index}>
              {alert.stopId && onSelectAlert
                ? <button type="button" className="text-left text-primary underline" onClick={() => onSelectAlert(alert.stopId!)}>{stop && `Arrêt ${stop.sequence} · `}{label}</button>
                : label}
            </li>
          })}
        </ul>}
        </div>
      </details>
      {recalculate.error && <ErrorState error={recalculate.error} onRetry={() => recalculate.mutate(id)} />}
      {estimate.error && !recalculate.error && <ErrorState error={estimate.error} onRetry={() => void estimate.refetch()} />}
    </div>
  )
}

function capacity(load: number | null | undefined, maximum: number | string | undefined, unit: string) {
  const limit = Number(maximum)
  const usage = load != null && limit > 0 ? ` · ${Math.round(load / limit * 100)} %` : ''
  return `${load ?? '—'} / ${limit > 0 ? limit : 'non renseignée'} ${unit}${usage}`
}
