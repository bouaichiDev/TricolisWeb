import { useCallback, useState } from 'react'
import { StyleSheet } from 'react-native'

import { receptionRows, type ReceptionFilter, remainingCount } from '@/depot/receptions/selectors'
import type { ReceptionView } from '@/depot/receptions/types'
import { statusLabel, useReception, useReferentials } from '@/depot/receptions/useReceptions'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { Banner, Button, EmptyState, ListScreen, LoadingSkeleton, ProgressIndicator, ScanResult, Screen, Segmented, spacing, StageBadge, Text, type, usePalette } from '@/ui'

import { CameraScanner } from './CameraScanner'
import { CheckPackageSheet } from './CheckPackageSheet'
import { CloseReceptionSheet } from './CloseReceptionSheet'
import { useDepotAccess } from './DepotPicker'
import { PackageRow } from './PackageRow'
import { ScanDock } from './ScanDock'
import { useReceptionScan } from './useReceptionScan'

const t = fr.depot.reception
const FILTERS: ReceptionFilter[] = ['all', 'todo', 'issues']

interface ReceptionDetailProps {
  id: string
  /** Un code venu du scanner : sa fiche s'ouvre, rien n'est écrit sans l'agent. */
  initialCode?: string
  onBack?: () => void
}

/**
 * Le travail sur une réception : scanner (douchette ou caméra), constater,
 * trancher un conflit, clôturer. Tout s'écrit sur l'appareil puis part à la
 * synchronisation ; l'écran montre ce qui attend encore.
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
  const palette = usePalette()
  const referentials = useReferentials()
  const access = useDepotAccess()
  const [camera, setCamera] = useState(false)
  const [closing, setClosing] = useState(false)
  const [filter, setFilter] = useState<ReceptionFilter>('all')

  const afterWrite = useCallback(async () => {
    await reload()
    await runner.refresh()
    runner.syncSoon()
  }, [reload, runner])

  const scan = useReceptionScan(reception, afterWrite, initialCode)
  const { open: openSheet } = scan
  const keepServer = useCallback((operationId: string) => { void receptions.commands.keepServerValue(operationId).then(afterWrite) }, [receptions, afterWrite])

  // Clôturée, ou clôture en attente d'envoi : plus de constat ni de nouvelle clôture.
  const open = reception.closedAt === null && !reception.closing
  const checking = open && access.check
  const canClose = access.closeReception && open
  const closeConflict = reception.closeConflict
  const remaining = remainingCount(reception.packages)
  const { progress } = reception
  const rows = receptionRows(reception.packages, filter)
  const subtitle = [reception.customer.name, statusLabel(referentials, 'reception', reception.status)].filter(Boolean).join(', ')
  const actions = scan.last !== null && scan.notice?.code === (scan.last.barcode ?? scan.last.id)
    ? <Button label={scan.notice.tone === 'warning' ? t.correct : t.report} icon="alert" size="sm" variant="secondary" inline onPress={scan.report} testID="scan-report" />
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
        <>
          <ProgressIndicator value={progress.received + progress.missing} total={progress.total} label={t.progress} testID="progress" />
          {progress.waiting > 0 ? <StageBadge stage="device" label={fr.receptions.waiting(progress.waiting)} /> : null}
          {progress.conflicts > 0 ? <Banner tone="warning" message={fr.receptions.conflicts(progress.conflicts)} /> : null}
          {reception.closing ? <Banner tone="warning" message={fr.receptions.close.pending} /> : null}
          {closeConflict ? (
            <>
              <Banner tone="warning" message={closeConflict.message ?? fr.receptions.conflict.title} />
              <Text style={[styles.value, { color: palette.text }]}>{fr.receptions.close.server(statusLabel(referentials, 'reception', String(closeConflict.server.status ?? '')))}</Text>
              <Button label={fr.receptions.close.keep} icon="server" variant="secondary" onPress={() => keepServer(closeConflict.operationId)} testID="keep-close" />
            </>
          ) : null}
          {checking ? (
            <Segmented
              options={[
                { value: 'fast', label: t.modes.fast, icon: 'timer', testID: 'scan-mode-fast' },
                { value: 'detail', label: t.modes.detail, icon: 'clipboard', testID: 'scan-mode-detail' },
              ]}
              value={scan.mode}
              onChange={scan.setMode}
            />
          ) : null}
          <Segmented variant="tabs" options={FILTERS.map((key) => ({ value: key, label: t.filters[key], testID: `filter-${key}` }))} value={filter} onChange={setFilter} />
        </>
      )}
    >
      <CheckPackageSheet key={scan.checking?.id ?? 'none'} pkg={scan.checking} seed={scan.seed} onSave={scan.save} onClose={scan.closeSheet} />
      <CameraScanner
        continuous
        visible={camera && scan.checking === null}
        onCode={scan.scanned}
        onClose={() => setCamera(false)}
        overlay={scan.notice ? <ScanResult {...scan.notice} /> : null}
      />
      <CloseReceptionSheet
        visible={closing}
        remaining={remaining}
        onCancel={() => setClosing(false)}
        onClose={async (partial) => {
          await receptions.commands.close(reception, partial)
          setClosing(false)
          scan.setNotice({ tone: 'info', message: fr.receptions.close.queued, stage: 'device' })
          await afterWrite()
        }}
      />
    </ListScreen>
  )
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  value: { ...type.small },
})
