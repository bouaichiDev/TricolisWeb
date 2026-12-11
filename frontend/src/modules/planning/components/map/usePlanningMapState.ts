import { useState } from 'react'

import type { Tour } from '@/modules/tours/types/tour'
import { useReserveTour, useTourRoute } from '@/modules/tours/hooks/useTours'
import { useRouteEstimate } from '@/modules/tours/hooks/useRouteEstimate'

import { deliveryPoint } from '../../focus'
import type { PoolOrder } from '../../types/pool'
import type { PlanDecision } from './ConcludePlanDialog'
import type { MapTarget } from './MapFocus'
import { useConcludePlan } from './useConcludePlan'
import { usePlanningSession } from './usePlanningSession'

interface PlanningMapStateOptions {
  tours: Tour[]
  selectedTourId: string | null
  singleTour: boolean
  userId: string | null
  onPlanOrder?: (orderId: string) => void
  onPlanOrders?: (orderIds: string[]) => void
  /** Absent quand la vue est en lecture seule. */
  onUnplan?: (tourId: string, orderServiceIds: string[]) => void
  isPending: boolean
}

/**
 * L'état partagé des trois panneaux de la carte : le point visé, la tournée
 * choisie et son estimation, la session de planification et ses gestes.
 */
export function usePlanningMapState({
  tours,
  selectedTourId,
  singleTour,
  userId,
  onPlanOrder,
  onPlanOrders,
  onUnplan,
  isPending,
}: PlanningMapStateOptions) {
  // Le point demande, et un jeton pour distinguer deux demandes identiques.
  const [focus, setFocus] = useState<MapTarget | null>(null)
  const [focusedStop, setFocusedStop] = useState<string | null>(null)

  const aim = (latitude: number, longitude: number) =>
    setFocus({ latitude, longitude, token: Date.now() })

  const aimAtOrder = (order: PoolOrder) => {
    const point = deliveryPoint(order)

    if (point !== null) setFocus({ latitude: point.latitude, longitude: point.longitude, token: Date.now(), orderId: order.id })
  }

  // Le trace de la seule tournee regardee : dessiner celui de toutes ferait
  // autant d'appels distants, pour un enchevetrement illisible.
  const route = useTourRoute(singleTour ? null : selectedTourId)
  const estimate = useRouteEstimate(singleTour ? selectedTourId : null)

  const session = usePlanningSession(userId)
  const selected = tours.find((tour) => tour.id === selectedTourId) ?? null
  const stopIds = selected?.stops?.filter((stop) => !['skipped', 'cancelled'].includes(stop.status))
    .sort((a, b) => a.sequence - b.sequence).map((stop) => stop.id)
  const estimateStopIds = estimate.data?.stops.map((stop) => stop.stopId)
  const current = !estimate.data?.stale && (!stopIds || stopIds.join() === estimateStopIds?.join())
    ? estimate.data : undefined

  // Tout se deduit des donnees : un brouillon qui porte des arrets est un plan
  // commence, et le reste apres fermeture de la fenetre.
  const awaits = selected !== null && session.awaitsConclusion(selected)

  const conclude = useConcludePlan()

  // Aucune des deux ne change le statut : confirmer rend la tournee telle
  // quelle, abandonner rend les commandes au pool. Elle reste au brouillon.
  const [deciding, setDeciding] = useState<PlanDecision | null>(null)
  // La tournee que je retiens, quelle qu'elle soit : c'est elle qui ferme les
  // autres, qu'on la regarde ou non. Une composition laissee ouverte ailleurs
  // doit se conclure avant d'en commencer une seconde.
  const held = tours.find((tour) => session.awaitsConclusion(tour)) ?? null

  const receiving = selected !== null && onUnplan !== undefined && session.canReceive(selected, held)

  const reserve = useReserveTour()

  /**
   * Verser depuis la carte reserve d'abord la tournee.
   *
   * La reservation est ce qui cache le travail aux colonnes jusqu'a
   * confirmation : sans elle, le versement y apparaitrait aussitot. Elle n'est
   * demandee qu'une fois, tant qu'on ne l'a pas rendue.
   */
  const planOrders = (orderIds: string[]) => {
    if (selected === null || orderIds.length === 0) return
    const submit = () => {
      if (onPlanOrders) onPlanOrders(orderIds)
      else onPlanOrder?.(orderIds[0])
    }

    if (session.awaitsConclusion(selected)) {
      submit()

      return
    }

    reserve.mutate(selected.id, { onSuccess: submit })
  }
  const plan = (orderId: string) => planOrders([orderId])

  const drafts = tours.filter((tour) => tour.status === 'draft')

  // Reserver, verser, retirer, conclure : tant que l'un de ces gestes est en
  // vol, l'ecran ne repond plus. Un second clic verserait deux fois.
  const busy = isPending || reserve.isPending || conclude.isPending

  return {
    focus,
    focusedStop,
    setFocusedStop,
    aim,
    aimAtOrder,
    route,
    estimate,
    session,
    selected,
    current,
    awaits,
    conclude,
    deciding,
    setDeciding,
    held,
    receiving,
    planOrders,
    plan,
    drafts,
    busy,
  }
}
