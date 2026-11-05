import { Linking, StyleSheet, View } from 'react-native'

import type { StopView } from '@/driver/delivery/types'
import { formatTime } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import { Button, Card, type DetailLine, DetailLines, Section, spacing, StatusBadge, Text, type Tone, type, usePalette } from '@/ui'

const t = fr.stopUi.place

const hhmm = (time: unknown) => (typeof time === 'string' ? time.slice(0, 5) : null)

/** Les coordonnées si le serveur les connaît : plus sûres qu'un texte d'adresse. */
export function routeUrl(stop: Pick<StopView, 'address'>, address: string): string {
  const { latitude, longitude } = stop.address as { latitude?: number | null; longitude?: number | null }
  const destination = latitude != null && longitude != null ? `${latitude},${longitude}` : encodeURIComponent(address)
  return `https://www.google.com/maps/dir/?api=1&destination=${destination}`
}

interface StopPlaceProps {
  stop: StopView
  address: string
  status: { label: string; tone: Tone }
}

/** Où aller et quand : adresse complète, étage, créneaux, consignes d'accès et de commande, itinéraire. Ce qui manque n'a pas de ligne. */
export function StopPlace({ stop, address, status }: StopPlaceProps) {
  const palette = usePalette()
  const place = stop.address as StopView['address'] & { timeWindowFrom?: unknown; timeWindowTo?: unknown; line2?: string | null }
  const slots = [...new Map(stop.services.filter((service) => service.requestedFrom).map((service) => [`${service.requestedFrom}|${service.requestedTo}`, service])).values()]
  const remarks = [...new Set(stop.services.map((service) => (service.order as { remark?: string | null } | null | undefined)?.remark).filter((remark): remark is string => Boolean(remark)))]
  const from = hhmm(place.timeWindowFrom)
  const to = hhmm(place.timeWindowTo)
  const lines: DetailLine[] = [
    ...(place.line2 ? [{ text: place.line2, icon: 'mapPin' as const }] : []),
    ...(place.floor ? [{ text: t.floor(place.floor), icon: 'building' as const }] : []),
    ...slots.map((slot) => ({ text: fr.delivery.window(slot.requestedFrom, slot.requestedTo), icon: 'clock' as const })),
    ...(slots.length === 0 && stop.plannedArrivalAt ? [{ text: fr.driver.ui.stop.planned(formatTime(stop.plannedArrivalAt)), icon: 'clock' as const }] : []),
    ...(from && to ? [{ text: t.window(from, to), icon: 'clock' as const }] : []),
    ...(place.instructions ? [{ text: place.instructions, icon: 'info' as const, tone: 'warning' as const }] : []),
    ...remarks.map((remark) => ({ text: t.remark(remark), icon: 'info' as const, tone: 'warning' as const })),
  ]

  return (
    <Section title={t.title} testID="stop-place">
      <Card>
        <View style={styles.head}>
          <Text style={[type.body, styles.address, { color: palette.text }]}>{address}</Text>
          <StatusBadge label={status.label} tone={status.tone} />
        </View>
        <DetailLines lines={lines} />
        <Button label={t.route} icon="navigation" size="sm" variant="secondary" inline onPress={() => { void Linking.openURL(routeUrl(stop, address)) }} testID="stop-route" />
      </Card>
    </Section>
  )
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.sm },
  address: { flex: 1 },
})
