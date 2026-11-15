import { memo } from 'react'
import { StyleSheet, View } from 'react-native'

import { anomalyNote } from '@/depot/receptions/damage'
import type { PackageView } from '@/depot/receptions/types'
import { fr } from '@/i18n/fr'
import { Button, PackageCard, spacing, Text, type Tone, type, usePalette } from '@/ui'

/** « Reçu, Bon état » : ce qui a été constaté, en clair. Un colis refusé n'est pas reçu : « Refusé » seul. */
export const describeFinding = (value: { presence?: string; condition?: string }) => {
  if (value.condition === 'refused') return fr.receptions.condition.refused
  const presence = fr.receptions.presence[(value.presence ?? 'expected') as keyof typeof fr.receptions.presence] ?? value.presence
  const condition = value.presence === 'received' && value.condition && value.condition !== 'unknown'
    ? `, ${fr.receptions.condition[value.condition as keyof typeof fr.receptions.condition] ?? value.condition}` : ''
  return `${presence}${condition}`
}

/** Le vert reste à ce que le serveur a confirmé : ce qui attend l'envoi reste neutre, à côté de son étape. */
function toneOf(pkg: PackageView): Tone {
  if (pkg.local?.kind === 'pending') return 'neutral'
  if (pkg.presence === 'missing' || pkg.condition === 'refused') return 'danger'
  if (pkg.condition === 'damaged') return 'warning'
  return pkg.presence === 'received' ? 'success' : 'neutral'
}

interface PackageRowProps {
  pkg: PackageView
  /** Absent : l'agent ne peut pas constater ici. */
  onCheck?: (pkg: PackageView) => void
  onKeepServer: (operationId: string) => void
}

/**
 * Un colis de la réception : l'état serveur, recouvert du constat en attente
 * (« En attente d'envoi »), ou une carte de conflit avec les deux valeurs ; et la suite
 * donnée à un dommage : l'anomalie ouverte (servie), ou celle qui s'ouvrira à l'envoi.
 */
export const PackageRow = memo(function PackageRow({ pkg, onCheck, onKeepServer }: PackageRowProps) {
  const palette = usePalette()
  const { local } = pkg
  const code = pkg.barcode ?? pkg.id
  const note = anomalyNote(pkg)
  const details = [
    ...(note ? [{ text: note.text, icon: 'clipboard' as const, tone: note.served ? 'warning' as const : undefined, testID: `anomaly-${pkg.barcode}` }] : []),
    ...(local?.kind === 'rejected' ? [{ text: fr.depot.reception.refused(local.message), icon: 'alertCircle' as const, tone: 'danger' as const }] : []),
  ]

  return (
    <PackageCard
      barcode={code}
      subtitle={pkg.description}
      status={{ label: describeFinding(local?.kind === 'pending' ? local.proposed : pkg), tone: toneOf(pkg) }}
      stage={local?.kind === 'pending' ? 'device' : null}
      stageLabel={fr.receptions.pendingBadge}
      details={details}
      tone={local?.kind === 'conflict' ? 'warning' : local?.kind === 'rejected' ? 'danger' : undefined}
      onPress={onCheck ? () => onCheck(pkg) : undefined}
      testID={`package-${pkg.barcode}`}
    >
      {local?.kind === 'conflict' ? (
        <View style={styles.conflict} accessibilityRole="alert">
          <Text style={[styles.title, { color: palette.warning }]}>{fr.receptions.conflict.title}</Text>
          <Text style={[styles.value, { color: palette.text }]}>{fr.receptions.conflict.server(describeFinding(local.server))}</Text>
          <Text style={[styles.value, { color: palette.text }]}>{fr.receptions.conflict.mine(describeFinding(local.proposed))}</Text>
          <View style={styles.actions}>
            <Button label={fr.receptions.conflict.keep} icon="server" size="sm" variant="secondary" onPress={() => onKeepServer(local.operationId)} testID={`keep-${pkg.barcode}`} />
            {onCheck ? <Button label={fr.receptions.conflict.redo} icon="refresh" size="sm" variant="tertiary" onPress={() => onCheck(pkg)} /> : null}
          </View>
        </View>
      ) : null}
    </PackageCard>
  )
})

const styles = StyleSheet.create({
  conflict: { gap: spacing.xs },
  title: { ...type.label },
  value: { ...type.small },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
})
