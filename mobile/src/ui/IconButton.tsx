import { Pressable, StyleSheet, View } from 'react-native'

import { Icon, type IconName } from './Icon'
import { family, font, radius, touchTarget, usePalette } from './theme'
import { Text } from './Text'

interface IconButtonProps {
  icon: IconName
  /** Obligatoire : sans libellé visible, c'est tout ce que lit un lecteur d'écran. */
  accessibilityLabel: string
  onPress: () => void
  color?: string
  /** Pastille de compte : rien à zéro. */
  badge?: number
  disabled?: boolean
  testID?: string
}

/** Un bouton sans libellé (retour, plus, moins) : toujours 48 pt de zone tactile. */
export function IconButton({ icon, accessibilityLabel, onPress, color, badge = 0, disabled = false, testID }: IconButtonProps) {
  const palette = usePalette()

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [styles.button, { backgroundColor: pressed ? palette.surfaceAlt : 'transparent', opacity: disabled ? 0.4 : 1 }]}
    >
      <Icon name={icon} size={22} color={color ?? palette.text} />
      {badge > 0 ? (
        <View style={[styles.badge, { backgroundColor: palette.danger }]}>
          <Text style={[styles.badgeText, { color: palette.onDanger }]}>{badge}</Text>
        </View>
      ) : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  button: { width: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill },
  badge: { position: 'absolute', top: 4, right: 4, minWidth: 16, paddingHorizontal: 3, borderRadius: radius.pill, alignItems: 'center' },
  badgeText: { fontSize: font.caption - 1, fontFamily: family.condensedSemibold },
})
