import { Pressable, StyleSheet, Text, View } from 'react-native'

import type { LineView } from '@/depot/tours/types'
import { fr } from '@/i18n/fr'
import { Button, radius, spacing, usePalette } from '@/ui'

interface TourLineItemProps {
  line: LineView
  label: (code: string) => string
  onOpen: (line: LineView) => void
  onKeepServer: (operationId: string) => void
  /** Ce que l'agent peut faire d'un conflit, en plus de garder la valeur du serveur. */
  conflictHint?: string
}

/**
 * Un colis de la tournée : emplacement, état de préparation (en attente
 * d'envoi le cas échéant), autre tournée qui le porte, ou carte de conflit, qui donne
 * la raison du serveur : une anomalie, une autre tournée, un autre agent. Ligne partagée
 * par la préparation du dépôt et le chargement du chauffeur.
 */
export function TourLineItem({ line, label, onOpen, onKeepServer, conflictHint }: TourLineItemProps) {
  const palette = usePalette()
  const local = line.local
  const code = line.package.barcode ?? line.package.id

  return (
    <View style={[styles.row, { borderColor: local?.kind === 'conflict' ? palette.warning : palette.border, backgroundColor: palette.surface }]}>
      <Pressable accessibilityRole="button" onPress={() => onOpen(line)} style={styles.main} testID={`line-${code}`}>
        <Text style={[styles.code, { color: palette.text }]}>{code}</Text>
        <Text style={{ color: palette.muted }}>{`${fr.stock.location(line.locationCode)} · ${line.order.customer.name ?? ''}`}</Text>
        <Text style={{ color: palette.text }}>{label(line.shown)}</Text>
        {local?.kind === 'pending' ? <Text style={{ color: palette.warning }}>{fr.receptions.pendingBadge}</Text> : null}
        {line.replanned === true ? <Text style={{ color: palette.warning }}>{fr.returns.replanned}</Text> : null}
        {line.alsoOn.length > 0 ? <Text style={{ color: palette.warning }}>{fr.tours.alsoOn(line.alsoOn)}</Text> : null}
        {local?.kind === 'rejected' ? <Text style={{ color: palette.danger }}>{fr.tours.rejected(label(local.proposed), local.message)}</Text> : null}
      </Pressable>
      {local?.kind === 'conflict' ? (
        <View style={styles.conflict} accessibilityRole="alert">
          <Text style={{ color: palette.warning, fontWeight: '600' }}>{local.message ?? fr.tours.conflict.title}</Text>
          <Text style={{ color: palette.text }}>{fr.tours.conflict.server(label(local.server.preparation ?? ''))}</Text>
          <Text style={{ color: palette.text }}>{fr.tours.conflict.mine(label(local.proposed))}</Text>
          {conflictHint ? <Text style={{ color: palette.text }} testID={`conflict-hint-${code}`}>{conflictHint}</Text> : null}
          <Button label={fr.tours.conflict.keep} variant="secondary" onPress={() => onKeepServer(local.operationId)} testID={`keep-${code}`} />
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  main: { gap: 2 },
  code: { fontWeight: '600' },
  conflict: { gap: spacing.sm },
})
