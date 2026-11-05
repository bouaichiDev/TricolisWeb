import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { Button } from './Button'
import { spacing, type, usePalette } from './theme'
import { Text } from './Text'

interface SectionProps {
  title: string
  /** Compte à côté du titre. */
  count?: number
  /** Une action secondaire, jamais la principale de l'écran. */
  action?: { label: string; onPress: () => void; testID?: string }
  children: ReactNode
  testID?: string
}

/** Un groupe titré : la hiérarchie de l'écran. */
export function Section({ title, count, action, children, testID }: SectionProps) {
  const palette = usePalette()

  return (
    <View style={styles.section} testID={testID}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{title}</Text>
        {count !== undefined ? <Text style={[styles.count, { color: palette.muted }]}>{count}</Text> : null}
        {action ? <View style={styles.action}><Button label={action.label} onPress={action.onPress} variant="tertiary" size="sm" testID={action.testID} /></View> : null}
      </View>
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 24 },
  title: { ...type.heading, flexShrink: 1 },
  count: { ...type.small },
  action: { marginLeft: 'auto' },
})
