import type { ReactNode } from 'react'
import { KeyboardAvoidingView, ScrollView, type ScrollViewProps, StyleSheet } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { usePalette } from './theme'

/**
 * Remonte son contenu au-dessus du clavier. En plein écran (Android 15 et suivants), le
 * système ne redimensionne plus la fenêtre : sans cela, le bouton de pied d'écran reste
 * derrière le clavier, invisible et impossible à toucher.
 */
export function KeyboardSafe({ children }: { children: ReactNode }) {
  return <KeyboardAvoidingView behavior="padding" style={styles.fill} testID="keyboard-safe">{children}</KeyboardAvoidingView>
}

/**
 * Le contenu défilant d'une feuille de saisie : hors des barres du système, et un appui sur
 * un bouton agit du premier coup, clavier ouvert.
 */
export function SheetScroll(props: ScrollViewProps) {
  const palette = usePalette()

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: palette.background }]}>
      <KeyboardSafe><ScrollView keyboardShouldPersistTaps="handled" {...props} /></KeyboardSafe>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({ fill: { flex: 1 } })
