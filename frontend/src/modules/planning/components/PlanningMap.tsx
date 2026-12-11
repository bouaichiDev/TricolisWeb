import 'leaflet/dist/leaflet.css'

import { useTranslation } from 'react-i18next'
import { MapContainer, Marker, Polyline, Popup, TileLayer } from 'react-leaflet'

import type { Tour } from '@/modules/tours/types/tour'
import type { RouteEstimate } from '@/modules/tours/api/routePlanning.api'
import { ATTRIBUTION, TILE_URL, pinIcon, sequenceIcon } from '@/shared/components/map/tiles'
import { formatDateTime } from '@/shared/utils/format'

import { MapFocus, MapOverview, type MapTarget } from './map/MapFocus'
import { PoolMarker } from './map/PoolMarker'
import { PlannedStopPopup } from './map/PlannedStopPopup'
import { PlanningMapLegend } from './map/PlanningMapLegend'
import { TourStopSummary } from './map/TourStopSummary'
import { isDeparture, poolPoints, stopPoints, tourColor, unplottableCount } from '../points'
import type { PoolOrder } from '../types/pool'

interface PlanningMapProps {
  orders: PoolOrder[]
  /** Toutes les tournées du filtre, pas seulement les brouillons. */
  tours: Tour[]
  onPlanOrder?: (orderId: string) => void
  onPlanOrders?: (orderIds: string[]) => void
  /**
   * Tracé routier de la tournée sélectionnée, en `[latitude, longitude]`.
   *
   * Vide quand aucun fournisseur de géométrie n'est déclaré : les segments à
   * vol d'oiseau prennent le relais, et la légende le dit.
   */
  routeTrace?: [number, number][]
  /** Tournée à laquelle ce tracé appartient. */
  routeTourId?: string | null
  /** Point à rejoindre, désigné depuis une liste. */
  focus?: MapTarget | null
  /**
   * Hauteur du fond de plan.
   *
   * **Une hauteur explicite, jamais `flex-1` par défaut.** Leaflet mesure son
   * conteneur au montage : dans un parent de hauteur automatique — une fenêtre,
   * par exemple — un `flex-1` vaut zéro pixel, et la carte se monte sans
   * jamais s'afficher. L'appelant qui dispose d'une hauteur, lui, peut la
   * passer.
   */
  className?: string
  fitTour?: boolean
  estimate?: RouteEstimate
  routeLoading?: boolean
  onSelectStop?: (id: string) => void
}

/** Le départ au dépôt garde sa teinte propre, quelle que soit la tournée. */
const DEPARTURE_COLOR = '#059669'

/**
 * La planification sur fond de carte.
 *
 * Elle répond à une question que les colonnes ne savent pas poser : ces deux
 * commandes sont-elles voisines ? Le §73 impose qu'elle travaille sur les
 * **mêmes** brouillons que l'écran en colonnes.
 *
 * **Chaque tournée y montre ce qu'elle porte déjà**, brouillon ou non : une
 * tournée confirmée occupe le terrain, et planifier sans la voir reviendrait à
 * envoyer deux camions dans la même rue.
 *
 * **Trait plein = route réelle, pointillé = vol d'oiseau.** Le service de
 * routage du projet rend `Distance` et `TravelTime`, mais aucune géométrie :
 * rien n'y décrit le chemin suivi. Un second fournisseur, déclaré à part, sait
 * le dessiner — le §101 l'autorise expressément. Quand il répond, la tournée
 * sélectionnée porte son vrai tracé ; sinon les segments reviennent, en
 * pointillé, et la légende dit lequel des deux on regarde. Jamais les deux à la
 * fois : superposés, on ne saurait plus lequel dit la vérité.
 *
 * **On ne glisse pas ici.** Sur un fond de plan, lâcher « sur une tournée » ne
 * veut rien dire : une tournée n'y est pas une zone mais une ligne brisée.
 */
