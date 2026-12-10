import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { usePermissions } from '@/shared/hooks/usePermission'
import { formatDate } from '@/shared/utils/format'
import { toast } from 'sonner'

import { PlanningMapScreen } from '@/modules/planning/components/map/PlanningMapScreen'
import {
  usePlanIntoTour,
  usePlanningPool,
  useUnplanFromTour,
} from '@/modules/planning/hooks/usePlanning'
import type { PlanningRejection } from '@/modules/planning/types/pool'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog'

import { useTourList } from '../hooks/useTours'
import type { Tour } from '../types/tour'
import { rejectionMessage } from '@/modules/planning/utils/rejectionMessage'

interface TourMapDialogProps {
  /** La tournée depuis laquelle on a ouvert la carte ; nulle quand elle est fermée. */
  tour: Tour | null
  /** Les autres tournées du jour : elles occupent le même terrain. */
  tours: Tour[]
  /** Date filtrée, pour n'offrir que les commandes du jour. */
  date?: string
  onClose: () => void
}

/**
 * La planification sur carte, en plein écran.
 *
 * Ouvrir « la carte d'une tournée » ne veut pas dire la regarder seule : ce
 * qu'on vient y faire, c'est **arbitrer** — cette commande ira-t-elle dans
 * celle-ci ou dans la voisine ? Une vignette montrant une seule tournée pose la
 * question sans donner de quoi y répondre.
 *
 * La fenêtre porte donc l'écran de planification entier : ce qui roule à
 * gauche, le terrain au centre, ce qui attend à droite. La tournée cliquée est
 * simplement celle qui reçoit au départ, si elle peut encore recevoir.
 *
 * Le §73 est tenu : ce sont les mêmes brouillons qu'en colonnes, pas une copie.
 */
export function TourMapDialog({ tour, tours, date, onClose }: TourMapDialogProps) {
  return (
    <Dialog open={tour !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] max-w-none overflow-hidden p-0 sm:max-w-none">
        {tour === null ? null : <MapBody tour={tour} tours={tours} date={date} />}
      </DialogContent>
    </Dialog>
  )
}

/**
 * Corps de la fenêtre, monté seulement à l'ouverture.
 *
 * Composant à part et non fonction interne : défini dans le parent, il serait
 * recréé à chaque rendu et la carte se remonterait, perdant sa position.
 */
function MapBody({ tour, tours, date }: { tour: Tour; tours: Tour[]; date?: string }) {
  const { t } = useTranslation()
  const { has } = usePermissions()
  const [search, setSearch] = useState('')

  // La tournee cliquee est toujours celle qu'on regarde, quel que soit son
  // etat : c'est elle qu'on est venu voir, et c'est cette selection qui fait
  // tracer sa route. Ne la designer que si elle etait brouillon laissait une
  // tournee confirmee sans trace, avec seulement des traits entre ses arrets.
  //
  // Recevoir est une autre question, tranchee ailleurs : une tournee confirmee
  // n'accepte rien, et l'ecran ne le propose pas.
  const selectedTourId = tour.id
  const day = tour.tourDate ?? date

  // La carte demande sa propre liste : celle des colonnes cache la composition
  // en cours, ce qui priverait le planificateur de ce qu'il vient de poser.
  const visible = useTourList({
    page: 1,
    perPage: 50,
    tourDate: day,
    withStops: true,
    stopLoadsFor: tour.id,
    includePending: true,
  })

  const pool = usePlanningPool({
    page: 1,
    perPage: 100,
    requestedDate: day,
  }, true)

  const plan = usePlanIntoTour()
  const unplan = useUnplanFromTour()

  const report = (planned: string[], rejected: PlanningRejection[]) => {
    if (planned.length > 0) {
      toast.success(t('planning.planned', { count: planned.length }))
    }

    for (const refusal of rejected) {
      toast.warning(rejectionMessage(t, refusal))
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-card">
      <DialogHeader className="shrink-0 flex-row flex-wrap items-center gap-x-4 border-b px-4 py-2.5 pr-12">
        <DialogTitle>Chronologie de tournée <span className="font-normal text-muted-foreground">· {tour.tourNumber}</span></DialogTitle>
        <DialogDescription>{formatDate(day) || '—'}</DialogDescription>
      </DialogHeader>

      <div className="min-h-0 flex-1 overflow-y-auto md:overflow-hidden">
        <PlanningMapScreen
          singleTour
          orders={pool.data?.data ?? []}
          tours={visible.data?.data?.some((entry) => entry.id === tour.id) ? visible.data.data : [tour, ...tours.filter((entry) => entry.id !== tour.id)]}
          search={search}
          onSearchChange={setSearch}
          selectedTourId={selectedTourId}
          onSelectTour={() => undefined}
          isPending={plan.isPending}
          onUnplan={has('tours.update') ? (tourId, orderServiceIds) =>
            unplan.mutate(
              { tourId, orderServiceIds },
              {
                onSuccess: (result) => {
                  if (result.unplanned.length > 0) {
                    toast.success(t('planning.unplanned', { count: result.unplanned.length }))
                  }

                  report([], result.rejected)
                },
              },
            )
          : undefined}
          onPlanOrders={(orderIds) => {
            if (selectedTourId === null) return

            plan.mutate(
              { tourId: selectedTourId, orderIds },
              { onSuccess: (result) => report(result.planned, result.rejected) },
            )
          }}
        />
      </div>
    </div>
  )
}
