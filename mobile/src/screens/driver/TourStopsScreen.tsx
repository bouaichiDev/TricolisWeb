import { useRouter } from 'expo-router'
import { Pressable, StyleSheet, Text } from 'react-native'

import { statusLabel, useReferentials } from '@/depot/receptions/useReceptions'
import { useStops } from '@/driver/delivery/useDelivery'
import { fr } from '@/i18n/fr'
import { radius, Screen, spacing, usePalette } from '@/ui'

/** Les arrêts de la tournée, dans l'ordre prévu (que le terrain peut inverser). */
export function TourStopsScreen({ tourId }: { tourId: string }) {
  const router = useRouter()
  const palette = usePalette()
  const referentials = useReferentials()
  const { data: stops, loading } = useStops(tourId)

  return (
    <Screen title={fr.delivery.stops}>
      {!loading && stops.length === 0 ? <Text style={{ color: palette.muted }}>{fr.delivery.empty}</Text> : null}
      {stops.map((stop) => (
        <Pressable
          key={stop.id}
          accessibilityRole="button"
          onPress={() => router.push(`/driver/stop/${stop.id}?tour=${tourId}`)}
          style={[styles.item, { backgroundColor: palette.surface, borderColor: palette.border }]}
          testID={`stop-${stop.sequence}`}
        >
          <Text style={[styles.title, { color: palette.text }]}>{fr.delivery.stop(stop.sequence, stop.address.name)}</Text>
          <Text style={{ color: palette.muted }}>{fr.delivery.address(stop.address.line1, stop.address.postalCode, stop.address.city)}</Text>
          <Text style={{ color: palette.text }}>{statusLabel(referentials, 'tour_stop', stop.status)}</Text>
          {stop.waiting ? <Text style={{ color: palette.warning }}>{fr.delivery.waiting[stop.waiting]}</Text> : null}
          {stop.refused !== null ? <Text style={{ color: palette.danger }}>{fr.delivery.refused(stop.refused)}</Text> : null}
        </Pressable>
      ))}
    </Screen>
  )
}

const styles = StyleSheet.create({
  item: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: 2 },
  title: { fontWeight: '700' },
})
