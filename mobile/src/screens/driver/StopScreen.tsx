import { useRouter } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { statusLabel, useReferentials } from '@/depot/receptions/useReceptions'
import { completionSettings } from '@/driver/completion/summary'
import { serviceState } from '@/driver/delivery/serviceState'
import type { ServiceView } from '@/driver/delivery/types'
import { useStop } from '@/driver/delivery/useDelivery'
import type { DraftKind, DraftTarget } from '@/driver/resume/drafts'
import { reloadable } from '@/driver/tours/reload'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { Banner, Button, LoadingSkeleton, Screen, Section, spacing } from '@/ui'

import { ClaimSheet } from './ClaimSheet'
import { CollectionSheet } from './CollectionSheet'
import { ExecutionSheet } from './ExecutionSheet'
import { ProofClaims } from './ProofClaims'
import { ProofSheet } from './ProofSheet'
import { RunningService } from './RunningService'
import { ServiceCard } from './ServiceCard'
import { SkipSheet } from './SkipSheet'
import { StopPackages } from './StopPackages'
import { StopPeople } from './StopPeople'
import { StopPlace } from './StopPlace'

interface StopScreenProps {
  tourId: string
  stopId: string
  /** Rouvert après une fermeture de l'application : la prestation, et le formulaire laissé ouvert. */
  resume?: { serviceId: string; sheet: DraftKind | null } | null
}

/**
 * L'arrêt : d'abord ce qui est en cours, puis qui et où, les prestations, les colis, les preuves, et le geste de fin en bas d'écran, à portée de pouce.
 * Tout s'écrit sur l'appareil et part à la synchronisation, dans l'ordre. Les formulaires ouverts se rouvrent après une fermeture.
 */
export function StopScreen({ tourId, stopId, resume = null }: StopScreenProps) {
  const { delivery } = useServices()
  const { runner } = useSync()
  const router = useRouter()
  const referentials = useReferentials()
  const { data: stop, loading, reload } = useStop(tourId, stopId)
  const [skipping, setSkipping] = useState(false)
  const [proofId, setProofId] = useState<string | null>(null)
  const [endingId, setEndingId] = useState<string | null>(null)
  const [claimingId, setClaimingId] = useState<string | null>(null)
  const [collectingId, setCollectingId] = useState<string | null>(null)
  // Le formulaire à rouvrir ne vaut qu'une fois : le fermer ne doit pas le rouvrir.
  const [resumed, setResumed] = useState(false)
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
  const stateOf = (service: ServiceView) => serviceState(service, { reached, locked: stop.closing, referentials, outcomes: codes.serviceOutcomes ?? [] })
  const running = stop.services.filter((service) => { const state = stateOf(service); return Boolean(state.startedAt) && !state.endedAt && !state.final })
  const others = stop.services.filter((service) => !running.includes(service))

  const reopening = (kind: DraftKind) => (!resumed && resume?.sheet === kind ? resume.serviceId : null)
  const find = (id: string | null) => stop.services.find((service) => service.id === id) ?? null
  const ending = find(endingId ?? reopening('execution'))
  const proofFor = find(proofId ?? reopening('proof'))
  const claiming = find(claimingId ?? reopening('claim'))
  const collecting = find(collectingId ?? reopening('collection'))
  const collectionSettings = referentials?.settings.collection as { methods?: { code: string; label: string }[]; canDeclare?: boolean } | undefined
  const targetOf = (service: ServiceView | null): DraftTarget => ({ tourId, stopId, serviceId: service?.id ?? '', orderId: (service?.order as { id?: string } | null | undefined)?.id ?? null })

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
      topKey={running.map((service) => service.id).join('|')}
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
      {running.map((service) => (
        <RunningService key={service.id} service={service} startedAt={stateOf(service).startedAt ?? ''} locked={stop.closing} onEnd={() => setEndingId(service.id)} />
      ))}
      <StopPeople stop={stop} />
      <StopPlace stop={stop} address={address} status={{ label: statusLabel(referentials, 'tour_stop', stop.status), tone: closed ? 'neutral' : reached ? 'info' : 'neutral' }} />
      {others.length > 0 ? (
        <Section title={fr.stopUi.services.title} count={stop.services.length} testID="stop-services">
          {others.map((service) => (
            <ServiceCard
              key={service.id}
              service={service}
              reached={reached}
              locked={stop.closing}
              referentials={referentials}
              outcomes={codes.serviceOutcomes ?? []}
              packages={stop.lines.filter((line) => line.service?.id === service.id).length}
              label={(code) => statusLabel(referentials, 'order_service', code)}
              onStart={() => { void act(() => delivery.commands.startService(stop, service)) }}
              onEnd={() => setEndingId(service.id)}
              onClose={(status, reason) => act(() => delivery.commands.closeService(stop, service, status, reason))}
              canCollect={collectionSettings?.canDeclare === true}
              onCollect={() => setCollectingId(service.id)}
            />
          ))}
        </Section>
      ) : null}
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
      <ProofClaims services={stop.services} reached={reached} locked={stop.closing} onProof={(service) => setProofId(service.id)} onClaim={(service) => setClaimingId(service.id)} />
      <SkipSheet visible={skipping} onClose={() => setSkipping(false)} onSkip={(reason) => act(() => delivery.commands.skip(stop, reason)).then(() => setSkipping(false))} />
      <ExecutionSheet
        service={ending}
        target={targetOf(ending)}
        onClose={() => { setEndingId(null); setResumed(true) }}
        onSave={async (items, photos) => { await act(() => delivery.commands.endService(stop, ending!, items, photos)) }}
      />
      <ClaimSheet
        service={claiming}
        target={targetOf(claiming)}
        types={(referentials?.settings.claims as { types?: { code: string; label: string }[] } | undefined)?.types ?? []}
        onClose={() => { setClaimingId(null); setResumed(true) }}
        onSave={async (input) => { await act(() => delivery.commands.claim(stop, claiming!, input)) }}
      />
      <CollectionSheet
        service={collecting}
        collection={collecting?.collection ?? null}
        target={targetOf(collecting)}
        methods={collectionSettings?.methods ?? []}
        onClose={() => { setCollectingId(null); setResumed(true) }}
        onSave={async (input) => { await act(() => delivery.commands.declareCollection(stop, collecting!, input)) }}
      />
      <ProofSheet
        service={proofFor}
        target={targetOf(proofFor)}
        onClose={() => { setProofId(null); setResumed(true) }}
        onSave={async (input) => { await act(() => delivery.commands.proof(stop, proofFor!, input)) }}
      />
    </Screen>
  )
}

const styles = StyleSheet.create({
  footer: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  main: { flex: 1 },
})
