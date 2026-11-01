import { StyleSheet, Text, View } from 'react-native'

import { canConfirm } from '@/depot/returns/reconcile'
import type { LineGroup, ReturnLineView, ReturnView } from '@/depot/returns/types'
import { fr } from '@/i18n/fr'
import { Button, radius, spacing, usePalette } from '@/ui'

const t = fr.depotReturns
const ORDER: LineGroup[] = ['toConfirm', 'discrepancies', 'confirmed']

interface ReturnGroupsProps {
  view: ReturnView
  label: (code: string) => string
  onConfirm: (line: ReturnLineView) => void
}

/**
 * Les colis du retour par groupe : à confirmer, écarts (état différent de
 * celui du chauffeur, confirmé sans son scan), confirmés. Une confirmation
 * pas encore accusée est marquée « en attente d'envoi », un refus du serveur
 * est affiché sur le colis. Se confirment les colis d'un retour ouvert, et ceux
 * non retrouvés d'un retour clôturé.
 */
export function ReturnGroups({ view, label, onConfirm }: ReturnGroupsProps) {
  const palette = usePalette()

  return (
    <View style={styles.list}>
      {ORDER.map((key) => (
        <View key={key} style={styles.group} testID={`return-group-${key}`}>
          <Text accessibilityRole="header" style={[styles.heading, { color: palette.text }]}>{t.count(t.groups[key], view.groups[key].length)}</Text>
          {view.groups[key].length === 0 ? <Text style={{ color: palette.muted }}>{t.none}</Text> : null}
          {view.groups[key].map((line) => <ReturnLineItem key={line.servicePackageId} line={line} view={view} label={label} onConfirm={onConfirm} />)}
        </View>
      ))}
    </View>
  )
}

function ReturnLineItem({ line, view, label, onConfirm }: { line: ReturnLineView } & ReturnGroupsProps) {
  const palette = usePalette()
  const code = line.barcode ?? line.packageId ?? line.servicePackageId
  const condition = (value: string | null) => (value === null ? null : view.codes.conditions.find((entry) => entry.code === value)?.label ?? value)
  const depot = condition(line.confirmCondition)

  return (
    <View style={[styles.row, { borderColor: line.local?.kind === 'refused' ? palette.danger : palette.border, backgroundColor: palette.surface }]} testID={`return-line-${code}`}>
      <Text style={{ color: palette.text, fontWeight: '600' }}>{code}</Text>
      <Text style={{ color: palette.muted }}>{[line.customer.name, line.orderNumber].filter(Boolean).join(' · ')}</Text>
      <Text style={{ color: palette.text }}>{label(line.status)}</Text>
      {line.missing === true && line.group === 'toConfirm' ? <Text style={{ color: palette.warning }} testID={`return-missing-${code}`}>{t.line.missing}</Text> : null}
      <Text style={{ color: line.unloadedAt === null ? palette.warning : palette.text }}>{t.line.driverScan(condition(line.unloadCondition), line.unloadReason)}</Text>
      {depot !== null ? <Text style={{ color: palette.text }}>{t.line.depotCheck(depot, line.confirmReason)}</Text> : null}
      {line.locationCode ? <Text style={{ color: palette.muted }}>{t.line.location(line.locationCode)}</Text> : null}
      {line.discrepancies.map((kind) => <Text key={kind} style={{ color: palette.warning }}>{t.line[kind]}</Text>)}
      {line.local?.kind === 'pending'
        ? <Text style={{ color: palette.warning }} testID={`return-pending-${code}`}>{t.line.pending(condition(line.local.condition) ?? line.local.condition)}</Text>
        : null}
      {line.local?.kind === 'refused'
        ? <Text accessibilityRole="alert" style={{ color: palette.danger }} testID={`return-refused-${code}`}>{t.line.refused(line.local.message)}</Text>
        : null}
      {canConfirm(line, view) ? (
        <Button label={t.line.confirm} accessibilityLabel={t.line.confirmA11y(code)} variant="secondary" onPress={() => onConfirm(line)} testID={`confirm-${code}`} />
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
