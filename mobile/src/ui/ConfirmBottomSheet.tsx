import type { ReactNode } from 'react'
import { Modal, Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { fr } from '@/i18n/fr'

import { Button } from './Button'
import { KeyboardSafe } from './KeyboardSafe'
import { radius, spacing, type, usePalette } from './theme'
import { Text } from './Text'

interface ConfirmBottomSheetProps {
  visible: boolean
  title: string
  message?: string | null
  confirmLabel: string
  cancelLabel?: string
  /** `danger` : le geste est irréversible. */
  tone?: 'primary' | 'danger'
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
  /** Motif, compteurs : remonte avec le clavier. */
  children?: ReactNode
  /** Préfixe : `<testID>-confirm`, `<testID>-cancel`. */
  testID?: string
}

/** Une confirmation à portée de pouce, en bas de l'écran. Le geste en cours ne se ferme pas d'un appui à côté. */
export function ConfirmBottomSheet({ visible, title, message, confirmLabel, cancelLabel = fr.ui.cancel, tone = 'primary', busy = false, onConfirm, onCancel, children, testID }: ConfirmBottomSheetProps) {
  const palette = usePalette()
  const { bottom } = useSafeAreaInsets()
  const dismiss = () => { if (!busy) onCancel() }

  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={dismiss}>
      <KeyboardSafe>
        <View style={styles.root}>
          <Pressable accessibilityRole="button" accessibilityLabel={cancelLabel} style={styles.backdrop} onPress={dismiss} />
          <View style={[styles.sheet, { backgroundColor: palette.surface, paddingBottom: spacing.lg + bottom }]} testID={testID}>
            <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{title}</Text>
            {message ? <Text style={[styles.message, { color: palette.muted }]}>{message}</Text> : null}
            {children}
            <View style={styles.actions}>
              <View style={styles.action}><Button label={cancelLabel} variant="secondary" disabled={busy} onPress={onCancel} testID={testID ? `${testID}-cancel` : undefined} /></View>
              <View style={styles.main}><Button label={confirmLabel} variant={tone} busy={busy} onPress={onConfirm} testID={testID ? `${testID}-confirm` : undefined} /></View>
            </View>
          </View>
        </View>
      </KeyboardSafe>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, gap: spacing.md },
  title: { ...type.heading },
  message: { ...type.body },
  actions: { flexDirection: 'row', gap: spacing.sm },
  action: { flex: 1 },
  main: { flex: 2 },
})
