import { StyleSheet, View } from 'react-native'

import { conditionOf, unloadable, unloadReasonOf } from '@/driver/returns/inventory'
import { truckLineStage } from '@/driver/returns/stage'
import type { GroupKey, TruckInventory, TruckLine } from '@/driver/returns/types'
import { isStranded } from '@/driver/tours/custody'
import { fr } from '@/i18n/fr'
import type { Referentials } from '@/offline/transport'
import { Button, Card, family, Icon, spacing, StageBadge, StatusBadge, Text, type, usePalette } from '@/ui'

import { lineTone } from './lineTone'

const ORDER: GroupKey[] = ['toDeliver', 'toReturn', 'exceptions', 'unloaded', 'returned']
type Group = GroupKey | 'stranded'

/** Une rangée de la liste virtualisée : le titre d'un groupe, ou un colis du groupe. */
export type TruckRow =
  | { kind: 'heading'; group: Group; count: number }
  | { kind: 'line'; group: Group; line: TruckLine }

const section = (group: Group, lines: TruckLine[]): TruckRow[] =>
  lines.length === 0 ? [] : [{ kind: 'heading', group, count: lines.length }, ...lines.map((line): TruckRow => ({ kind: 'line', group, line }))]

/** L'inventaire à plat, groupe après groupe, sans les groupes vides. Une tournée en retour seul n'a rien à livrer ; ce qui est resté chez le précédent vient à la fin, à part. */
export function truckRows(inventory: TruckInventory): TruckRow[] {
  return [
    ...ORDER.filter((group) => group !== 'toDeliver' || inventory.tour.returnOnly !== true).flatMap((group) => section(group, inventory.groups[group])),
    ...section('stranded', inventory.stranded),
  ]
}

export const truckRowKey = (row: TruckRow) => (row.kind === 'heading' ? `group-${row.group}` : row.line.id)

interface TruckRowItemProps {
  row: TruckRow
  inventory: TruckInventory
  label: (code: string) => string
  referentials: Referentials | null
  /** Le déchargement est ouvert (retour pas encore clôturé, codes servis). */
  open: boolean
  onUnload: (line: TruckLine) => void
}

/**
 * Une rangée de l'inventaire du camion : à livrer, à retourner, endommagés et exceptions, déchargés à
 * confirmer par le dépôt, retournés. Enregistré sur l'appareil, reçu par le serveur et confirmé au dépôt
 * se distinguent par leur badge ; un refus du serveur est affiché sur le colis.
 */
export function TruckRowItem({ row, inventory, label, referentials, open, onUnload }: TruckRowItemProps) {
  const palette = usePalette()

  if (row.kind === 'heading') {
    const title = row.group === 'stranded' ? fr.driver.ui.custody.strandedGroup : fr.returns.groups[row.group]
    return (
      <View style={styles.heading} testID={`group-${row.group}`}>
        <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{fr.returns.count(title, row.count)}</Text>
        {row.group === 'stranded' ? <Text style={[styles.small, { color: palette.muted }]}>{fr.driver.ui.custody.strandedHint}</Text> : null}
      </View>
    )
  }

  const { line, group } = row
  const code = line.package.barcode ?? line.package.id
  const condition = conditionOf(line, inventory.codes)
  const place = line.replanned === true || line.stop.sequence === null ? fr.returns.replanned : fr.delivery.stop(line.stop.sequence, line.stop.name)
  const stage = isStranded(line) ? null : truckLineStage(line, inventory.codes)

  return (
    <Card tone={line.unload?.kind === 'refused' ? 'danger' : 'neutral'} testID={`truck-line-${code}`}>
      <View style={styles.head}>
        <Icon name="package" size={18} color={palette.muted} />
        <Text style={[styles.code, { color: palette.text }]} testID={`group-${group}-${code}`}>{code}</Text>
        <StatusBadge label={label(line.shown)} tone={isStranded(line) ? 'neutral' : lineTone(line.shown, referentials)} />
      </View>
      <Text style={[styles.small, { color: palette.muted }]}>{place}{line.order.customer.name ? `, ${line.order.customer.name}` : ''}</Text>
      {condition ? <Text style={[styles.small, { color: condition.requiresReason ? palette.warning : palette.text }]}>{fr.returns.condition(condition.label, unloadReasonOf(line))}</Text> : null}
      {stage === 'device' ? <StageBadge stage="device" label={fr.returns.pending} testID={`truck-pending-${code}`} /> : null}
      {stage === 'server' ? <StageBadge stage="server" testID={`truck-server-${code}`} /> : null}
      {stage === 'depot' ? <StageBadge stage="depot" testID={`truck-depot-${code}`} /> : null}
      {line.unload?.kind === 'refused' ? <Text accessibilityRole="alert" style={[styles.small, { color: palette.danger }]} testID={`truck-refused-${code}`}>{fr.returns.refused(line.unload.message)}</Text> : null}
      {open && unloadable(line, inventory.codes) ? (
        <Button label={fr.returns.unload} accessibilityLabel={fr.returns.unloadA11y(code)} icon="undo" size="sm" variant="secondary" inline onPress={() => onUnload(line)} testID={`unload-${code}`} />
      ) : null}
    </Card>
  )
}

const styles = StyleSheet.create({
  heading: { gap: spacing.xxs, paddingHorizontal: spacing.page, paddingTop: spacing.md, paddingBottom: spacing.sm },
  title: { ...type.label },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  code: { ...type.body, fontFamily: family.condensedSemibold, flex: 1 },
  small: { ...type.small },
})
