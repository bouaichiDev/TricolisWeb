import { useState } from 'react'
import { Modal, Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { fr } from '@/i18n/fr'
import { Banner, Button, radius, spacing, Text, type, usePalette } from '@/ui'

interface CloseReceptionSheetProps {
  visible: boolean
  /** Colis sans constat (ni serveur ni en attente). */
  remaining: number
  onClose: (partial: boolean) => Promise<void>
  onCancel: () => void
}

/**
 * Clôturer : complète quand tout est constaté ; sinon, la clôture partielle
 * est un choix explicite, jamais un défaut.
 */
export function CloseReceptionSheet({ visible, remaining, onClose, onCancel }: CloseReceptionSheetProps) {
  const palette = usePalette()
  const { bottom } = useSafeAreaInsets()
  const [busy, setBusy] = useState(false)

  async function close(partial: boolean) {
    setBusy(true)
    try {
      await onClose(partial)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onCancel}>
      <View style={styles.root}>
        <Pressable accessibilityRole="button" accessibilityLabel={fr.receptions.check.cancel} style={styles.backdrop} onPress={onCancel} />
        <View style={[styles.sheet, { backgroundColor: palette.surface, paddingBottom: spacing.lg + bottom }]}>
          <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{fr.receptions.close.title}</Text>
          {remaining > 0 ? <Banner tone="warning" message={fr.receptions.close.remaining(remaining)} /> : null}
          <View style={styles.actions}>
            <View style={styles.action}><Button label={fr.receptions.check.cancel} variant="secondary" onPress={onCancel} /></View>
            <View style={styles.action}>
              {remaining > 0
                ? <Button label={fr.receptions.close.partial} variant="danger" busy={busy} onPress={() => close(true)} testID="close-partial" />
                : <Button label={fr.receptions.close.full} icon="check" busy={busy} onPress={() => close(false)} testID="close-full" />}
            </View>
          </View>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, gap: spacing.md, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  title: { ...type.heading },
  actions: { flexDirection: 'row', gap: spacing.sm },
  action: { flex: 1 },
})
