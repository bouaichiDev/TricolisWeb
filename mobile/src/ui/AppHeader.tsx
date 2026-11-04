import type { ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { fr } from '@/i18n/fr'

import { BrandLogo } from './BrandLogo'
import type { IconName } from './Icon'
import { IconButton } from './IconButton'
import { spacing, type, usePalette } from './theme'

export interface HeaderAction {
  icon: IconName
  label: string
  onPress: () => void
  badge?: number
  testID?: string
}

interface AppHeaderProps {
  title: string
  subtitle?: string | null
  /** Une flèche de retour : sans elle, un écran racine, éventuellement avec le symbole `brand`. */
  onBack?: () => void
  brand?: boolean
  /** Deux au plus : le reste va dans une feuille. */
  actions?: readonly HeaderAction[]
  /** Un état compact à droite (badge, synchronisation). */
  right?: ReactNode
}

/** L'en-tête fixe d'un écran : retour, titre, état et actions. Les zones sûres restent à `Screen` et `ListScreen`. */
export function AppHeader({ title, subtitle, onBack, brand = false, actions = [], right }: AppHeaderProps) {
  const palette = usePalette()

  return (
    <View style={[styles.header, { backgroundColor: palette.surface, borderColor: palette.border }, onBack ? null : styles.noBack]} testID="app-header">
      {onBack ? <IconButton icon="arrowLeft" accessibilityLabel={fr.ui.back} onPress={onBack} testID="header-back" /> : null}
      {!onBack && brand ? <BrandLogo kind="symbol" width={30} /> : null}
      <View style={styles.titles}>
        <Text accessibilityRole="header" numberOfLines={2} style={[styles.title, { color: palette.text }]}>{title}</Text>
        {subtitle ? <Text numberOfLines={2} style={[styles.subtitle, { color: palette.muted }]}>{subtitle}</Text> : null}
      </View>
      {right}
      {actions.map((action) => (
        <IconButton key={action.label} icon={action.icon} accessibilityLabel={action.label} onPress={action.onPress} badge={action.badge} testID={action.testID} />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 56, paddingHorizontal: spacing.xs, paddingVertical: spacing.xs, borderBottomWidth: StyleSheet.hairlineWidth },
  noBack: { paddingLeft: spacing.lg, gap: spacing.sm },
  titles: { flex: 1 },
  title: { ...type.title },
  subtitle: { ...type.small },
})
