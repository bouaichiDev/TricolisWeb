import { memo } from 'react'
import { StyleSheet, View } from 'react-native'

import { canConfirm } from '@/depot/returns/reconcile'
import type { LineGroup, ReturnLineView, ReturnView } from '@/depot/returns/types'
import { fr } from '@/i18n/fr'
import { Button, type DetailLine, DetailLines, PackageCard, spacing, StageBadge, Text, type, usePalette } from '@/ui'

const t = fr.depotReturns

/** L'en-tête d'un groupe de colis : à confirmer, écarts, confirmés. */
export function ReturnGroupHeader({ group, count }: { group: LineGroup; count: number }) {
  const palette = usePalette()

  return <Text accessibilityRole="header" style={[styles.heading, { color: palette.text }]} testID={`return-group-${group}`}>{t.count(t.groups[group], count)}</Text>
}

interface ReturnLineProps {
  line: ReturnLineView
  view: ReturnView
  label: (code: string) => string
  onConfirm: (line: ReturnLineView) => void
}

/**
 * Un colis du retour. Une confirmation pas encore accusée est marquée « en attente d'envoi », un refus du serveur est
 * affiché sur le colis. Se confirment les colis d'un retour ouvert, et ceux non retrouvés d'un retour clôturé.
 */
export const ReturnLineItem = memo(function ReturnLineItem({ line, view, label, onConfirm }: ReturnLineProps) {
  const palette = usePalette()
  const code = line.barcode ?? line.packageId ?? line.servicePackageId
  const condition = (value: string | null) => (value === null ? null : view.codes.conditions.find((entry) => entry.code === value)?.label ?? value)
  const depot = condition(line.confirmCondition)
  const details: DetailLine[] = [
    { text: t.line.driverScan(condition(line.unloadCondition), line.unloadReason), icon: 'truck', tone: line.unloadedAt === null ? 'warning' : undefined },
    ...(depot !== null ? [{ text: t.line.depotCheck(depot, line.confirmReason), icon: 'warehouse' as const }] : []),
    ...(line.locationCode ? [{ text: t.line.location(line.locationCode), icon: 'mapPin' as const }] : []),
    ...line.discrepancies.map((kind) => ({ text: t.line[kind], icon: 'alert' as const, tone: 'warning' as const })),
  ]

  return (
    <PackageCard
      barcode={code}
      subtitle={[line.customer.name, line.orderNumber].filter(Boolean).join(', ')}
      status={{ label: label(line.status) }}
      details={details}
      tone={line.local?.kind === 'refused' ? 'danger' : undefined}
      testID={`return-line-${code}`}
    >
      {line.missing === true && line.group === 'toConfirm' ? <DetailLines lines={[{ text: t.line.missing, icon: 'packageX', tone: 'warning', testID: `return-missing-${code}` }]} /> : null}
      {line.local?.kind === 'pending' ? <StageBadge stage="device" label={t.line.pending(condition(line.local.condition) ?? line.local.condition)} testID={`return-pending-${code}`} /> : null}
      {line.local?.kind === 'refused' ? <Text accessibilityRole="alert" style={[styles.refused, { color: palette.danger }]} testID={`return-refused-${code}`}>{t.line.refused(line.local.message)}</Text> : null}
      {canConfirm(line, view) ? (
        <View style={styles.action}>
          <Button label={t.line.confirm} accessibilityLabel={t.line.confirmA11y(code)} icon="packageCheck" size="sm" variant="secondary" inline onPress={() => onConfirm(line)} testID={`confirm-${code}`} />
        </View>
      ) : null}
    </PackageCard>
  )
})

const styles = StyleSheet.create({
  heading: { ...type.label, marginTop: spacing.xs, paddingHorizontal: spacing.page, paddingTop: spacing.md, paddingBottom: spacing.sm },
  refused: { ...type.small },
  action: { marginTop: spacing.xxs },
})
