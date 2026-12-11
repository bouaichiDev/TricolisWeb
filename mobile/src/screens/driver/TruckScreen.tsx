import { useRouter } from 'expo-router'
import { useState } from 'react'
import { StyleSheet } from 'react-native'

import { statusLabel, useReferentials } from '@/depot/receptions/useReceptions'
import type { TruckLine } from '@/driver/returns/types'
import { useTruck } from '@/driver/returns/useReturns'
import { isStranded } from '@/driver/tours/custody'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { Banner, Button, EmptyState, ListScreen, LoadingSkeleton, ScanFeedback, Screen, Text, type, usePalette } from '@/ui'

import { ScanBar } from './ScanBar'
import { StatRow, StatTile } from './StatTile'
import { SubmitReturnSheet } from './SubmitReturnSheet'
import { truckRowKey, TruckRowItem, truckRows } from './TruckGroups'
import { UnloadSheet } from './UnloadSheet'

const SOURCE = 'order_service_package'
const counters = fr.driver.ui.counters
const STEP_TONES = { open: 'info', pending: 'warning', submitted: 'info', closed: 'success' } as const

/**
 * Le camion au retour : les compteurs, l'inventaire par groupe, lu sur l'appareil ; chaque
 * scan (ou choix dans la liste) ouvre le déchargement du colis : un code
 * inconnu, en double, déjà déchargé ou hors du camion est signalé sans rien
 * écrire. « Terminer le déchargement » déclare la fin, une fois la tournée
 * partie ; seul le dépôt clôture le retour.
 */
export function TruckScreen({ tourId }: { tourId: string }) {
  const { returns } = useServices()
  const { runner } = useSync()
  const router = useRouter()
  const palette = usePalette()
  const referentials = useReferentials()
  const { data: inventory, loading, reload } = useTruck(tourId)
  const [notice, setNotice] = useState<string | null>(null)
  const [unloading, setUnloading] = useState<TruckLine | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const back = () => router.back()

  if (inventory === null) {
    return (
      <Screen title={fr.returns.open} onBack={back}>
        {loading ? <LoadingSkeleton variant="card" label={fr.returns.loading} /> : <Banner tone="warning" message={fr.returns.notFound} testID="truck-not-found" />}
      </Screen>
    )
  }

  const { tour, codes, step, groups } = inventory
  const open = codes.known && step !== 'closed'
  const label = (code: string) => statusLabel(referentials, SOURCE, code)

  async function afterWrite() {
    await reload()
    await runner.refresh()
    runner.syncSoon()
  }

  function scanned(code: string) {
    const found = returns.repository.find(inventory!, code)
    if (found.kind === 'ok') {
      setNotice(null)
      return setUnloading(found.line)
    }
    if (found.kind === 'notInTruck' && isStranded(found.line)) return setNotice(fr.driver.ui.custody.strandedTruck(code))
    setNotice(found.kind === 'notInTruck' ? fr.returns.scan.notInTruck(code, label(found.line.shown)) : fr.returns.scan[found.kind](code))
  }

  return (
    <ListScreen
      manifest
      title={fr.returns.title(tour.number)}
      subtitle={fr.tours.resources(tour.driver?.name ?? null, tour.vehicle?.registration ?? null)}
      onBack={back}
      footer={open || notice ? (
        <>
          {notice ? <ScanFeedback tone="danger" title={notice} testID="truck-notice" /> : null}
          {open ? <ScanBar onCode={scanned} cameraTestID="truck-camera" /> : null}
          {open && step === 'open' && inventory.departed ? <Button label={fr.returns.submit.open} icon="checkCircle" onPress={() => setSubmitting(true)} testID="return-submit-open" /> : null}
        </>
      ) : undefined}
      data={truckRows(inventory)}
      keyExtractor={truckRowKey}
      renderItem={(row) => <TruckRowItem row={row} inventory={inventory} label={label} referentials={referentials} open={open} onUnload={(line) => { setNotice(null); setUnloading(line) }} />}
      empty={<EmptyState icon="truck" title={fr.returns.empty} />}
      header={(
        <>
          {!codes.known ? <Banner tone="warning" message={fr.returns.notConfigured} testID="returns-not-configured" /> : null}
          {step !== 'open' ? <Banner tone={STEP_TONES[step]} message={fr.returns.step[step]} testID="return-step" /> : null}
          {open && step === 'open' && !inventory.departed ? <Banner tone="info" message={fr.returns.submit.notDeparted} testID="return-not-departed" /> : null}
          {inventory.submitRefused !== null ? <Banner tone="danger" message={fr.returns.submitRefused(inventory.submitRefused)} testID="return-refused" /> : null}
          {inventory.lines.length > 0 ? (
            <StatRow>
              {tour.returnOnly === true ? null : <StatTile label={counters.toDeliver} value={groups.toDeliver.length} icon="package" testID="truck-count-deliver" />}
              <StatTile label={counters.toReturn} value={groups.toReturn.length} icon="undo" tone={groups.toReturn.length > 0 ? 'warning' : 'neutral'} testID="truck-count-return" />
              <StatTile label={counters.exceptions} value={groups.exceptions.length} icon="alert" tone={groups.exceptions.length > 0 ? 'danger' : 'neutral'} testID="truck-count-exceptions" />
              <StatTile label={counters.unloaded} value={groups.unloaded.length} icon="packageCheck" testID="truck-count-unloaded" />
            </StatRow>
          ) : null}
          {inventory.delivered > 0 ? <Text style={[styles.note, { color: palette.muted }]}>{fr.returns.delivered(inventory.delivered)}</Text> : null}
        </>
      )}
    >
      <UnloadSheet
        line={unloading}
        conditions={codes.conditions}
        onClose={() => setUnloading(null)}
        onSave={async (input) => {
          await returns.commands.unload(inventory, unloading!, input)
          await afterWrite()
        }}
      />
      <SubmitReturnSheet
        visible={submitting}
        remaining={inventory.remaining}
        refused={inventory.submitRefused}
        label={label}
        onCancel={() => setSubmitting(false)}
        onSubmit={async (reason) => {
          await returns.commands.submit(inventory, reason)
          setSubmitting(false)
          await afterWrite()
        }}
      />
    </ListScreen>
  )
}

const styles = StyleSheet.create({
  note: { ...type.small },
})
