import { useEffect, useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import type { EntryMode } from '@/depot/entryMode'
import { useReferentials } from '@/depot/receptions/useReceptions'
import { isTemporaryLocation, temporaryLabel } from '@/depot/stock/temporary'
import type { PackageView, StockLocationRow } from '@/depot/stock/types'
import { useStoredPackages } from '@/depot/stock/useStock'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { storageMessage } from '@/runtime/storageMessage'
import { Button, Card, EmptyState, Icon, ListScreen, PackageCard, ScanResult, spacing, StageBadge, StatusBadge, Text, type, usePalette } from '@/ui'

import { CameraScanner } from './CameraScanner'
import { ScanDock, type ScanNotice } from './ScanDock'

const t = fr.depot.store

/** Où en est un rangement de cette session : jamais vert ici, le dépôt ne l'a pas encore confirmé. */
function Stage({ pkg }: { pkg: PackageView | null | undefined }) {
  if (pkg === undefined || pkg?.local?.kind === 'pending') return <StageBadge stage="device" label={fr.receptions.pendingBadge} />
  if (pkg === null) return null
  if (pkg.local?.kind === 'conflict') return <StatusBadge tone="warning" icon="alert" label={t.conflict} />
  if (pkg.local?.kind === 'rejected') return <StatusBadge tone="danger" icon="alertCircle" label={t.refused(pkg.local.message)} />
  return <StageBadge stage="server" />
}

interface StoreProps {
  depotId: string
  /** Un emplacement venu du scanner : la destination est déjà choisie. */
  initialLocation?: string
  onBack?: () => void
}

/**
 * Ranger au dépôt : on scanne l'emplacement, puis les colis à la suite, sans
 * toucher l'écran. Scanner un autre emplacement change de destination. Chaque
 * colis part en opération `package.store` (hors ligne compris).
 */
export function StoreScreen({ depotId, initialLocation, onBack }: StoreProps) {
  const { stock } = useServices()
  const { runner } = useSync()
  const palette = usePalette()
  const referentials = useReferentials()
  const [location, setLocation] = useState<StockLocationRow | null>(null)
  const [notice, setNotice] = useState<ScanNotice | null>(null)
  const [stored, setStored] = useState<{ id: string; code: string; locationCode: string }[]>([])
  const [camera, setCamera] = useState(false)
  const ids = useMemo(() => stored.map((entry) => entry.id), [stored])
  const { data: packages } = useStoredPackages(depotId, ids)
  const temporary = location !== null && isTemporaryLocation(referentials, location)
  const waiting = stored.filter((entry) => !packages.has(entry.id) || packages.get(entry.id)?.local?.kind === 'pending').length

  useEffect(() => {
    if (!initialLocation) return
    void stock.repository.findLocation(depotId, initialLocation).then((place) => { if (place !== null) setLocation(place) })
  }, [stock, depotId, initialLocation])

  async function scanned(code: string, entryMode: EntryMode) {
    const place = await stock.repository.findLocation(depotId, code)
    if (place !== null || location === null) {
      setLocation(place ?? location)
      setNotice(place === null ? { tone: 'danger', title: t.unknownTitle, code, message: fr.stock.store.unknownLocation(code) } : null)
      return
    }

    const found = await stock.repository.findPackages(depotId, code)
    if (found.length !== 1) return setNotice({ tone: 'danger', title: fr.depot.tour.unknownTitle, code, message: found.length === 0 ? fr.stock.notInDepot(code) : fr.stock.store.ambiguous(code) })
    const pkg = found[0]
    const shown = pkg.barcode ?? code

    const current = pkg.local?.kind === 'pending' ? pkg.local.locationId : pkg.locationId
    if (current === location.id) return setNotice({ tone: 'warning', title: t.alreadyTitle, code: shown, message: fr.stock.store.already(shown) })

    await stock.commands.store(depotId, pkg, location, entryMode)
    setStored((entries) => [{ id: pkg.id, code: pkg.barcode ?? pkg.id, locationCode: location.code }, ...entries.filter((known) => known.id !== pkg.id)])
    setNotice({ tone: 'info', title: t.stored(location.code), code: shown, stage: 'device' })
    await runner.refresh()
    runner.syncSoon()
  }

  function onScan(code: string, entryMode: EntryMode = 'manual') {
    // Disque plein ou base occupée : l'agent doit savoir que ce rangement n'est pas enregistré.
    scanned(code, entryMode).catch((error: unknown) => setNotice({ tone: 'danger', code, message: storageMessage(error) }))
  }

  return (
    <ListScreen
      manifest
      title={fr.stock.store.title}
      onBack={onBack}
      footer={(
        <>
          <ScanDock notice={notice} onCode={onScan} onCamera={() => setCamera(true)} cameraTestID="store-camera" />
          {location !== null ? <Button label={fr.stock.store.change} icon="mapPin" size="sm" variant="secondary" onPress={() => setLocation(null)} testID="change-location" /> : null}
        </>
      )}
      header={(
        <>
          <Card tone={location === null ? 'neutral' : 'info'} testID="store-destination">
            <View style={styles.destination}>
              <Icon name="mapPin" size={24} color={location === null ? palette.muted : palette.primary} />
              <Text style={[styles.instruction, { color: palette.text }]}>{location === null ? fr.stock.store.scanLocation : fr.stock.store.location(location.code)}</Text>
            </View>
            {temporary ? (
              <View style={styles.temporary}>
                <StatusBadge tone="warning" icon="clock" label={temporaryLabel(referentials, location)} testID="store-temporary" />
                <Text style={[styles.hint, { color: palette.muted }]}>{t.temporaryHint}</Text>
              </View>
            ) : null}
          </Card>
          {waiting > 0 ? <StageBadge stage="device" label={fr.stock.store.queued(waiting)} /> : null}
        </>
      )}
      empty={location === null ? null : <EmptyState icon="boxes" title={fr.depot.scan.hint} testID="store-empty" />}
      data={stored}
      keyExtractor={(entry) => entry.id}
      renderItem={(entry) => (
        <PackageCard barcode={entry.code} subtitle={fr.stock.location(entry.locationCode)} testID={`stored-${entry.code}`}><Stage pkg={packages.get(entry.id)} /></PackageCard>
      )}
    >
      <CameraScanner continuous visible={camera} onCode={onScan} onClose={() => setCamera(false)} overlay={notice ? <ScanResult {...notice} /> : null} />
    </ListScreen>
  )
}

const styles = StyleSheet.create({
  destination: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  instruction: { ...type.heading, flexShrink: 1 },
  temporary: { gap: spacing.xs, marginTop: spacing.sm, alignItems: 'flex-start' },
  hint: { ...type.small },
})
