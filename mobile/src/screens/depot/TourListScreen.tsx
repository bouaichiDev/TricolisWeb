import { useRouter } from 'expo-router'
import { useState } from 'react'

import { useTourList } from '@/depot/tours/useTours'
import { formatPlainDate, formatWallTime } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import { EmptyState, ListScreen, LoadingSkeleton, StageBadge, StatusBadge, TextField, TourCard } from '@/ui'

import { DepotPicker, useDepotChoice } from './DepotPicker'

const when = (date: string | null, start: string | null) =>
  [date ? formatPlainDate(date) : null, start ? formatWallTime(start) : null]
    .filter(Boolean).join(', ')

/** Les tournées du dépôt à préparer, lues sur l'appareil, avec leur progression ; recherche par numéro, chauffeur ou véhicule. */
export function TourListScreen() {
  const router = useRouter()
  const { depots, depotId, setDepotId, depot } = useDepotChoice()
  const [search, setSearch] = useState('')
  const { data: tours, loading } = useTourList(depotId, search)

  return (
    <ListScreen
      title={fr.tours.title}
      subtitle={depot?.name ?? null}
      brand
      header={(
        <>
          <DepotPicker depots={depots} depotId={depotId} onChange={setDepotId} />
          <TextField label={fr.depot.tour.search} icon="search" value={search} onChangeText={setSearch} autoCorrect={false} testID="tour-search" />
          {loading ? <LoadingSkeleton variant="card" rows={3} /> : null}
        </>
      )}
      empty={loading ? null : search.trim() !== ''
        ? <EmptyState icon="search" title={fr.depot.tour.searchEmpty} testID="tours-search-empty" />
        : <EmptyState icon="clipboard" title={fr.tours.empty} testID="tours-empty" />}
      data={tours}
      keyExtractor={(tour) => tour.id}
      renderItem={(tour) => (
        <TourCard
          title={tour.number}
          subtitle={when(tour.date, tour.plannedStartAt)}
          progress={{ value: tour.progress.ready, total: tour.progress.total, label: fr.depot.tour.progress }}
          details={[{ text: fr.tours.resources(tour.driver?.name ?? null, tour.vehicle?.registration ?? null), icon: 'user' }]}
          tone={tour.progress.conflicts > 0 ? 'warning' : undefined}
          onPress={() => router.push(`/depot/tours/${tour.id}?depot=${tour.depotId}`)}
          testID={`tour-${tour.number}`}
        >
          {tour.progress.anomalies > 0 ? <StatusBadge tone="warning" icon="alert" label={fr.tours.anomalies(tour.progress.anomalies)} /> : null}
          {tour.progress.waiting > 0 ? <StageBadge stage="device" label={fr.tours.waiting(tour.progress.waiting)} /> : null}
          {tour.progress.conflicts > 0 ? <StatusBadge tone="warning" icon="alert" label={fr.receptions.conflicts(tour.progress.conflicts)} /> : null}
        </TourCard>
      )}
    />
  )
}
