import { Linking, StyleSheet, View } from 'react-native'

import { statusLabel } from '@/depot/receptions/useReceptions'
import { loadingCounters, type StopProgress, tourPhase, type TourPhase } from '@/driver/tours/overview'
import type { DriverTourView } from '@/driver/tours/repository'
import type { RouteFacts } from '@/driver/tours/route'
import { departureAddress, departureNavigationUrl, formatDistance, formatDuration, formatVolume, formatWeight, tourDuration, tourWindow } from '@/driver/tours/tourCard'
import { fr } from '@/i18n/fr'
import type { Referentials } from '@/offline/transport'
import { Card, type DetailLine, DetailLines, family, Icon, IconButton, type IconName, RouteBar, spacing, StatusBadge, Text, type Tone, type, usePalette } from '@/ui'

const text = fr.driver.ui.tour
const card = fr.driver.ui.tourCard
const TONES: Record<TourPhase, Tone> = { toLoad: 'neutral', onRoad: 'info', returnOnly: 'warning', finished: 'neutral' }

function Metric({ icon, value, label, testID }: { icon: IconName; value: string; label: string; testID: string }) {
  const palette = usePalette()

  return (
    <View accessible accessibilityLabel={`${label} : ${value}`} style={styles.metric} testID={testID}>
      <Icon name={icon} size={16} color={palette.muted} />
      <Text numberOfLines={1} style={[styles.value, { color: palette.text }]}>{value}</Text>
      <Text numberOfLines={1} style={[type.caption, { color: palette.muted }]}>{label}</Text>
    </View>
  )
}

function summary(tour: DriverTourView, phase: TourPhase, stops: StopProgress | null | undefined, referentials: Referentials | null): DetailLine[] {
  const { anomalies } = loadingCounters(tour, referentials)

  return [
    ...(tour.closing ? [{ text: fr.completion.listPending, icon: 'smartphone' as const }] : []),
    ...(phase === 'returnOnly' ? [{ text: fr.driver.returnToFinish, icon: 'undo' as const, tone: 'warning' as const }] : [
      { text: fr.driver.manifest(tour.manifest.loaded, tour.manifest.total), icon: 'package' as const },
      ...(tour.manifest.notReady > 0 ? [{ text: fr.driver.notReady(tour.manifest.notReady), icon: 'alert' as const, tone: 'warning' as const }] : []),
    ]),
    ...(anomalies > 0 ? [{ text: card.anomalies(anomalies), icon: 'alert' as const, tone: 'danger' as const }] : []),
    ...(stops && stops.waiting > 0 ? [{ text: text.stopsWaiting(stops.waiting), icon: 'smartphone' as const }] : []),
    ...(tour.vehicle ? [{ text: text.vehicle(tour.vehicle.registration), icon: 'truck' as const }] : []),
    ...(tour.lines.length > 0 || (stops?.total ?? 0) > 0 ? [{ text: text.offline, icon: 'smartphone' as const }] : []),
  ]
}

interface DriverTourCardProps {
  tour: DriverTourView
  stops: StopProgress | null | undefined
  referentials: Referentials | null
  onOpen: () => void
}

/**
 * Une tournée d'un coup d'œil : référence et état, quand, d'où elle part, ses quatre chiffres, sa route et son chargement, puis l'action
 * qui suit. Tout est lu sur l'appareil. Une donnée que le serveur ne connaît pas s'affiche « — » : rien n'est deviné.
 */
