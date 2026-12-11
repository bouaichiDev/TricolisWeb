import { ArrowUpRight, Clock3, Package, TriangleAlert, Truck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import type { TourStop } from '@/modules/tours/types/tour'
import { formatDateTime } from '@/shared/utils/format'

export function PlannedStopPopup({ stop, tourNumber, arrival, alerts }: {
  stop: TourStop
  tourNumber: string
  arrival?: string | null
  alerts: string[]
}) {
  const { t } = useTranslation()
  const orders = stop.orders ?? []

  return (
    <div className="w-64 max-w-[calc(100vw-6rem)] space-y-3 text-foreground">
      <div className="flex items-start gap-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
          {stop.sequence}
        </span>
        <div className="min-w-0">
          <span className="block text-xs text-muted-foreground">Tournée {tourNumber} · Arrêt {stop.sequence}</span>
          <h3 className="mt-0.5 text-sm font-semibold leading-tight">{stop.addressLabel ?? stop.addressId}</h3>
        </div>
      </div>

      {arrival && <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Clock3 className="size-3.5 shrink-0" aria-hidden />
        Arrivée estimée · {formatDateTime(arrival)}
      </div>}

      {alerts.length > 0 && <div className="flex gap-2 rounded-md bg-amber-50 px-2 py-1.5 text-xs text-amber-900">
        <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
        <ul className="space-y-0.5">
          {[...new Set(alerts)].map((code) => <li key={code}>
            {t(`tours.routePlanning.alerts.${code}`, { defaultValue: 'Alerte de planification' })}
          </li>)}
        </ul>
      </div>}

      <section className="border-t pt-2">
        <h4 className="text-xs font-semibold">Commandes planifiées ({orders.length})</h4>
        {orders.length === 0 ? (
          <span className="mt-1 block text-xs text-muted-foreground">{t('tours.noOrderHere')}</span>
        ) : (
          <ul className="mt-1.5 max-h-48 space-y-1.5 overflow-y-auto">
            {orders.map((order) => {
              const delivery = order.services.some((service) => service.code === 'DELIVERY')
              const Icon = delivery ? Truck : Package
              return (
                <li key={order.id} className="rounded-md border bg-muted/35 px-2 py-1.5">
                  <Link to={`/orders/${order.id}`} className="flex items-center justify-between gap-2 text-xs font-semibold hover:underline">
                    {order.orderNumber ?? order.id}
                    <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
                  </Link>
                  {order.customerName && <span className="block text-xs text-muted-foreground">{order.customerName}</span>}
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    <span>{order.packageCount} colis</span>
                    {order.services.length > 0 && <span className="inline-flex items-center gap-1">
                      <Icon className="size-3 shrink-0" aria-hidden />
                      {order.services.map((service) => service.name ?? service.serviceNumber).join(' · ')}
                    </span>}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
