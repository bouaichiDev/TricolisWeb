import { Box, Clock3, Package, Route, Truck, Weight } from 'lucide-react'

import { formatDate } from '@/shared/utils/format'
import type { TourStatistics } from '../types/tour'
import { formatDistance, formatTravelTime } from '../utils/tourLegs'

export function TourDayStats({ stats, date, from, to }: {
  stats: TourStatistics
  date?: string
  from?: string
  to?: string
}) {
  const day = date ?? (from === to ? from : undefined)
  const period = day ? formatDate(day) : [from && `Du ${formatDate(from)}`, to && `Jusqu’au ${formatDate(to)}`].filter(Boolean).join(' · ')
  const number = (value: number) => value.toLocaleString('fr-CH', { maximumFractionDigits: 2 })
  const metrics = [
    { icon: Truck, label: 'Tournées', value: number(stats.tourCount) },
    { icon: Package, label: 'Colis', value: number(stats.packageCount) },
    { icon: Weight, label: 'Poids total', value: `${number(stats.weightKg)} kg` },
    { icon: Box, label: 'Volume total', value: `${number(stats.volumeM3)} m³` },
    { icon: Route, label: 'Distance calculée', value: stats.routedCount > 0 ? formatDistance(stats.distanceMeters) : '—' },
    { icon: Clock3, label: 'Temps de conduite', value: stats.drivingMinutes > 0 ? formatTravelTime(stats.drivingMinutes) : '—' },
  ]

  return (
    <section aria-label={day ? 'Résumé de la journée' : 'Résumé des tournées'} className="space-y-2 rounded-lg border bg-card p-3">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h2 className="text-sm font-semibold">{day ? 'Résumé de la journée' : 'Résumé des tournées'}</h2>
        <span className="text-xs text-muted-foreground">{period || 'Toutes les dates'}</span>
      </div>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {metrics.map(({ icon: Icon, label, value }) => <div key={label} className="rounded-md bg-muted/50 px-2 py-1.5">
          <dt className="flex items-center gap-1.5 text-xs text-muted-foreground"><Icon className="size-3.5 shrink-0" aria-hidden />{label}</dt>
          <dd className="mt-0.5 text-sm font-semibold tabular-nums">{value}</dd>
        </div>)}
      </dl>
      {stats.routedCount < stats.tourCount && <p className="text-xs text-muted-foreground">
        Itinéraire calculé pour {stats.routedCount} sur {stats.tourCount} tournées.
      </p>}
    </section>
  )
}
