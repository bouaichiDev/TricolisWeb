import { useRouter } from 'expo-router'
import { Pressable, StyleSheet, View } from 'react-native'

import type { DepotAccess } from '@/depot/access'
import { fr } from '@/i18n/fr'
import { Icon, type IconName, radius, Section, spacing, Text, type as typography, usePalette } from '@/ui'

const t = fr.depotDashboard.quick

interface QuickAction {
  key: string
  label: string
  icon: IconName
  route: string
  allowed: boolean
  /** Écrit en entier : les parcours Maestro le cherchent tel quel. */
  testID: string
}

/** Les raccourcis du magasinier, seulement ceux que ses droits ouvrent ; de grandes zones, deux ou trois par rangée. */
export function QuickActions({ access, depotId }: { access: DepotAccess; depotId: string }) {
  const router = useRouter()
  const palette = usePalette()
  const actions: QuickAction[] = [
    { key: 'receive', testID: 'quick-receive', label: t.receive, icon: 'inbox', route: '/depot/receptions', allowed: access.check },
    { key: 'scan', testID: 'quick-scan', label: t.scan, icon: 'scan', route: '/depot/scan', allowed: true },
    { key: 'pallet', testID: 'quick-pallet', label: t.pallet, icon: 'boxes', route: '/depot/pallets', allowed: access.pallets },
    { key: 'place', testID: 'quick-place', label: t.place, icon: 'mapPin', route: `/depot/store?depot=${depotId}`, allowed: access.store },
    { key: 'locations', testID: 'quick-locations', label: t.locations, icon: 'warehouse', route: '/depot/locations', allowed: access.stock },
    { key: 'provisional', testID: 'quick-provisional', label: t.provisional, icon: 'plus', route: '/depot/provisional', allowed: access.provisional },
    { key: 'label', testID: 'quick-label', label: t.label, icon: 'file', route: '/depot/packages', allowed: access.store },
    // Associer un code : depuis la fiche du colis (section « Codes »), trouvé par la recherche.
    { key: 'associate', testID: 'quick-associate', label: t.associate, icon: 'barcode', route: '/depot/packages', allowed: access.aliases },
    { key: 'pickup', testID: 'quick-pickup', label: t.pickup, icon: 'user', route: '/depot/pickups', allowed: access.pickups },
    { key: 'transfer', testID: 'quick-transfer', label: t.transfer, icon: 'truck', route: '/depot/transfers', allowed: access.transfers || access.receptions },
    { key: 'inventory', testID: 'quick-inventory', label: t.inventory, icon: 'clipboard', route: '/depot/inventory', allowed: access.inventory },
    { key: 'search', testID: 'quick-search', label: t.search, icon: 'search', route: '/depot/packages', allowed: access.stock },
    { key: 'prepare', testID: 'quick-prepare', label: t.prepare, icon: 'clipboard', route: '/depot/tours', allowed: access.prepare },
  ]
  const shown = actions.filter((action) => action.allowed)

  return (
    <Section title={t.title} testID="dashboard-quick">
      <View style={styles.grid}>
        {shown.map((action) => (
          <Pressable
            key={action.key}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            onPress={() => router.push(action.route as never)}
            style={({ pressed }) => [styles.tile, { backgroundColor: palette.surface, borderColor: palette.border, opacity: pressed ? 0.8 : 1 }]}
            testID={action.testID}
          >
            <Icon name={action.icon} size={24} color={palette.primary} />
            <Text style={[typography.label, { color: palette.text }]} numberOfLines={1}>{action.label}</Text>
          </Pressable>
        ))}
      </View>
    </Section>
  )
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tile: { flexGrow: 1, flexBasis: '30%', minWidth: 96, minHeight: 72, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', gap: spacing.xs, padding: spacing.sm },
})
