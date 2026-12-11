import { useTranslation } from 'react-i18next'
import { Package, Truck } from 'lucide-react'

import type { Tour } from '@/modules/tours/types/tour'

interface PlanningMapLegendProps {
  routes: { tour: Tour; stops: unknown[]; color: string }[]
  /** Le tracé routier est-il dessiné ? Sinon, des segments à vol d'oiseau. */
  hasRouteTrace: boolean
  fitTour: boolean
  routeLoading: boolean
  /** Commandes sans coordonnées, donc absentes du fond de plan. */
  missing: number
}

/** La légende sous la carte : une ligne par tournée, et le tracé qu'on regarde. */
export function PlanningMapLegend({ routes, hasRouteTrace, fitTour, routeLoading, missing }: PlanningMapLegendProps) {
  const { t } = useTranslation()

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
      {routes.map(({ tour, stops, color }) => (
        <span key={tour.id} className="flex items-center gap-1.5">
          <span aria-hidden className="h-0.5 w-5" style={{ backgroundColor: color }} />
          <span className="font-medium">{tour.tourNumber}</span>
          <span className="text-muted-foreground">
            {t('planning.stopCount', { count: stops.length })}
          </span>
        </span>
      ))}

      <span className="text-muted-foreground">
        {hasRouteTrace ? t('planning.realRoute') : fitTour ? (routeLoading ? 'Calcul du tracé routier…' : 'Tracé routier indisponible') : t('planning.straightLines')}
      </span>
      {fitTour && <>
        <span>Arrêt numéroté · Planifié</span>
        <span className="inline-flex items-center gap-1"><Truck className="size-3.5 text-amber-800" />À planifier · Avec livraison</span>
        <span className="inline-flex items-center gap-1"><Package className="size-3.5 text-amber-800" />À planifier · Autres prestations</span>
      </>}

      {missing > 0 ? (
        <span className="text-muted-foreground">{t('planning.notGeocoded', { count: missing })}</span>
      ) : null}
    </div>
  )
}
