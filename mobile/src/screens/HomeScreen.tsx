import { useRouter } from 'expo-router'
import type { ReactNode } from 'react'
import { StyleSheet, Text } from 'react-native'

import type { Space } from '@/auth/types'
import { fr } from '@/i18n/fr'
import { useSession, useSync } from '@/runtime/AppProvider'
import { Banner, Button, font, Screen, usePalette } from '@/ui'

/**
 * Accueil d'un espace (dépôt ou tournée). Les écrans métier arrivent aux
 * phases suivantes ; celui-ci montre ce que la session ouvre et l'état de la
 * synchronisation. `children` : le contenu propre à l'espace (le temps de
 * travail du chauffeur), sous l'en-tête.
 */
export function HomeScreen({ space, children }: { space: Space; children?: ReactNode }) {
  const { state, session } = useSession()
  const { snapshot } = useSync()
  const router = useRouter()
  const palette = usePalette()

  if (state.status !== 'signedIn') return null
  const { profile } = state
  const other: Space = space === 'depot' ? 'driver' : 'depot'
  const toHandle = snapshot.counts.conflict + snapshot.counts.rejected + snapshot.stuck
  const name = [profile.user.firstName, profile.user.lastName].filter(Boolean).join(' ') || profile.user.email

  return (
    <Screen
      title={space === 'depot' ? fr.home.depotTitle : fr.home.driverTitle}
      subtitle={`${fr.home.hello(name)} · ${profile.organization.name ?? ''}`}
      footer={
        <>
          {profile.spaces.includes(other) ? (
            <Button label={other === 'driver' ? fr.home.switchToDriver : fr.home.switchToDepot} variant="secondary" onPress={() => router.replace(`/${other}`)} />
          ) : null}
          <Button label={fr.common.logout} variant="secondary" onPress={() => { void session.logout() }} testID="logout" />
        </>
      }
    >
      {snapshot.lastReport?.error === 'upgrade' ? <Banner tone="danger" message={fr.sync.errors.upgrade} testID="upgrade-required" /> : null}
      {space === 'depot' ? (
        <>
          <Text style={[styles.heading, { color: palette.text }]}>{fr.home.depots}</Text>
          {profile.depots.length === 0 ? <Text style={{ color: palette.muted }}>{fr.home.noDepot}</Text> : null}
          {profile.depots.map((depot) => (
            <Text key={depot.id} style={[styles.item, { color: palette.text }]}>{depot.code ? `${depot.code} — ${depot.name}` : depot.name}</Text>
          ))}
        </>
      ) : (
        <Text style={[styles.item, { color: palette.text }]}>{profile.driver ? fr.home.driver(profile.driver.name) : ''}</Text>
      )}
      {space === 'depot' ? (
        <>
          <Button label={fr.receptions.open} onPress={() => router.push('/depot/receptions')} testID="open-receptions" />
          <Button label={fr.stock.open} onPress={() => router.push('/depot/packages')} testID="open-stock" />
          {profile.permissions.includes('tours.prepare')
            ? <Button label={fr.tours.open} onPress={() => router.push('/depot/tours')} testID="open-tours" />
            : null}
          {profile.permissions.includes('tours.receive_returns')
            ? <Button label={fr.depotReturns.open} onPress={() => router.push('/depot/returns')} testID="open-returns" />
            : null}
        </>
      ) : <Button label={fr.driver.open} onPress={() => router.push('/driver/tours')} testID="open-driver-tours" />}
      {toHandle > 0 ? <Button label={fr.issues.open(toHandle)} variant="secondary" onPress={() => router.push('/issues')} testID="home-open-issues" /> : null}
      <Button
        label={`${fr.home.openSync} · ${fr.sync.counts.pending} ${snapshot.counts.pending}`}
        variant="secondary"
        onPress={() => router.push('/sync')}
        testID="open-sync"
      />
      {/* Le temps de travail et les restitutions viennent après : ils ne repoussent pas l'accès aux tournées sous le pli. */}
      {children}
    </Screen>
  )
}

const styles = StyleSheet.create({
  heading: { fontSize: font.heading, fontWeight: '600' },
  item: { fontSize: font.body },
})
