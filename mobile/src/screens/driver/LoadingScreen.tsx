import { useRouter } from 'expo-router'
import { useState } from 'react'

import { statusLabel, useReferentials } from '@/depot/receptions/useReceptions'
import { loadVerdict, transferCount } from '@/driver/tours/loadScan'
import { reloadCount } from '@/driver/tours/reload'
import { useDriverTour } from '@/driver/tours/useDriverTours'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { storageMessage } from '@/runtime/storageMessage'
import { Banner, Button, ListScreen, LoadingSkeleton, ScanFeedback, Screen } from '@/ui'

import { DepartSheet } from './DepartSheet'
import { LoadingHeader } from './LoadingHeader'
import { LoadLine } from './LoadLine'
import { RECENT_LIMIT, type RecentScan, RecentScans } from './RecentScans'
import { ScanBar } from './ScanBar'

const SOURCE = 'order_service_package'
const custodyText = fr.driver.ui.custody
const loadText = fr.driver.ui.load

/**
 * Charger le camion : chaque scan charge un colis prêt de la tournée (en
 * attente d'envoi, jamais réputé confirmé), le manifeste suit. Un colis déjà
 * chargé, pas prêt, ou d'une autre tournée est signalé sans rien écrire.
 * Valider le chargement envoie le départ (partiel avec motif). La tournée partie,
 * le scan reste ouvert pour un colis pas chargé (refusé parce que le dépôt, hors
 * ligne, ne l'avait pas encore préparé) ou à reprendre du chauffeur précédent, même
 * camion (`custody`) : une nouvelle opération, le serveur juge. Un colis resté chez le
 * précédent ne s'écrit jamais. Une tournée en retour seul mène à son camion.
 */
