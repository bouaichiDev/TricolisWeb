import { useCallback, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { usePickup } from '@/depot/flows/useFlows'
import type { HandoverInput, PickupPackage } from '@/depot/pickups/types'
import { matchesCode } from '@/offline/codes'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { Banner, Button, Card, EmptyState, ListRow, ListScreen, LoadingSkeleton, Screen, spacing, StageBadge, Text, type, usePalette } from '@/ui'

import { CameraScanner } from '../CameraScanner'
import { useDepotAccess } from '../DepotPicker'
import { ScanDock, type ScanNotice } from '../ScanDock'
import { HandoverSheet } from './HandoverSheet'

const t = fr.depotPickups

/**
 * Un retrait au dépôt : l'agent scanne chaque colis remis (un colis d'un autre retrait n'est jamais associé), puis
 * saisit la remise (bénéficiaire, pièce réduite, signature). Les colis non scannés partent en manquants, avec un motif.
 */
export function PickupScreen({ depotId, id, initialCode, onBack }: { depotId: string; id: string; initialCode?: string; onBack?: () => void }) {
  const { pickups } = useServices()
  const { runner } = useSync()
  const palette = usePalette()
  const access = useDepotAccess()
  const { data: pickup, loading, reload } = usePickup(depotId, id)
  const [scanned, setScanned] = useState<string[]>([])
  const [notice, setNotice] = useState<ScanNotice | null>(null)
  const [camera, setCamera] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [seeded, setSeeded] = useState(false)
  const after = useCallback(async () => { await reload(); await runner.refresh(); runner.syncSoon() }, [reload, runner])

  if (pickup === null) {
    return <Screen title={t.title} onBack={onBack}>{loading ? <LoadingSkeleton variant="card" rows={3} /> : <Banner tone="warning" message={t.notFound(id)} />}</Screen>
  }

  function scan(code: string) {
    const pkg = pickup!.packages.find((candidate) => matchesCode(candidate, code))
    if (pkg === undefined) return setNotice({ tone: 'danger', code, message: t.notInPickup(code) })
    if (pkg.handedOver) return setNotice({ tone: 'info', code, message: t.handed })
    if (!pkg.atDepot) return setNotice({ tone: 'danger', code, message: t.notHere(code) })
    if (scanned.includes(pkg.servicePackageId)) return setNotice({ tone: 'info', code, message: t.already(code) })
    setScanned((current) => [...current, pkg.servicePackageId])
    setNotice({ tone: 'success', code, message: t.scannedOk(code) })
  }
  // Ouvert depuis le scan d'un colis : ce colis compte déjà.
  if (!seeded && initialCode) { setSeeded(true); scan(initialCode) }

  async function save(input: Omit<HandoverInput, 'handed'>) {
    await pickups.handOver(depotId, pickup!, { ...input, handed: scanned })
    setScanned([])
    setNotice({ tone: 'success', message: t.done, stage: 'device' })
    await after()
  }

  const state = (pkg: PickupPackage) => (pkg.handedOver ? t.handed : scanned.includes(pkg.servicePackageId) ? t.scanned : pkg.atDepot ? t.toScan : t.absent)

  return (
    <ListScreen
      manifest
      title={pickup.orderNumber ?? t.title}
      subtitle={[pickup.customerName, pickup.serviceName].filter(Boolean).join(' · ')}
      onBack={onBack}
      data={pickup.packages}
      keyExtractor={(pkg) => pkg.servicePackageId}
      footer={access.pickups && pickup.remaining.length > 0 ? <ScanDock notice={notice} onCode={(code) => scan(code)} onCamera={() => setCamera(true)} cameraTestID="pickup-camera" /> : null}
      empty={<EmptyState icon="package" title={t.empty} />}
      header={(
        <View style={styles.header}>
          <Text style={[type.label, { color: palette.text }]}>{t.contact(pickup.contactName)}</Text>
          <Text style={[type.label, { color: palette.muted }]} testID="pickup-remaining">{t.remaining(pickup.remaining.length, pickup.packages.length)}</Text>
          {pickup.waiting ? <StageBadge stage="device" label={t.waiting} /> : null}
          {pickup.problem ? (
            <View style={styles.header}>
              <Banner tone="danger" message={t.refused(pickup.problem.message)} testID="pickup-problem" />
              <Button label={t.dismiss} size="sm" variant="secondary" inline onPress={() => { void pickups.dismiss(pickup.problem!.operationId).then(after) }} />
            </View>
          ) : null}
          {access.pickups && scanned.length > 0 ? <Button label={t.handOver(scanned.length)} icon="signature" onPress={() => setSheet(true)} testID="pickup-handover" /> : null}
        </View>
      )}
      renderItem={(pkg) => (
        <Card flush>
          <ListRow
            icon="package"
            iconTone={pkg.handedOver || scanned.includes(pkg.servicePackageId) ? 'success' : pkg.atDepot ? undefined : 'warning'}
            title={pkg.barcode ?? pkg.packageId}
            subtitle={t.where(pkg.locationCode, pkg.palletReference)}
            meta={state(pkg)}
            testID={`pickup-package-${pkg.barcode}`}
          />
        </Card>
      )}
    >
      <CameraScanner continuous visible={camera} onCode={(code) => scan(code)} onClose={() => setCamera(false)} />
      <HandoverSheet visible={sheet} missing={pickup.remaining.length - scanned.length} onSave={save} onClose={() => setSheet(false)} />
    </ListScreen>
  )
}

const styles = StyleSheet.create({ header: { gap: spacing.sm } })
