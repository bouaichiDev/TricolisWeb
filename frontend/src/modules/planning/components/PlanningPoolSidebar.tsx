import { LoaderCircle, PanelRightClose, PanelRightOpen, SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { SearchInput } from '@/shared/components/data/SearchInput'
import { EmptyState } from '@/shared/components/feedback/EmptyState'
import { ErrorState } from '@/shared/components/feedback/ErrorState'
import { Button } from '@/shared/components/ui/button'

import { PoolOrderCard } from './PoolOrderCard'
import { PoolRangeFilter, type PoolRange } from './map/PoolRangeFilter'
import { usePlanningPool } from '../hooks/usePlanning'
import type { PoolFilters } from '../types/pool'

interface PlanningPoolSidebarProps {
  /** Date des tournées affichées à côté, pour n'offrir que ce qui les concerne. */
  requestedDate?: string
  /** Restreint à un client : c'est le seul filtre que le pool partage avec la liste. */
  customerId?: string
  isPending: boolean
  /** Absent tant qu'aucune tournée ne peut recevoir : les boutons disparaîssent. */
  onPlan?: (payload: { orderIds?: string[]; orderServiceIds?: string[] }) => void
}

/**
 * Le pool des commandes, en panneau latéral repliable.
 *
 * Il accompagne les tournées en colonnes : on tient d'un côté ce qui attend,
 * de l'autre ce qui peut le prendre. Replié, il rend sa largeur aux colonnes —
 * un planificateur qui compare huit tournées n'a pas besoin du pool sous les
 * yeux en permanence.
 *
 * Le repli est **local à l'écran** : ce n'est pas un réglage, c'est un geste,
 * et il n'a pas à survivre à la visite.
 */
export function PlanningPoolSidebar({
  requestedDate,
  customerId,
  isPending,
  onPlan,
}: PlanningPoolSidebarProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(true)
  const [search, setSearch] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [serviceType, setServiceType] = useState('all')
  const [weight, setWeight] = useState<PoolRange | null>(null)
  const [volume, setVolume] = useState<PoolRange | null>(null)

  const filters: PoolFilters = {
    page: 1,
    perPage: 100,
    requestedDate,
    customerId,
  }

  const pool = usePlanningPool(filters, true)
  const available = pool.data?.data ?? []
  const normalize = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
  const terms = normalize(search.trim()).split(/\s+/)
  const within = (value: number, range: PoolRange | null) => !range || (value >= range[0] && value <= range[1])
  const orders = available.filter((order) => {
    const hasDelivery = order.services.some((service) => service.serviceCode === 'DELIVERY')
    const searchable = normalize([order.orderNumber, order.customerName, ...order.services.map((service) => service.addressLabel)].join(' '))
    return (serviceType === 'all' || hasDelivery === (serviceType === 'delivery'))
      && within(order.totalWeight, weight) && within(order.totalVolume, volume)
      && terms.every((term) => searchable.includes(term))
  })
  const filtered = !!search || serviceType !== 'all' || weight !== null || volume !== null || !!customerId

  if (!open) {
    return (
      <div className="shrink-0">
        <Button
          type="button"
          variant="outline"
          size="icon"
          title={t('planning.showPool')}
          aria-label={t('planning.showPool')}
          aria-expanded={false}
          onClick={() => setOpen(true)}
        >
          <PanelRightOpen className="size-4" aria-hidden />
        </Button>
      </div>
    )
  }

  return (
    <aside className="flex w-80 shrink-0 flex-col gap-3 rounded-lg border bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{t('planning.pool')} {!pool.isPending && !pool.isPlaceholderData && <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-xs text-primary">{orders.length}</span>}</h2>
        <div className="flex">
        <Button type="button" variant="ghost" size="icon" aria-label="Filtres des commandes"
          aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>
          <SlidersHorizontal className="size-4" aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          title={t('planning.hidePool')}
          aria-label={t('planning.hidePool')}
          aria-expanded
          onClick={() => setOpen(false)}
        >
          <PanelRightClose className="size-4" aria-hidden />
        </Button>
        </div>
      </div>

      <SearchInput value={search} onChange={setSearch} label={t('planning.searchPool')} placeholder="Rechercher par n°, ville, NPA…" />
      {showFilters && <div className="space-y-2 rounded-lg border bg-muted/30 p-2 text-xs">
        <label className="block">Type de prestation
          <select className="mt-1 w-full rounded-md border bg-background p-1.5" value={serviceType} onChange={(event) => setServiceType(event.target.value)}>
            <option value="all">Toutes les prestations</option>
            <option value="delivery">Avec livraison</option>
            <option value="other">Autres prestations</option>
          </select>
        </label>
        <PoolRangeFilter label="Poids" unit="kg" max={available.reduce((max, order) => Math.max(max, Math.ceil(order.totalWeight)), 1)}
          step={0.5} value={weight} onChange={setWeight} />
        <PoolRangeFilter label="Volume" unit="m³" max={available.reduce((max, order) => Math.max(max, Math.ceil(order.totalVolume)), 1)}
          step={0.01} value={volume} onChange={setVolume} />
        <Button type="button" size="sm" variant="ghost" onClick={() => {
          setServiceType('all')
          setWeight(null)
          setVolume(null)
        }}>Réinitialiser les plages et le type</Button>
      </div>}

      <p className="text-xs text-muted-foreground">{t('planning.dragHint')}</p>
      {pool.isFetching && <div role="status" className="flex items-center gap-2 rounded-md bg-muted/50 px-2 py-1.5 text-xs">
        <LoaderCircle className="size-3.5 animate-spin text-primary" aria-hidden />
        Chargement des commandes à planifier…
      </div>}

      {pool.error ? (
        <ErrorState error={pool.error} onRetry={() => void pool.refetch()} />
      ) : pool.isPending || pool.isPlaceholderData ? null : orders.length === 0 ? (
        <EmptyState
          title={t('planning.poolEmpty')}
          description={t(filtered ? 'planning.poolEmptyFiltered' : 'planning.poolEmptyHint')}
        />
      ) : (
        <ul className="flex max-h-[70vh] flex-col gap-2 overflow-y-auto pr-1">
          {orders.map((order) => (
            <PoolOrderCard
              key={order.id}
              order={order}
              draggable
              isPending={isPending}
              onPlanOrder={onPlan === undefined ? null : () => onPlan({ orderIds: [order.id] })}
              onPlanService={
                onPlan === undefined
                  ? null
                  : (orderServiceId) => onPlan({ orderServiceIds: [orderServiceId] })
              }
            />
          ))}
        </ul>
      )}
    </aside>
  )
}
