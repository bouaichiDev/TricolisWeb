import { useRouter } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import type { DepotAccess } from '@/depot/access'
import type { DepotSummary } from '@/depot/dashboard/summary'
import type { DepotStats } from '@/depot/dashboard/stats'
import { formatDateTime, formatTime } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import { PlateStat, spacing, Text, type as typography, usePalette } from '@/ui'

const t = fr.depotDashboard
const local = fr.depot.dashboard

interface DashboardKpisProps {
  stats: DepotStats | null
  live: boolean
  /** Les compteurs tirés de l'appareil : ce qui reste quand le serveur n'a encore jamais répondu. */
  summary: DepotSummary
  access: DepotAccess
  depotId: string
}

/**
 * Les quatre chiffres prioritaires, sur la plaque : à contrôler, sans emplacement, à préparer, à charger. Toujours
 * accompagnés de l'heure de leur calcul ; hors ligne, la date du dernier tableau, jamais présenté comme direct.
 */
export function DashboardKpis({ stats, live, summary, access, depotId }: DashboardKpisProps) {
  const router = useRouter()
  const palette = usePalette()

  if (stats === null) {
    return (
      <>
        <View style={styles.stats}>
          {access.receptions ? <PlateStat label={local.receptions} value={summary.receptions?.open ?? '–'} detail={summary.receptions ? local.receptionsDetail(summary.receptions.toCheck) : null} onPress={() => router.push('/depot/receptions')} testID="open-receptions" /> : null}
          {access.prepare ? <PlateStat label={local.tours} value={summary.tours?.toPrepare ?? '–'} detail={summary.tours ? local.toursDetail(summary.tours.remaining) : null} onPress={() => router.push('/depot/tours')} testID="open-tours" /> : null}
          {access.returns ? <PlateStat label={local.returns} value={summary.returns?.toHandle ?? '–'} detail={summary.returns ? local.returnsDetail(summary.returns.toConfirm) : null} alert={(summary.returns?.toHandle ?? 0) > 0} onPress={() => router.push('/depot/returns')} testID="open-returns" /> : null}
        </View>
        <Text style={[typography.small, { color: palette.plateMuted }]} testID="dashboard-freshness">{t.never}</Text>
      </>
    )
  }

  const { receptions, storage, preparation, shipping } = stats
  return (
    <>
      <View style={styles.grid}>
        {access.receptions ? <View style={styles.cell}><PlateStat label={t.kpi.toCheck} value={receptions.packagesToCheck} detail={t.kpi.toCheckDetail(receptions.expectedPackages)} onPress={() => router.push('/depot/receptions')} testID="kpi-to-check" /></View> : null}
        {access.stock ? <View style={styles.cell}><PlateStat label={t.kpi.unplaced} value={storage.packagesUnplaced} detail={t.kpi.unplacedDetail(storage.palletsUnplaced)} alert={storage.packagesUnplaced > 0} onPress={() => router.push(`/depot/store?depot=${depotId}`)} testID="kpi-unplaced" /></View> : null}
        {access.prepare ? <View style={styles.cell}><PlateStat label={t.kpi.toPrepare} value={preparation.packagesToPrepare} detail={t.kpi.toPrepareDetail(preparation.toursInPreparation)} onPress={() => router.push('/depot/tours')} testID="kpi-to-prepare" /></View> : null}
        {access.prepare ? <View style={styles.cell}><PlateStat label={t.kpi.loading} value={shipping.loadingWaiting + shipping.loadingInProgress} detail={t.kpi.loadingDetail(shipping.exitsToday)} onPress={() => router.push('/depot/tours')} testID="kpi-loading" /></View> : null}
      </View>
      <Text style={[typography.small, { color: live ? palette.plateMuted : palette.signal }]} testID="dashboard-freshness">
        {live ? t.live(formatTime(stats.computedAt)) : t.stale(formatDateTime(stats.computedAt))}
      </Text>
    </>
  )
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  // Deux par rangée : quatre côte à côte coupaient les libellés sur un téléphone (vu sur l'appareil).
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.md, columnGap: spacing.sm },
  cell: { flexBasis: '46%', flexGrow: 1, flexDirection: 'row' },
})
