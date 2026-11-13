import { useRouter } from 'expo-router'
import { ScrollView, StyleSheet, View } from 'react-native'

import type { Space } from '@/auth/types'
import { useDepotSummary } from '@/depot/dashboard/useDepotSummary'
import { formatTime } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import { useSession, useSync } from '@/runtime/AppProvider'
import { Banner, BrandLogo, Button, Card, type HeaderAction, HeaderStatus, IconButton, ListRow, NAV_OVERHANG, Plate, PlateStat, Section, spacing, SyncStatus, Text, usePalette } from '@/ui'
import { type } from '@/ui/theme'

import { DepotPicker, useDepotAccess, useDepotChoice } from './DepotPicker'

const t = fr.depot.dashboard

/**
 * L'accueil du dépôt : d'un coup d'œil, ce qui attend l'agent dans ce dépôt, à partir de ce qui est sur l'appareil.
 * Un écran que le compte n'ouvre pas n'a ni compteur ni accès ; un compteur pas encore lu n'a pas de nombre.
 */
export function DepotDashboard() {
  const { state, session } = useSession()
  const { snapshot } = useSync()
  const router = useRouter()
  const palette = usePalette()
  const access = useDepotAccess()
  const { depots, depotId, setDepotId, depot } = useDepotChoice()
  const { data: summary } = useDepotSummary(depotId, access)

  if (state.status !== 'signedIn') return null
  const { profile } = state
  const toHandle = snapshot.counts.conflict + snapshot.counts.rejected + snapshot.stuck
  const error = snapshot.lastReport?.error ?? null
  const name = [profile.user.firstName, profile.user.lastName].filter(Boolean).join(' ') || profile.user.email
  const other: Space = 'driver'
  const actions: HeaderAction[] = [
    ...(profile.spaces.includes(other) ? [{ icon: 'swap' as const, label: fr.home.switchToDriver, onPress: () => router.replace(`/${other}`), testID: 'switch-space' }] : []),
    { icon: 'logout', label: fr.common.logout, onPress: () => { void session.logout() }, testID: 'logout' },
  ]
  const anomalyTarget = { receptions: '/depot/receptions', exceptions: '/depot/receptions', tours: '/depot/tours', returns: '/depot/returns' } as const
  const anomalies = summary.anomalies.reduce((total, entry) => total + entry.count, 0)

  const depotName = depot?.name ?? null

  return (
    <ScrollView bounces={false} style={{ backgroundColor: palette.background }} contentContainerStyle={styles.scroll}>
      <Plate>
        <View style={styles.greeting}>
          <BrandLogo kind="symbol" on="dark" width={34} />
          <View style={styles.names}>
            <Text accessibilityRole="header" style={[type.title, { color: palette.onAnthracite }]}>{fr.home.depotTitle}</Text>
            <Text style={[type.small, { color: palette.plateMuted }]} numberOfLines={1}>{fr.home.hello(name)}</Text>
          </View>
          {actions.map((action) => <IconButton key={action.label} icon={action.icon} color={palette.onAnthracite} accessibilityLabel={action.label} onPress={action.onPress} testID={action.testID} />)}
          <HeaderStatus />
        </View>
        <Text style={[type.label, { color: palette.signal }]} numberOfLines={1}>{[depotName, profile.organization.name].filter(Boolean).join(', ')}</Text>
        <View style={styles.stats}>
          {access.receptions ? <PlateStat label={t.receptions} value={summary.receptions?.open ?? '–'} detail={summary.receptions ? t.receptionsDetail(summary.receptions.toCheck) : null} onPress={() => router.push('/depot/receptions')} testID="open-receptions" /> : null}
          {access.prepare ? <PlateStat label={t.tours} value={summary.tours?.toPrepare ?? '–'} detail={summary.tours ? t.toursDetail(summary.tours.remaining) : null} onPress={() => router.push('/depot/tours')} testID="open-tours" /> : null}
          {access.returns ? <PlateStat label={t.returns} value={summary.returns?.toHandle ?? '–'} detail={summary.returns ? t.returnsDetail(summary.returns.toConfirm) : null} alert={(summary.returns?.toHandle ?? 0) > 0} onPress={() => router.push('/depot/returns')} testID="open-returns" /> : null}
        </View>
        <Button label={fr.nav.tabs.scan} icon="scan" variant="plate" size="lg" onPress={() => router.push('/depot/scan')} testID="dashboard-scan" />
      </Plate>
      <View style={styles.body}>
        {error === 'upgrade' ? <Banner tone="danger" message={fr.sync.errors.upgrade} testID="upgrade-required" /> : null}
        {depots.length === 0 ? <Banner tone="warning" message={fr.home.noDepot} testID="no-depot" /> : null}
        <DepotPicker depots={depots} depotId={depotId} onChange={setDepotId} />
        <Card flush>
          <SyncStatus
            running={snapshot.running}
            pending={snapshot.counts.pending}
            toHandle={toHandle}
            lastSync={snapshot.lastSyncAt === null ? fr.sync.never : fr.driver.ui.dashboard.syncedAt(formatTime(snapshot.lastSyncAt))}
            onPress={() => router.push('/sync')}
            testID="open-sync"
          />
          {toHandle > 0 ? <ListRow icon="alert" iconTone="danger" title={fr.issues.open(toHandle)} onPress={() => router.push('/issues')} testID="home-open-issues" /> : null}
          {access.stock ? <ListRow icon="boxes" title={fr.stock.open} onPress={() => router.push('/depot/packages')} testID="open-stock" /> : null}
          {access.store && depotId !== null ? <ListRow icon="mapPin" title={fr.stock.store.open} onPress={() => router.push(`/depot/store?depot=${depotId}`)} testID="quick-store" /> : null}
        </Card>
        {summary.anomalies.length > 0 ? (
          <Section title={t.anomalies} count={anomalies} testID="dashboard-anomalies">
            <Card flush>
              {summary.anomalies.map(({ kind, count }) => (
                <ListRow key={kind} icon="alert" iconTone="warning" title={t.anomaly[kind](count)} onPress={() => router.push(anomalyTarget[kind])} testID={`anomaly-${kind}`} />
              ))}
            </Card>
          </Section>
        ) : null}
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1 },
  greeting: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  names: { flex: 1 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  body: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.lg + NAV_OVERHANG, gap: spacing.md },
})
