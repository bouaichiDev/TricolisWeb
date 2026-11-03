import { useState } from 'react'
import { ActivityIndicator, Text } from 'react-native'

import { statusLabel, useReferentials } from '@/depot/receptions/useReceptions'
import type { TruckLine } from '@/driver/returns/types'
import { useTruck } from '@/driver/returns/useReturns'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { Banner, Button, ListScreen, Screen, usePalette } from '@/ui'

import { CameraScanner } from '../depot/CameraScanner'
import { ScanField } from '../depot/ScanField'
import { SubmitReturnSheet } from './SubmitReturnSheet'
import { truckRowKey, TruckRowItem, truckRows } from './TruckGroups'
import { UnloadSheet } from './UnloadSheet'

const SOURCE = 'order_service_package'

/**
 * Le camion au retour : l'inventaire par groupe, lu sur l'appareil ; chaque
 * scan (ou choix dans la liste) ouvre le déchargement du colis — un code
 * inconnu, en double, déjà déchargé ou hors du camion est signalé sans rien
 * écrire. « Terminer le déchargement » déclare la fin, une fois la tournée
 * partie ; seul le dépôt clôture le retour.
 */
export function TruckScreen({ tourId }: { tourId: string }) {
  const { returns } = useServices()
  const { runner } = useSync()
  const palette = usePalette()
  const referentials = useReferentials()
  const { data: inventory, loading, reload } = useTruck(tourId)
  const [notice, setNotice] = useState<string | null>(null)
  const [unloading, setUnloading] = useState<TruckLine | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [camera, setCamera] = useState(false)

  if (inventory === null) {
    return (
      <Screen title={fr.returns.open}>
        {loading ? <ActivityIndicator accessibilityLabel={fr.returns.loading} /> : <Banner tone="warning" message={fr.returns.notFound} testID="truck-not-found" />}
      </Screen>
    )
  }

  const { tour, codes, step } = inventory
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
    setNotice(found.kind === 'notInTruck' ? fr.returns.scan.notInTruck(code, label(found.line.shown)) : fr.returns.scan[found.kind](code))
  }

  return (
    <ListScreen
      title={fr.returns.title(tour.number)}
      subtitle={fr.tours.resources(tour.driver?.name ?? null, tour.vehicle?.registration ?? null)}
      footer={open && step === 'open' && inventory.departed ? <Button label={fr.returns.submit.open} onPress={() => setSubmitting(true)} testID="return-submit-open" /> : null}
      data={truckRows(inventory)}
      keyExtractor={truckRowKey}
      renderItem={(row) => <TruckRowItem row={row} inventory={inventory} label={label} open={open} onUnload={(line) => { setNotice(null); setUnloading(line) }} />}
      header={(
        <>
          {!codes.known ? <Banner tone="warning" message={fr.returns.notConfigured} testID="returns-not-configured" /> : null}
          {step !== 'open' ? <Banner tone={step === 'closed' ? 'success' : 'info'} message={fr.returns.step[step]} testID="return-step" /> : null}
          {open && step === 'open' && !inventory.departed ? <Banner tone="info" message={fr.returns.submit.notDeparted} testID="return-not-departed" /> : null}
          {inventory.submitRefused !== null ? <Banner tone="danger" message={fr.returns.submitRefused(inventory.submitRefused)} testID="return-refused" /> : null}
          {inventory.lines.length === 0 ? <Text style={{ color: palette.muted }}>{fr.returns.empty}</Text> : null}
          {open ? <ScanField onCode={scanned} /> : null}
          {open ? <Button label={fr.receptions.scanCamera} variant="secondary" onPress={() => setCamera(true)} /> : null}
          {notice ? <Banner tone="danger" message={notice} testID="truck-notice" /> : null}
          {inventory.delivered > 0 ? <Text style={{ color: palette.muted }}>{fr.returns.delivered(inventory.delivered)}</Text> : null}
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
      <CameraScanner visible={camera} onCode={(code) => { setCamera(false); scanned(code) }} onClose={() => setCamera(false)} />
    </ListScreen>
  )
}
