import { Map as MapIcon, Pencil } from 'lucide-react'
import { Fragment, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import {
  carriesPlanningDrag,
  readPlanningDrag,
  type PlanningDragPayload,
} from '@/modules/planning/dnd'
import { StatusBadge } from '@/shared/components/data/StatusBadge'
import { PlannedStopCard } from '@/modules/planning/components/map/PlannedStopCard'

import { TourBoardLeg } from './TourBoardLeg'
import { TourColumnHeader } from './TourColumnHeader'
import { TourStatusMenu } from './TourStatusMenu'
import { legsByStop } from '../utils/tourLegs'
import { stopLoadPeaks } from '../utils/vehicleCapacity'
import type { Tour } from '../types/tour'

interface TourBoardColumnProps {
  tour: Tour
  /** Absent quand la vue est en lecture seule : la colonne n'accepte alors rien. */
  onPlanDrop?: (tourId: string, drag: PlanningDragPayload) => void
  /** Rend les services d'un arrêt au pool. */
  onUnplan?: (tourId: string, orderServiceIds: string[]) => void
  /** Ouvre la carte de cette seule tournée. */
  onShowMap?: (tour: Tour) => void
  /** Ouvre la modification en fenêtre, sans quitter le plan. */
  onEdit?: (tour: Tour) => void
}

/**
 * Une tournée en colonne : son en-tête, ses chiffres, ses arrêts dans l'ordre.
 *
 * **Seul un brouillon reçoit un dépôt.** Une tournée confirmée ou partie n'a
 * plus à changer de contenu, et le serveur le refuserait : la colonne ne doit
 * pas laisser croire le contraire en s'illuminant au survol.
 */
export function TourBoardColumn({
  tour,
  onPlanDrop,
  onUnplan,
  onShowMap,
  onEdit,
}: TourBoardColumnProps) {
  const { t } = useTranslation()
  const [over, setOver] = useState(false)

  const accepts = onPlanDrop !== undefined && tour.status === 'draft'

  // Les trajets rangés par arrêt d'arrivée, chacun portant ce qui a été
  // parcouru depuis le départ. Le cumul se calcule ici, sur l'ordre rendu par
  // le serveur : le faire dans la bande obligerait chacune à connaître les
  // précédentes.
  const legs = useMemo(() => legsByStop(tour.legs ?? []), [tour.legs])
  const peaks = stopLoadPeaks(tour.stops ?? [])

  // Ce qui a ete livre ne retourne pas dans le pool : seule une tournee non
  // terminee laisse retirer ce qu'elle porte. Le serveur applique la meme
  // regle — le bouton ne fait que ne pas promettre l'impossible.
  const releasable = onUnplan !== undefined && tour.status !== 'completed'

  const handlers = accepts
    ? {
        onDragOver: (event: React.DragEvent) => {
          if (!carriesPlanningDrag(event)) return

          // Sans ce refus du comportement par défaut, le navigateur n'autorise
          // aucun dépôt et le curseur affiche un panneau d'interdiction.
          event.preventDefault()
          event.dataTransfer.dropEffect = 'copy'
          setOver(true)
        },
        onDragLeave: () => setOver(false),
        onDrop: (event: React.DragEvent) => {
          event.preventDefault()
          setOver(false)

          const drag = readPlanningDrag(event)

          if (drag !== null) onPlanDrop(tour.id, drag)
        },
      }
    : {}

  return (
    <li
      {...handlers}
      data-testid={`tour-column-${tour.id}`}
      className={`flex w-72 shrink-0 flex-col gap-3 rounded-lg border bg-card p-3 transition-colors ${
        over ? 'border-primary bg-primary/5' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <Link to={`/tours/${tour.id}`} className="min-w-0 font-medium text-primary hover:underline">
          {tour.tourNumber}
        </Link>
        <span className="flex shrink-0 items-center gap-1">
          <StatusBadge status={tour.status} source="tour" />

          {/* Le changement d'etat depuis la colonne : c'est la tournee reelle
              qu'on fait avancer, pas la composition sur carte. */}
          <TourStatusMenu tour={tour} />

          {onEdit === undefined ? null : (
            <button
              type="button"
              title={t('tours.editPlan')}
              aria-label={t('tours.editPlan')}
              className="rounded p-1 text-muted-foreground transition-colors hover:text-primary"
              onClick={() => onEdit(tour)}
            >
              <Pencil className="size-4" aria-hidden />
            </button>
          )}

          {/* Proposee meme sur une tournee vide : la fenetre n'affiche pas
              seulement l'itineraire, elle ouvre l'ecran de planification avec
              son vivier de commandes. C'est justement la qu'on va pour remplir
              une tournee qui n'a encore rien — la masquer tant qu'elle est vide
              obligeait a planifier une premiere commande a l'aveugle, sans le
              terrain sous les yeux. */}
          {onShowMap !== undefined ? (
            <button
              type="button"
              title={t('tours.showMap')}
              aria-label={t('tours.showMap')}
              className="rounded p-1 text-muted-foreground transition-colors hover:text-primary"
              onClick={() => onShowMap(tour)}
            >
              <MapIcon className="size-4" aria-hidden />
            </button>
          ) : null}
        </span>
      </div>

      {/* La date seule n'est plus rappelee ici : la fenetre du/au la porte,
          et la liste entiere est deja filtree sur un jour. */}
      <TourColumnHeader tour={tour} />

      <div className="flex flex-col gap-1 border-t pt-2">
        {(tour.stops ?? []).length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {accepts ? t('planning.dropHere') : t('tours.noStop')}
          </p>
        ) : (
          (tour.stops ?? []).map((stop) => {
            // Le trajet precede l'arret vers lequel il mene : le premier arret
            // n'en a pas, et un arret masque pendant une composition emporte le
            // sien puisque plus rien ne l'y raccroche.
            const arrival = legs.get(stop.id)

            return (
              <Fragment key={stop.id}>
                {arrival === undefined ? null : (
                  <TourBoardLeg leg={arrival.leg} cumulative={arrival.cumulative} />
                )}

                <PlannedStopCard
                  stop={stop}
                  capacity={tour.vehicleCapacity}
                  peak={peaks?.stopIds.has(stop.id)}
                  onUnplan={releasable ? (ids) => onUnplan(tour.id, ids) : undefined}
                />
              </Fragment>
            )
          })
        )}
      </div>
    </li>
  )
}
