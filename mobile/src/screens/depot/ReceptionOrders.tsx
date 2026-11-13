import { ScrollView, StyleSheet, View } from 'react-native'

import type { OrderGroup } from '@/depot/receptions/selectors'
import { fr } from '@/i18n/fr'
import { Button, Chip, spacing, Text, type, usePalette } from '@/ui'

const t = fr.depotReception.orders

interface ReceptionOrdersProps {
  groups: OrderGroup[]
  /** La commande choisie (toucher ou scanner son numéro), ou `null` : toutes. */
  selected: string | null
  onSelect: (orderId: string | null) => void
}

/**
 * Les commandes de la réception et leur avancement (« constatés / total », le « P: x/y » du
 * dossier legacy) : en choisir une n'affiche que ses colis. Rien quand une seule commande.
 */
export function ReceptionOrders({ groups, selected, onSelect }: ReceptionOrdersProps) {
  const palette = usePalette()
  const current = groups.find((group) => group.id === selected) ?? null
  if (groups.length < 2 && current === null) return null

  return (
    <View style={styles.root} testID="reception-orders">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled">
        {groups.map((group) => (
          <Chip
            key={group.id}
            label={t.chip(group.number, group.done, group.total)}
            selected={group.id === selected}
            onPress={() => onSelect(group.id === selected ? null : group.id)}
            testID={`order-${group.number ?? group.id}`}
          />
        ))}
      </ScrollView>
      {current ? (
        <View style={styles.filter}>
          <Text style={[styles.text, { color: palette.text }]}>{t.filtered(current.number)}</Text>
          <Button label={t.showAll} icon="close" size="sm" variant="secondary" inline onPress={() => onSelect(null)} testID="order-show-all" />
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { gap: spacing.sm },
  chips: { flexDirection: 'row', gap: spacing.sm },
  filter: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  text: { ...type.small, flexShrink: 1, flexGrow: 1 },
})
