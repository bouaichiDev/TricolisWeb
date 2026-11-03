import { useRouter } from 'expo-router'
import { Pressable, StyleSheet, Text } from 'react-native'

import { useTourList } from '@/depot/tours/useTours'
import { fr } from '@/i18n/fr'
import { radius, Screen, spacing, usePalette } from '@/ui'

import { DepotPicker, useDepotChoice } from './DepotPicker'

const when = (date: string | null, start: string | null) =>
  [date ? new Date(`${date}T00:00:00`).toLocaleDateString('fr-FR') : null, start ? new Date(start).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : null]
    .filter(Boolean).join(' · ')

/** Les tournées du dépôt à préparer, lues sur l'appareil, avec leur progression. */
export function TourListScreen() {
  const router = useRouter()
  const palette = usePalette()
  const { depots, depotId, setDepotId, depot } = useDepotChoice()
  const { data: tours, loading } = useTourList(depotId)

  return (
    <Screen title={fr.tours.title} subtitle={depot?.name ?? null}>
      <DepotPicker depots={depots} depotId={depotId} onChange={setDepotId} />
      {!loading && tours.length === 0 ? <Text style={{ color: palette.muted }}>{fr.tours.empty}</Text> : null}
      {tours.map((tour) => (
        <Pressable
          key={tour.id}
          accessibilityRole="button"
          onPress={() => router.push(`/depot/tours/${tour.id}?depot=${tour.depotId}`)}
          style={[styles.item, { backgroundColor: palette.surface, borderColor: palette.border }]}
          testID={`tour-${tour.number}`}
        >
          <Text style={[styles.number, { color: palette.text }]}>{tour.number}</Text>
          <Text style={{ color: palette.muted }}>{when(tour.date, tour.plannedStartAt)}</Text>
          <Text style={{ color: palette.text }}>{fr.tours.resources(tour.driver?.name ?? null, tour.vehicle?.registration ?? null)}</Text>
          <Text style={{ color: palette.text }}>{fr.tours.progress(tour.progress.ready, tour.progress.total)}</Text>
          {tour.progress.anomalies > 0 ? <Text style={{ color: palette.warning }}>{fr.tours.anomalies(tour.progress.anomalies)}</Text> : null}
          {tour.progress.waiting > 0 ? <Text style={{ color: palette.warning }}>{fr.tours.waiting(tour.progress.waiting)}</Text> : null}
          {tour.progress.conflicts > 0 ? <Text style={{ color: palette.warning }}>{fr.receptions.conflicts(tour.progress.conflicts)}</Text> : null}
        </Pressable>
      ))}
    </Screen>
  )
}

const styles = StyleSheet.create({
  item: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: 2 },
  number: { fontWeight: '700' },
})
