import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Pressable, StyleSheet, Text } from 'react-native'

import { usePackageSearch } from '@/depot/stock/useStock'
import { fr } from '@/i18n/fr'
import { useServices, useSession } from '@/runtime/AppProvider'
import { Banner, Button, ListScreen, radius, spacing, TextField, usePalette } from '@/ui'

import { DepotPicker, useDepotChoice } from './DepotPicker'
import { ScanField } from './ScanField'

/**
 * Les colis du dépôt, lus sur l'appareil : un scan ouvre la fiche du colis,
 * la recherche porte sur code, référence, commande et client.
 */
export function PackageSearchScreen() {
  const router = useRouter()
  const palette = usePalette()
  const { stock } = useServices()
  const { state } = useSession()
  const { depots, depotId, setDepotId, depot } = useDepotChoice()
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const { data: packages, loading } = usePackageSearch(depotId, query)
  const canStore = state.status === 'signedIn' && state.profile.permissions.includes('packages.store')

  const open = (id: string) => router.push(`/depot/packages/${id}?depot=${depotId}`)

  async function scanned(code: string) {
    if (depotId === null) return
    const found = await stock.repository.findPackages(depotId, code)
    setNotice(found.length === 0 ? fr.stock.notInDepot(code) : found.length > 1 ? fr.stock.ambiguous(code) : null)
    if (found.length === 1) open(found[0].id)
    if (found.length > 1) setQuery(code)
  }

  return (
    <ListScreen
      title={fr.stock.title}
      subtitle={depot?.name ?? null}
      footer={canStore && depotId !== null
        ? <Button label={fr.stock.store.open} onPress={() => router.push(`/depot/store?depot=${depotId}`)} testID="open-store" />
        : null}
      header={(
        <>
          <DepotPicker depots={depots} depotId={depotId} onChange={setDepotId} />
          <ScanField onCode={(code) => { void scanned(code) }} />
          {notice ? <Banner tone="danger" message={notice} testID="scan-notice" /> : null}
          <TextField label={fr.stock.search} value={query} onChangeText={setQuery} autoCorrect={false} testID="package-search" />
          {!loading && packages.length === 0 ? <Text style={{ color: palette.muted }}>{fr.stock.empty}</Text> : null}
        </>
      )}
      data={packages}
      keyExtractor={(pkg) => pkg.id}
      renderItem={(pkg) => (
        <Pressable
          accessibilityRole="button"
          onPress={() => open(pkg.id)}
          style={[styles.item, { backgroundColor: palette.surface, borderColor: palette.border }]}
          testID={`package-${pkg.barcode}`}
        >
          <Text style={[styles.code, { color: palette.text }]}>{pkg.barcode}</Text>
          <Text style={{ color: palette.muted }}>{fr.stock.order(pkg.order.number, pkg.order.customer.name)}</Text>
          <Text style={{ color: palette.text }}>{fr.stock.location(pkg.locationCode)}</Text>
          {pkg.local?.kind === 'pending' ? <Text style={{ color: palette.warning }}>{fr.stock.pending(pkg.local.locationCode)}</Text> : null}
        </Pressable>
      )}
    />
  )
}

const styles = StyleSheet.create({
  item: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: 2 },
  code: { fontWeight: '700' },
})
