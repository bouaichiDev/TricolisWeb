import { useRouter } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import type { Space } from '@/auth/types'
import { formatDateTime } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import { useSession, useSync } from '@/runtime/AppProvider'
import { Button, Card, Icon, ListRow, radius, Screen, Section, spacing, StatusBadge, SyncStatus, Text, type, usePalette } from '@/ui'

const { profile: text } = fr

/** Qui je suis, où je travaille, où en est l'appareil. Se déconnecter ne perd rien de ce qui attend : la session s'en charge. */
export function ProfileScreen({ space }: { space: Space }) {
  const { state, session } = useSession()
  const { snapshot } = useSync()
  const router = useRouter()
  const palette = usePalette()

  if (state.status !== 'signedIn') return null
  const { profile } = state
  const other: Space = space === 'depot' ? 'driver' : 'depot'
  const toHandle = snapshot.counts.conflict + snapshot.counts.rejected + snapshot.stuck
  const name = [profile.user.firstName, profile.user.lastName].filter(Boolean).join(' ')
  const error = snapshot.lastReport?.error
  const lastSync = snapshot.lastSyncAt === null ? fr.sync.never : fr.sync.lastSync(formatDateTime(snapshot.lastSyncAt))

  return (
    <Screen title={text.title} brand>
      <Card testID="profile-identity">
        <View style={styles.identity}>
          <View style={[styles.avatar, { backgroundColor: palette.primarySurface }]}><Icon name="user" size={24} color={palette.primary} /></View>
          <View style={styles.names}>
            <Text style={[styles.name, { color: palette.text }]}>{name || profile.user.email}</Text>
            {name ? <Text style={[styles.detail, { color: palette.muted }]}>{profile.user.email}</Text> : null}
          </View>
        </View>
      </Card>

      <Section title={text.work}>
        <Card flush>
          {profile.organization.name ? <ListRow icon="building" title={profile.organization.name} subtitle={text.organization} testID="profile-organization" /> : null}
          {space === 'driver' && profile.driver ? <ListRow icon="truck" title={profile.driver.name} subtitle={text.driver} testID="profile-driver" /> : null}
          {space === 'depot' && profile.depots.length > 0 ? <ListRow icon="warehouse" title={profile.depots.map((depot) => depot.name).join(', ')} subtitle={text.depots} testID="profile-depots" /> : null}
        </Card>
        {profile.spaces.includes(other) ? (
          <Button label={other === 'driver' ? fr.home.switchToDriver : fr.home.switchToDepot} icon="swap" variant="secondary" inline onPress={() => router.replace(`/${other}`)} testID="switch-space" />
        ) : null}
      </Section>

      <Section title={fr.sync.title}>
        <Card flush>
          <SyncStatus
            running={snapshot.running}
            pending={snapshot.counts.pending}
            toHandle={0}
            lastSync={lastSync}
            error={error && error !== 'auth' && error !== 'revoked' ? fr.sync.errors[error] : null}
            onPress={() => router.push('/sync')}
            testID="profile-sync"
          />
          <ListRow
            icon="alert"
            iconTone={toHandle > 0 ? 'danger' : 'neutral'}
            title={text.toHandle}
            trailing={<StatusBadge label={toHandle > 0 ? String(toHandle) : text.nothingToHandle} tone={toHandle > 0 ? 'danger' : 'neutral'} />}
            onPress={() => router.push('/issues')}
            testID="profile-issues"
          />
        </Card>
      </Section>

      <Button label={fr.common.logout} icon="logout" variant="secondary" inline onPress={() => { void session.logout() }} testID="logout" />
    </Screen>
  )
}

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  avatar: { width: 48, height: 48, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  names: { flex: 1 },
  name: { ...type.heading },
  detail: { ...type.small },
})
