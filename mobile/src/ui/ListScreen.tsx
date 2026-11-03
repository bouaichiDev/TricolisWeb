import type { ReactElement, ReactNode } from 'react'
import { FlatList, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { KeyboardSafe } from './KeyboardSafe'
import { font, spacing, usePalette } from './theme'

interface ListScreenProps<T> {
  title: string
  subtitle?: string | null
  /** Ce qui défile au-dessus de la liste : champ de scan, compteurs, messages. */
  header?: ReactNode
  data: readonly T[]
  renderItem: (item: T, index: number) => ReactElement | null
  keyExtractor: (item: T) => string
  footer?: ReactNode
  /** Hors de la liste : les fiches et la caméra (des `Modal`). */
  children?: ReactNode
}

/** Assez pour remplir l'écran et trouver un colis sans attendre le défilement. */
const FIRST_ROWS = 20

const Gap = () => <View style={styles.gap} />

/**
 * Un écran dont le contenu est une longue liste (tournée, réception, recherche) :
 * comme `Screen`, mais virtualisé. Le titre et l'en-tête défilent avec la liste, dans
 * son `ListHeaderComponent` : pas de liste dans un `ScrollView`. L'en-tête est un
 * élément, pas un composant recréé : le champ de scan y garde son focus.
 */
export function ListScreen<T>({ title, subtitle, header, data, renderItem, keyExtractor, footer, children }: ListScreenProps<T>) {
  const palette = usePalette()

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <KeyboardSafe>
        <FlatList
          data={data}
          renderItem={({ item, index }) => renderItem(item, index)}
          keyExtractor={keyExtractor}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
          initialNumToRender={FIRST_ROWS}
          ItemSeparatorComponent={Gap}
          ListHeaderComponent={(
            <View style={styles.header}>
              <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{title}</Text>
              {subtitle ? <Text style={[styles.subtitle, { color: palette.muted }]}>{subtitle}</Text> : null}
              {header}
            </View>
          )}
        />
        {footer ? <View style={[styles.footer, { borderColor: palette.border }]}>{footer}</View> : null}
      </KeyboardSafe>
      {children}
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: spacing.md },
  header: { gap: spacing.md, marginBottom: spacing.md },
  gap: { height: spacing.md },
  title: { fontSize: font.title, fontWeight: '700' },
  subtitle: { fontSize: font.small, marginTop: -spacing.sm },
  footer: { padding: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, gap: spacing.sm },
})
