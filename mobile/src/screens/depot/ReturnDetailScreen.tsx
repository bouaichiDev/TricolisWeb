import { useCallback, useState } from 'react'

import { statusLabel, useReferentials } from '@/depot/receptions/useReceptions'
import { closeBlock, closeReport, findLine } from '@/depot/returns/reconcile'
import { returnItems, truckStillOut, unknownScan } from '@/depot/returns/scanHints'
import type { ReturnLineView, ReturnView } from '@/depot/returns/types'
import { useDepotReturn } from '@/depot/returns/useDepotReturns'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { Banner, Button, EmptyState, ListScreen, LoadingSkeleton, ProgressIndicator, ScanResult, Screen, StageBadge, StatusBadge } from '@/ui'

import { CameraScanner } from './CameraScanner'
import { CloseReturnSheet } from './CloseReturnSheet'
import { ConfirmReturnSheet } from './ConfirmReturnSheet'
import { ReturnGroupHeader, ReturnLineItem } from './ReturnGroups'
import { ScanDock, type ScanNotice } from './ScanDock'

const SOURCE = 'order_service_package'
const t = fr.depotReturns
const titles = fr.depot.returnScan

interface ReturnDetailProps {
  tourId: string
  /** Un code venu du scanner : il est traité comme un scan, sans rien écrire. */
  initialCode?: string
  onBack?: () => void
}

/**
 * Le retour d'une tournée au dépôt : chaque scan (ou choix dans la liste)
 * ouvre la confirmation du colis — un code inconnu, en double, déjà confirmé
 * ou pas attendu est signalé sans rien écrire. « Clôturer le retour », quand le
 * serveur la dit possible, montre les écarts et envoie la clôture après les
 * confirmations en attente. Un retour clôturé encore servi garde ses colis
 * manquants à confirmer, sans nouvelle clôture.
 */
export function ReturnDetailScreen({ tourId, initialCode, onBack }: ReturnDetailProps) {
  const { view, loading, error, reload } = useDepotReturn(tourId)

  if (view === null) {
    return (
      <Screen title={t.title} onBack={onBack}>
        {loading ? <LoadingSkeleton variant="card" rows={4} label={t.loading} testID="return-loading" /> : null}
        {!loading && error !== null ? <Banner tone="danger" message={t.readFailed(error)} testID="return-error" /> : null}
        {!loading && error === null ? <Banner tone="warning" message={t.notFound} testID="return-not-found" /> : null}
      </Screen>
    )
  }
  return <ReturnWork view={view} reload={reload} initialCode={initialCode} onBack={onBack} />
}

