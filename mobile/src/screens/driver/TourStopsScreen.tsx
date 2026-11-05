import { type Href, useRouter } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { statusLabel, useReferentials } from '@/depot/receptions/useReceptions'
import { completionSettings } from '@/driver/completion/summary'
import { useCompletion } from '@/driver/completion/useCompletion'
import { useStops } from '@/driver/delivery/useDelivery'
import { stopProgress } from '@/driver/tours/overview'
import type { RouteFacts } from '@/driver/tours/route'
import { useDriverTour } from '@/driver/tours/useDriverTours'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { Banner, Button, EmptyState, ListScreen, LoadingSkeleton, ProgressIndicator, spacing, StageBadge } from '@/ui'

import { CompleteTourSheet } from './CompleteTourSheet'
import { TourRoutePanel } from './TourRoutePanel'
import { StopRow } from './StopRow'

const text = fr.driver.ui.tour

/**
 * Les arrêts de la tournée, dans l'ordre prévu (que le terrain peut inverser), l'avancement et le prochain
 * bien en vue. Une seule action principale, la suivante : continuer tant qu'il reste un arrêt, terminer
 * la tournée ensuite. En retour seul : le camion seulement. La clôture reste « en attente d'envoi » jusqu'à l'accusé.
 */
export function TourStopsScreen({ tourId }: { tourId: string }) {
  const router = useRouter()
  const referentials = useReferentials()
  const { driver } = useServices()
  const { runner } = useSync()
  const { data: stops, loading, reload: reloadStops } = useStops(tourId)
  const { data: tour, reload: reloadTour } = useDriverTour(tourId)
  const { data: completion, reload: reloadCompletion } = useCompletion(tourId)
  const [completing, setCompleting] = useState(false)
  const returnOnly = tour?.returnOnly === true
  const state = completion?.state.kind ?? 'none'
  // Terminée sans retour, le serveur ne la sert plus : seul l'accusé reste à montrer.
  const gone = state === 'accepted' && completion?.summary === null
  const progress = stopProgress(stops, referentials)
  const { closedStops } = completionSettings(referentials)
  const offered = completion?.offered === true
  const openStop = (id: string) => router.push(`/driver/stop/${id}?tour=${tourId}`)

  async function confirm(reason: string | null) {
    await driver.commands.complete(completion!, reason)
    setCompleting(false)
    await Promise.all([reloadStops(), reloadTour(), reloadCompletion()])
    await runner.refresh()
    runner.syncSoon()
  }

  function goTo(path: string | null) {
    setCompleting(false)
    if (path !== null) router.push(path as Href)
  }

  return (
    <ListScreen
      title={fr.delivery.stops}
      subtitle={tour ? [tour.number, tour.vehicle?.registration].filter(Boolean).join(', ') : null}
      onBack={() => router.back()}
      data={stops}
      keyExtractor={(stop) => stop.id}
      renderItem={(stop) => (
        <StopRow
          stop={stop}
          statusText={statusLabel(referentials, 'tour_stop', stop.status)}
          done={closedStops.includes(stop.status)}
          next={!closedStops.includes(stop.status) && stop.id === progress.next?.id}
          onPress={() => openStop(stop.id)}
        />
      )}
      empty={loading ? <LoadingSkeleton variant="card" label={fr.driver.ui.loading} /> : !returnOnly && !gone ? <EmptyState icon="mapPin" title={fr.delivery.empty} /> : null}
      header={(
        <>
          {state === 'pending' ? <Banner tone="warning" message={fr.completion.pending} testID="completion-state" /> : null}
          {state === 'accepted' ? <Banner tone="info" message={fr.completion.done} testID="completion-state" /> : null}
          {completion?.state.kind === 'refused' ? <Banner tone="danger" message={fr.completion.refused(completion.state.message)} testID="completion-refused" /> : null}
          {returnOnly ? <Banner tone="info" message={fr.driver.returnOnly} testID="stops-return-only" /> : null}
          {progress.total > 0 ? <ProgressIndicator value={progress.done} total={progress.total} label={text.stops} testID="stops-progress" /> : null}
          {progress.waiting > 0 ? <StageBadge stage="device" label={text.stopsWaiting(progress.waiting)} /> : null}
          {!returnOnly && stops.length > 0 ? <TourRoutePanel route={tour?.route as RouteFacts | null | undefined} stops={stops} done={new Set(stops.filter((stop) => closedStops.includes(stop.status)).map((stop) => stop.id))} nextId={progress.next?.id ?? null} /> : null}
        </>
      )}
      footer={(
        <View style={styles.footer}>
          {progress.next !== null ? <Button label={text.next(progress.next.sequence)} icon="navigation" onPress={() => openStop(progress.next!.id)} testID="stops-next" /> : null}
          <View style={styles.row}>
            {gone ? null : <View style={styles.cell}><Button label={fr.returns.open} icon="truck" variant="secondary" onPress={() => router.push(`/driver/truck/${tourId}`)} testID="open-truck" /></View>}
            {offered ? (
              <View style={styles.cell}>
                <Button label={state === 'refused' ? fr.completion.retry : fr.completion.open} icon="checkCircle" variant={progress.next === null ? 'primary' : 'secondary'} onPress={() => setCompleting(true)} testID="complete-open" />
              </View>
            ) : null}
          </View>
        </View>
      )}
    >
      {completion ? (
        <CompleteTourSheet
          visible={completing}
          view={completion}
          stops={stops}
          label={(code) => statusLabel(referentials, 'order_service_package', code)}
          onConfirm={confirm}
          onCancel={() => setCompleting(false)}
          onOpenStop={(id) => goTo(`/driver/stop/${id}?tour=${tourId}`)}
          onGoTo={(target) => goTo(target === 'truck' ? `/driver/truck/${tourId}` : target === 'activity' ? '/driver/activity' : target === 'sync' ? '/sync' : target === 'issues' ? '/issues' : null)}
        />
      ) : null}
    </ListScreen>
  )
}

const styles = StyleSheet.create({
  footer: { gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm },
  cell: { flex: 1 },
})
