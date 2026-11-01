import { StyleSheet, Text, View } from 'react-native'

import { conditionOf, unloadable, unloadReasonOf } from '@/driver/returns/inventory'
import type { GroupKey, TruckInventory, TruckLine } from '@/driver/returns/types'
import { fr } from '@/i18n/fr'
import { Button, radius, spacing, usePalette } from '@/ui'

const ORDER: GroupKey[] = ['toDeliver', 'toReturn', 'exceptions', 'unloaded', 'returned']

interface TruckGroupsProps {
  inventory: TruckInventory
  label: (code: string) => string
  /** Le déchargement est ouvert (retour pas encore clôturé, codes servis). */
  open: boolean
  onUnload: (line: TruckLine) => void
}

/**
 * L'inventaire du camion par groupe : à livrer, à retourner, endommagés et
 * exceptions, déchargés à confirmer par le dépôt, retournés. Un geste de
 * l'appareil pas encore accusé est marqué « en attente d'envoi », un refus du
 * serveur est affiché sur le colis. Une tournée en retour seul n'a rien à livrer.
 */
export function TruckGroups({ inventory, label, open, onUnload }: TruckGroupsProps) {
  const palette = usePalette()

  return (
    <View style={styles.list}>
      {ORDER.filter((key) => key !== 'toDeliver' || inventory.tour.returnOnly !== true).map((key) => {
        const lines = inventory.groups[key]
        return (
          <View key={key} style={styles.group} testID={`group-${key}`}>
            <Text accessibilityRole="header" style={[styles.heading, { color: palette.text }]}>{fr.returns.count(fr.returns.groups[key], lines.length)}</Text>
            {lines.length === 0 ? <Text style={{ color: palette.muted }}>{fr.returns.none}</Text> : null}
            {lines.map((line) => <TruckLineItem key={line.id} line={line} inventory={inventory} label={label} open={open} onUnload={onUnload} />)}
          </View>
        )
      })}
    </View>
  )
}

function TruckLineItem({ line, inventory, label, open, onUnload }: { line: TruckLine } & TruckGroupsProps) {
  const palette = usePalette()
  const code = line.package.barcode ?? line.package.id
  const condition = conditionOf(line, inventory.codes)
  const place = line.replanned === true || line.stop.sequence === null ? fr.returns.replanned : fr.delivery.stop(line.stop.sequence, line.stop.name)

  return (
    <View style={[styles.row, { borderColor: line.unload?.kind === 'refused' ? palette.danger : palette.border, backgroundColor: palette.surface }]} testID={`truck-line-${code}`}>
      <Text style={{ color: palette.text, fontWeight: '600' }}>{code}</Text>
      <Text style={{ color: palette.muted }}>{place}{line.order.customer.name ? ` · ${line.order.customer.name}` : ''}</Text>
      <Text style={{ color: palette.text }}>{label(line.shown)}</Text>
      {condition ? <Text style={{ color: condition.requiresReason ? palette.warning : palette.text }}>{fr.returns.condition(condition.label, unloadReasonOf(line))}</Text> : null}
      {line.pending ? <Text style={{ color: palette.warning }} testID={`truck-pending-${code}`}>{fr.returns.pending}</Text> : null}
      {line.unload?.kind === 'refused' ? <Text accessibilityRole="alert" style={{ color: palette.danger }} testID={`truck-refused-${code}`}>{fr.returns.refused(line.unload.message)}</Text> : null}
      {open && unloadable(line, inventory.codes) ? (
        <Button label={fr.returns.unload} accessibilityLabel={fr.returns.unloadA11y(code)} variant="secondary" onPress={() => onUnload(line)} testID={`unload-${code}`} />
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  list: { gap: spacing.md },
  group: { gap: spacing.sm },
  heading: { fontWeight: '700' },
  row: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.xs },
})
