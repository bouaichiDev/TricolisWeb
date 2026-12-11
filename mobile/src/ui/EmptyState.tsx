import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { Icon, type IconName } from './Icon'
import { spacing, type, usePalette } from './theme'
import { Text } from './Text'

interface EmptyStateProps {
  icon?: IconName
  title: string
  message?: string | null
  /** Le geste qui sort de cet état (un `Button`). */
  action?: ReactNode
  testID?: string
}

/** Rien à montrer, et pourquoi : jamais un écran blanc. */
export function EmptyState({ icon = 'inbox', title, message, action, testID }: EmptyStateProps) {
  const palette = usePalette()

  return (
    <View style={styles.root} testID={testID}>
      <Icon name={icon} size={32} color={palette.muted} strokeWidth={1.5} />
      <Text style={[styles.title, { color: palette.text }]}>{title}</Text>
      {message ? <Text style={[styles.message, { color: palette.muted }]}>{message}</Text> : null}
      {action}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xl, paddingHorizontal: spacing.lg },
  title: { ...type.label, textAlign: 'center' },
  message: { ...type.small, textAlign: 'center' },
})
