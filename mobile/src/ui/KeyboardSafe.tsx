import type { ReactNode } from 'react'
import { KeyboardAvoidingView, StyleSheet } from 'react-native'

/**
 * Remonte son contenu au-dessus du clavier. En plein écran (Android 15 et suivants), le
 * système ne redimensionne plus la fenêtre : sans cela, le bouton de pied d'écran reste
 * derrière le clavier, invisible et impossible à toucher.
 */
export function KeyboardSafe({ children }: { children: ReactNode }) {
  return <KeyboardAvoidingView behavior="padding" style={styles.fill} testID="keyboard-safe">{children}</KeyboardAvoidingView>
}

const styles = StyleSheet.create({ fill: { flex: 1 } })
