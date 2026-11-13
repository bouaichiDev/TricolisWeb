import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import type { Tour, TourStop } from '@/modules/tours/types/tour'
import { formatDateTime } from '@/shared/utils/format'

import { isDeparture } from '../../points'

interface TourStopSummaryProps {
  tour: Tour
  stop: TourStop
  arrival?: string | null
  warning: boolean
}

/**
 * Le contenu de la bulle d'un arrêt, sur la carte de toutes les tournées.
 *
 * Plus sobre que celle d'une tournée seule : on y vient pour savoir à qui est
 * l'arrêt et ce qu'il porte, pas pour le composer.
 */
export function TourStopSummary({ tour, stop, arrival, warning }: TourStopSummaryProps) {
  const { t } = useTranslation()

  return (
    <>
      <span className="block font-medium">{tour.tourNumber}</span>
      <span className="block">
        {isDeparture(tour, stop)
          ? t('planning.departure')
          : (stop.addressLabel ?? stop.addressId)}
      </span>
      {arrival && <span className="block">Arrivée estimée · {formatDateTime(arrival)}</span>}
      {warning && <span className="block font-medium">Alerte de planification</span>}
      <span className="mt-1 block">
        {t('tours.serviceCount', { count: stop.serviceCount ?? 0 })}
      </span>

      <ul className="mt-1 flex flex-col gap-0.5">
        {(stop.orders ?? []).map((order) => (
          <li key={order.id}>
            <Link to={`/orders/${order.id}`} className="underline">
              {order.orderNumber ?? order.id}
            </Link>
            {order.customerName === null ? null : ` · ${order.customerName}`}
          </li>
        ))}
      </ul>
    </>
  )
}
