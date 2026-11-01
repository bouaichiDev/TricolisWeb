import { useState } from 'react'
import { ActivityIndicator, Text } from 'react-native'

import { statusLabel, useReferentials } from '@/depot/receptions/useReceptions'
import { closeBlock, closeReport } from '@/depot/returns/reconcile'
import type { ReturnLineView } from '@/depot/returns/types'
import { useDepotReturn } from '@/depot/returns/useDepotReturns'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { Banner, Button, Screen, usePalette } from '@/ui'

import { CameraScanner } from './CameraScanner'
import { CloseReturnSheet } from './CloseReturnSheet'
import { ConfirmReturnSheet } from './ConfirmReturnSheet'
import { ReturnGroups } from './ReturnGroups'
import { ScanField } from './ScanField'

const SOURCE = 'order_service_package'
const t = fr.depotReturns

/**
 * Le retour d'une tournée au dépôt : chaque scan (ou choix dans la liste)
 * ouvre la confirmation du colis — un code inconnu, en double, déjà confirmé
 * ou pas attendu est signalé sans rien écrire. « Clôturer le retour », quand le
 * serveur la dit possible, montre les écarts et envoie la clôture après les
 * confirmations en attente. Un retour clôturé encore servi garde ses colis
 * manquants à confirmer, sans nouvelle clôture.
 */
export function ReturnDetailScreen({ tourId }: { tourId: string }) {
  const { depotReturns } = useServices()
  const { runner } = useSync()
  const palette = usePalette()
  const referentials = useReferentials()
  const { view, loading, error, reload } = useDepotReturn(tourId)
  const [notice, setNotice] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<ReturnLineView | null>(null)
  const [closing, setClosing] = useState(false)
  const [camera, setCamera] = useState(false)

  if (view === null) {
    return (
      <Screen title={t.title}>
        {loading ? <ActivityIndicator accessibilityLabel={t.loading} testID="return-loading" /> : null}
        {!loading && error !== null ? <Banner tone="danger" message={t.readFailed(error)} testID="return-error" /> : null}
        {!loading && error === null ? <Banner tone="warning" message={t.notFound} testID="return-not-found" /> : null}
      </Screen>
    )
  }

  const { codes, step } = view
  const open = codes.known && step === 'open'
  const scanning = open || (codes.known && view.closedWithMissing)
  const blocked = closeBlock(view)
  const label = (code: string) => statusLabel(referentials, SOURCE, code)

  async function afterWrite() {
    await reload()
    await runner.refresh()
    void runner.sync()
  }

  async function scanned(code: string) {
    const found = depotReturns.repository.find(view!, code)
    if (found.kind === 'ok') {
      setNotice(null)
      return setConfirming(found.line)
    }
    if (found.kind === 'unknown') {
      const elsewhere = await depotReturns.repository.elsewhere(view!.depotId, code, view!.id)
      return setNotice(elsewhere.length > 0 ? t.scan.otherTour(code, elsewhere) : t.scan.unknown(code))
    }
    setNotice(found.kind === 'notExpected' ? t.scan.notExpected(code, label(found.line.status)) : t.scan[found.kind](code))
  }

  return (
    <Screen
      title={view.tourNumber}
      subtitle={t.resources(view.driverName, view.vehicle)}
      footer={open && blocked === null ? <Button label={t.close.open} onPress={() => setClosing(true)} testID="return-close-open" /> : null}
    >
      {!codes.known ? <Banner tone="warning" message={t.notConfigured} testID="return-not-configured" /> : null}
      <Text style={{ color: view.submittedAt !== null ? palette.success : palette.warning }} testID="return-driver-step">
        {view.submittedAt !== null ? t.driver.declared : t.driver.inProgress}
      </Text>
      {view.submissionReason ? <Text style={{ color: palette.muted }}>{t.declaredReason(view.submissionReason)}</Text> : null}
      <Text style={{ color: palette.text }}>{t.counts(view.progress.unloaded, view.progress.confirmed, view.progress.expected)}</Text>
      {view.progress.waiting > 0 ? <Text style={{ color: palette.warning }}>{t.waiting(view.progress.waiting)}</Text> : null}
      {step !== 'open' ? <Banner tone={view.closedWithMissing ? 'warning' : step === 'closed' ? 'success' : 'info'} message={view.closedWithMissing ? t.step.closedWithMissing : t.step[step]} testID="return-step" /> : null}
      {open && blocked !== null ? <Banner tone="info" message={t.close.blocked[blocked]} testID="return-close-unavailable" /> : null}
      {view.closeRefused !== null ? <Banner tone="danger" message={t.closeRefused(view.closeRefused)} testID="return-close-refused" /> : null}
      {scanning ? <ScanField onCode={(code) => { void scanned(code) }} /> : null}
      {scanning ? <Button label={fr.receptions.scanCamera} variant="secondary" onPress={() => setCamera(true)} testID="return-camera" /> : null}
      {notice ? <Banner tone="danger" message={notice} testID="return-notice" /> : null}
      <ReturnGroups view={view} label={label} onConfirm={(line) => { setNotice(null); setConfirming(line) }} />
      <ConfirmReturnSheet
        line={confirming}
        conditions={codes.conditions}
        onClose={() => setConfirming(null)}
        onSave={async (input) => {
          await depotReturns.commands.confirm(view, confirming!, input)
          await afterWrite()
        }}
      />
      <CloseReturnSheet
        visible={closing}
        report={closeReport(view)}
        onCancel={() => setClosing(false)}
        onSubmit={async (reason) => {
          await depotReturns.commands.close(view, reason)
          setClosing(false)
          await afterWrite()
        }}
      />
      <CameraScanner visible={camera} onCode={(code) => { setCamera(false); void scanned(code) }} onClose={() => setCamera(false)} />
    </Screen>
  )
}