function ReturnWork({ view, reload, initialCode, onBack }: { view: ReturnView; reload: () => Promise<void>; initialCode?: string; onBack?: () => void }) {
  const { depotReturns } = useServices()
  const { runner } = useSync()
  const referentials = useReferentials()
  const [notice, setNotice] = useState<ScanNotice | null>(null)
  const [confirming, setConfirming] = useState<ReturnLineView | null>(() => {
    const found = initialCode ? findLine(view, initialCode) : null
    return found?.kind === 'ok' ? found.line : null
  })
  const [closing, setClosing] = useState(false)
  const [camera, setCamera] = useState(false)
  const [focusToken, setFocusToken] = useState(0)

  const { codes, step, progress } = view
  const open = codes.known && step === 'open'
  const scanning = open || (codes.known && view.closedWithMissing)
  const blocked = closeBlock(view)
  const label = useCallback((code: string) => statusLabel(referentials, SOURCE, code), [referentials])
  const onConfirm = useCallback((line: ReturnLineView) => { setNotice(null); setConfirming(line) }, [])
  const items = returnItems(view)

  async function afterWrite() {
    await reload()
    await runner.refresh()
    runner.syncSoon()
  }

  async function unknown(code: string) {
    const [loadedHere, elsewhere] = await Promise.all([depotReturns.repository.loadedOn(view, code), depotReturns.repository.elsewhere(view.depotId, code, view.id)])
    const reason = unknownScan({ loadedHere, elsewhere, stillOut: truckStillOut(view) })
    if (reason === 'inTruck') return setNotice({ tone: 'warning', title: titles.inTruckTitle, code, message: t.scan.inTruck(code) })
    if (reason === 'otherTour') return setNotice({ tone: 'danger', title: titles.otherTourTitle, code, message: t.scan.otherTour(code, elsewhere) })
    if (reason === 'maybeInTruck') return setNotice({ tone: 'warning', title: titles.inTruckTitle, code, message: t.scan.maybeInTruck(code) })
    setNotice({ tone: 'danger', title: titles.unknownTitle, code, message: t.scan.unknown(code) })
  }

  async function scanned(code: string) {
    const found = depotReturns.repository.find(view, code)
    if (found.kind === 'ok') {
      setNotice(null)
      return setConfirming(found.line)
    }
    if (found.kind === 'unknown') return unknown(code)
    if (found.kind === 'notExpected') return setNotice({ tone: 'warning', title: titles.notExpectedTitle, code, message: t.scan.notExpected(code, label(found.line.status)) })
    if (found.kind === 'already') return setNotice({ tone: 'info', title: titles.alreadyTitle, code, message: t.scan.already(code) })
    setNotice({ tone: 'warning', title: titles.ambiguousTitle, code, message: t.scan.ambiguous(code) })
  }

  const onCode = (code: string) => { void scanned(code) }
  function closeConfirm() {
    setConfirming(null)
    setFocusToken((token) => token + 1)
  }

  return (
    <ListScreen
      manifest
      title={view.tourNumber}
      subtitle={t.resources(view.driverName, view.vehicle)}
      onBack={onBack}
      data={items}
      keyExtractor={(item) => (item.kind === 'group' ? `group-${item.key}` : item.line.servicePackageId)}
      renderItem={(item) => (item.kind === 'group'
        ? <ReturnGroupHeader group={item.key} count={item.count} />
        : <ReturnLineItem line={item.line} view={view} label={label} onConfirm={onConfirm} />)}
      empty={<EmptyState icon="undo" title={t.none} testID="return-empty" />}
      footer={scanning || notice !== null || (open && blocked === null) ? (
        <>
          <ScanDock notice={notice} onCode={scanning ? onCode : undefined} onCamera={() => setCamera(true)} cameraTestID="return-camera" focusToken={focusToken} noticeTestID="return-notice" />
          {open && blocked === null ? <Button label={t.close.open} icon="lock" size="sm" variant="secondary" onPress={() => setClosing(true)} testID="return-close-open" /> : null}
        </>
      ) : null}
      header={(
        <>
          {!codes.known ? <Banner tone="warning" message={t.notConfigured} testID="return-not-configured" /> : null}
          <StatusBadge label={view.submittedAt !== null ? t.driver.declared : t.driver.inProgress} tone={view.submittedAt !== null ? 'info' : 'warning'} icon="truck" testID="return-driver-step" />
          {view.submissionReason ? <Banner tone="info" message={t.declaredReason(view.submissionReason)} /> : null}
          <ProgressIndicator value={progress.confirmed} total={progress.expected} label={t.counts(progress.unloaded, progress.confirmed, progress.expected)} />
          {progress.waiting > 0 ? <StageBadge stage="device" label={t.waiting(progress.waiting)} /> : null}
          {step !== 'open' ? <Banner tone={view.closedWithMissing ? 'warning' : step === 'closed' ? 'success' : 'info'} message={view.closedWithMissing ? t.step.closedWithMissing : t.step[step]} testID="return-step" /> : null}
          {open && blocked !== null ? <Banner tone="info" message={t.close.blocked[blocked]} testID="return-close-unavailable" /> : null}
          {view.closeRefused !== null ? <Banner tone="danger" message={t.closeRefused(view.closeRefused)} testID="return-close-refused" /> : null}
        </>
      )}
    >
      <ConfirmReturnSheet
        line={confirming}
        conditions={codes.conditions}
        onClose={closeConfirm}
        onSave={async (input) => {
          await depotReturns.commands.confirm(view, confirming!, input)
          await afterWrite()
          setNotice({ tone: 'info', code: confirming!.barcode ?? confirming!.packageId, message: t.line.pending(codes.conditions.find(({ code }) => code === input.condition)?.label ?? input.condition), stage: 'device' })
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
      <CameraScanner continuous visible={camera && confirming === null} onCode={onCode} onClose={() => setCamera(false)} overlay={notice ? <ScanResult {...notice} /> : null} />
    </ListScreen>
  )
}
