import { useCallback, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { statusLabel, useReferentials } from '@/depot/receptions/useReceptions'
import { prepareRules } from '@/depot/tours/prepareRules'
import type { TourView } from '@/depot/tours/types'
import { useDocks, useTour } from '@/depot/tours/useTours'
import { formatTime } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { Banner, Button, ListScreen, LoadingSkeleton, ProgressIndicator, ScanResult, Screen, spacing, StageBadge, StatusBadge, Text, type, usePalette } from '@/ui'

import { CameraScanner } from './CameraScanner'
import { FinishPreparationSheet } from './FinishPreparationSheet'
import { PrepareLineSheet } from './PrepareLineSheet'
import { ScanDock } from './ScanDock'
import { TourLineItem } from './TourLineItem'
import { useTourScan } from './useTourScan'

const SOURCE = 'order_service_package'
const same = (a: string | null, b: string) => (a ?? '').trim().toLowerCase() === b.trim().toLowerCase()

interface TourPrepareProps {
  id: string
  depotId?: string
  /** Un code venu du scanner : sa fiche s'ouvre, rien n'est écrit sans l'agent. */
  initialCode?: string
  onBack?: () => void
}

/** Préparer une tournée. Tout s'écrit sur l'appareil puis part à la synchronisation. */
export function TourPrepareScreen({ id, depotId, initialCode, onBack }: TourPrepareProps) {
  const { data: tour, loading, reload } = useTour(id, depotId)
  const referentials = useReferentials()

  if (tour === null) {
    return (
      <Screen title={fr.tours.title} onBack={onBack}>
        {loading ? <LoadingSkeleton variant="card" rows={4} /> : <Banner tone="warning" message={fr.tours.notFound} testID="tour-not-found" />}
      </Screen>
    )
  }
  return <TourWork tour={tour} reload={reload} referentials={referentials} initialCode={initialCode} onBack={onBack} />
}

function TourWork({ tour, reload, referentials, initialCode, onBack }: { tour: TourView; reload: () => Promise<void>; referentials: ReturnType<typeof useReferentials>; initialCode?: string; onBack?: () => void }) {
  const { tours } = useServices()
  const { runner } = useSync()
  const palette = usePalette()
  const [camera, setCamera] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const docks = useDocks(tour.depotId).data
  const rules = prepareRules(referentials)
  const label = useCallback((code: string) => statusLabel(referentials, SOURCE, code), [referentials])

  const afterWrite = useCallback(async () => {
    await reload()
    await runner.refresh()
    runner.syncSoon()
  }, [reload, runner])

  const scan = useTourScan(tour, rules, label, afterWrite, initialCode)
  const { open } = scan
  const keepServer = useCallback((operationId: string) => { void tours.commands.keepServerValue(operationId).then(afterWrite) }, [tours, afterWrite])
  const shown = scan.filter === null ? tour.lines : tour.lines.filter((line) => same(line.locationCode, scan.filter!))
  const { progress, ended } = tour
  const finish = useCallback(async (dockId: string | null) => { await tours.commands.finish(tour, dockId); await afterWrite() }, [tours, tour, afterWrite])

  return (
    <ListScreen
      manifest
      title={tour.number}
      subtitle={fr.tours.resources(tour.driver?.name ?? null, tour.vehicle?.registration ?? null)}
      onBack={onBack}
      data={shown}
      keyExtractor={(line) => line.id}
      footer={<ScanDock notice={scan.notice} onCode={scan.onScan} onCamera={() => setCamera(true)} focusToken={scan.focusToken} cameraTestID="tour-camera" />}
      renderItem={(line, index) => (
        <View style={styles.line}>
          {index === 0 || shown[index - 1].stop.id !== line.stop.id
            ? <Text accessibilityRole="header" style={[styles.stop, { color: palette.muted }]}>{fr.tours.stop(line.stop.sequence, line.stop.name, line.stop.city)}</Text>
            : null}
          <TourLineItem line={line} label={label} onOpen={open} onKeepServer={keepServer} />
        </View>
      )}
      header={(
        <>
          {!rules.known ? <Banner tone="warning" message={fr.tours.notConfigured} testID="prepare-not-configured" /> : null}
          <ProgressIndicator value={progress.ready} total={progress.total} label={fr.depot.tour.progress} testID="tour-progress" />
          {progress.anomalies > 0 ? <StatusBadge tone="warning" icon="alert" label={fr.tours.anomalies(progress.anomalies)} /> : null}
          {progress.waiting > 0 ? <StageBadge stage="device" label={fr.tours.waiting(progress.waiting)} /> : null}
          {tour.finishing !== null ? <StageBadge stage="device" label={fr.depotPreparation.pending} /> : null}
          {tour.finishing === null && ended !== null ? (
            <Text style={[styles.filterText, { color: palette.muted }]} testID="preparation-done">{fr.depotPreparation.done(ended.finishedAt ? formatTime(ended.finishedAt) : '—', ended.dock?.code ?? null, ended.remaining)}</Text>
          ) : null}
          <Button label={ended !== null || tour.finishing !== null ? fr.depotPreparation.changeDock : fr.depotPreparation.finish} icon="check" size="sm" variant="secondary" inline onPress={() => setFinishing(true)} testID="preparation-finish" />
          {scan.filter !== null ? (
            <View style={styles.filter}>
              <Text style={[styles.filterText, { color: palette.text }]}>{fr.tours.filter(scan.filter)}</Text>
              <Button label={fr.tours.showAll} icon="close" size="sm" variant="secondary" inline onPress={() => scan.setFilter(null)} />
            </View>
          ) : null}
        </>
      )}
    >
      <FinishPreparationSheet key={finishing ? 'open' : 'closed'} initialDockId={tour.finishing?.dockId ?? ended?.dock?.id ?? null} visible={finishing} number={tour.number} docks={docks} remaining={Math.max(0, progress.total - progress.ready - progress.anomalies)} onConfirm={finish} onClose={() => setFinishing(false)} />
      <PrepareLineSheet line={scan.editing} statuses={rules.statuses} onSave={scan.save} onClose={scan.closeSheet} />
      <CameraScanner continuous visible={camera && scan.editing === null} onCode={scan.onScan} onClose={() => setCamera(false)} overlay={scan.notice ? <ScanResult {...scan.notice} /> : null} />
    </ListScreen>
  )
}

const styles = StyleSheet.create({
  line: { gap: spacing.sm },
  stop: { ...type.label, paddingHorizontal: spacing.page, paddingVertical: spacing.sm },
  filter: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  filterText: { ...type.small, flexShrink: 1, flexGrow: 1 },
})
