import { type Href, Stack, usePathname, useRouter } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import type { Space } from '@/auth/types'
import { fr } from '@/i18n/fr'
import { useSession, useSync } from '@/runtime/AppProvider'
import { useKeyboardVisible } from '@/runtime/useKeyboardVisible'
import { useOffline } from '@/runtime/useOffline'
import { BottomNavigation, HeaderStatusProvider, NAV_OVERHANG, type NavigationItem, OfflineBanner, usePalette } from '@/ui'

import { ConnectivityStatus } from './ConnectivityStatus'
import { activeTab, tabGesture, tabsFor } from './tabs'

/** Entre deux onglets, pas de glissement de page : ils sont au même niveau. */
const TAB_SCREENS: Record<Space, readonly string[]> = {
  driver: ['index', 'tours/index', 'scan', 'activity', 'profile'],
  depot: ['index', 'receptions/index', 'scan', 'tours/index', 'packages/index'],
}

/**
 * Le cadre d'un espace : une pile d'écrans (les chemins ne changent pas), et la barre basse sur
 * les seuls écrans racines. Clavier ouvert, la barre s'efface : elle ne prend pas la place du champ.
 */
export function SpaceLayout({ space }: { space: Space }) {
  const palette = usePalette()
  const pathname = usePathname()
  const router = useRouter()
  const { state } = useSession()
  const { snapshot } = useSync()
  const offline = useOffline()
  const keyboard = useKeyboardVisible()

  const tabs = state.status === 'signedIn' ? tabsFor(space, state.profile.permissions) : []
  const current = activeTab(pathname, tabs)
  const toHandle = snapshot.counts.conflict + snapshot.counts.rejected + snapshot.stuck
  const items: NavigationItem[] = tabs.map(({ key, label, icon, emphasized }) => ({ key, label, icon, emphasized, badge: key === 'profile' ? toHandle : 0 }))

  function select(key: string) {
    const target = tabs.find((tab) => tab.key === key)
    if (!current || !target) return
    const gesture = tabGesture(current, target)
    if (gesture === 'push') router.push(target.href as Href)
    if (gesture === 'dismissTo') router.dismissTo(target.href as Href)
  }

  return (
    <View style={styles.root}>
      <View style={styles.root}>
        <HeaderStatusProvider value={<ConnectivityStatus />}>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.background } }}>
            {TAB_SCREENS[space].map((name) => <Stack.Screen key={name} name={name} options={{ animation: 'fade' }} />)}
          </Stack>
        </HeaderStatusProvider>
      </View>
      {current ? <OfflineBanner offline={offline} pending={snapshot.counts.pending} clearance={keyboard ? 0 : NAV_OVERHANG} /> : null}
      {current && !keyboard ? <BottomNavigation items={items} activeKey={current.key} onSelect={select} accessibilityLabel={fr.nav.label} /> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
})
