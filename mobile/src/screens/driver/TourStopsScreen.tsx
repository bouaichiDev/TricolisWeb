import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Pressable, StyleSheet, Text } from 'react-native'

import { statusLabel, useReferentials } from '@/depot/receptions/useReceptions'
import { useCompletion } from '@/driver/completion/useCompletion'
import { useStops } from '@/driver/delivery/useDelivery'
import { useDriverTour } from '@/driver/tours/useDriverTours'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { Banner, Button, radius, Screen, spacing, usePalette } from '@/ui'

import { CompleteTourSheet } from './CompleteTourSheet'

/**
 * Les arrêts de la tournée, dans l'ordre prévu (que le terrain peut inverser) ; le
 * camion et le retour au dépôt ; terminer la tournée, une fois partie. En retour seul :
 * le camion seulement. La clôture reste « en attente d'envoi » jusqu'à l'accusé.
 */
export function TourStopsScreen({ tourId }: { tourId: string }) {
  const router = useRouter()
  const palette = usePalette()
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

  async function confirm(reason: string | null) {
    await driver.commands.complete(completion!, reason)
    setCompleting(false)
    await Promise.all([reloadStops(), reloadTour(), reloadCompletion()])
    await runner.refresh()
    void runner.sync()
  }

  return (
    <Screen
      title={fr.delivery.stops}
      footer={(
        <>
          {completion?.offered ? <Button label={state === 'refused' ? fr.completion.retry : fr.completion.open} onPress={() => setCompleting(true)} testID="complete-open" /> : null}
          {gone ? null : <Button label={fr.returns.open} variant="secondary" onPress={() => router.push(`/driver/truck/${tourId}`)} testID="open-truck" />}
        </>
      )}
    >
      {state === 'pending' ? <Banner tone="info" message={fr.completion.pending} testID="completion-state" /> : null}
      {state === 'accepted' ? <Banner tone="success" message={fr.completion.done} testID="completion-state" /> : null}
      {completion?.state.kind === 'refused' ? <Banner tone="danger" message={fr.completion.refused(completion.state.message)} testID="completion-refused" /> : null}
      {returnOnly ? <Banner tone="info" message={fr.driver.returnOnly} testID="stops-return-only" /> : null}
      {!loading && !returnOnly && !gone && stops.length === 0 ? <Text style={{ color: palette.muted }}>{fr.delivery.empty}</Text> : null}
      {stops.map((stop) => (
        <Pressable
          key={stop.id}
          accessibilityRole="button"
          onPress={() => router.push(`/driver/stop/${stop.id}?tour=${tourId}`)}
          style={[styles.item, { backgroundColor: palette.surface, borderColor: palette.border }]}
          testID={`stop-${stop.sequence}`}
        >
          <Text style={[styles.title, { color: palette.text }]}>{fr.delivery.stop(stop.sequence, stop.address.name)}</Text>
          <Text style={{ color: palette.muted }}>{fr.delivery.address(stop.address.line1, stop.address.postalCode, stop.address.city)}</Text>
          <Text style={{ color: palette.text }}>{statusLabel(referentials, 'tour_stop', stop.status)}</Text>
          {stop.waiting ? <Text style={{ color: palette.warning }}>{fr.delivery.waiting[stop.waiting]}</Text> : null}
          {stop.refused !== null ? <Text style={{ color: palette.danger }}>{fr.delivery.refused(stop.refused)}</Text> : null}
        </Pressable>
      ))}
      {completion ? (
        <CompleteTourSheet
          visible={completing}
          view={completion}
          label={(code) => statusLabel(referentials, 'order_service_package', code)}
          onConfirm={confirm}
          onCancel={() => setCompleting(false)}
        />
      ) : null}
    </Screen>
  )
}

const styles = StyleSheet.create({
  item: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: 2 },
  title: { fontWeight: '700' },
})
