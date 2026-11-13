import { Clock3, Route } from 'lucide-react'

import { distance, duration } from './MapRouteSummary'

/** Le trajet qui mène à l'arrêt suivant : durée, puis distance. */
export function TravelLine({ meters, seconds }: { meters?: number | null; seconds?: number | null }) {
  if (meters == null && seconds == null) return null
  return <p className="flex w-fit flex-wrap items-center gap-x-2 gap-y-1 rounded-full border border-primary/15 bg-primary/5 px-2 py-1 text-[11px] text-primary">
    <span className="inline-flex items-center gap-1">
      <Clock3 className="size-3.5 shrink-0" aria-hidden />
      <strong className="text-xs tabular-nums">{duration(seconds)}</strong> de trajet
    </span>
    <span className="inline-flex items-center gap-1">
      <Route className="size-3.5 shrink-0" aria-hidden />
      <span className="sr-only">Distance du trajet</span>
      <strong className="text-xs tabular-nums">{distance(meters)}</strong>
    </span>
  </p>
}
