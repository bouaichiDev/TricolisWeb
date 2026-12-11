import { StyleSheet, View } from 'react-native'

import type { StopView } from '@/driver/delivery/types'
import { formatSeconds, remaining, type RouteFacts, type StopEstimate } from '@/driver/tours/route'
import { formatDistance } from '@/driver/tours/tourCard'
import { formatDateTime, formatTime } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import { Card, family, RouteMap, type RouteMarker, spacing, Text, type, usePalette } from '@/ui'

const t = fr.stopUi.route

interface TourRoutePanelProps {
  route: RouteFacts | null | undefined
  stops: readonly StopView[]
  done: ReadonlySet<string>
  nextId: string | null
}

function Figure({ label, value, testID }: { label: string; value: string; testID: string }) {
  const palette = usePalette()
  return (
    <View style={styles.figure} accessible accessibilityLabel={`${label} : ${value}`} testID={testID}>
      <Text style={[type.label, styles.value, { color: palette.text }]}>{value}</Text>
      <Text style={[type.caption, { color: palette.muted }]}>{label}</Text>
    </View>
  )
}

/**
 * L'itinéraire de la tournée, lu sur l'appareil : le schéma de l'ordre de passage, ce qui reste, et le prochain arrêt avec son heure prévue.
 * L'heure du calcul est toujours dite : hors ligne, ce sont les dernières estimations téléchargées.
 */
export function TourRoutePanel({ route, stops, done, nextId }: TourRoutePanelProps) {
  const palette = usePalette()
  if (!route) {
    return <Card testID="tour-route-none"><Text style={[type.small, { color: palette.muted }]}>{t.none}</Text></Card>
  }
  const estimateOf = (stop: StopView) => stop.estimate as StopEstimate | null | undefined
  // Le retour au point d'arrivée compte aussi : rien de fait, le reste vaut tout le trajet.
  const left = remaining(stops.map((stop) => ({ id: stop.id, estimate: estimateOf(stop) })), done, route.end ?? null)
  const next = stops.find((stop) => stop.id === nextId) ?? null
  const nextEstimate = next ? estimateOf(next) : null
  const markers: RouteMarker[] = stops.flatMap((stop) => {
    const { latitude, longitude } = stop.address as { latitude?: number | null; longitude?: number | null }
    if (latitude == null || longitude == null) return []
    return [{ key: stop.id, label: String(stop.sequence), lat: latitude, lng: longitude, state: done.has(stop.id) ? 'done' : stop.id === nextId ? 'next' : 'todo' }]
  })

  return (
    <View style={styles.panel} testID="tour-route">
      <RouteMap geometry={route.geometry} markers={markers} start={route.start} end={route.end} accessibilityLabel={t.mapLabel(markers.length)} testID="tour-route-map" />
      <View style={styles.figures}>
        <Figure label={t.total} value={`${formatDistance(route.distanceMeters)}${route.complete ? '' : ' +'}`} testID="tour-route-distance" />
        <Figure label={t.left} value={formatDistance(left.distanceMeters)} testID="tour-route-left-distance" />
        <Figure label={t.duration} value={formatSeconds(route.totalSeconds)} testID="tour-route-duration" />
        <Figure label={t.leftDuration} value={formatSeconds(left.seconds)} testID="tour-route-left-duration" />
      </View>
      {next ? (
        <Text style={[type.small, { color: palette.text }]} testID="tour-route-next">
          {t.next(next.sequence, next.address.name, nextEstimate?.arrivalAt ? formatTime(nextEstimate.arrivalAt) : null, formatSeconds(nextEstimate?.legSeconds))}
        </Text>
      ) : null}
      {route.endAt ? <Text style={[type.small, { color: palette.muted }]}>{t.endAt(formatTime(route.endAt))}</Text> : null}
      <Text style={[type.caption, { color: palette.muted }]} testID="tour-route-computed">{t.computedAt(formatDateTime(route.computedAt))}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  panel: { gap: spacing.sm },
  figures: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.sm },
  figure: { flexGrow: 1, flexBasis: '45%', gap: spacing.xxs },
  value: { fontFamily: family.semibold, fontVariant: ['tabular-nums'] },
})
