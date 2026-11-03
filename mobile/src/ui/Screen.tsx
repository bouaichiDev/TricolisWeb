import type { ReactNode } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { KeyboardSafe } from './KeyboardSafe'
import { font, spacing, usePalette } from './theme'

interface ScreenProps {
  title: string
  subtitle?: string | null
  children: ReactNode
  footer?: ReactNode
}

/** Un écran : titre, contenu défilant, pied fixe pour l'action principale. */
export function Screen({ title, subtitle, children, footer }: ScreenProps) {
  const palette = usePalette()

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <KeyboardSafe>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{title}</Text>
          {subtitle ? <Text style={[styles.subtitle, { color: palette.muted }]}>{subtitle}</Text> : null}
          {children}
        </ScrollView>
        {footer ? <View style={[styles.footer, { borderColor: palette.border }]}>{footer}</View> : null}
      </KeyboardSafe>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: spacing.md, gap: spacing.md },
  title: { fontSize: font.title, fontWeight: '700' },
  subtitle: { fontSize: font.small, marginTop: -spacing.sm },
  footer: { padding: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, gap: spacing.sm },
})