export function PlanningMap({
  orders,
  tours,
  onPlanOrder,
  onPlanOrders,
  routeTrace,
  routeTourId,
  focus,
  className,
  fitTour = false,
  estimate,
  routeLoading = false,
  onSelectStop,
}: PlanningMapProps) {
  const { t } = useTranslation()

  const waiting = poolPoints(orders)
  const missing = unplottableCount(orders)

  const routes = tours
    .map((tour, index) => ({ tour, stops: stopPoints(tour), color: tourColor(index) }))
    .filter((route) => route.stops.length > 0)

  // Le premier point connu fait le centre : commencer au milieu de l'ocean
  // obligerait a chercher ou sont les commandes.
  const allStops = routes.flatMap((route) => route.stops)
  const depot = estimate?.start
  const depotPoint: [number, number] | null = depot?.lat != null && depot.lng != null ? [depot.lat, depot.lng] : null
  const stopsToFit = allStops.length ? allStops : waiting
  const bounds: [number, number][] = [
    ...(depotPoint ? [depotPoint] : []),
    ...stopsToFit.map(({ latitude, longitude }): [number, number] => [latitude, longitude]),
  ]
  const anchor = (fitTour ? allStops[0] : waiting[0]) ?? allStops[0] ?? waiting[0]

  if (anchor === undefined && depotPoint === null) {
    return (
      <div className="flex min-h-64 flex-col items-center justify-center rounded-lg border border-dashed p-12 text-center">
        <p className="font-medium">{t('planning.mapEmpty')}</p>
        <p className="mt-1 text-sm text-muted-foreground">{t('planning.mapEmptyHint')}</p>
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <MapContainer
        center={anchor ? [anchor.latitude, anchor.longitude] : depotPoint!}
        zoom={11}
        scrollWheelZoom
        className={className ?? 'h-[28rem] w-full rounded-lg border'}
      >
        <TileLayer url={TILE_URL} attribution={ATTRIBUTION} />
        {fitTour && <MapOverview points={routeTrace?.length ? routeTrace : bounds} />}
        <MapFocus target={focus ?? null} />
        {fitTour && depotPoint && <Marker position={depotPoint} icon={pinIcon('text-emerald-700')}>
          <Popup><strong>{depot?.name ?? 'Dépôt'}</strong><br />Départ · {formatDateTime(estimate?.summary?.departureAt) || '—'}</Popup>
        </Marker>}

        {routes.map(({ tour, stops, color }) => (
          <div key={tour.id}>
            {/* Le trace routier quand on l'a, les segments a vol d'oiseau
                sinon. Jamais les deux : superposes, on ne saurait plus lequel
                dit la verite. */}
            {tour.id === routeTourId && (routeTrace ?? []).length > 1 ? (
              <Polyline positions={routeTrace ?? []} pathOptions={{ color, weight: 4 }} />
            ) : !fitTour && stops.length > 1 ? (
              <Polyline
                positions={stops.map((stop) => [stop.latitude, stop.longitude])}
                pathOptions={{ color, dashArray: '6 8', weight: 3 }}
              />
            ) : null}

            {stops.map((stop) => {
              const arrival = estimate?.stops.find((entry) => entry.stopId === stop.id)?.arrivalAt
              const alerts = estimate?.alerts.filter((alert) => alert.stopId === stop.id).map((alert) => alert.code) ?? []
              const warning = alerts.length > 0
              return (
              <Marker
                key={stop.id}
                position={[stop.latitude, stop.longitude]}
                title={fitTour ? `Arrêt ${stop.sequence} · ${stop.addressLabel ?? stop.addressId}` : undefined}
                icon={sequenceIcon(stop.sequence, warning ? '#a16207' : !fitTour && isDeparture(tour, stop) ? DEPARTURE_COLOR : color, warning ? '!' : '')}
                eventHandlers={{ click: () => onSelectStop?.(stop.id) }}
              >
                {fitTour ? (
                  <Popup maxWidth={320}>
                    <PlannedStopPopup stop={stop} tourNumber={tour.tourNumber} arrival={arrival} alerts={alerts} />
                  </Popup>
                ) : <Popup>
                  <TourStopSummary tour={tour} stop={stop} arrival={arrival} warning={warning} />
                </Popup>}
              </Marker>
              )
            })}
          </div>
        ))}

        {waiting.map((point) => (
          <PoolMarker key={point.key} point={point} orders={fitTour ? orders : undefined} focus={fitTour ? focus : undefined}
            besideStop={fitTour && allStops.some((stop) =>
              stop.addressId === point.key || (stop.latitude === point.latitude && stop.longitude === point.longitude),
            )}
            onPlanOrder={onPlanOrder} onPlanOrders={onPlanOrders} />
        ))}
      </MapContainer>

      <PlanningMapLegend routes={routes} hasRouteTrace={(routeTrace ?? []).length > 1} fitTour={fitTour}
        routeLoading={routeLoading} missing={missing} />
    </div>
  )
}