export function DriverTourCard({ tour, stops, referentials, onOpen }: DriverTourCardProps) {
  const palette = usePalette()
  const phase = tourPhase(tour, referentials)
  const facts = tour.card ?? null
  const when = tourWindow(tour)
  const duration = tourDuration(tour)
  const departure = facts?.departure ?? null
  const place = departure === null ? null : departureAddress(departure)
  const navigation = departure === null ? null : departureNavigationUrl(departure)
  const route = tour.route as RouteFacts | null | undefined
  const showRoute = stops != null && stops.total > 0 && phase !== 'returnOnly'

  return (
    <Card onPress={onOpen} testID={`tour-${tour.number}`}>
      <View style={styles.head}>
        <Text style={[type.title, styles.number, { color: palette.text }]} numberOfLines={1}>{tour.number}</Text>
        <StatusBadge label={statusLabel(referentials, 'tour', tour.status)} tone={TONES[phase]} />
        <Icon name="chevronRight" size={18} color={palette.muted} />
      </View>

      <View style={styles.line} testID={`tour-when-${tour.number}`}>
        <Icon name="calendar" size={16} color={palette.muted} />
        <Text style={[type.small, styles.grow, { color: when === null ? palette.muted : palette.text }]}>{when ?? card.notSet}</Text>
      </View>

      <View style={styles.line} testID={`tour-departure-${tour.number}`}>
        <Icon name="warehouse" size={16} color={palette.muted} />
        <View style={styles.grow}>
          {departure === null ? <Text style={[type.small, { color: palette.muted }]}>{card.noDeparture}</Text> : (
            <>
              <Text style={[type.small, styles.place, { color: palette.text }]} numberOfLines={1}>{departure.name ?? card.noDeparture}</Text>
              {place ? <Text style={[type.caption, { color: palette.muted }]} numberOfLines={1}>{place}</Text> : null}
            </>
          )}
        </View>
        {navigation ? (
          <IconButton
            icon="navigation"
            color={palette.primary}
            accessibilityLabel={card.navigate(departure?.name ?? tour.number)}
            onPress={() => { void Linking.openURL(navigation) }}
            testID={`tour-departure-nav-${tour.number}`}
          />
        ) : null}
      </View>

      {route?.end && (route.end.lat !== route.start?.lat || route.end.lng !== route.start?.lng) ? (
        <View style={styles.line} testID={`tour-arrival-${tour.number}`}>
          <Icon name="mapPin" size={16} color={palette.muted} />
          <Text style={[type.small, styles.grow, { color: palette.text }]} numberOfLines={1}>{card.arrival(route.end.name)}</Text>
        </View>
      ) : null}

      <View style={[styles.metrics, { borderColor: palette.border }]}>
        <Metric icon="route" value={formatDistance(route?.distanceMeters ?? facts?.distanceMeters)} label={card.distance} testID={`tour-distance-${tour.number}`} />
        <Metric icon="clock" value={formatDuration(duration?.minutes)} label={duration === null ? card.duration.none : card.duration[duration.kind]} testID={`tour-duration-${tour.number}`} />
        <Metric icon="package" value={formatWeight(facts?.weightKg, facts?.weightComplete)} label={card.weight} testID={`tour-weight-${tour.number}`} />
        <Metric icon="boxes" value={formatVolume(facts?.volumeM3, facts?.volumeComplete)} label={card.volume} testID={`tour-volume-${tour.number}`} />
      </View>

      {showRoute ? (
        <View style={styles.route}>
          <View style={styles.routeHead}>
            <Text style={[type.small, { color: palette.muted }]}>{text.stops}</Text>
            <Text style={[type.label, styles.routeValue, { color: palette.text }]}>{`${stops.done} / ${stops.total}`}</Text>
          </View>
          <RouteBar done={stops.done} total={stops.total} accessibilityLabel={text.stopsDone(stops.done, stops.total)} />
        </View>
      ) : null}

      <DetailLines lines={summary(tour, phase, stops, referentials)} />
      <Text style={[type.label, { color: palette.primary }]}>{text.action[phase]}</Text>
    </Card>
  )
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  number: { flex: 1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  grow: { flex: 1 },
  place: { fontFamily: family.medium },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.sm, paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth },
  metric: { flexGrow: 1, flexBasis: '24%', minWidth: 72, gap: spacing.xxs },
  value: { ...type.label, fontFamily: family.semibold, fontVariant: ['tabular-nums'] },
  route: { gap: spacing.xs },
  routeHead: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  routeValue: { marginLeft: 'auto', fontVariant: ['tabular-nums'] },
})
