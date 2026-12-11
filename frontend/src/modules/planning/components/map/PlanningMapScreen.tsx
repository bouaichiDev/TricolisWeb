import { useState } from 'react'
import { PanelLeft, PanelRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { Tour } from '@/modules/tours/types/tour'
import { TourRoutePlanning } from '@/modules/tours/components/TourRoutePlanning'
import { PermissionGuard } from '@/app/guards/PermissionGuard'
import { Button } from '@/shared/components/ui/button'
import { BusyOverlay } from '@/shared/components/feedback/BusyOverlay'
import { useAuth } from '@/shared/hooks/useAuth'

import { ConcludePlanDialog } from './ConcludePlanDialog'
import { PlanningSessionBar } from './PlanningSessionBar'
import { PlannedToursPanel } from './PlannedToursPanel'
import { PoolSection } from './PoolSection'
import { usePlanningMapState } from './usePlanningMapState'
import { usePoolFilters } from './usePoolFilters'
import { PlanningMap } from '../PlanningMap'
import type { PoolOrder } from '../../types/pool'
import { MapRouteSummary } from './MapRouteSummary'

interface PlanningMapScreenProps {
  orders: PoolOrder[]
  tours: Tour[]
  search: string
  onSearchChange: (search: string) => void
  selectedTourId: string | null
  onSelectTour: (tourId: string) => void
  onPlanOrder?: (orderId: string) => void
  onPlanOrders?: (orderIds: string[]) => void
  /** Absent quand la vue est en lecture seule. */
  onUnplan?: (tourId: string, orderServiceIds: string[]) => void
  isPending: boolean
  singleTour?: boolean
}

/**
 * La planification sur carte, en trois panneaux.
 *
 * À gauche ce qui roule déjà, au centre le terrain, à droite ce qui attend. La
 * carte occupe l'essentiel de la hauteur : c'est elle qu'on interroge, et une
 * vignette de trente rem ne répond pas à « ces deux commandes sont-elles
 * voisines ? ».
 *
 * **Le planificateur est nommé en haut.** Une tournée brouillon n'appartient
 * qu'à qui l'a ouverte — le serveur refuse aux autres de la modifier — et voir
 * son propre nom rappelle pourquoi une tournée voisine peut rester inerte.
 *
 * Les trois panneaux partagent un seul état : la tournée choisie reçoit, qu'on
 * planifie depuis la liste ou depuis la bulle d'un marqueur.
 */
export function PlanningMapScreen({
  orders,
  tours,
  search,
  onSearchChange,
  selectedTourId,
  onSelectTour,
  onPlanOrder,
  onPlanOrders,
  onUnplan,
  isPending,
  singleTour = false,
}: PlanningMapScreenProps) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const [showCalculation, setShowCalculation] = useState(false)
  const [showPlanned, setShowPlanned] = useState(true)
  const [showPool, setShowPool] = useState(true)
  const filters = usePoolFilters(orders, search, singleTour)
  const { visibleOrders } = filters

  const {
    focus, focusedStop, setFocusedStop, aim, aimAtOrder, route, estimate, session, selected, current,
    awaits, conclude, deciding, setDeciding, held, receiving, planOrders, plan, drafts, busy,
  } = usePlanningMapState({
    tours, selectedTourId, singleTour, userId: user?.id ?? null, onPlanOrder, onPlanOrders, onUnplan, isPending,
  })

  return (
    <div className={singleTour ? 'relative flex h-full min-h-0 flex-col gap-2 p-2' : 'relative flex flex-col gap-3'}>
      <BusyOverlay active={busy} label={t('planning.working')} />

      {(!singleTour || awaits) && <PlanningSessionBar
        userName={user === null ? '—' : `${user.firstName} ${user.lastName}`}
        selected={selected}
        awaitsConclusion={awaits}
        isPending={isPending || conclude.isPending}
        onValidate={() => setDeciding('confirm')}
        onCancel={() => setDeciding('abandon')}
      />}

      <ConcludePlanDialog deciding={deciding} onClose={() => setDeciding(null)} selected={selected} conclude={conclude} />

      {singleTour && selected && (
        <>
          <PermissionGuard permission="tours.update" fallback={<MapRouteSummary id={selected.id} editable={false} onOptimize={() => setShowCalculation(!showCalculation)} />}>
            <MapRouteSummary id={selected.id} tour={selected} editable={!session.heldByOther(selected)} onOptimize={() => setShowCalculation(!showCalculation)}
              onSelectAlert={(id) => {
                const stop = selected.stops?.find((entry) => entry.id === id)
                setShowPlanned(true)
                setFocusedStop(id)
                if (stop?.latitude != null && stop.longitude != null) aim(stop.latitude, stop.longitude)
              }} />
          </PermissionGuard>
          {showCalculation && <TourRoutePlanning tour={selected} />}
        </>
      )}
      <div className={singleTour ? 'flex min-h-0 flex-1 flex-col gap-2 md:flex-row' : 'grid gap-3 xl:grid-cols-[16rem_minmax(0,1fr)_18rem]'}>
        {(!singleTour || showPlanned) && <section className={singleTour ? 'flex max-h-72 min-w-0 flex-col overflow-hidden rounded-lg border bg-card md:max-h-none md:w-[24%]' : 'flex max-h-[65vh] flex-col gap-2 overflow-y-auto rounded-lg border bg-card p-3'}>
          <div className={singleTour ? 'flex shrink-0 items-center justify-between gap-1 border-b px-3 py-1.5' : ''}>
            <h2 className="text-sm font-semibold">{singleTour ? `Commandes planifiées (${new Set(selected?.stops?.flatMap((stop) => stop.orders?.map((order) => order.id) ?? [])).size})` : t('planning.plannedTours')}</h2>
            {singleTour && <Button size="icon-sm" variant="ghost" aria-label="Replier les commandes planifiées" onClick={() => setShowPlanned(false)}><PanelLeft /></Button>}
          </div>

          <div className={singleTour ? 'min-h-0 flex-1 overflow-y-auto p-2' : undefined}>
          <PlannedToursPanel
            tours={singleTour ? (selected ? [selected] : []) : tours}
            estimates={current?.stops}
            focusedStop={focusedStop}
            timeline={singleTour}
            routeEstimate={current}
            selectedTourId={selectedTourId}
            onSelectTour={onSelectTour}
            onFocusStop={aim}
            onUnplan={receiving ? onUnplan : undefined}
            // Tant qu'une tournee est retenue, les autres sont fermees : deux
            // plans en parallele se confondent.
            lockedTourId={held?.id ?? null}
            isHeldByOther={session.heldByOther}
          />
          </div>
        </section>}

        {/* La hauteur vient d'ici : Leaflet mesure son conteneur au montage, et
            un parent de hauteur automatique le laisserait a zero pixel. */}
        <div className={`relative isolate min-w-0 ${singleTour ? 'h-[55dvh] shrink-0 md:h-auto md:min-h-0 md:flex-1' : 'h-[70vh]'}`}>
          <PlanningMap
            orders={visibleOrders}
            tours={singleTour ? (selected ? [selected] : []) : tours}
            focus={focus}
            routeTrace={singleTour ? current?.geometry : route.data}
            routeLoading={estimate.isFetching}
            routeTourId={selectedTourId}
            fitTour={singleTour}
            estimate={current}
            onSelectStop={singleTour ? (id) => { setShowPlanned(true); setFocusedStop(id) } : undefined}
            className="min-h-0 w-full flex-1 rounded-lg border"
            onPlanOrder={receiving ? plan : undefined}
            onPlanOrders={receiving && onPlanOrders ? planOrders : undefined}
          />
          {singleTour && (!showPlanned || !showPool) && <div className="absolute bottom-16 left-3 z-[500] flex gap-1">
            {!showPlanned && <Button size="sm" variant="outline" onClick={() => setShowPlanned(true)}><PanelLeft /> Planifiées</Button>}
            {!showPool && <Button size="sm" variant="outline" onClick={() => setShowPool(true)}><PanelRight /> À planifier</Button>}
          </div>}
          {singleTour && (selected?.lockedBy || user) && (
            <div className={`pointer-events-none absolute top-3 z-[500] rounded-lg border bg-card px-3 py-2 text-xs shadow-sm ${focus?.orderId ? 'left-14' : 'right-3'}`}>
              <span className="block text-muted-foreground">{selected?.lockedBy ? 'Planification en cours par' : 'Planificateur connecté'}</span>
              <strong>{selected?.lockedBy?.name ?? `${user?.firstName ?? ''} ${user?.lastName ?? ''}`}</strong>
            </div>
          )}
        </div>

        {(!singleTour || showPool) && <PoolSection
          filters={filters}
          singleTour={singleTour}
          onCollapse={() => setShowPool(false)}
          search={search}
          onSearchChange={onSearchChange}
          onFocus={aimAtOrder}
          onPlan={receiving ? plan : undefined}
          isPending={busy}
          selectedId={focus?.orderId}
        />}
      </div>

      {!singleTour && drafts.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('planning.noDraftHint')}</p>
      ) : null}
    </div>
  )
}
