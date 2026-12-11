import { useRouter } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { useInventories } from '@/depot/flows/useFlows'
import type { InventoryScope } from '@/depot/inventory/repository'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { useReloadOnFocus } from '@/runtime/useReloadOnFocus'
import { ActionRow, Banner, Button, Card, EmptyState, FormSheet, ListRow, ListScreen, spacing, StageBadge, TextField } from '@/ui'

import { ChoiceChip } from '../../driver/ChoiceChip'
import { useDepotAccess, useDepotChoice } from '../DepotPicker'
import { useLocationZones } from './useLocationZones'

const t = fr.depotInventory
const SCOPES: InventoryScope[] = ['depot', 'zone', 'location']

/** Les inventaires de colis du dépôt : en ouvrir un (dépôt, zone ou emplacement), reprendre celui en cours. */
export function InventoryListScreen({ onBack }: { onBack?: () => void }) {
  const router = useRouter()
  const { inventory, locations } = useServices()
  const { runner } = useSync()
  const access = useDepotAccess()
  const { depotId } = useDepotChoice()
  const { data: list, reload } = useInventories(depotId)
  useReloadOnFocus(reload)
  const zones = useLocationZones(depotId)
  const [creating, setCreating] = useState(false)
  const [scope, setScope] = useState<InventoryScope>('depot')
  const [zone, setZone] = useState<string | null>(null)
  const [locationCode, setLocationCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const open = (id: string) => router.push(`/depot/inventory/${id}?depot=${depotId}`)

  async function create() {
    if (depotId === null) return
    let locationId: string | null = null
    if (scope === 'location') {
      const location = await locations.find(depotId, locationCode)
      if (location === null) return setError(t.unknownLocation(locationCode))
      locationId = location.id
    }
    const id = await inventory.open(depotId, scope, scope === 'zone' ? zone : null, locationId)
    setCreating(false)
    runner.syncSoon()
    open(id)
  }

  return (
    <ListScreen
      title={t.title}
      onBack={onBack}
      data={list}
      keyExtractor={(session) => session.id}
      header={access.inventory ? <Button label={t.create} icon="plus" onPress={() => { setError(null); setCreating(true) }} testID="inventory-create" /> : null}
      empty={<EmptyState icon="clipboard" title={t.empty} testID="inventories-empty" />}
      renderItem={(session) => (
        <Card flush>
          <ListRow
            icon="clipboard"
            iconTone={session.problem ? 'danger' : undefined}
            title={session.reference}
            subtitle={t.describe(session.scope, session.zoneCode, session.locationCode)}
            meta={[t.statuses[session.status], session.local ? null : t.progress(session.progress.found.length + session.progress.misplaced.length, session.progress.expected)].filter(Boolean).join(' · ')}
            trailing={session.waiting > 0 ? <StageBadge stage="device" label={t.scans(session.waiting)} /> : null}
            onPress={() => open(session.id)}
            testID={`inventory-${session.reference}`}
          />
        </Card>
      )}
    >
      <FormSheet visible={creating} title={t.createTitle} onClose={() => setCreating(false)}>
        <View style={styles.chips}>
          {SCOPES.map((value) => <ChoiceChip key={value} label={t.scopes[value]} selected={scope === value} onPress={() => setScope(value)} testID={`inventory-scope-${value}`} />)}
        </View>
        {scope === 'zone' ? (
          zones.length === 0 ? <Banner tone="warning" message={t.noZone} /> : (
            <View style={styles.chips}>
              {zones.map((value) => <ChoiceChip key={value} label={value} selected={zone === value} onPress={() => setZone(value)} testID={`inventory-zone-${value}`} />)}
            </View>
          )
        ) : null}
        {scope === 'location' ? <TextField label={t.location} value={locationCode} onChangeText={setLocationCode} autoCapitalize="characters" testID="inventory-location" /> : null}
        {error ? <Banner tone="danger" message={error} testID="inventory-create-error" /> : null}
        <ActionRow>
          <Button label={t.cancel} variant="secondary" onPress={() => setCreating(false)} />
          <Button label={t.open} disabled={(scope === 'zone' && zone === null) || (scope === 'location' && locationCode.trim() === '')} onPress={() => { void create() }} testID="inventory-open" />
        </ActionRow>
      </FormSheet>
    </ListScreen>
  )
}

const styles = StyleSheet.create({ chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm } })
