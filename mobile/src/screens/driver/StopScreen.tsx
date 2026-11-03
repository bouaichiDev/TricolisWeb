import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Linking, Text, View } from 'react-native'

import { statusLabel, useReferentials } from '@/depot/receptions/useReceptions'
import type { ServiceView } from '@/driver/delivery/types'
import { useStop } from '@/driver/delivery/useDelivery'
import { reloadable } from '@/driver/tours/reload'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { Banner, Button, Screen, spacing, TextField, usePalette } from '@/ui'

import { ClaimSheet } from './ClaimSheet'
import { ExecutionSheet } from './ExecutionSheet'
import { ProofSheet } from './ProofSheet'
import { ServiceCard } from './ServiceCard'
import { StopPackages } from './StopPackages'

/**
 * L'arrêt : adresse, contacts, itinéraire (application de navigation du
 * téléphone), arrivée / fin / passage, colis à livrer, prestations, preuve.
 * Tout s'écrit sur l'appareil et part à la synchronisation, dans l'ordre.
 */
export function StopScreen({ tourId, stopId }: { tourId: string; stopId: string }) {
  const { delivery } = useServices()
  const { runner } = useSync()
  const router = useRouter()
  const palette = usePalette()
  const referentials = useReferentials()
  const { data: stop, loading, reload } = useStop(tourId, stopId)
  const [skipping, setSkipping] = useState(false)
  const [skipReason, setSkipReason] = useState('')
  const [proofFor, setProofFor] = useState<ServiceView | null>(null)
  const [ending, setEnding] = useState<ServiceView | null>(null)
  const [claiming, setClaiming] = useState<ServiceView | null>(null)

  if (stop === null) return loading ? null : <Screen title={fr.delivery.stops}><Banner tone="warning" message={fr.delivery.notFound} /></Screen>

  const codes = {
    ...((referentials?.settings.delivery ?? {}) as { delivered?: string; outcomes?: string[]; serviceOutcomes?: string[] }),
    loaded: (referentials?.settings.loading as { loaded?: string } | undefined)?.loaded,
  }
  const reached = stop.reached
  const address = fr.delivery.address(stop.address.line1, stop.address.postalCode, stop.address.city)
  const window = stop.services.find((service) => service.requestedFrom)

  async function act(write: () => Promise<unknown>) {
    await write()
    await reload()
    await runner.refresh()
    runner.syncSoon()
  }

  return (
    <Screen title={fr.delivery.stop(stop.sequence, stop.address.name)} subtitle={address}>
      {window ? <Text style={{ color: palette.text }}>{fr.delivery.window(window.requestedFrom, window.requestedTo)}</Text> : null}
      {stop.address.instructions ? <Text style={{ color: palette.muted }}>{stop.address.instructions}</Text> : null}
      <View style={{ gap: spacing.sm }}>
        <Button label={fr.delivery.navigate} variant="secondary" onPress={() => { void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`) }} />
        {stop.services.flatMap((service) => service.contacts).filter((contact) => contact.phone).map((contact) => (
          <Button key={`${contact.name}-${contact.phone}`} label={fr.delivery.call(contact.name)} variant="secondary" onPress={() => { void Linking.openURL(`tel:${contact.phone}`) }} />
        ))}
      </View>
      {stop.waiting ? <Banner tone="info" message={fr.delivery.waiting[stop.waiting]} /> : null}
      {stop.refused !== null ? <Banner tone="danger" message={fr.delivery.refused(stop.refused)} /> : null}
      {stop.closing ? <Banner tone="info" message={fr.completion.stopClosing} testID="stop-closing" /> : null}
      {stop.next.arrive ? <Button label={fr.delivery.arrive} onPress={() => { void act(() => delivery.commands.arrive(stop)) }} testID="stop-arrive" /> : null}
      <StopPackages
        lines={stop.lines}
        reached={reached}
        codes={codes}
        statuses={referentials?.statuses ?? []}
        label={(code) => statusLabel(referentials, 'order_service_package', code)}
        onDeliver={(line, status, reason) => act(() => delivery.commands.deliver(stop, line, status, reason))}
        canReload={(line) => !stop.closing && line.local?.kind !== 'pending' && reloadable(line, referentials)}
        onReload={() => router.push(`/driver/tours/${tourId}`)}
      />
      <Text style={{ color: palette.text, fontWeight: '700' }}>{fr.delivery.services}</Text>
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
          onClaim={() => setClaiming(service)}
          onClose={(status, reason) => act(() => delivery.commands.closeService(stop, service, status, reason))}
          onProof={() => setProofFor(service)}
        />
      ))}
      {stop.next.complete ? <Button label={fr.delivery.complete} onPress={() => { void act(() => delivery.commands.complete(stop)) }} testID="stop-complete" /> : null}
      {stop.next.skip && !skipping ? <Button label={fr.delivery.skip} variant="secondary" onPress={() => setSkipping(true)} testID="stop-skip" /> : null}
      {skipping ? (
        <>
          <TextField label={fr.delivery.skipReason} value={skipReason} onChangeText={setSkipReason} testID="stop-skip-reason" />
          <Button
            label={fr.delivery.skipConfirm}
            disabled={skipReason.trim() === ''}
            onPress={() => { void act(() => delivery.commands.skip(stop, skipReason)).then(() => setSkipping(false)) }}
            testID="stop-skip-confirm"
          />
        </>
      ) : null}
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
