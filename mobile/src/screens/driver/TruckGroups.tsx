import { StyleSheet, Text, View } from 'react-native'

import { conditionOf, unloadable, unloadReasonOf } from '@/driver/returns/inventory'
import type { GroupKey, TruckInventory, TruckLine } from '@/driver/returns/types'
import { fr } from '@/i18n/fr'
import { Button, radius, spacing, usePalette } from '@/ui'

const ORDER: GroupKey[] = ['toDeliver', 'toReturn', 'exceptions', 'unloaded', 'returned']

/** Une rangée de la liste virtualisée : le titre d'un groupe, ou un colis du groupe. */
export type TruckRow =
  | { kind: 'heading'; group: GroupKey; count: number }
  | { kind: 'line'; group: GroupKey; line: TruckLine }

/** L'inventaire à plat, groupe après groupe. Une tournée en retour seul n'a rien à livrer. */
export function truckRows(inventory: TruckInventory): TruckRow[] {
  return ORDER.filter((group) => group !== 'toDeliver' || inventory.tour.returnOnly !== true).flatMap((group): TruckRow[] => {
    const lines = inventory.groups[group]
    return [{ kind: 'heading', group, count: lines.length }, ...lines.map((line): TruckRow => ({ kind: 'line', group, line }))]
  })
}

export const truckRowKey = (row: TruckRow) => (row.kind === 'heading' ? `group-${row.group}` : row.line.id)

interface TruckRowItemProps {
  row: TruckRow
  inventory: TruckInventory
  label: (code: string) => string
  /** Le déchargement est ouvert (retour pas encore clôturé, codes servis). */
  open: boolean
  onUnload: (line: TruckLine) => void
}

/**
 * Une rangée de l'inventaire du camion : à livrer, à retourner, endommagés et
 * exceptions, déchargés à confirmer par le dépôt, retournés. Un geste de
 * l'appareil pas encore accusé est marqué « en attente d'envoi », un refus du
 * serveur est affiché sur le colis.
 */
export function TruckRowItem({ row, inventory, label, open, onUnload }: TruckRowItemProps) {
  const palette = usePalette()

  if (row.kind === 'heading') {
    return (
      <View style={styles.heading} testID={`group-${row.group}`}>
        <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{fr.returns.count(fr.returns.groups[row.group], row.count)}</Text>
        {row.count === 0 ? <Text style={{ color: palette.muted }}>{fr.returns.none}</Text> : null}
      </View>
    )
  }

  const { line, group } = row
  const code = line.package.barcode ?? line.package.id
  const condition = conditionOf(line, inventory.codes)
  const place = line.replanned === true || line.stop.sequence === null ? fr.returns.replanned : fr.delivery.stop(line.stop.sequence, line.stop.name)

  return (
    <View style={[styles.row, { borderColor: line.unload?.kind === 'refused' ? palette.danger : palette.border, backgroundColor: palette.surface }]} testID={`truck-line-${code}`}>
      <Text style={{ color: palette.text, fontWeight: '600' }} testID={`group-${group}-${code}`}>{code}</Text>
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
  heading: { gap: spacing.sm },
  title: { fontWeight: '700' },
  row: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.xs },
})
