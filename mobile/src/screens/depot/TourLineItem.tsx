import { memo } from 'react'
import { StyleSheet, View } from 'react-native'

import type { LineView } from '@/depot/tours/types'
import { fr } from '@/i18n/fr'
import { Button, type DetailLine, PackageCard, spacing, Text, type, usePalette } from '@/ui'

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
export const TourLineItem = memo(function TourLineItem({ line, label, onOpen, onKeepServer, conflictHint }: TourLineItemProps) {
  const palette = usePalette()
  const { local } = line
  const code = line.package.barcode ?? line.package.id
  const details: DetailLine[] = [
    ...(line.replanned === true ? [{ text: fr.returns.replanned, icon: 'alert' as const, tone: 'warning' as const }] : []),
    ...(line.alsoOn.length > 0 ? [{ text: fr.tours.alsoOn(line.alsoOn), icon: 'swap' as const, tone: 'warning' as const }] : []),
    ...(local?.kind === 'rejected' ? [{ text: fr.tours.rejected(label(local.proposed), local.message), icon: 'alertCircle' as const, tone: 'danger' as const }] : []),
  ]

  return (
    <PackageCard
      barcode={code}
      subtitle={`${fr.stock.location(line.locationCode)}, ${line.order.customer.name ?? ''}`}
      status={{ label: label(line.shown) }}
      stage={local?.kind === 'pending' ? 'device' : null}
      stageLabel={fr.receptions.pendingBadge}
      details={details}
      tone={local?.kind === 'conflict' ? 'warning' : local?.kind === 'rejected' ? 'danger' : undefined}
      onPress={() => onOpen(line)}
      testID={`line-${code}`}
    >
      {local?.kind === 'conflict' ? (
        <View style={styles.conflict} accessibilityRole="alert">
          <Text style={[styles.title, { color: palette.warning }]}>{local.message ?? fr.tours.conflict.title}</Text>
          <Text style={[styles.value, { color: palette.text }]}>{fr.tours.conflict.server(label(local.server.preparation ?? ''))}</Text>
          <Text style={[styles.value, { color: palette.text }]}>{fr.tours.conflict.mine(label(local.proposed))}</Text>
          {conflictHint ? <Text style={[styles.value, { color: palette.text }]} testID={`conflict-hint-${code}`}>{conflictHint}</Text> : null}
          <Button label={fr.tours.conflict.keep} icon="server" size="sm" variant="secondary" onPress={() => onKeepServer(local.operationId)} testID={`keep-${code}`} />
        </View>
      ) : null}
    </PackageCard>
  )
})

const styles = StyleSheet.create({
  conflict: { gap: spacing.xs },
  title: { ...type.label },
  value: { ...type.small },
})
