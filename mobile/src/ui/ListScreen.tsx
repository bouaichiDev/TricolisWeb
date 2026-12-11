import type { ReactElement, ReactNode } from 'react'
import { FlatList, StyleSheet, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { AppHeader, type HeaderAction } from './AppHeader'
import { KeyboardSafe } from './KeyboardSafe'
import { spacing, usePalette } from './theme'

interface ListScreenProps<T> {
  title: string
  subtitle?: string | null
  /** Ce qui défile au-dessus de la liste : champ de scan, compteurs, messages. */
  header?: ReactNode
  data: readonly T[]
  renderItem: (item: T, index: number) => ReactElement | null
  keyExtractor: (item: T) => string
  /** Liste vide : `EmptyState`, sous l'en-tête. */
  empty?: ReactElement | null
  footer?: ReactNode
  onBack?: () => void
  brand?: boolean
  headerActions?: readonly HeaderAction[]
  headerRight?: ReactNode
  /** Des lignes de colis bord à bord (`PackageCard`), plutôt que des cartes espacées. */
  manifest?: boolean
  /** Hors de la liste : les fiches et la caméra (des `Modal`). */
  children?: ReactNode
}

/** Assez pour remplir l'écran et trouver un colis sans attendre le défilement. */
const FIRST_ROWS = 20

const Gap = () => <View style={styles.gap} />

/**
 * Un écran dont le contenu est une longue liste (tournée, réception, recherche) :
 * comme `Screen`, mais virtualisé. L'en-tête d'écran reste fixe ; `header` défile avec
 * la liste, dans son `ListHeaderComponent` : pas de liste dans un `ScrollView`. Il reste
 * un élément, pas un composant recréé : le champ de scan y garde son focus.
 */
export function ListScreen<T>({ title, subtitle, header, data, renderItem, keyExtractor, empty, footer, onBack, brand, headerActions, headerRight, manifest = false, children }: ListScreenProps<T>) {
  const palette = usePalette()

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={[styles.root, { backgroundColor: palette.background }]}>
      <KeyboardSafe>
        <AppHeader title={title} subtitle={subtitle} onBack={onBack} brand={brand} actions={headerActions} right={headerRight} />
        <FlatList
          style={{ backgroundColor: palette.background }}
          data={data}
          renderItem={({ item, index }) => renderItem(item, index)}
          keyExtractor={keyExtractor}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={manifest ? styles.manifest : styles.content}
          initialNumToRender={FIRST_ROWS}
          ItemSeparatorComponent={manifest ? undefined : Gap}
          ListEmptyComponent={empty ?? undefined}
          ListHeaderComponent={header ? <View style={manifest ? styles.manifestHeader : styles.header}>{header}</View> : undefined}
        />
        {footer ? <View style={[styles.footer, { borderColor: palette.border, backgroundColor: palette.surface }]}>{footer}</View> : null}
      </KeyboardSafe>
      {children}
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: spacing.lg },
  manifest: { paddingBottom: spacing.lg },
  manifestHeader: { gap: spacing.md, padding: spacing.lg },
  header: { gap: spacing.md, marginBottom: spacing.md },
  gap: { height: spacing.sm },
  footer: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, gap: spacing.sm },
})
