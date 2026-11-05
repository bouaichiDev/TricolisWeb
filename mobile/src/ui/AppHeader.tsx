import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { fr } from '@/i18n/fr'

import { BrandLogo } from './BrandLogo'
import { FacetEdge } from './FacetEdge'
import { HeaderStatus } from './HeaderStatus'
import type { IconName } from './Icon'
import { IconButton } from './IconButton'
import { spacing, type, usePalette } from './theme'
import { Text } from './Text'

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
  /** Une feuille se ferme d'une croix. */
  backIcon?: IconName
  backLabel?: string
  backTestID?: string
  /** L'état de l'espace en haut à droite (`HeaderStatusProvider`). Une feuille s'en passe : elle a son titre à dire. */
  status?: boolean
  brand?: boolean
  /** Deux au plus : le reste va dans une feuille. */
  actions?: readonly HeaderAction[]
  /** Un état compact à droite (badge, synchronisation). */
  right?: ReactNode
}

/**
 * L'en-tête de tous les écrans : la plaque anthracite, du haut de l'écran jusqu'à une courte coupe en biais, qui
 * ouvre sur le fond. Il porte lui-même la zone sûre du haut.
 */
export function AppHeader({ title, subtitle, onBack, backIcon = 'arrowLeft', backLabel = fr.ui.back, backTestID = 'header-back', status = true, brand = false, actions = [], right }: AppHeaderProps) {
  const palette = usePalette()

  return (
    <View style={{ backgroundColor: palette.anthracite }} testID="app-header">
      <SafeAreaView edges={['top', 'left', 'right']}>
        <View style={[styles.header, onBack ? null : styles.noBack]}>
          {onBack ? <IconButton icon={backIcon} color={palette.onAnthracite} accessibilityLabel={backLabel} onPress={onBack} testID={backTestID} /> : null}
          {!onBack && brand ? <BrandLogo kind="symbol" on="dark" width={30} /> : null}
          <View style={styles.titles}>
            <Text accessibilityRole="header" numberOfLines={2} style={[styles.title, { color: palette.onAnthracite }]}>{title}</Text>
            {subtitle ? <Text numberOfLines={2} style={[styles.subtitle, { color: palette.plateMuted }]}>{subtitle}</Text> : null}
          </View>
          {right}
          {actions.map((action) => (
            <IconButton key={action.label} icon={action.icon} color={palette.onAnthracite} accessibilityLabel={action.label} onPress={action.onPress} badge={action.badge} testID={action.testID} />
          ))}
          {status ? <HeaderStatus /> : null}
        </View>
      </SafeAreaView>
      <FacetEdge color={palette.background} accent={palette.primary} span={0.16} band={5} />
    </View>
  )
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 52, paddingLeft: spacing.xs, paddingRight: spacing.lg, paddingTop: spacing.xs },
  noBack: { paddingLeft: spacing.page, gap: spacing.md },
  titles: { flex: 1 },
  title: { ...type.title },
  subtitle: { ...type.small },
})
