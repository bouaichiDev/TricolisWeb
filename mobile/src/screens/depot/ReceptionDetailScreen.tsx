import { useCallback, useMemo, useState } from 'react'

import { damageCauses } from '@/depot/receptions/damage'
import { refusalCauses } from '@/depot/receptions/refusalReasons'
import { receptionRows, type ReceptionFilter, remainingCount } from '@/depot/receptions/selectors'
import type { ReceptionView } from '@/depot/receptions/types'
import { statusLabel, useReception, useReferentials, useUnstoredCount } from '@/depot/receptions/useReceptions'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { Banner, Button, EmptyState, ListScreen, LoadingSkeleton, ScanResult, Screen } from '@/ui'

import { CameraScanner } from './CameraScanner'
import { AssociateCodeSheet } from './AssociateCodeSheet'
import { CheckPackageSheet } from './CheckPackageSheet'
import { CloseReceptionSheet } from './CloseReceptionSheet'
import { useDepotAccess } from './DepotPicker'
import { PackageRow } from './PackageRow'
import { ReceptionHeader } from './ReceptionHeader'
import { ReportUnknownSheet } from './ReportUnknownSheet'
import { ScanDock } from './ScanDock'
import { useReceptionScan } from './useReceptionScan'

const t = fr.depot.reception

interface ReceptionDetailProps {
  id: string
  /** Un code venu du scanner : sa fiche s'ouvre, rien n'est écrit sans l'agent. */
  initialCode?: string
  onBack?: () => void
}

/**
 * Le travail sur une réception : scanner (douchette ou caméra), constater,
 * trancher un conflit, signaler un colis inconnu, clôturer. Tout s'écrit sur
 * l'appareil puis part à la synchronisation ; l'écran montre ce qui attend encore.
 */
export function ReceptionDetailScreen({ id, initialCode, onBack }: ReceptionDetailProps) {
  const access = useDepotAccess()
  const { data: reception, loading, reload } = useReception(id)

  if (!access.receptions) return <Screen title={fr.receptions.title} onBack={onBack}><EmptyState icon="lock" title={fr.depot.noAccess.receptions} message={fr.depot.noAccess.message} testID="receptions-no-access" /></Screen>
  if (reception === null) {
    return (
      <Screen title={fr.receptions.title} onBack={onBack}>
        {loading ? <LoadingSkeleton variant="card" rows={4} /> : <Banner tone="warning" message={fr.receptions.notFound} testID="reception-not-found" />}
      </Screen>
    )
  }
  return <ReceptionWork reception={reception} reload={reload} initialCode={initialCode} onBack={onBack} />
}

