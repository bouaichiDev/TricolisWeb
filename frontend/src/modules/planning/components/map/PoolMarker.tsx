import { divIcon, type Marker as LeafletMarker } from 'leaflet'
import { ArrowUpRight, Clock3, MapPin, Package, Plus, Truck } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { useTranslation } from 'react-i18next'
import { Marker, Popup } from 'react-leaflet'
import { Link } from 'react-router-dom'

import { pinIcon } from '@/shared/components/map/tiles'

import type { PlanningPoint } from '../../points'
import type { PoolOrder } from '../../types/pool'
import { formatPlannedDateTime } from '@/shared/utils/format'
import type { MapTarget } from './MapFocus'

const WAITING = pinIcon('text-amber-500')
const orderPin = (glyph: string, offset = 0) => divIcon({
  className: '',
  html: `<span class="flex size-7 items-center justify-center rounded-full border-2 border-amber-600 bg-white text-amber-800 shadow">${glyph}</span>`,
  iconSize: [28, 28],
  iconAnchor: [14 - offset, 14],
  popupAnchor: [offset, -14],
})
const truck = renderToStaticMarkup(<Truck size={15} aria-hidden />)
const parcel = renderToStaticMarkup(<Package size={15} aria-hidden />)
const orderPins = {
  regular: { delivery: orderPin(truck), other: orderPin(parcel) },
  shared: { delivery: orderPin(truck, 32), other: orderPin(parcel, 32) },
}

/**
 * Une adresse qui attend une tournée.
 *
 * Une même adresse peut réunir plusieurs commandes. Le planificateur choisit
 * d'ajouter une commande ou le groupe affiché.
 */
export function PoolMarker({
  point,
  onPlanOrder,
  onPlanOrders,
  orders,
  focus,
  besideStop = false,
}: {
  point: PlanningPoint
  onPlanOrder?: (orderId: string) => void
  onPlanOrders?: (orderIds: string[]) => void
  orders?: PoolOrder[]
  focus?: MapTarget | null
  besideStop?: boolean
}) {
  const { t } = useTranslation()
  const marker = useRef<LeafletMarker>(null)
  useEffect(() => {
    if (focus?.orderId && point.latitude === focus.latitude && point.longitude === focus.longitude
      && point.orders.some((order) => order.id === focus.orderId)) marker.current?.openPopup()
  }, [focus, point])
  const delivery = orders?.some((order) => order.services.some(
    (service) => point.serviceIds.includes(service.id) && service.serviceCode === 'DELIVERY',
  ))
  const pins = besideStop ? orderPins.shared : orderPins.regular
  const atAddress = orders?.filter((order) => point.orders.some((entry) => entry.id === order.id)) ?? []
  const format = (value: number) => value.toLocaleString('fr-CH', { maximumFractionDigits: 4 })
  const totals = atAddress.reduce((sum, order) => ({
    packages: sum.packages + order.totalPackages,
    weight: sum.weight + order.totalWeight,
  }), { packages: 0, weight: 0 })

  return (
    <Marker ref={marker} position={[point.latitude, point.longitude]} icon={orders ? pins[delivery ? 'delivery' : 'other'] : WAITING}
      title={orders ? `${point.label} · À planifier · ${delivery ? 'Avec livraison' : 'Autres prestations'}` : point.label}>
      <Popup maxWidth={350} autoPanPaddingTopLeft={orders ? [12, 72] : undefined}>
        {orders ? <div className="w-[19rem] max-w-[calc(100vw-5rem)] text-foreground">
          <h3 className="flex items-center gap-2 border-b pb-2 pr-2 text-sm font-semibold">
            <span className="grid size-7 shrink-0 place-items-center rounded-md bg-amber-100 text-amber-800"><MapPin className="size-4" aria-hidden /></span>
            {point.label}
          </h3>
          <ul className="mt-2 max-h-[min(20rem,45dvh)] space-y-2 overflow-y-auto pr-0.5">
            {atAddress.map((order) => {
              const services = order.services.filter((service) => point.serviceIds.includes(service.id))
              const delivery = order.services.some((service) => service.serviceCode === 'DELIVERY')
              const Icon = delivery ? Truck : Package
              const windows = [...new Set(services.map(({ requestedFrom, requestedTo }) =>
                [requestedFrom, requestedTo].map(formatPlannedDateTime).filter(Boolean).join(' → '),
              ).filter(Boolean))]
              return <li key={order.id} className="space-y-1.5 rounded-lg border-2 border-foreground/20 bg-card p-2.5 text-xs shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <Link to={`/orders/${order.id}`} className="inline-flex items-center gap-1 text-sm font-semibold hover:underline">
                    {order.orderNumber}<ArrowUpRight className="size-3" aria-hidden />
                  </Link>
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-900">À planifier</span>
                </div>
                {order.customerName && <div className="text-muted-foreground">{order.customerName}</div>}
                <div className="flex items-center gap-2"><Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />{delivery ? 'Avec livraison' : 'Autres prestations'}</div>
                <div className="flex items-center gap-2"><Package className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  <strong>{order.totalPackages} colis · {format(order.totalWeight)} kg · {format(order.totalVolume)} m³</strong>
                </div>
                {windows.map((window) => <div key={window} className="flex items-center gap-2 text-muted-foreground">
                  <Clock3 className="size-3.5 shrink-0" aria-hidden />{window}
                </div>)}
                <div className="flex items-center justify-between gap-2 border-t pt-1.5">
                  <span className="text-muted-foreground">{services.map((service) => service.serviceName ?? service.serviceNumber).join(' · ')}</span>
                  {onPlanOrder && <button type="button" aria-label={`Ajouter ${order.orderNumber} à la tournée`}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md bg-primary/10 px-2 py-1 font-semibold text-primary hover:bg-primary/20"
                    onClick={() => onPlanOrder(order.id)}><Plus className="size-3.5" aria-hidden />Ajouter</button>}
                </div>
              </li>
            })}
          </ul>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-xs">
            <span className="text-muted-foreground">Total · {totals.packages} colis · {format(totals.weight)} kg</span>
            {onPlanOrders && atAddress.length > 1 && <button type="button" className="font-semibold text-primary hover:underline"
              onClick={() => onPlanOrders(atAddress.map((order) => order.id))}>Tout insérer</button>}
          </div>
        </div> : <>
          <span className="block font-medium">{point.label}</span>
          <ul className="mt-1 flex flex-col gap-1">
            {point.orders.map((order) => <li key={order.id} className="flex flex-col gap-1 border-t pt-2 first:border-0">
              <Link to={`/orders/${order.id}`} className="text-sm font-semibold underline">{order.orderNumber}</Link>
              <span>{order.summary}</span>
              {onPlanOrder && <button type="button" className="rounded-md bg-primary px-2 py-1.5 font-semibold text-primary-foreground"
                onClick={() => onPlanOrder(order.id)}>{t('planning.planOrder')}</button>}
            </li>)}
          </ul>
        </>}
      </Popup>
    </Marker>
  )
}
