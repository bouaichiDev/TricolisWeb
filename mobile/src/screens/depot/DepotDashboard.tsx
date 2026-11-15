import { useRouter } from 'expo-router'
import { useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'

import type { Space } from '@/auth/types'
import type { StatsPeriod } from '@/depot/dashboard/stats'
import { useDepotStats } from '@/depot/dashboard/useDepotStats'
import { useDepotSummary } from '@/depot/dashboard/useDepotSummary'
import { formatTime } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import { useSession, useSync } from '@/runtime/AppProvider'
import { Banner, BrandLogo, Button, Card, type HeaderAction, HeaderStatus, IconButton, ListRow, NAV_OVERHANG, Plate, Section, Segmented, spacing, SyncStatus, Text, usePalette } from '@/ui'
import { type } from '@/ui/theme'

import { DashboardKpis } from './dashboard/DashboardKpis'
import { PriorityActions } from './dashboard/PriorityActions'
import { QuickActions } from './dashboard/QuickActions'
import { StatsSections } from './dashboard/StatsSections'
import { DepotPicker, useDepotAccess, useDepotChoice } from './DepotPicker'

const t = fr.depot.dashboard

/**
 * L'accueil du dépôt : les quatre chiffres prioritaires, les actions prioritaires, les raccourcis autorisés, puis
 * le détail par domaine, replié. Le tableau vient du serveur pour le seul dépôt choisi ; hors ligne, le dernier reçu,
 * daté ; jamais reçu, les compteurs de l'appareil. Un écran que le compte n'ouvre pas n'a ni compteur ni accès.
 */
export function DepotDashboard() {
  const { state, session } = useSession()
  const { snapshot } = useSync()
  const router = useRouter()
  const palette = usePalette()
  const access = useDepotAccess()
  const { depots, depotId, setDepotId, depot } = useDepotChoice()
  const { data: summary } = useDepotSummary(depotId, access)
  const [period, setPeriod] = useState<StatsPeriod>('today')
  const reading = useDepotStats(depotId, period)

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
        {depotId !== null ? <DashboardKpis stats={reading.stats} live={reading.live} summary={summary} access={access} depotId={depotId} /> : null}
        <Button label={fr.nav.tabs.scan} icon="scan" variant="plate" size="lg" onPress={() => router.push('/depot/scan')} testID="dashboard-scan" />
      </Plate>
      <View style={styles.body}>
        {error === 'upgrade' ? <Banner tone="danger" message={fr.sync.errors.upgrade} testID="upgrade-required" /> : null}
        {depots.length === 0 ? <Banner tone="warning" message={fr.home.noDepot} testID="no-depot" /> : null}
        <DepotPicker depots={depots} depotId={depotId} onChange={setDepotId} />
        {reading.stats !== null && depotId !== null ? (
          <>
            <Segmented options={(['today', 'yesterday', '7d'] as const).map((value) => ({ value, label: fr.depotDashboard.periods[value], testID: `period-${value}` }))} value={period} onChange={setPeriod} />
            <PriorityActions alerts={reading.stats.alerts} depotId={depotId} />
          </>
        ) : null}
        {depotId !== null ? <QuickActions access={access} depotId={depotId} /> : null}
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
        </Card>
        {reading.stats !== null ? <StatsSections stats={reading.stats} /> : null}
        {reading.stats === null && summary.anomalies.length > 0 ? (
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
  body: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.lg + NAV_OVERHANG, gap: spacing.md },
})
