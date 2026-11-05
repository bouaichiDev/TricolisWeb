import { Linking, StyleSheet, View } from 'react-native'

import type { StopView } from '@/driver/delivery/types'
import { formatTime } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import { Button, Card, type DetailLine, DetailLines, Section, spacing, StatusBadge, Text, type Tone, type, usePalette } from '@/ui'

interface StopInfoProps {
  stop: StopView
  status: { label: string; tone: Tone }
  address: string
}

/** Où aller et qui appeler : adresse, étage, créneau, consignes ; itinéraire et appels en boutons compacts. Ce qui manque n'a pas de ligne. */
export function StopInfo({ stop, status, address }: StopInfoProps) {
  const palette = usePalette()
  const text = fr.driver.ui.stop
  const slot = stop.services.find((service) => service.requestedFrom)
  const contacts = stop.services.flatMap((service) => service.contacts).filter((contact) => contact.phone)
  const lines: DetailLine[] = [
    ...(stop.address.floor ? [{ text: text.floor(stop.address.floor), icon: 'building' as const }] : []),
    ...(slot ? [{ text: fr.delivery.window(slot.requestedFrom, slot.requestedTo), icon: 'clock' as const }] : []),
    ...(!slot && stop.plannedArrivalAt ? [{ text: text.planned(formatTime(stop.plannedArrivalAt)), icon: 'clock' as const }] : []),
    ...(stop.address.instructions ? [{ text: stop.address.instructions, icon: 'info' as const, tone: 'warning' as const }] : []),
  ]

  return (
    <Section title={text.information}>
      <Card>
        <View style={styles.head}>
          <Text style={[styles.address, { color: palette.text }]}>{address}</Text>
          <StatusBadge label={status.label} tone={status.tone} />
        </View>
        <DetailLines lines={lines} />
        <View style={styles.actions}>
          <Button label={fr.delivery.navigate} icon="navigation" size="sm" variant="secondary" inline onPress={() => { void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`) }} testID="stop-navigate" />
          {contacts.map((contact) => (
            <Button key={`${contact.name}-${contact.phone}`} label={fr.delivery.call(contact.name)} icon="phone" size="sm" variant="secondary" inline onPress={() => { void Linking.openURL(`tel:${contact.phone}`) }} />
          ))}
        </View>
      </Card>
    </Section>
  )
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.sm },
  address: { ...type.body, flex: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
})
