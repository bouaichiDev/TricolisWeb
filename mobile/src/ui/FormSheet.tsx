import { StatusBar } from 'expo-status-bar'
import { Children, isValidElement, type ReactNode } from 'react'
import { Modal, ScrollView, StyleSheet, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { fr } from '@/i18n/fr'

import { AppHeader } from './AppHeader'
import { KeyboardSafe } from './KeyboardSafe'
import { spacing, usePalette } from './theme'

interface FormSheetProps {
  visible: boolean
  title: string
  subtitle?: string | null
  onClose: () => void
  /** Une `ActionRow` parmi eux se place en pied de feuille, hors du défilement. */
  children: ReactNode
  /** Hors du défilement : la prise de vue, une autre `Modal`. */
  after?: ReactNode
}

/**
 * Une feuille de saisie, de la même famille que les écrans : la plaque en tête, le formulaire sur le fond, et les
 * gestes en pied, toujours à portée du pouce, au-dessus du clavier s'il est ouvert, quelle que soit la longueur du formulaire.
 */
export function FormSheet({ visible, title, subtitle, onClose, children, after }: FormSheetProps) {
  const palette = usePalette()
  const items = Children.toArray(children)
  const isFooter = (item: ReactNode) => isValidElement(item) && item.type === ActionRow
  const footer = items.filter(isFooter)

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.fill, { backgroundColor: palette.background }]}>
        <StatusBar style="light" />
        <AppHeader title={title} subtitle={subtitle} onBack={onClose} backIcon="close" backLabel={fr.ui.cancel} backTestID="sheet-close" status={false} />
        <KeyboardSafe>
          <ScrollView testID="sheet-scroll" style={styles.fill} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {items.filter((item) => !isFooter(item))}
          </ScrollView>
          <SafeAreaView edges={['bottom', 'left', 'right']} style={footer.length > 0 ? [styles.footer, { backgroundColor: palette.surface, borderTopColor: palette.border }] : null}>
            {footer}
          </SafeAreaView>
        </KeyboardSafe>
      </View>
      {after}
    </Modal>
  )
}

/** Les gestes d'une feuille : annuler à gauche, le geste à droite, plus large, pour que son libellé tienne sur une ligne. */
export function ActionRow({ children }: { children: ReactNode }) {
  const items = Children.toArray(children)
  return (
    <View style={styles.actions}>
      {items.map((child, index) => <View key={index} style={index === items.length - 1 && items.length > 1 ? styles.main : styles.action}>{child}</View>)}
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { flexGrow: 1, padding: spacing.page, gap: spacing.md },
  footer: { paddingHorizontal: spacing.page, paddingTop: spacing.sm, paddingBottom: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
  actions: { flexDirection: 'row', gap: spacing.sm },
  action: { flex: 1 },
  main: { flex: 2 },
})
