import { ChevronRight, Coffee, Flag, House } from 'lucide-react'
import { Fragment, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'

import { atLeast, type Tour } from '@/modules/tours/types/tour'
import type { legsByStop } from '@/modules/tours/utils/tourLegs'
import { stopLoadPeaks } from '@/modules/tours/utils/vehicleCapacity'
import type { EstimatedStop, RouteEstimate } from '@/modules/tours/api/routePlanning.api'
import { formatDateTime } from '@/shared/utils/format'
import { PlannedStopCard } from './PlannedStopCard'
import { distance, duration } from './MapRouteSummary'
import { TravelLine } from './TravelLine'

interface PlannedTourTimelineProps {
  selected: Tour
  legs: ReturnType<typeof legsByStop>
  estimates?: EstimatedStop[]
  focusedStop?: string | null
  /** Posé sur l'arrêt désigné, pour le faire défiler jusqu'à lui. */
  focusedRow: RefObject<HTMLDivElement | null>
  routeEstimate?: RouteEstimate
  onFocusStop: (latitude: number, longitude: number) => void
  onUnplan?: (tourId: string, orderServiceIds: string[]) => void
}

/**
 * La tournée seule, déroulée comme une frise : dépôt, trajets, arrêts,
 * pauses, puis la fin estimée. Un résumé chiffré la précède.
 */
export function PlannedTourTimeline({
  selected,
  legs,
  estimates,
  focusedStop,
  focusedRow,
  routeEstimate,
  onFocusStop,
  onUnplan,
}: PlannedTourTimelineProps) {
  const { t } = useTranslation()

  const stops = selected.stops ?? []
  const peaks = stopLoadPeaks(stops)
  const summary = routeEstimate?.summary
  const maxWeightLabel = peaks ? `${atLeast(peaks.weightComplete)}${peaks.weight.toLocaleString('fr-CH')} kg` : '—'
  const maxVolumeLabel = peaks ? `${atLeast(peaks.volumeComplete)}${peaks.volume.toLocaleString('fr-CH', { maximumFractionDigits: 4 })} m³` : '—'

  const breaksAt = (stopId: string | null) => {
    return routeEstimate?.breaks?.filter((pause) => pause.atStopId === stopId).map((pause, index) => (
      <details key={index} className="group text-xs text-amber-800">
        <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 font-medium [&::-webkit-details-marker]:hidden">
          <Coffee className="size-3.5 shrink-0" aria-hidden />
          <span>Pause · {duration(pause.seconds)}</span>
          <ChevronRight className="size-3 shrink-0 group-open:rotate-90" aria-hidden />
        </summary>
        <div className="pb-1 pl-6 text-muted-foreground">
          <div>{pause.before === 'service' ? 'Avant les prestations' : pause.before === 'drive' ? 'Avant de reprendre la route' : 'À cet arrêt'}</div>
          {pause.workBeforeSeconds != null && pause.workLimitSeconds != null && (
            <div className="mt-0.5">
              {duration(pause.workBeforeSeconds)} de travail cumulé. La suite dépasserait {duration(pause.workLimitSeconds)}.
            </div>
          )}
        </div>
      </details>
    ))
  }

  return (
    <>
    <section className="mb-3 rounded-xl border bg-card p-2.5 shadow-sm" aria-label="Résumé de la tournée">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span className="text-sm font-semibold">Tournée {selected.tourNumber}</span>
        <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{t('planning.stopCount', { count: stops.length })}</span>
      </div>
      {selected.vehicleRegistration && <div className="mt-1 text-xs text-muted-foreground">{selected.vehicleRegistration}</div>}
      <dl className="mt-2 grid grid-cols-2 gap-1.5">
        {[
          ['Distance totale', distance(summary?.distanceMeters)],
          ['Temps estimé', duration(summary?.totalSeconds)],
          ['Poids max.', maxWeightLabel],
          ['Volume max.', maxVolumeLabel],
        ].map(([label, value]) => <div key={label} className="rounded-md bg-muted/60 px-2 py-1.5">
          <dt className="text-[11px] text-muted-foreground">{label}</dt>
          <dd className="text-base leading-tight font-semibold tabular-nums">{value}</dd>
        </div>)}
      </dl>
    </section>
    <div className="relative ml-2 space-y-2 border-l border-border pl-5">
      {routeEstimate?.start?.name && <div className="flex items-center gap-2 rounded-md border bg-muted/35 px-2 py-2 text-xs">
        <House className="size-4 shrink-0" /><strong>{routeEstimate.start.name}</strong>
        <span className="ml-auto text-right">{formatDateTime(routeEstimate.summary?.departureAt) || '—'}</span>
      </div>}
      {breaksAt(null)}
      {stops.map((stop) => {
        const leg = estimates?.find((entry) => entry.stopId === stop.id)?.leg
        const savedLeg = legs.get(stop.id)?.leg
        return (
          <Fragment key={stop.id}>
            <TravelLine meters={leg ? leg.distanceMeters : savedLeg?.distanceMeters}
              seconds={leg ? leg.durationSeconds : savedLeg && savedLeg.travelMinutes * 60} />
            <div className="relative" ref={focusedStop === stop.id ? focusedRow : undefined}>
              <span aria-label={`Arrêt ${stop.sequence}`} className="absolute top-2 -left-8 grid size-6 place-items-center rounded-lg border border-primary/60 bg-card text-xs font-semibold text-primary">
                {stop.sequence}
              </span>
              <PlannedStopCard stop={stop} capacity={selected.vehicleCapacity} onFocus={onFocusStop}
                focused={focusedStop === stop.id}
                peak={peaks?.stopIds.has(stop.id)}
                onUnplan={onUnplan ? (ids) => onUnplan(selected.id, ids) : undefined} />
            </div>
            {breaksAt(stop.id)}
          </Fragment>
        )
      })}
      {!selected.stops?.length && <p className="text-xs text-muted-foreground">{t('tours.noStop')}</p>}
      <TravelLine meters={routeEstimate?.end?.leg?.distanceMeters} seconds={routeEstimate?.end?.leg?.durationSeconds} />
      {routeEstimate?.summary?.endAt && <div className="flex items-center gap-2 rounded-md border bg-muted/35 px-2 py-2 text-xs">
        <Flag className="size-4 shrink-0" /><strong>Fin estimée</strong>
        <span className="ml-auto">{formatDateTime(routeEstimate.summary.endAt)}</span>
      </div>}
    </div>
    </>
  )
}
