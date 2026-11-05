import type { ReactNode } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { AppHeader, type HeaderAction } from './AppHeader'
import { KeyboardSafe } from './KeyboardSafe'
import { spacing, type, usePalette } from './theme'
import { Text } from './Text'

interface ScreenProps {
  title: string
  subtitle?: string | null
  children: ReactNode
  /** L'action principale, fixe, qui remonte avec le clavier. */
  footer?: ReactNode
  /** Montre la flèche de retour de l'en-tête. */
  onBack?: () => void
  /** Écran racine : le symbole Tricolis à côté du titre. */
  brand?: boolean
  headerActions?: readonly HeaderAction[]
  headerRight?: ReactNode
  /** Identité au-dessus du titre (connexion) : remplace l'en-tête fixe, le titre défile. */
  hero?: ReactNode
}

/** Un écran : en-tête, contenu défilant, pied fixe pour l'action principale. */
export function Screen({ title, subtitle, children, footer, onBack, brand, headerActions, headerRight, hero }: ScreenProps) {
  const palette = usePalette()

  return (
    <SafeAreaView edges={hero ? undefined : ['bottom', 'left', 'right']} style={[styles.root, { backgroundColor: palette.background }]}>
      <KeyboardSafe>
        {hero ? null : <AppHeader title={title} subtitle={subtitle} onBack={onBack} brand={brand} actions={headerActions} right={headerRight} />}
        <ScrollView style={{ backgroundColor: palette.background }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {hero ?? null}
          {hero ? <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{title}</Text> : null}
          {hero && subtitle ? <Text style={[styles.subtitle, { color: palette.muted }]}>{subtitle}</Text> : null}
          {children}
        </ScrollView>
        {footer ? <View style={[styles.footer, { borderColor: palette.border, backgroundColor: palette.surface }]}>{footer}</View> : null}
      </KeyboardSafe>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.md },
  title: { ...type.title },
  subtitle: { ...type.small, marginTop: -spacing.sm },
  footer: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, gap: spacing.sm },
})
