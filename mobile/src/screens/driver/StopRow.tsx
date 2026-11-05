import { StyleSheet, View } from 'react-native'

import type { StopView } from '@/driver/delivery/types'
import { fr } from '@/i18n/fr'
import { Card, type DetailLine, DetailLines, family, Icon, radius, spacing, StageBadge, StatusBadge, Text, type, usePalette } from '@/ui'

interface StopRowProps {
  stop: StopView
  statusText: string
  /** Fermé au serveur. */
  done: boolean
  /** Le prochain arrêt à faire : il se voit tout de suite. */
  next: boolean
  onPress: () => void
}

/** Un arrêt : son rang, le client, l'adresse, le créneau, le contact, les consignes. Ce qui manque n'a pas de ligne. */
export function StopRow({ stop, statusText, done, next, onPress }: StopRowProps) {
  const palette = usePalette()
  const slot = stop.services.find((service) => service.requestedFrom)
  const contact = stop.services.flatMap((service) => service.contacts).find((entry) => entry.phone)
  const address = fr.delivery.address(stop.address.line1, stop.address.postalCode, stop.address.city)
  const lines: DetailLine[] = [
    ...(address ? [{ text: address, icon: 'mapPin' as const }] : []),
    ...(slot ? [{ text: fr.delivery.window(slot.requestedFrom, slot.requestedTo), icon: 'clock' as const }] : []),
    ...(contact ? [{ text: `${contact.name}, ${contact.phone}`, icon: 'phone' as const }] : []),
    ...(stop.address.instructions ? [{ text: stop.address.instructions, icon: 'info' as const }] : []),
  ]
  const badge = done ? palette.surfaceAlt : next ? palette.primary : palette.primarySurface
  const onBadge = done ? palette.muted : next ? palette.onPrimary : palette.primary

  return (
    <Card onPress={onPress} tone={stop.refused !== null ? 'danger' : next ? 'info' : 'neutral'} testID={`stop-${stop.sequence}`}>
      <View style={styles.head}>
        <View style={[styles.rank, { backgroundColor: badge }]}>
          {done ? <Icon name="check" size={16} color={onBadge} /> : <Text style={[styles.rankText, { color: onBadge }]}>{stop.sequence}</Text>}
        </View>
        <Text style={[styles.title, { color: palette.text }]}>{fr.delivery.stop(stop.sequence, stop.address.name)}</Text>
        <StatusBadge label={statusText} tone={next ? 'info' : 'neutral'} />
      </View>
      {next ? <Text style={[styles.next, { color: palette.primary }]}>{fr.driver.ui.tour.nextBadge}</Text> : null}
      <DetailLines lines={lines} />
      {stop.waiting ? <StageBadge stage="device" label={fr.delivery.waiting[stop.waiting]} /> : null}
      {stop.refused !== null ? <Text style={[styles.refused, { color: palette.danger }]}>{fr.delivery.refused(stop.refused)}</Text> : null}
    </Card>
  )
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rank: { minWidth: 28, minHeight: 28, paddingHorizontal: spacing.xs, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  rankText: { ...type.small, fontFamily: family.condensedSemibold },
  title: { ...type.body, fontFamily: family.condensedSemibold, flex: 1 },
  next: { ...type.caption, fontFamily: family.condensedSemibold },
  refused: { ...type.small },
})
