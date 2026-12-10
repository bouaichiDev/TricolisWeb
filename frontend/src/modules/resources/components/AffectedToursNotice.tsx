import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import type { AffectedTour } from '../types/availability'

/**
 * Les tournées qu'une indisponibilité touche : le serveur l'accepte malgré elles,
 * c'est à l'exploitant de les replanifier.
 */
export function AffectedToursNotice({ tours }: { tours: AffectedTour[] }) {
  const { t } = useTranslation()

  if (tours.length === 0) {
    return <p className="text-sm">{t('resources.availability.unavailability.noTour')}</p>
  }

  return (
    <div className="flex flex-col gap-2 text-sm" role="status">
      <p className="font-medium">{t('resources.availability.unavailability.affected', { count: tours.length })}</p>
      <ul className="flex flex-col gap-1">
        {tours.map((tour) => (
          <li key={tour.tourId}>
            <Link className="underline" to={`/tours/${tour.tourId}`}>
              {tour.tourNumber}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
