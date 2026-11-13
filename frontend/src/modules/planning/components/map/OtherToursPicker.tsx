import { useTranslation } from 'react-i18next'

import type { Tour } from '@/modules/tours/types/tour'
import { Button } from '@/shared/components/ui/button'

interface OtherToursPickerProps {
  /** Les tournées du jour, hors celle qu'on regarde. */
  others: Tour[]
  onSelectTour: (tourId: string) => void
  /** Tournée engagée : tant qu'elle n'est pas conclue, on n'en change pas. */
  lockedTourId?: string | null
  /** Ce brouillon est-il tenu par un autre planificateur ? */
  isHeldByOther?: (tour: Tour) => boolean
}

/** Les autres tournées, par leur numéro : de quoi passer de l'une à l'autre. */
export function OtherToursPicker({ others, onSelectTour, lockedTourId, isHeldByOther }: OtherToursPickerProps) {
  const { t } = useTranslation()

  return (
    <div className="flex flex-col gap-1">
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
        {t('planning.otherTours')}
      </p>
      <div className="flex flex-wrap gap-1">
        {others.map((tour) => {
          const held = isHeldByOther?.(tour) ?? false
          // « Ailleurs » veut dire une autre : la tournee qu'on retient
          // reste ouverte, sans quoi on ne pourrait plus la conclure.
          const engagedElsewhere =
            lockedTourId !== null && lockedTourId !== undefined && lockedTourId !== tour.id

          return (
            <Button
              key={tour.id}
              type="button"
              size="sm"
              variant="outline"
              // Ouvrir une tournee tenue par un autre reste permis : le
              // §25 veut qu'on la voie en lecture seule, avec le nom de qui
              // la tient. Seul l'engagement ailleurs ferme le passage.
              disabled={engagedElsewhere}
              title={
                engagedElsewhere
                  ? t('planning.concludeFirst')
                  : held
                    ? t('planning.heldByOther', { name: tour.plannedBy?.name ?? '' })
                    : tour.status === 'draft'
                      ? undefined
                      : t('planning.onlyDraftReceives')
              }
              onClick={() => onSelectTour(tour.id)}
            >
              {tour.tourNumber}
            </Button>
          )
        })}
      </div>
    </div>
  )
}
