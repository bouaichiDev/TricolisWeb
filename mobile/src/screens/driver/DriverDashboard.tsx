import { type Href, useRouter } from 'expo-router'
import { ScrollView, StyleSheet, View } from 'react-native'

import { tourPhase } from '@/driver/tours/overview'
import { useDriverOverview } from '@/driver/tours/useOverview'
import { bootTarget } from '@/driver/resume/resumable'
import { formatTime } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import { useSession, useSync } from '@/runtime/AppProvider'
import { Banner, BrandLogo, Button, Card, HeaderStatus, ListRow, NAV_OVERHANG, Plate, spacing, StatusBadge, SyncStatus, Text, usePalette } from '@/ui'
import { type } from '@/ui/theme'

import { ActivityCard } from './ActivityCard'
import { useResumePlan } from './ResumeScreen'
import { RestitutionCard } from './RestitutionCard'
import { TourPlate } from './TourPlate'

const text = fr.driver.ui.dashboard

/**
 * L'accueil du chauffeur : la plaque porte la tournée à continuer et ses chiffres ; dessous, la synchronisation, ce
 * qui attend, puis le temps de travail. Tout est lu sur l'appareil, une donnée absente ne s'affiche pas.
 * Se déconnecter et changer d'espace sont au profil.
 */
export function DriverDashboard({ clock }: { clock?: () => Date }) {
  const { state } = useSession()
  const { snapshot } = useSync()
  const router = useRouter()
  const palette = usePalette()
  const { data: overview, loading } = useDriverOverview()
  const { data: resume } = useResumePlan()

  if (state.status !== 'signedIn') return null
  const { profile } = state
  const name = [profile.user.firstName, profile.user.lastName].filter(Boolean).join(' ') || profile.user.email
  const toHandle = snapshot.counts.conflict + snapshot.counts.rejected + snapshot.stuck
  const error = snapshot.lastReport?.error
  const { active } = overview
  const phase = active === null ? null : tourPhase(active, overview.referentials)

  function openActive() {
    if (active === null) return
    if (phase === 'returnOnly') return router.push(`/driver/truck/${active.id}`)
    router.push(phase === 'onRoad' ? `/driver/stops/${active.id}` : `/driver/tours/${active.id}`)
  }

  return (
    <ScrollView bounces={false} style={{ backgroundColor: palette.background }} contentContainerStyle={styles.scroll}>
      <Plate>
        <View style={styles.greeting}>
          <BrandLogo kind="symbol" on="dark" width={34} />
          <View style={styles.names}>
            <Text accessibilityRole="header" style={[type.heading, { color: palette.onAnthracite }]} numberOfLines={1}>{text.hello(name)}</Text>
            {profile.organization.name ? <Text style={[type.small, { color: palette.plateMuted }]} numberOfLines={1}>{profile.organization.name}</Text> : null}
          </View>
          <HeaderStatus />
        </View>
        {loading && active === null ? <Text style={[type.body, { color: palette.plateMuted }]}>{fr.driver.ui.loading}</Text> : null}
        {!loading && active === null ? (
          <View style={styles.noTour} testID="dashboard-empty">
            <Text style={[type.title, { color: palette.onAnthracite }]}>{text.noTourTitle}</Text>
            <Text style={[type.body, { color: palette.plateMuted }]}>{text.noTourMessage}</Text>
            <Button label={text.tours} icon="truck" variant="plate" onPress={() => router.push('/driver/tours')} testID="open-driver-tours" />
          </View>
        ) : null}
        <TourPlate overview={overview} onContinue={openActive} />
      </Plate>
      <View style={styles.body}>
        {error === 'upgrade' ? <Banner tone="danger" message={fr.sync.errors.upgrade} testID="upgrade-required" /> : null}
        {resume.activities.length > 0 ? (
          <Card flush>
            <ListRow icon="timer" iconTone="info" title={fr.stopUi.resume.open(resume.activities.length)} onPress={() => router.push((bootTarget(resume) ?? '/driver/resume') as Href)} testID="open-resume" />
          </Card>
        ) : null}
        <Card flush>
          <SyncStatus
            running={snapshot.running}
            pending={snapshot.counts.pending}
            toHandle={0}
            lastSync={snapshot.lastSyncAt === null ? fr.sync.never : text.syncedAt(formatTime(snapshot.lastSyncAt))}
            error={error && error !== 'auth' && error !== 'revoked' && error !== 'upgrade' ? fr.sync.errors[error] : null}
            onPress={() => router.push('/sync')}
            testID="open-sync"
          />
          {toHandle > 0 ? (
            <ListRow icon="alert" iconTone="danger" title={fr.issues.open(toHandle)} trailing={<StatusBadge label={String(toHandle)} tone="danger" />} onPress={() => router.push('/issues')} testID="home-open-issues" />
          ) : null}
          {overview.returns.length > 0 ? (
            <ListRow icon="undo" title={text.returns} trailing={<StatusBadge label={String(overview.returns.length)} tone="warning" />} onPress={() => router.push('/driver/activity' as Href)} testID="open-returns-activity" />
          ) : null}
        </Card>
        <RestitutionCard />
        <ActivityCard clock={clock} quiet />
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1 },
  greeting: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  names: { flex: 1 },
  noTour: { gap: spacing.sm },
  body: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.lg + NAV_OVERHANG, gap: spacing.md },
})