function ReceptionWork({ reception, reload, initialCode, onBack }: { reception: ReceptionView; reload: () => Promise<void>; initialCode?: string; onBack?: () => void }) {
  const { receptions } = useServices()
  const { runner } = useSync()
  const referentials = useReferentials()
  const causes = useMemo(() => damageCauses(referentials), [referentials])
  const refusals = useMemo(() => refusalCauses(referentials), [referentials])
  const access = useDepotAccess()
  const [camera, setCamera] = useState(false)
  const [closing, setClosing] = useState(false)
  const [associating, setAssociating] = useState<string | null>(null)
  const { aliases } = useServices()
  const [filter, setFilter] = useState<ReceptionFilter>('all')
  const [orderId, setOrderId] = useState<string | null>(null)
  const unstored = useUnstoredCount(closing ? reception : null)

  const afterWrite = useCallback(async () => {
    await reload()
    await runner.refresh()
    runner.syncSoon()
  }, [reload, runner])

  const scan = useReceptionScan(reception, afterWrite, initialCode, setOrderId)
  const { open: openSheet } = scan
  const keepServer = useCallback((operationId: string) => { void receptions.commands.keepServerValue(operationId).then(afterWrite) }, [receptions, afterWrite])

  // Clôturée, ou clôture en attente d'envoi : plus de constat ni de nouvelle clôture.
  const open = reception.closedAt === null && !reception.closing
  const checking = open && access.check
  const canClose = access.closeReception && open
  const rows = receptionRows(reception.packages, filter, orderId)
  const subtitle = [reception.customer.name, statusLabel(referentials, 'reception', reception.status)].filter(Boolean).join(', ')
  const known = scan.last !== null && scan.notice?.code === (scan.last.barcode ?? scan.last.id)
  const actions = known
    ? <Button label={scan.notice?.tone === 'warning' ? t.correct : t.report} icon="alert" size="sm" variant="secondary" inline onPress={scan.report} testID="scan-report" />
    : checking && scan.unknown !== null && scan.notice?.code === scan.unknown
      ? (
        <>
          <Button label={fr.depotReception.exceptions.report} icon="alert" size="sm" variant="secondary" inline onPress={scan.reportUnknown} testID="scan-report-unknown" />
          {access.aliases ? <Button label={fr.depotAliases.associate} icon="barcode" size="sm" variant="secondary" inline onPress={() => setAssociating(scan.unknown)} testID="scan-associate" /> : null}
        </>
      )
      : null

  return (
    <ListScreen
      manifest
      title={reception.displayNumber}
      subtitle={subtitle}
      onBack={onBack}
      footer={(
        <>
          <ScanDock notice={scan.notice} onCode={checking ? scan.scanned : undefined} onCamera={() => setCamera(true)} focusToken={scan.focusToken} actions={actions} cameraTestID="reception-camera" />
          {canClose ? <Button label={fr.receptions.close.action} icon="lock" size="sm" variant="secondary" onPress={() => setClosing(true)} testID="close-open" /> : null}
        </>
      )}
      data={rows}
      keyExtractor={(pkg) => pkg.id}
      renderItem={(pkg) => <PackageRow pkg={pkg} onCheck={checking ? openSheet : undefined} onKeepServer={keepServer} />}
      empty={<EmptyState icon="package" title={t.filterEmpty} testID="reception-filter-empty" />}
      header={(
        <ReceptionHeader
          reception={reception}
          scan={checking ? scan : null}
          filter={filter}
          onFilter={setFilter}
          orderId={orderId}
          onOrder={setOrderId}
          onKeepClose={keepServer}
        />
      )}
    >
      <CheckPackageSheet key={scan.checking?.id ?? 'none'} pkg={scan.checking} seed={scan.seed} causes={causes} canRefuse={access.refuse} refusalCauses={refusals} onSave={scan.save} onClose={scan.closeSheet} />
      <AssociateCodeSheet
        code={associating}
        candidates={reception.packages.filter((pkg) => pkg.presence === 'expected' && pkg.local === null)}
        onClose={() => setAssociating(null)}
        onPick={async (pkg) => {
          await aliases.associate(reception.depotId, String(pkg.packageId ?? pkg.id), associating ?? '')
          scan.setNotice({ tone: 'success', code: associating, message: fr.depotAliases.associated(associating ?? '', pkg.barcode ?? pkg.id), stage: 'device' })
          await afterWrite()
        }}
      />
      <ReportUnknownSheet code={scan.reporting} onSave={scan.saveReport} onClose={scan.closeSheet} />
      <CameraScanner
        continuous
        visible={camera && scan.checking === null && scan.reporting === null}
        onCode={scan.scanned}
        onClose={() => setCamera(false)}
        overlay={scan.notice ? <ScanResult {...scan.notice} /> : null}
      />
      <CloseReceptionSheet
        visible={closing}
        remaining={remainingCount(reception.packages)}
        unstored={unstored}
        canClosePartial={access.closePartial}
        onCancel={() => setClosing(false)}
        onClose={async (partial, justification) => {
          await receptions.commands.close(reception, partial, justification)
          setClosing(false)
          scan.setNotice({ tone: 'info', message: fr.receptions.close.queued, stage: 'device' })
          await afterWrite()
        }}
      />
    </ListScreen>
  )
}
