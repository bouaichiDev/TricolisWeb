import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Text } from 'react-native'

import { statusLabel, useReferentials } from '@/depot/receptions/useReceptions'
import { reloadable, reloadCount } from '@/driver/tours/reload'
import { useDriverTour } from '@/driver/tours/useDriverTours'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { storageMessage } from '@/runtime/storageMessage'
import { Banner, Button, ListScreen, Screen, usePalette } from '@/ui'

import { CameraScanner } from '../depot/CameraScanner'
import { ScanField } from '../depot/ScanField'
import { TourLineItem } from '../depot/TourLineItem'
import { DepartSheet } from './DepartSheet'

const SOURCE = 'order_service_package'

/**
 * Charger le camion : chaque scan charge un colis prêt de la tournée (en
 * attente d'envoi, jamais réputé confirmé), le manifeste suit. Un colis déjà
 * chargé, pas prêt, ou d'une autre tournée est signalé sans rien écrire.
 * Valider le chargement envoie le départ (partiel avec motif). La tournée partie,
 * le scan reste ouvert pour un colis pas chargé (refusé parce que le dépôt, hors
 * ligne, ne l'avait pas encore préparé) : une nouvelle opération, le serveur juge.
 * Une tournée en retour seul ne se charge plus : elle mène à son camion.
 */
export function LoadingScreen({ id }: { id: string }) {
  const { driver } = useServices()
  const router = useRouter()
  const { runner } = useSync()
  const palette = usePalette()
  const referentials = useReferentials()
  const { data: tour, loading, reload } = useDriverTour(id)
  const [notice, setNotice] = useState<string | null>(null)
  const [departing, setDeparting] = useState(false)
  const [camera, setCamera] = useState(false)

  if (tour === null) return loading ? null : <Screen title={fr.driver.title}><Banner tone="warning" message={fr.driver.notFound} /></Screen>

  const codes = referentials?.settings.loading as { ready?: string; loaded?: string } | undefined
  const label = (code: string) => statusLabel(referentials, SOURCE, code)
  const started = tour.actualStartAt != null
  const returnOnly = tour.returnOnly === true
  const open = !tour.departing && !started && !returnOnly
  // Le départ suit le cycle de vie de la base : sans transition depuis l'état de la tournée, pas de bouton, un message.
  const target = (referentials?.settings.departure as { target?: string } | undefined)?.target
  const departable = referentials?.transitions.some((edge) => edge.source === 'tour' && edge.from === tour.status && edge.to === target) ?? false
  const toReload = reloadCount(tour, referentials)
  const scanning = open || toReload > 0

  async function afterWrite() {
    await reload()
    await runner.refresh()
    runner.syncSoon()
  }

  async function scanned(code: string) {
    const found = driver.repository.findLines(tour!, code)
    if (found.length > 1) return setNotice(fr.driver.ambiguous(code))
    if (found.length === 0) {
      const elsewhere = await driver.repository.elsewhere(code, tour!.id)
      return setNotice(elsewhere.length > 0 ? fr.driver.otherTour(code, elsewhere) : fr.driver.notInTour(code))
    }
    const [line] = found
    if (line.shown === codes?.loaded) return setNotice(fr.driver.already(code))
    if (!open) {
      if (!reloadable(line, referentials)) return setNotice(fr.reload.notReloadable(code, label(line.shown)))
    } else if (line.shown !== codes?.ready) {
      // Une ligne en conflit se recharge quand le serveur la dit prête (la nouvelle opération tranche le conflit).
      return setNotice(fr.driver.notReadyScan(code))
    }
    setNotice(null)
    await driver.commands.load(tour!, line, codes?.loaded)
    await afterWrite()
  }

  function onScan(code: string) {
    // Disque plein ou base occupée : l'agent doit savoir que ce scan n'est pas enregistré.
    scanned(code).catch((error: unknown) => setNotice(storageMessage(error)))
  }

  return (
    <ListScreen
      title={tour.number}
      subtitle={fr.tours.resources(tour.driver?.name ?? null, tour.vehicle?.registration ?? null)}
      data={tour.lines}
      keyExtractor={(line) => line.id}
      renderItem={(line) => (
        <TourLineItem
          line={line}
          label={label}
          onOpen={() => undefined}
          onKeepServer={async (operationId) => { await driver.commands.keepServerValue(operationId); await afterWrite() }}
          conflictHint={toReload > 0 ? fr.reload.conflictHint : undefined}
        />
      )}
      header={(
        <>
          <Text style={{ color: palette.text, fontWeight: '600' }}>{fr.driver.manifest(tour.manifest.loaded, tour.manifest.total)}</Text>
          {tour.manifest.toLoad > 0 ? <Text style={{ color: palette.text }}>{fr.driver.toLoad(tour.manifest.toLoad)}</Text> : null}
          {tour.manifest.notReady > 0 ? <Text style={{ color: palette.warning }}>{fr.driver.notReady(tour.manifest.notReady)}</Text> : null}
          {tour.manifest.waiting > 0 ? <Text style={{ color: palette.warning }}>{fr.driver.waiting(tour.manifest.waiting)}</Text> : null}
          {returnOnly ? <Banner tone="info" message={fr.driver.returnOnly} testID="tour-return-only" /> : null}
          {tour.departing ? <Banner tone="info" message={fr.driver.departing} /> : null}
          {started ? <Banner tone="info" message={fr.driver.departed} /> : null}
          {toReload > 0 ? <Banner tone="warning" message={fr.reload.open(toReload)} testID="reload-open" /> : null}
          {open && !departable ? <Banner tone="warning" message={fr.driver.notDepartable(statusLabel(referentials, 'tour', tour.status))} testID="not-departable" /> : null}
          {tour.departRefused !== null && !started ? <Banner tone="danger" message={fr.driver.departRefused(tour.departRefused)} testID="depart-refused" /> : null}
          {scanning ? <ScanField onCode={onScan} /> : null}
          {scanning ? <Button label={fr.receptions.scanCamera} variant="secondary" onPress={() => setCamera(true)} /> : null}
          {notice ? <Banner tone="danger" message={notice} testID="scan-notice" /> : null}
        </>
      )}
      footer={returnOnly ? <Button label={fr.returns.open} variant="secondary" onPress={() => router.push(`/driver/truck/${tour.id}`)} testID="open-truck" />
        : open && departable ? <Button label={fr.driver.depart.open} onPress={() => setDeparting(true)} testID="depart-open" />
        : <Button label={fr.driver.stops} variant="secondary" onPress={() => router.push(`/driver/stops/${tour.id}`)} testID="open-stops" />}
    >
      <DepartSheet
        visible={departing}
        missing={tour.manifest.total - tour.manifest.loaded}
        onCancel={() => setDeparting(false)}
        onDepart={async (partial, reason) => {
          await driver.commands.depart(tour, partial, reason)
          setDeparting(false)
          await afterWrite()
        }}
      />
      <CameraScanner visible={camera} onCode={(code) => { setCamera(false); onScan(code) }} onClose={() => setCamera(false)} />
    </ListScreen>
  )
}
