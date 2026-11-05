import { Pressable, StyleSheet, View } from 'react-native'

import { statusLabel } from '@/depot/receptions/useReceptions'
import { stopProgress, tourCounters, tourPhase } from '@/driver/tours/overview'
import type { DriverOverview } from '@/driver/tours/useOverview'
import { formatPlainDate } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import { Button, Icon, PlateStat, RouteBar, spacing, Text, usePalette } from '@/ui'
import { type } from '@/ui/theme'

const text = fr.driver.ui

const TITLES = { toLoad: text.dashboard.nextTour, onRoad: text.dashboard.activeTour, returnOnly: text.dashboard.returnTour, finished: text.dashboard.returnTour }

/**
 * La tournée à continuer, sur la plaque de l'accueil : son code en grand, la route à segments, les colis
 * en quatre chiffres, et l'action suivante. Une donnée absente ne s'affiche pas.
 */
export function TourPlate({ overview, onContinue }: { overview: DriverOverview; onContinue: () => void }) {
  const palette = usePalette()
  const { active: tour, stops, inventory, referentials } = overview
  if (tour === null) return null
  const phase = tourPhase(tour, referentials)
  const progress = stops === null ? null : stopProgress(stops, referentials)
  const counters = inventory === null ? null : tourCounters(inventory, referentials)

  return (
    <View style={styles.block}>
      <Pressable accessibilityRole="button" onPress={onContinue} testID="dashboard-tour" style={styles.block}>
        <View>
          <Text style={[type.small, { color: palette.plateMuted }]}>{TITLES[phase]}</Text>
          <View style={styles.head}>
            <Text style={[type.display, styles.code, { color: palette.onAnthracite }]} numberOfLines={1}>{tour.number}</Text>
            <Text style={[type.label, { color: palette.signal }]}>{statusLabel(referentials, 'tour', tour.status)}</Text>
          </View>
          <Text style={[type.small, { color: palette.plateMuted }]}>{formatPlainDate(tour.date)}</Text>
          {tour.vehicle ? <Text style={[type.small, { color: palette.plateMuted }]}>{text.tour.vehicle(tour.vehicle.registration)}</Text> : null}
        </View>
        {progress && progress.total > 0 ? (
          <View style={styles.route}>
            <RouteBar onPlate done={progress.done} total={progress.total} accessibilityLabel={text.tour.stopsDone(progress.done, progress.total)} testID="dashboard-route" />
            <View style={styles.stopLine}>
              {progress.next ? <Icon name="mapPin" size={16} color={palette.plateMuted} /> : null}
              <Text style={[type.label, styles.stopText, { color: palette.onAnthracite }]} numberOfLines={2}>
                {progress.next ? fr.delivery.stop(progress.next.sequence, progress.next.address.name) : text.tour.stopsDone(progress.done, progress.total)}
              </Text>
              <Text style={[type.label, { color: palette.plateMuted }]}>{`${progress.done} / ${progress.total}`}</Text>
            </View>
            {progress.waiting > 0 ? <Text style={[type.small, { color: palette.plateWarning }]}>{text.tour.stopsWaiting(progress.waiting)}</Text> : null}
          </View>
        ) : null}
      </Pressable>
      {counters ? (
        <View style={styles.stats}>
          <PlateStat label={text.counters.loaded} value={counters.loaded} testID="dashboard-loaded" />
          <PlateStat label={text.counters.delivered} value={counters.delivered} testID="dashboard-delivered" />
          <PlateStat label={text.counters.notDelivered} value={counters.notDelivered} alert={counters.notDelivered > 0} testID="dashboard-not-delivered" />
          <PlateStat label={text.counters.toReturn} value={counters.toReturn} alert={counters.toReturn > 0} testID="dashboard-to-return" />
        </View>
      ) : null}
      {counters && counters.pending > 0 ? <Text style={[type.small, { color: palette.plateWarning }]} testID="dashboard-pending">{text.tour.pendingPackages(counters.pending)}</Text> : null}
      <Button
        label={phase === 'onRoad' && progress !== null && progress.total > 0 && progress.next === null ? text.tour.action.finish : text.tour.action[phase]}
        icon="navigation"
        variant="plate"
        size="lg"
        onPress={onContinue}
        testID="continue-tour"
      />
    </View>
  )
}

const styles = StyleSheet.create({
  block: { gap: spacing.md },
  head: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.md },
  code: { flexShrink: 1 },
  route: { gap: spacing.sm },
  stopLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  stopText: { flex: 1 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
})
