import { PanelRight, SlidersHorizontal } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/shared/components/ui/button'

import type { PoolOrder } from '../../types/pool'
import { PoolMapPanel } from './PoolMapPanel'
import { PoolRangeFilter } from './PoolRangeFilter'
import type { PoolFilters, PoolServiceFilter } from './usePoolFilters'

interface PoolSectionProps {
  filters: PoolFilters
  singleTour: boolean
  /** Replie le panneau ; seulement sur la carte d'une tournée seule. */
  onCollapse: () => void
  search: string
  onSearchChange: (search: string) => void
  onFocus: (order: PoolOrder) => void
  onPlan?: (orderId: string) => void
  isPending: boolean
  selectedId?: string
}

/** Le panneau de droite : ce qui attend, filtré, et la recherche. */
export function PoolSection({
  filters,
  singleTour,
  onCollapse,
  search,
  onSearchChange,
  onFocus,
  onPlan,
  isPending,
  selectedId,
}: PoolSectionProps) {
  const { t } = useTranslation()
  const { visibleOrders, showFilters, setShowFilters, serviceFilter, setServiceFilter } = filters

  return (
    <section className={singleTour ? 'flex max-h-80 min-w-0 flex-col overflow-hidden rounded-lg border bg-card md:max-h-none md:w-[24%]' : 'flex max-h-[65vh] flex-col gap-2 rounded-lg border bg-card p-3'}>
      <div className={singleTour ? 'flex shrink-0 items-center justify-between gap-1 border-b px-3 py-1.5' : ''}>
      <h2 className="text-sm font-semibold">
        {singleTour ? 'Commandes à planifier' : t('planning.pool')}
        <span className="ml-1 rounded-full bg-primary/10 px-1.5 py-0.5 text-xs text-primary">{visibleOrders.length}</span>
      </h2>
      {singleTour && <div className="flex">
        <Button size="icon-sm" variant="ghost" aria-label="Filtres des commandes" aria-expanded={showFilters}
          onClick={() => setShowFilters(!showFilters)}><SlidersHorizontal /></Button>
        <Button size="icon-sm" variant="ghost" aria-label="Replier les commandes à planifier" onClick={onCollapse}><PanelRight /></Button>
      </div>}
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2 p-2">
      {singleTour && <select aria-label="Type de prestation" value={serviceFilter}
        className="rounded-md border bg-background px-2 py-1 text-xs"
        onChange={(event) => setServiceFilter(event.target.value as PoolServiceFilter)}>
        <option value="all">Toutes les prestations</option>
        <option value="delivery">Avec livraison</option>
        <option value="other">Autres prestations</option>
      </select>}
      {singleTour && showFilters && <div className="space-y-2 rounded-lg border bg-muted/30 p-2 text-xs">
        <label className="block">Client
          <select className="mt-1 w-full rounded-md border bg-background p-1.5" value={filters.customer} onChange={(event) => filters.setCustomer(event.target.value)}>
            <option value="">Tous les clients</option>
            {filters.customers.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <PoolRangeFilter label="Poids" unit="kg" max={filters.maxWeight} step={0.5} value={filters.weightRange} onChange={filters.setWeightRange} />
        <PoolRangeFilter label="Volume" unit="m³" max={filters.maxVolume} step={0.01} value={filters.volumeRange} onChange={filters.setVolumeRange} />
        <Button type="button" size="sm" variant="ghost" onClick={() => {
          filters.setCustomer('')
          filters.setWeightRange(null)
          filters.setVolumeRange(null)
        }}>Réinitialiser</Button>
      </div>}

      <PoolMapPanel
        orders={visibleOrders}
        search={search}
        onSearchChange={onSearchChange}
        onFocus={onFocus}
        onPlan={onPlan}
        isPending={isPending}
        compact={singleTour}
        selectedId={selectedId}
      />
      </div>
    </section>
  )
}
