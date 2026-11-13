import { useState } from 'react'

import type { PoolOrder } from '../../types/pool'
import type { PoolRange } from './PoolRangeFilter'

export type PoolServiceFilter = 'all' | 'delivery' | 'other'

const normalize = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

const within = (value: number, range: PoolRange | null) =>
  range === null || (value >= range[0] && value <= range[1])

/**
 * Les filtres du pool, sur la carte d'une tournée seule.
 *
 * Ils ne s'appliquent qu'à elle : la carte de toutes les tournées montre le
 * pool tel que le serveur le rend, la recherche comprise.
 */
export function usePoolFilters(orders: PoolOrder[], search: string, singleTour: boolean) {
  const [serviceFilter, setServiceFilter] = useState<PoolServiceFilter>('all')
  const [showFilters, setShowFilters] = useState(false)
  const [customer, setCustomer] = useState('')
  const [weightRange, setWeightRange] = useState<PoolRange | null>(null)
  const [volumeRange, setVolumeRange] = useState<PoolRange | null>(null)
  const maxWeight = orders.reduce((max, order) => Math.max(max, Math.ceil(order.totalWeight)), 1)
  const maxVolume = orders.reduce((max, order) => Math.max(max, Math.ceil(order.totalVolume)), 1)
  const customers = [...new Map(orders.map((order) => [order.customerId, order.customerName ?? order.customerId]))]
    .sort((a, b) => a[1].localeCompare(b[1], 'fr'))
  const searchTerms = normalize(search.trim()).split(/\s+/)
  const visibleOrders = !singleTour ? orders : orders.filter((order) => {
    const delivery = order.services.some((service) => service.serviceCode === 'DELIVERY')
    const searchable = normalize([order.orderNumber, order.customerName, ...order.services.map((service) => service.addressLabel)].join(' '))
    return (serviceFilter === 'all' || delivery === (serviceFilter === 'delivery'))
      && (!customer || order.customerId === customer)
      && within(order.totalWeight, weightRange)
      && within(order.totalVolume, volumeRange)
      && searchTerms.every((term) => searchable.includes(term))
  })

  return {
    serviceFilter,
    setServiceFilter,
    showFilters,
    setShowFilters,
    customer,
    setCustomer,
    weightRange,
    setWeightRange,
    volumeRange,
    setVolumeRange,
    maxWeight,
    maxVolume,
    customers,
    visibleOrders,
  }
}

export type PoolFilters = ReturnType<typeof usePoolFilters>