export function LoadingScreen({ id }: { id: string }) {
  const { driver } = useServices()
  const router = useRouter()
  const { runner } = useSync()
  const referentials = useReferentials()
  const { data: tour, loading, reload } = useDriverTour(id)
  const [notice, setNotice] = useState<string | null>(null)
  const [written, setWritten] = useState<{ code: string; transfer: boolean } | null>(null)
  const [recent, setRecent] = useState<RecentScan[]>([])
  const [departing, setDeparting] = useState(false)
  const back = () => router.back()

  if (tour === null) {
    return (
      <Screen title={fr.driver.title} onBack={back}>
        {loading ? <LoadingSkeleton variant="card" label={fr.driver.ui.loading} /> : <Banner tone="warning" message={fr.driver.notFound} />}
      </Screen>
    )
  }

  const codes = referentials?.settings.loading as { ready?: string; loaded?: string } | undefined
  const label = (code: string) => statusLabel(referentials, SOURCE, code)
  const started = tour.actualStartAt != null
  const returnOnly = tour.returnOnly === true
  const open = !tour.departing && !started && !returnOnly
  // Le départ suit le cycle de vie de la base : sans transition depuis l'état de la tournée, pas de bouton, un message.
  const target = (referentials?.settings.departure as { target?: string } | undefined)?.target
  const departable = referentials?.transitions.some((edge) => edge.source === 'tour' && edge.from === tour.status && edge.to === target) ?? false
  const toReload = reloadCount(tour, referentials)
  const transfers = transferCount(tour, referentials)
  const scanning = open || toReload > 0 || transfers > 0
  const remember = (scan: Omit<RecentScan, 'key'>) => setRecent((current) => [{ ...scan, key: `${Date.now()}-${scan.code}` }, ...current].slice(0, RECENT_LIMIT))

  function refuse(code: string, message: string) {
    setWritten(null)
    setNotice(message)
    remember({ code, note: message })
  }

  async function afterWrite() {
    await reload()
    await runner.refresh()
    runner.syncSoon()
  }

  async function scanned(code: string) {
    const found = driver.repository.findLines(tour!, code)
    if (found.length > 1) return refuse(code, fr.driver.ambiguous(code))
    if (found.length === 0) {
      const elsewhere = await driver.repository.elsewhere(code, tour!.id)
      return refuse(code, elsewhere.length > 0 ? fr.driver.otherTour(code, elsewhere) : fr.driver.notInTour(code))
    }
    const [line] = found
    const verdict = loadVerdict(line, { open, codes, referentials })
    if (verdict === 'stranded') return refuse(code, custodyText.strandedScan(code))
    if (verdict === 'already') return refuse(code, fr.driver.already(code))
    if (verdict === 'notReloadable') return refuse(code, fr.reload.notReloadable(code, label(line.shown)))
    if (verdict === 'notReady') return refuse(code, fr.driver.notReadyScan(code))
    setNotice(null)
    await driver.commands.load(tour!, line, codes?.loaded)
    setWritten({ code, transfer: verdict === 'transfer' })
    remember({ code, lineId: line.id })
    await afterWrite()
  }

  function onScan(code: string) {
    // Disque plein ou base occupée : l'agent doit savoir que ce scan n'est pas enregistré.
    scanned(code).catch((error: unknown) => { setWritten(null); setNotice(storageMessage(error)) })
  }

  const feedback = notice
    ? <ScanFeedback tone="danger" title={notice} testID="scan-notice" />
    : written ? <ScanFeedback tone="info" title={written.transfer ? loadText.transferred : loadText.written} code={written.code} detail={loadText.writtenDetail} testID="scan-feedback" /> : null

  function stageOf(lineId: string) {
    const local = tour!.lines.find((line) => line.id === lineId)?.local
    if (local?.kind === 'pending') return 'device' as const
    return local?.kind === 'conflict' || local?.kind === 'rejected' ? 'refused' as const : 'server' as const
  }

  return (
    <ListScreen
      manifest
      title={tour.number}
      subtitle={fr.tours.resources(tour.driver?.name ?? null, tour.vehicle?.registration ?? null)}
      onBack={back}
      data={tour.lines}
      keyExtractor={(line) => line.id}
      renderItem={(line) => (
        <LoadLine
          line={line}
          label={label}
          referentials={referentials}
          onKeepServer={async (operationId) => { await driver.commands.keepServerValue(operationId); await afterWrite() }}
          conflictHint={toReload > 0 ? fr.reload.conflictHint : undefined}
        />
      )}
      header={(
        <>
          <LoadingHeader tour={tour} referentials={referentials} />
          {returnOnly ? <Banner tone="info" message={fr.driver.returnOnly} testID="tour-return-only" /> : null}
          {tour.departing ? <Banner tone="warning" message={fr.driver.departing} /> : null}
          {started ? <Banner tone="info" message={fr.driver.departed} /> : null}
          {toReload > 0 ? <Banner tone="warning" message={fr.reload.open(toReload)} testID="reload-open" /> : null}
          {transfers > 0 ? <Banner tone="info" message={custodyText.transfers(transfers)} testID="transfer-open" /> : null}
          {open && !departable ? <Banner tone="warning" message={fr.driver.notDepartable(statusLabel(referentials, 'tour', tour.status))} testID="not-departable" /> : null}
          {tour.departRefused !== null && !started ? <Banner tone="danger" message={fr.driver.departRefused(tour.departRefused)} testID="depart-refused" /> : null}
          <RecentScans scans={recent} stageOf={stageOf} />
        </>
      )}
      footer={(
        <>
          {feedback}
          {scanning ? <ScanBar onCode={onScan} cameraTestID="loading-camera" continuous overlay={feedback} /> : null}
          {returnOnly ? <Button label={fr.returns.open} icon="truck" variant="secondary" onPress={() => router.push(`/driver/truck/${tour.id}`)} testID="open-truck" />
            : open && departable ? <Button label={fr.driver.depart.open} icon="truck" onPress={() => setDeparting(true)} testID="depart-open" />
            : <Button label={fr.driver.stops} icon="route" variant={started || tour.departing ? 'primary' : 'secondary'} onPress={() => router.push(`/driver/stops/${tour.id}`)} testID="open-stops" />}
        </>
      )}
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
    </ListScreen>
  )
}
