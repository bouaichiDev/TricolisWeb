import { type ReactNode, useEffect, useRef } from 'react'
import { ScrollView, type ScrollViewInstance, StyleSheet, View } from 'react-native'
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
  /** Quand cette valeur change, le contenu remonte en haut : ce qui vient d'apparaître en tête se voit. */
  topKey?: string | number
}

/** Un écran : en-tête, contenu défilant, pied fixe pour l'action principale. */
export function Screen({ title, subtitle, children, footer, onBack, brand, headerActions, headerRight, hero, topKey }: ScreenProps) {
  const palette = usePalette()
  const scroll = useRef<ScrollViewInstance>(null)
  const shown = useRef(topKey)

  useEffect(() => {
    if (shown.current === topKey) return
    shown.current = topKey
    scroll.current?.scrollTo({ y: 0, animated: true })
  }, [topKey])

  return (
    <SafeAreaView edges={hero ? undefined : ['bottom', 'left', 'right']} style={[styles.root, { backgroundColor: palette.background }]}>
      <KeyboardSafe>
        {hero ? null : <AppHeader title={title} subtitle={subtitle} onBack={onBack} brand={brand} actions={headerActions} right={headerRight} />}
        <ScrollView ref={scroll} style={{ backgroundColor: palette.background }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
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
