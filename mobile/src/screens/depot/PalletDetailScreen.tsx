import { useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import type { EntryMode } from '@/depot/entryMode'
import { usePallet } from '@/depot/pallets/usePallets'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { Banner, Button, Card, EmptyState, ListRow, ListScreen, LoadingSkeleton, Screen, spacing, StageBadge, Text, type, usePalette } from '@/ui'

import { CameraScanner } from './CameraScanner'
import { useDepotAccess } from './DepotPicker'
import { ScanDock, type ScanNotice } from './ScanDock'

const t = fr.depotPallets

/**
 * Une palette : son emplacement, son poids, ses colis. Scanner un colis le met sur la palette (il quitte son autre
 * palette) ; en mode placement, le scan lit un emplacement. Tout s'écrit sur l'appareil et part à la synchronisation.
 */
export function PalletDetailScreen({ depotId, id, onBack }: { depotId: string; id: string; onBack?: () => void }) {
  const router = useRouter()
  const { pallets, stock } = useServices()
  const { runner } = useSync()
  const palette = usePalette()
  const access = useDepotAccess()
  const { data, loading, reload } = usePallet(depotId, id)
  const [notice, setNotice] = useState<ScanNotice | null>(null)
  const [placing, setPlacing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [camera, setCamera] = useState(false)
  const after = useCallback(async () => { await reload(); await runner.refresh(); runner.syncSoon() }, [reload, runner])

  if (data === null) {
    return <Screen title={t.title} onBack={onBack}>{loading ? <LoadingSkeleton variant="card" rows={3} /> : <Banner tone="warning" message={t.notFound} testID="pallet-not-found" />}</Screen>
  }
  const { pallet, packages } = data
  // Un geste en attente change le contenu : le poids se recompte avec les colis connus de l'appareil (le volume, le serveur seul le sait).
  const weight = pallet.waiting > 0 ? Math.round(packages.reduce((sum, pkg) => sum + ('weight' in pkg && typeof pkg.weight === 'number' ? pkg.weight : 0), 0) * 1000) / 1000 : pallet.weight

  async function scanned(code: string, mode: EntryMode) {
    if (placing) {
      const location = await stock.repository.findLocation(depotId, code)
      if (location === null) return setNotice({ tone: 'danger', code, message: t.unknownLocation(code) })
      await pallets.commands.store(pallet, location, mode)
      setPlacing(false)
      setNotice({ tone: 'success', code, message: t.placed(location.code), stage: 'device' })
      return after()
    }
    const found = await stock.repository.findPackages(depotId, code)
    if (found.length !== 1) return setNotice({ tone: 'danger', code, message: t.unknownPackage(code) })
    const [pkg] = found
    if (pallet.packageIds.includes(pkg.id)) return setNotice({ tone: 'info', code, message: t.already(code) })
    const from = await pallets.repository.palletOf(depotId, pkg.id)
    await pallets.commands.add(pallet, pkg.id, mode)
    setNotice({ tone: 'success', code, message: from ? t.movedFrom(code, from.reference) : t.added(code), stage: 'device' })
    await after()
  }

  return (
    <ListScreen
      manifest
      title={pallet.reference}
      subtitle={t.location(pallet.locationCode)}
      onBack={onBack}
      data={packages}
      keyExtractor={(pkg) => pkg.id}
      footer={access.pallets ? <ScanDock notice={notice} onCode={(code, mode) => { void scanned(code, mode) }} onCamera={() => setCamera(true)} cameraTestID="pallet-camera" /> : null}
      empty={<EmptyState icon="package" title={t.contentEmpty} testID="pallet-empty" />}
      header={(
        <View style={styles.header}>
          <Text style={[type.label, { color: palette.text }]} testID="pallet-weight">{`${t.packages(pallet.packageIds.length)} · ${pallet.waiting > 0 ? t.weightOnly(weight) : t.weight(pallet.weight, pallet.volume)}`}</Text>
          {pallet.local ? <StageBadge stage="device" label={t.local} /> : null}
          {pallet.waiting > 0 ? <StageBadge stage="device" label={t.waiting(pallet.waiting)} /> : null}
          {pallet.overWeight ? <Banner tone="warning" message={t.overWeight} /> : null}
          {pallet.overVolume ? <Banner tone="warning" message={t.overVolume} /> : null}
          {pallet.problem ? (
            <View style={styles.header}>
              <Banner tone="danger" message={pallet.problem.kind === 'conflict' ? t.conflict(pallet.problem.message) : t.refused(pallet.problem.message)} testID="pallet-problem" />
              <Button label={t.dismiss} size="sm" variant="secondary" inline onPress={() => { void pallets.commands.dismiss(pallet.problem!.operationId).then(after) }} />
            </View>
          ) : null}
          {access.pallets ? (
            <View style={styles.actions}>
              <Button label={placing ? t.cancel : pallet.locationId === null ? t.place : t.move} icon="mapPin" size="sm" variant={placing ? 'secondary' : 'primary'} inline onPress={() => setPlacing((value) => !value)} testID="pallet-place" />
              <Button label={fr.depotLabels.open} icon="file" size="sm" variant="secondary" inline onPress={() => router.push(`/depot/label?kind=pallet&id=${pallet.id}&depot=${depotId}`)} testID="pallet-label" />
              <Button label={fr.depotLabels.open} icon="file" size="sm" variant="secondary" inline onPress={() => router.push(`/depot/label?kind=pallet&id=${pallet.id}&depot=${depotId}`)} testID="pallet-label" />
              <Button label={t.dismantle} icon="close" size="sm" variant="secondary" inline onPress={() => setConfirming(true)} testID="pallet-dismantle" />
            </View>
          ) : null}
          {placing ? <Banner tone="info" message={t.placeScan} testID="pallet-place-hint" /> : null}
          {confirming ? (
            <View style={styles.header}>
              <Banner tone="warning" message={t.dismantleConfirm} testID="pallet-dismantle-confirm" />
              <Button label={t.dismantle} size="sm" inline onPress={() => { void pallets.commands.dismantle(pallet).then(() => { setConfirming(false); runner.syncSoon(); onBack?.() }) }} testID="pallet-dismantle-yes" />
            </View>
          ) : null}
          <Text accessibilityRole="header" style={[type.label, { color: palette.muted }]}>{t.content}</Text>
        </View>
      )}
      renderItem={(pkg) => (
        <Card flush>
          <ListRow
            icon="package"
            title={'barcode' in pkg && pkg.barcode ? pkg.barcode : pkg.id}
            subtitle={'order' in pkg ? [pkg.order.number, pkg.order.customer.name].filter(Boolean).join(' · ') : null}
            trailing={access.pallets ? <Button label={t.remove} size="sm" variant="secondary" inline onPress={() => { void pallets.commands.remove(pallet, pkg.id).then(after) }} testID={`pallet-remove-${pkg.id}`} /> : null}
          />
        </Card>
      )}
    >
      <CameraScanner continuous visible={camera} onCode={(code) => { void scanned(code, 'camera') }} onClose={() => setCamera(false)} />
    </ListScreen>
  )
}

const styles = StyleSheet.create({
  header: { gap: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
})
