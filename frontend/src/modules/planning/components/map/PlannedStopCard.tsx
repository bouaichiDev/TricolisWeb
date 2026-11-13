import { Box, Crosshair, Package, Truck, Weight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { TourBoardStop } from '@/modules/tours/components/TourBoardStop'
import { atLeast, type Tour, type TourStop } from '@/modules/tours/types/tour'

const format = (value: number) => value.toLocaleString('fr-CH', { maximumFractionDigits: 4 })

function LoadGauge({ label, value, capacity, unit, complete, tone }: {
  label: string
  value: number
  capacity?: number | string
  unit: string
  complete: boolean
  tone: 'weight' | 'volume'
}) {
  const limit = Number(capacity)
  const percent = limit > 0 ? value / limit * 100 : null
  const color = percent != null && percent > 100 ? 'bg-destructive' : tone === 'weight' ? 'bg-primary' : 'bg-teal-500'
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap justify-between gap-x-1 text-[11px]">
        <span>{label} · <strong className="text-sm tabular-nums text-foreground">{atLeast(complete)}{format(value)} {unit}</strong>
          {percent != null && ` / ${format(limit)} ${unit}`}</span>
        {percent != null && <span className={`text-xs font-semibold tabular-nums ${percent > 100 ? 'text-destructive' : 'text-foreground'}`}>
          {atLeast(complete)}{percent.toLocaleString('fr-CH', { maximumFractionDigits: 1 })} %
        </span>}
      </div>
      {percent != null && <div aria-hidden className="mt-1 h-1 rounded-full bg-muted">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.min(100, percent)}%` }} />
      </div>}
    </div>
  )
}

export function PlannedStopCard({ stop, capacity, focused, peak, onFocus, onUnplan }: {
  stop: TourStop
  capacity?: Tour['vehicleCapacity']
  focused?: boolean
  peak?: boolean
  onFocus?: (latitude: number, longitude: number) => void
  onUnplan?: (ids: string[]) => void
}) {
  const { t } = useTranslation()
  const { latitude, longitude } = stop
  const handled = stop.handledLoad
  const truck = stop.truckLoad

  return (
    <TourBoardStop
      stop={stop}
      showSequence={!onFocus}
      className={`rounded-xl bg-card p-2.5 shadow-sm ${focused ? 'border-primary ring-1 ring-primary' : 'border-foreground/15'}`}
      onUnplan={onUnplan}
      headerAction={onFocus && (
        <button type="button" aria-label={t('planning.showOnMap')} disabled={latitude == null || longitude == null}
          className="shrink-0 rounded p-1 text-muted-foreground hover:text-primary disabled:opacity-30"
          onClick={() => { if (latitude != null && longitude != null) onFocus(latitude, longitude) }}>
          <Crosshair className="size-4" aria-hidden />
        </button>
      )}
      summary={handled && truck && <div className="mt-2 space-y-2 text-xs text-muted-foreground">
        <div className="grid grid-cols-3 gap-1 rounded-md bg-muted/50 p-1.5" aria-label="Totaux de l’arrêt">
          {[
            { Icon: Package, label: 'Colis', value: String(handled.packageCount), color: 'text-primary' },
            { Icon: Weight, label: 'Poids', value: `${atLeast(handled.weightComplete)}${format(handled.weightKg)} kg`, color: 'text-blue-600' },
            { Icon: Box, label: 'Volume', value: `${atLeast(handled.volumeComplete)}${format(handled.volumeM3)} m³`, color: 'text-teal-600' },
          ].map(({ Icon, label, value, color }) => (
            <div key={label} className="min-w-0">
              <span className="flex items-center gap-1 text-[10px]"><Icon className={`size-3 shrink-0 ${color}`} aria-hidden />{label}</span>
              <strong className="block break-words text-sm leading-tight tabular-nums text-foreground">{value}</strong>
            </div>
          ))}
        </div>
        <div className="space-y-1.5 border-t pt-1.5">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <span className="inline-flex items-center gap-1 font-medium text-foreground"><Truck className="size-3.5" aria-hidden />Camion après l’arrêt</span>
            {peak && <span className="rounded border border-amber-300 bg-amber-50 px-1 text-[10px] text-amber-900">Pic de charge</span>}
          </div>
          <div className="grid gap-2 min-[1500px]:grid-cols-2">
            <LoadGauge label="Poids" value={truck.weightKg} capacity={capacity?.weight} unit="kg" complete={truck.weightComplete} tone="weight" />
            <LoadGauge label="Volume" value={truck.volumeM3} capacity={capacity?.volume} unit="m³" complete={truck.volumeComplete} tone="volume" />
          </div>
        </div>
        {(truck.weightExceeded || truck.volumeExceeded) && <div className="font-semibold text-destructive">
          Capacité dépassée ({[truck.weightExceeded && 'poids', truck.volumeExceeded && 'volume'].filter(Boolean).join(' et ')})
        </div>}
      </div>}
    />
  )
}
