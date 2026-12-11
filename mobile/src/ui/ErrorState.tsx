import { StyleSheet, View } from 'react-native'

import { fr } from '@/i18n/fr'

import { Button } from './Button'
import { Icon } from './Icon'
import { spacing, type, usePalette } from './theme'
import { Text } from './Text'

interface ErrorStateProps {
  title: string
  message?: string | null
  onRetry?: () => void
  retryLabel?: string
  testID?: string
  retryTestID?: string
}

/** Une panne qui empêche l'écran : ce qui se passe et le geste pour en sortir, jamais un indicateur sans fin. */
export function ErrorState({ title, message, onRetry, retryLabel = fr.common.retry, testID, retryTestID }: ErrorStateProps) {
  const palette = usePalette()

  return (
    <View accessibilityRole="alert" style={styles.root} testID={testID}>
      <Icon name="alertCircle" size={32} color={palette.danger} />
      <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{title}</Text>
      {message ? <Text style={[styles.message, { color: palette.muted }]}>{message}</Text> : null}
      {onRetry ? <Button label={retryLabel} icon="refresh" inline onPress={onRetry} testID={retryTestID} /> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xl, paddingHorizontal: spacing.lg },
  title: { ...type.heading, textAlign: 'center' },
  message: { ...type.small, textAlign: 'center' },
})
