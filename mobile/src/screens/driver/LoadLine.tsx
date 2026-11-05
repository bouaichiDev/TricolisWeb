import { StyleSheet, View } from 'react-native'

import type { LineView } from '@/depot/tours/types'
import { custodyOf } from '@/driver/tours/custody'
import { fr } from '@/i18n/fr'
import type { Referentials } from '@/offline/transport'
import { Button, type DetailLine, PackageCard, spacing, StageBadge, Text, type, usePalette } from '@/ui'

import { lineTone } from './lineTone'

interface LoadLineProps {
  line: LineView
  label: (code: string) => string
  referentials: Referentials | null
  onKeepServer: (operationId: string) => void
  /** Ce que le chauffeur peut faire d'un conflit, en plus de garder la valeur du serveur. */
  conflictHint?: string
}

/**
 * Un colis au chargement : son état, ce qui attend l'envoi, à part ; un colis à reprendre, ou resté chez
 * le chauffeur précédent ; un conflit, avec la raison du serveur : une anomalie, une autre tournée, un autre agent.
 */
export function LoadLine({ line, label, referentials, onKeepServer, conflictHint }: LoadLineProps) {
  const palette = usePalette()
  const { local } = line
  const code = line.package.barcode ?? line.package.id
  const custody = custodyOf(line)
  const details: DetailLine[] = [
    ...(custody === 'stranded' ? [{ text: fr.driver.ui.custody.stranded, icon: 'alert' as const, tone: 'warning' as const, testID: `stranded-${code}` }] : []),
    ...(custody === 'transfer' && local?.kind !== 'pending' ? [{ text: fr.driver.ui.custody.transfer, icon: 'swap' as const, tone: 'info' as const, testID: `transfer-${code}` }] : []),
    ...(line.replanned === true ? [{ text: fr.returns.replanned, icon: 'info' as const, tone: 'warning' as const }] : []),
    ...(line.alsoOn.length > 0 ? [{ text: fr.tours.alsoOn(line.alsoOn), icon: 'info' as const, tone: 'warning' as const }] : []),
    ...(local?.kind === 'rejected' ? [{ text: fr.tours.rejected(label(local.proposed), local.message), icon: 'closeCircle' as const, tone: 'danger' as const }] : []),
  ]

  return (
    <PackageCard
      barcode={code}
      subtitle={`${fr.stock.location(line.locationCode)}, ${line.order.customer.name ?? ''}`}
      status={{ label: label(line.shown), tone: custody === 'stranded' ? 'neutral' : lineTone(line.shown, referentials) }}
      details={details}
      tone={local?.kind === 'conflict' ? 'warning' : undefined}
      testID={`line-${code}`}
    >
      {local?.kind === 'pending' ? <StageBadge stage="device" label={fr.receptions.pendingBadge} /> : null}
      {local?.kind === 'conflict' ? (
        <View style={styles.conflict} accessibilityRole="alert">
          <Text style={[styles.title, { color: palette.warning }]}>{local.message ?? fr.tours.conflict.title}</Text>
          <Text style={[styles.small, { color: palette.text }]}>{fr.tours.conflict.server(label(local.server.preparation ?? ''))}</Text>
          <Text style={[styles.small, { color: palette.text }]}>{fr.tours.conflict.mine(label(local.proposed))}</Text>
          {conflictHint ? <Text style={[styles.small, { color: palette.text }]} testID={`conflict-hint-${code}`}>{conflictHint}</Text> : null}
          <Button label={fr.tours.conflict.keep} size="sm" variant="secondary" inline onPress={() => onKeepServer(local.operationId)} testID={`keep-${code}`} />
        </View>
      ) : null}
    </PackageCard>
  )
}

const styles = StyleSheet.create({
  conflict: { gap: spacing.xs },
  title: { ...type.label },
  small: { ...type.small },
})
