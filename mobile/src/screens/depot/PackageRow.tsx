import { Pressable, StyleSheet, Text, View } from 'react-native'

import type { PackageView } from '@/depot/receptions/types'
import { fr } from '@/i18n/fr'
import { Button, radius, spacing, usePalette } from '@/ui'

const describe = (value: { presence?: string; condition?: string }) => {
  const presence = fr.receptions.presence[(value.presence ?? 'expected') as keyof typeof fr.receptions.presence] ?? value.presence
  const condition = value.presence === 'received' && value.condition && value.condition !== 'unknown'
    ? ` · ${fr.receptions.condition[value.condition as keyof typeof fr.receptions.condition] ?? value.condition}` : ''
  return `${presence}${condition}`
}

interface PackageRowProps {
  pkg: PackageView
  onCheck: (pkg: PackageView) => void
  onKeepServer: (operationId: string) => void
}

/**
 * Un colis de la réception : l'état serveur, recouvert du constat en attente
 * (« En attente d'envoi »), ou une carte de conflit avec les deux valeurs.
 */
export function PackageRow({ pkg, onCheck, onKeepServer }: PackageRowProps) {
  const palette = usePalette()
  const local = pkg.local

  return (
    <View style={[styles.row, { borderColor: local?.kind === 'conflict' ? palette.warning : palette.border, backgroundColor: palette.surface }]} testID={`package-${pkg.barcode}`}>
      <Pressable accessibilityRole="button" onPress={() => onCheck(pkg)} style={styles.main}>
        <Text style={[styles.code, { color: palette.text }]}>{pkg.barcode}</Text>
        <Text style={{ color: palette.muted }}>{describe(local?.kind === 'pending' ? local.proposed : pkg)}</Text>
        {local?.kind === 'pending' ? <Text style={{ color: palette.warning }}>{fr.receptions.pendingBadge}</Text> : null}
      </Pressable>
      {local?.kind === 'conflict' ? (
        <View style={styles.conflict} accessibilityRole="alert">
          <Text style={{ color: palette.warning, fontWeight: '600' }}>{fr.receptions.conflict.title}</Text>
          <Text style={{ color: palette.text }}>{fr.receptions.conflict.server(describe(local.server))}</Text>
          <Text style={{ color: palette.text }}>{fr.receptions.conflict.mine(describe(local.proposed))}</Text>
          <Button label={fr.receptions.conflict.keep} variant="secondary" onPress={() => onKeepServer(local.operationId)} testID={`keep-${pkg.barcode}`} />
          <Button label={fr.receptions.conflict.redo} onPress={() => onCheck(pkg)} />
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
