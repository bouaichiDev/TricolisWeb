import { formatDateTime } from '@/shared/utils/format'
import type { EstimatedStop } from '@/modules/tours/api/routePlanning.api'

import { distance, duration } from './MapRouteSummary'

export function StopSchedule({ estimate }: { estimate: EstimatedStop }) {
  const fields = [
    ['Départ précédent', formatDateTime(estimate.leg?.departureAt)],
    ['Trajet', `${distance(estimate.leg?.distanceMeters)} · ${duration(estimate.leg?.durationSeconds)}`],
    ['Arrivée estimée', formatDateTime(estimate.arrivalAt)],
    ['Créneau', [estimate.window?.from, estimate.window?.to].map(formatDateTime).filter(Boolean).join(' → ')],
    ['Attente', duration(estimate.waitingSeconds)],
    ['Début des prestations', formatDateTime(estimate.serviceStartAt)],
    ['Durée des prestations', estimate.serviceSeconds == null ? 'Durée non renseignée' : duration(estimate.serviceSeconds)],
    ['Fin des prestations / départ', formatDateTime(estimate.departureAt)],
  ]

  const schedule = (
    <dl className="mt-2 space-y-1 text-xs">
      {fields.map(([label, value]) => (
        <div key={label} className="flex flex-wrap justify-between gap-x-2">
          <dt className="text-muted-foreground">{label}</dt><dd>{value || '—'}</dd>
        </div>
      ))}
    </dl>
  )

  return (
    <details className="rounded-md bg-muted/50 px-2 py-1 text-xs">
      <summary className="cursor-pointer font-medium">Arrivée estimée · {formatDateTime(estimate.arrivalAt) || '—'}</summary>
      {schedule}
    </details>
  )
}
