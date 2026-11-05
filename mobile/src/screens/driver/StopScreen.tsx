import { useRouter } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { statusLabel, useReferentials } from '@/depot/receptions/useReceptions'
import { completionSettings } from '@/driver/completion/summary'
import type { ServiceView } from '@/driver/delivery/types'
import { useStop } from '@/driver/delivery/useDelivery'
import { reloadable } from '@/driver/tours/reload'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { Banner, Button, LoadingSkeleton, Screen, Section, spacing } from '@/ui'

import { ClaimSheet } from './ClaimSheet'
import { ExecutionSheet } from './ExecutionSheet'
import { ProofClaims } from './ProofClaims'
import { ProofSheet } from './ProofSheet'
import { ServiceCard } from './ServiceCard'
import { SkipSheet } from './SkipSheet'
import { StopInfo } from './StopInfo'
import { StopPackages } from './StopPackages'

/**
 * L'arrêt, en quatre sections : informations, colis, prestations, preuves et réclamations.
 * Le geste de l'arrêt (arriver, terminer) est en bas d'écran, à portée de pouce, le reste en secondaire
 * ou dans une feuille. Tout s'écrit sur l'appareil et part à la synchronisation, dans l'ordre.
 */
export function StopScreen({ tourId, stopId }: { tourId: string; stopId: string }) {
  const { delivery } = useServices()
  const { runner } = useSync()
  const router = useRouter()
  const referentials = useReferentials()
  const { data: stop, loading, reload } = useStop(tourId, stopId)
  const [skipping, setSkipping] = useState(false)
  const [proofFor, setProofFor] = useState<ServiceView | null>(null)
  const [ending, setEnding] = useState<ServiceView | null>(null)
  const [claiming, setClaiming] = useState<ServiceView | null>(null)
  const back = () => router.back()

  if (stop === null) {
    return (
      <Screen title={fr.delivery.stops} onBack={back}>
        {loading ? <LoadingSkeleton variant="card" label={fr.driver.ui.loading} /> : <Banner tone="warning" message={fr.delivery.notFound} />}
      </Screen>
    )
  }

  const codes = {
    ...((referentials?.settings.delivery ?? {}) as { delivered?: string; outcomes?: string[]; serviceOutcomes?: string[] }),
    loaded: (referentials?.settings.loading as { loaded?: string } | undefined)?.loaded,
  }
  const { reached } = stop
  const address = fr.delivery.address(stop.address.line1, stop.address.postalCode, stop.address.city)
  const closed = completionSettings(referentials).closedStops.includes(stop.status)
  const workLeft = stop.lines.some((line) => line.shown === codes.loaded) || stop.services.some((service) => !(codes.serviceOutcomes ?? []).includes(service.status ?? ''))

  async function act(write: () => Promise<unknown>) {
    await write()
    await reload()
    await runner.refresh()
    runner.syncSoon()
  }

  return (
    <Screen
      title={fr.delivery.stop(stop.sequence, stop.address.name)}
      onBack={back}
      footer={stop.next.arrive || stop.next.complete || stop.next.skip ? (
        <View style={styles.footer}>
          {stop.next.skip ? <Button label={fr.delivery.skip} variant="tertiary" inline onPress={() => setSkipping(true)} testID="stop-skip" /> : null}
          {stop.next.arrive ? <View style={styles.main}><Button label={fr.delivery.arrive} icon="mapPin" onPress={() => { void act(() => delivery.commands.arrive(stop)) }} testID="stop-arrive" /></View> : null}
          {stop.next.complete ? <View style={styles.main}><Button label={fr.delivery.complete} icon="check" variant={workLeft ? 'secondary' : 'primary'} onPress={() => { void act(() => delivery.commands.complete(stop)) }} testID="stop-complete" /></View> : null}
        </View>
      ) : null}
    >
      {stop.waiting ? <Banner tone="warning" message={fr.delivery.waiting[stop.waiting]} testID="stop-waiting" /> : null}
      {stop.refused !== null ? <Banner tone="danger" message={fr.delivery.refused(stop.refused)} /> : null}
      {stop.closing ? <Banner tone="info" message={fr.completion.stopClosing} testID="stop-closing" /> : null}
      <StopInfo stop={stop} address={address} status={{ label: statusLabel(referentials, 'tour_stop', stop.status), tone: closed ? 'neutral' : reached ? 'info' : 'neutral' }} />
      <StopPackages
        lines={stop.lines}
        reached={reached}
        codes={codes}
        referentials={referentials}
        label={(code) => statusLabel(referentials, 'order_service_package', code)}
        onDeliver={(line, status, reason) => act(() => delivery.commands.deliver(stop, line, status, reason))}
        canReload={(line) => !stop.closing && line.local?.kind !== 'pending' && reloadable(line, referentials)}
        onReload={() => router.push(`/driver/tours/${tourId}`)}
      />
      <Section title={fr.delivery.services} count={stop.services.length}>
        {stop.services.map((service) => (
          <ServiceCard
            key={service.id}
            service={service}
            reached={reached}
            locked={stop.closing}
            referentials={referentials}
            outcomes={codes.serviceOutcomes ?? []}
            label={(code) => statusLabel(referentials, 'order_service', code)}
            onStart={() => { void act(() => delivery.commands.startService(stop, service)) }}
            onEnd={() => setEnding(service)}
            onClose={(status, reason) => act(() => delivery.commands.closeService(stop, service, status, reason))}
          />
        ))}
      </Section>
      <ProofClaims services={stop.services} reached={reached} locked={stop.closing} onProof={setProofFor} onClaim={setClaiming} />
      <SkipSheet visible={skipping} onClose={() => setSkipping(false)} onSkip={(reason) => act(() => delivery.commands.skip(stop, reason)).then(() => setSkipping(false))} />
      <ExecutionSheet
        service={ending}
        onClose={() => setEnding(null)}
        onSave={async (items, photos) => { await act(() => delivery.commands.endService(stop, ending!, items, photos)) }}
      />
      <ClaimSheet
        service={claiming}
        types={(referentials?.settings.claims as { types?: { code: string; label: string }[] } | undefined)?.types ?? []}
        onClose={() => setClaiming(null)}
        onSave={async (input) => { await act(() => delivery.commands.claim(stop, claiming!, input)) }}
      />
      <ProofSheet
        service={proofFor}
        onClose={() => setProofFor(null)}
        onSave={async (input) => { await act(() => delivery.commands.proof(stop, proofFor!, input)) }}
      />
    </Screen>
  )
}

const styles = StyleSheet.create({
  footer: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  main: { flex: 1 },
})
