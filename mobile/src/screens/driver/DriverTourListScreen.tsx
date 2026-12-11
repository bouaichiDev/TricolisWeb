import { useRouter } from 'expo-router'

import { useReferentials } from '@/depot/receptions/useReceptions'
import { useTourStopProgress } from '@/driver/tours/useOverview'
import { useDriverTourList } from '@/driver/tours/useDriverTours'
import { fr } from '@/i18n/fr'
import { EmptyState, ListScreen, LoadingSkeleton } from '@/ui'

import { DriverTourCard } from './DriverTourCard'

/** Les tournées affectées au chauffeur, lues sur l'appareil ; une tournée en retour seul mène à son camion. */
export function DriverTourListScreen() {
  const router = useRouter()
  const referentials = useReferentials()
  const { data: tours, loading } = useDriverTourList()
  const stops = useTourStopProgress(tours)

  return (
    <ListScreen
      title={fr.driver.title}
      brand
      data={tours}
      keyExtractor={(tour) => tour.id}
      empty={loading ? <LoadingSkeleton variant="card" label={fr.driver.ui.loading} /> : <EmptyState icon="truck" title={fr.driver.empty} />}
      renderItem={(tour) => (
        <DriverTourCard
          tour={tour}
          stops={stops[tour.id]}
          referentials={referentials}
          onOpen={() => router.push(tour.returnOnly ? `/driver/truck/${tour.id}` : `/driver/tours/${tour.id}`)}
        />
      )}
    />
  )
}
