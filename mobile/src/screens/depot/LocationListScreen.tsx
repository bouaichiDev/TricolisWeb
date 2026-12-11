import { useRouter } from 'expo-router'
import { useCallback, useState } from 'react'

import type { EntryMode } from '@/depot/entryMode'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { useDeviceQuery } from '@/runtime/useDeviceQuery'
import { Button, Card, EmptyState, ListRow, ListScreen, StageBadge, TextField } from '@/ui'

import { useDepotAccess, useDepotChoice } from './DepotPicker'
import { LocationFormSheet } from './LocationFormSheet'
import { ScanDock, type ScanNotice } from './ScanDock'

const t = fr.depotLocations

/** Les emplacements du dépôt : chercher (code, zone, allée), scanner pour ouvrir, créer (hors ligne compris). */
export function LocationListScreen({ onBack }: { onBack?: () => void }) {
  const router = useRouter()
  const { locations } = useServices()
  const { runner } = useSync()
  const access = useDepotAccess()
  const { depotId } = useDepotChoice()
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const [notice, setNotice] = useState<ScanNotice | null>(null)
  const read = useCallback(async () => (depotId === null ? [] : locations.list(depotId, search)), [locations, depotId, search])
  const { data: list, reload } = useDeviceQuery(read, [])
  const open = (id: string) => router.push(`/depot/locations/${id}?depot=${depotId}`)

  async function scanned(code: string, _mode: EntryMode) {
    if (depotId === null) return
    const found = await locations.find(depotId, code)
    return found ? open(found.id) : setNotice({ tone: 'warning', code, message: t.unknown(code) })
  }

  return (
    <ListScreen
      title={t.title}
      onBack={onBack}
      data={list}
      keyExtractor={(location) => location.id}
      header={(
        <>
          <TextField label={t.search} value={search} onChangeText={setSearch} icon="search" testID="locations-search" />
          {access.locationsCreate ? <Button label={t.create} icon="plus" onPress={() => setCreating(true)} testID="location-create" /> : null}
        </>
      )}
      footer={<ScanDock notice={notice} onCode={(code, mode) => { void scanned(code, mode) }} />}
      empty={<EmptyState icon="mapPin" title={t.empty} testID="locations-empty" />}
      renderItem={(location) => (
        <Card flush>
          <ListRow
            icon="mapPin"
            iconTone={location.problem ? 'danger' : undefined}
            title={location.code}
            subtitle={t.where([location.zone, location.aisle as string | null, location.rack as string | null, location.level as string | null])}
            meta={location.problem ? t.refused(location.problem) : location.status === 'temporary' ? t.temporary : null}
            trailing={location.waiting ? <StageBadge stage="device" label={t.waiting} /> : null}
            onPress={() => open(location.id)}
            testID={`location-${location.code}`}
          />
        </Card>
      )}
    >
      {depotId !== null ? (
        <LocationFormSheet key={creating ? 'open' : 'closed'} visible={creating} location={null} onClose={() => setCreating(false)}
          onSave={async (input) => { const id = await locations.save(depotId, input); runner.syncSoon(); await reload(); open(id) }} />
      ) : null}
    </ListScreen>
  )
}
