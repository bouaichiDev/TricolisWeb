import { useState } from 'react'
import { Modal, StyleSheet, Text, View } from 'react-native'

import { fr } from '@/i18n/fr'
import { Banner, Button, font, spacing, usePalette } from '@/ui'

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
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: palette.background }]}>
          <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{fr.receptions.close.title}</Text>
          {remaining > 0 ? <Banner tone="warning" message={fr.receptions.close.remaining(remaining)} /> : null}
          {remaining > 0
            ? <Button label={fr.receptions.close.partial} variant="danger" busy={busy} onPress={() => close(true)} testID="close-partial" />
            : <Button label={fr.receptions.close.full} busy={busy} onPress={() => close(false)} testID="close-full" />}
          <Button label={fr.receptions.check.cancel} variant="secondary" onPress={onCancel} />
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { padding: spacing.md, gap: spacing.md, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  title: { fontSize: font.heading, fontWeight: '700' },
})
