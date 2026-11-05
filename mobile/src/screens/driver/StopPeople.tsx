import { Linking, StyleSheet, View } from 'react-native'

import type { ServiceView, StopView } from '@/driver/delivery/types'
import { fr } from '@/i18n/fr'
import { Button, Card, family, Section, spacing, Text, type, usePalette } from '@/ui'

const t = fr.stopUi.people

interface Contact {
  name: string
  phone: string | null
  role?: string | null
  primary?: boolean
}

interface OrderGroup {
  key: string
  customer: string | null
  number: string | null
  contacts: Contact[]
}

/** Par commande : le donneur d'ordre et ses contacts, le contact principal d'abord. Un arrêt peut regrouper plusieurs commandes, avec des contacts différents. */
export function orderGroups(services: readonly ServiceView[]): OrderGroup[] {
  const groups = new Map<string, OrderGroup>()
  for (const service of services) {
    const order = service.order as { id?: string; number?: string | null; customer?: string | null } | null | undefined
    const key = order?.id ?? service.id
    const group = groups.get(key) ?? { key, customer: order?.customer ?? null, number: order?.number ?? null, contacts: [] }
    for (const contact of service.contacts as Contact[]) {
      if (!group.contacts.some((known) => known.name === contact.name && known.phone === contact.phone)) group.contacts.push(contact)
    }
    groups.set(key, group)
  }
  for (const group of groups.values()) group.contacts.sort((a, b) => Number(b.primary === true) - Number(a.primary === true))

  return [...groups.values()]
}

function Field({ label, value }: { label: string; value: string }) {
  const palette = usePalette()

  return (
    <View style={styles.field}>
      <Text style={[type.caption, { color: palette.muted }]}>{label}</Text>
      <Text style={[type.body, styles.value, { color: palette.text }]}>{value}</Text>
    </View>
  )
}

/**
 * Qui commande, qui reçoit, qui appeler. Le donneur d'ordre n'est pas le destinataire : celui-ci est le lieu et le contact du service, seules données que la base
 * connaît avant la livraison ; le nom du signataire n'arrive qu'avec la preuve. Ce qui manque n'a pas de ligne.
 */
export function StopPeople({ stop }: { stop: StopView }) {
  const palette = usePalette()
  const groups = orderGroups(stop.services)

  return (
    <Section title={t.title} testID="stop-people">
      <Card>
        {stop.address.name ? <Field label={t.recipient} value={stop.address.name} /> : null}
        {groups.map((group, index) => (
          <View key={group.key} style={[styles.group, index > 0 || stop.address.name ? { borderTopColor: palette.border, borderTopWidth: StyleSheet.hairlineWidth } : null]} testID={`stop-order-${group.number ?? group.key}`}>
            {group.customer ? <Field label={t.customer} value={group.customer} /> : null}
            {group.number ? <Text style={[type.small, { color: palette.muted }]}>{t.order(group.number)}</Text> : null}
            {group.contacts.map((contact) => (
              <View key={`${contact.name}-${contact.phone}`} style={styles.contact}>
                <View style={styles.grow}>
                  <Text style={[type.caption, { color: palette.muted }]}>{t.contact}</Text>
                  <Text style={[type.body, { color: palette.text }]}>{contact.name}</Text>
                  {contact.phone ? <Text style={[type.small, { color: palette.muted }]}>{contact.phone}</Text> : <Text style={[type.small, { color: palette.muted }]}>{t.noPhone}</Text>}
                </View>
                {contact.phone ? <Button label={t.call} icon="phone" size="sm" variant="secondary" inline accessibilityLabel={t.callLabel(contact.name)} onPress={() => { void Linking.openURL(`tel:${contact.phone}`) }} testID={`call-${contact.phone}`} /> : null}
              </View>
            ))}
          </View>
        ))}
      </Card>
    </Section>
  )
}

const styles = StyleSheet.create({
  field: { gap: spacing.xxs },
  value: { fontFamily: family.medium },
  group: { gap: spacing.xs, paddingTop: spacing.sm },
  contact: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingTop: spacing.xs },
  grow: { flex: 1 },
})
