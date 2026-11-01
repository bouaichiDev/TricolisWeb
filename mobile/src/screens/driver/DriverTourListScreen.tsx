import { useRouter } from 'expo-router'
import { Pressable, StyleSheet, Text } from 'react-native'

import { useDriverTourList } from '@/driver/tours/useDriverTours'
import { fr } from '@/i18n/fr'
import { radius, Screen, spacing, usePalette } from '@/ui'

/** Les tournées affectées au chauffeur, lues sur l'appareil, avec leur manifeste ; une tournée en retour seul mène à son camion. */
export function DriverTourListScreen() {
  const router = useRouter()
  const palette = usePalette()
  const { data: tours, loading } = useDriverTourList()

  return (
    <Screen title={fr.driver.title}>
      {!loading && tours.length === 0 ? <Text style={{ color: palette.muted }}>{fr.driver.empty}</Text> : null}
      {tours.map((tour) => (
        <Pressable
          key={tour.id}
          accessibilityRole="button"
          onPress={() => router.push(tour.returnOnly ? `/driver/truck/${tour.id}` : `/driver/tours/${tour.id}`)}
          style={[styles.item, { backgroundColor: palette.surface, borderColor: palette.border }]}
          testID={`tour-${tour.number}`}
        >
          <Text style={[styles.number, { color: palette.text }]}>{tour.number}</Text>
          <Text style={{ color: palette.muted }}>{tour.date ? new Date(`${tour.date}T00:00:00`).toLocaleDateString('fr-FR') : ''}</Text>
          {tour.closing ? <Text style={{ color: palette.warning }}>{fr.completion.listPending}</Text> : null}
          {tour.returnOnly ? <Text style={{ color: palette.warning, fontWeight: '600' }}>{fr.driver.returnToFinish}</Text> : (
            <>
              <Text style={{ color: palette.text }}>{fr.driver.manifest(tour.manifest.loaded, tour.manifest.total)}</Text>
              {tour.manifest.notReady > 0 ? <Text style={{ color: palette.warning }}>{fr.driver.notReady(tour.manifest.notReady)}</Text> : null}
            </>
          )}
        </Pressable>
      ))}
    </Screen>
  )
}

const styles = StyleSheet.create({
  item: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: 2 },
  number: { fontWeight: '700' },
})
