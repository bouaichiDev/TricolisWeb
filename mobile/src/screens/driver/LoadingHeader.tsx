import { StyleSheet, View } from 'react-native'

import { loadingCounters } from '@/driver/tours/overview'
import type { DriverTourView } from '@/driver/tours/repository'
import { fr } from '@/i18n/fr'
import type { Referentials } from '@/offline/transport'
import { spacing, StageBadge, Text, type, usePalette } from '@/ui'

import { MiniBar } from './MiniBar'
import { StatRow, StatTile } from './StatTile'

const text = fr.driver.ui

/** Où en est le camion : le manifeste, trois chiffres, et, bien à part, ce qui n'est encore que sur l'appareil. */
export function LoadingHeader({ tour, referentials }: { tour: DriverTourView; referentials: Referentials | null }) {
  const palette = usePalette()
  const counters = loadingCounters(tour, referentials)
  const { manifest } = tour

  return (
    <View style={styles.root}>
      <Text style={[styles.manifest, { color: palette.text }]}>{fr.driver.manifest(manifest.loaded, manifest.total)}</Text>
      <MiniBar value={manifest.loaded} total={manifest.total} />
      <StatRow>
        <StatTile label={text.counters.loaded} value={counters.loaded} icon="packageCheck" tone="info" testID="count-loaded" />
        <StatTile label={text.counters.missing} value={counters.missing} icon="package" tone={counters.missing > 0 && tour.actualStartAt != null ? 'warning' : 'neutral'} testID="count-missing" />
        <StatTile label={text.counters.anomalies} value={counters.anomalies} icon="alert" tone={counters.anomalies > 0 ? 'danger' : 'neutral'} testID="count-anomalies" />
      </StatRow>
      {manifest.waiting > 0 ? <StageBadge stage="device" label={fr.driver.waiting(manifest.waiting)} testID="loading-waiting" /> : null}
      {manifest.toLoad > 0 ? <Text style={[styles.note, { color: palette.muted }]}>{fr.driver.toLoad(manifest.toLoad)}</Text> : null}
      {manifest.notReady > 0 ? <Text style={[styles.note, { color: palette.warning }]}>{fr.driver.notReady(manifest.notReady)}</Text> : null}
      {counters.stranded > 0 ? <Text style={[styles.note, { color: palette.warning }]} testID="loading-stranded">{text.custody.strandedCount(counters.stranded)}</Text> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { gap: spacing.sm },
  manifest: { ...type.heading },
  note: { ...type.small },
})
