import { useRouter } from 'expo-router'
import { useCallback, useState } from 'react'

import type { EntryMode } from '@/depot/entryMode'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { useDeviceQuery } from '@/runtime/useDeviceQuery'
import { Banner, Button, Card, EmptyState, ListRow, ListScreen, LoadingSkeleton, Screen } from '@/ui'

import { CameraScanner } from './CameraScanner'
import { useDepotAccess } from './DepotPicker'
import { LocationFormSheet } from './LocationFormSheet'
import { ScanDock, type ScanNotice } from './ScanDock'

const t = fr.depotLocations

/**
 * Un emplacement : ses palettes et ses colis ; scanner un colis l'y place, scanner une palette l'y place avec ses colis.
 * Un colis posé sur une palette ne se place pas seul : l'écran le dit et propose la palette.
 */
export function LocationDetailScreen({ depotId, id, onBack }: { depotId: string; id: string; onBack?: () => void }) {
  const router = useRouter()
  const { locations, pallets, stock } = useServices()
  const { runner } = useSync()
  const access = useDepotAccess()
  const [notice, setNotice] = useState<ScanNotice | null>(null)
  const [editing, setEditing] = useState(false)
  const [camera, setCamera] = useState(false)
  const read = useCallback(async () => {
    const location = (await locations.list(depotId)).find((row) => row.id === id) ?? null
    if (location === null) return null
    const here = (await pallets.repository.list(depotId)).filter((pallet) => pallet.locationId === id)
    const onPallets = new Set(here.flatMap((pallet) => pallet.packageIds))
    return { location, pallets: here, packages: (await locations.packagesAt(depotId, id)).filter((pkg) => !onPallets.has(pkg.id)) }
  }, [locations, pallets, depotId, id])
  const { data, loading, reload } = useDeviceQuery(read, null)
  const after = useCallback(async () => { await reload(); await runner.refresh(); runner.syncSoon() }, [reload, runner])

  if (data === null) return <Screen title={t.title} onBack={onBack}>{loading ? <LoadingSkeleton variant="card" rows={3} /> : <Banner tone="warning" message={t.notFound} testID="location-not-found" />}</Screen>
  const { location } = data

  async function scanned(code: string, mode: EntryMode) {
    const pallet = await pallets.repository.findByReference(depotId, code)
    if (pallet !== null) {
      await pallets.commands.store(pallet, location, mode)
      setNotice({ tone: 'success', code, message: t.placedPallet(pallet.reference, location.code), stage: 'device' })
      return after()
    }
    const [pkg, ...others] = await stock.repository.findPackages(depotId, code)
    if (pkg === undefined || others.length > 0) return setNotice({ tone: 'danger', code, message: t.unknownCode(code) })
    const carrier = await pallets.repository.palletOf(depotId, pkg.id)
    if (carrier !== null) return setNotice({ tone: 'warning', code, message: t.onPallet(code, carrier.reference) })
    await stock.commands.store(depotId, pkg, location, mode)
    setNotice({ tone: 'success', code, message: t.placedPackage(code, location.code), stage: 'device' })
    await after()
  }

  const rows = [...data.pallets.map((pallet) => ({ key: pallet.id, kind: 'pallet' as const, pallet })), ...data.packages.map((pkg) => ({ key: pkg.id, kind: 'package' as const, pkg }))]

  return (
    <ListScreen
      title={location.code}
      subtitle={t.where([location.zone, location.aisle as string | null, location.rack as string | null, location.level as string | null])}
      onBack={onBack}
      data={rows}
      keyExtractor={(row) => row.key}
      header={(
        <>
          {location.problem ? <Banner tone="danger" message={t.refused(location.problem)} testID="location-problem" /> : null}
          <Button label={fr.depotLabels.open} icon="file" size="sm" variant="secondary" inline onPress={() => router.push(`/depot/label?kind=location&id=${location.id}&depot=${depotId}`)} testID="location-label" />
          {access.locationsUpdate ? <Button label={t.edit} icon="clipboard" size="sm" variant="secondary" inline onPress={() => setEditing(true)} testID="location-edit" /> : null}
          <Banner tone="info" message={`${t.pallets(data.pallets.length)} · ${t.packages(data.packages.length + data.pallets.reduce((sum, pallet) => sum + pallet.packageIds.length, 0))}`} testID="location-content" />
        </>
      )}
      footer={access.store || access.pallets ? <ScanDock notice={notice} onCode={(code, mode) => { void scanned(code, mode) }} onCamera={() => setCamera(true)} cameraTestID="location-camera" /> : null}
      empty={<EmptyState icon="mapPin" title={t.contentEmpty} testID="location-empty" />}
      renderItem={(row) => (
        <Card flush>
          {row.kind === 'pallet'
            ? <ListRow icon="boxes" title={row.pallet.reference} subtitle={fr.depotPallets.packages(row.pallet.packageIds.length)} testID={`location-pallet-${row.pallet.reference}`} />
            : <ListRow icon="package" title={row.pkg.barcode ?? row.pkg.id} subtitle={[row.pkg.order.number, row.pkg.order.customer.name].filter(Boolean).join(' · ') || null} testID={`location-package-${row.pkg.barcode ?? row.pkg.id}`} />}
        </Card>
      )}
    >
      <LocationFormSheet key={editing ? 'open' : 'closed'} visible={editing} location={location} onClose={() => setEditing(false)}
        onSave={async (input) => { await locations.save(depotId, input, location.id); await after() }} />
      <CameraScanner continuous visible={camera} onCode={(code) => { void scanned(code, 'camera') }} onClose={() => setCamera(false)} />
    </ListScreen>
  )
}
