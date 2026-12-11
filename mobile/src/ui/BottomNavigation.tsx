import { Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Icon, type IconName } from './Icon'
import { family, font, radius, shadow, spacing, touchTarget, usePalette } from './theme'
import { Text } from './Text'

export interface NavigationItem {
  key: string
  label: string
  icon: IconName
  /** Le geste mis en avant, au centre : le scanner. */
  emphasized?: boolean
  /** Pastille : rien à zéro. */
  badge?: number
}

interface BottomNavigationProps {
  items: readonly NavigationItem[]
  activeKey: string | null
  onSelect: (key: string) => void
  accessibilityLabel: string
}

const BAR = 58
const RAISED = 52
/** Ce que le bouton du scanner dépasse au-dessus de la barre : ce qu'on pose juste au-dessus doit le laisser libre. */
export const NAV_OVERHANG = RAISED / 2

/** La barre basse, à portée de pouce. Présentation seule : `navigation/SpaceLayout` choisit ses onglets et les chemins. */
export function BottomNavigation({ items, activeKey, onSelect, accessibilityLabel }: BottomNavigationProps) {
  const palette = usePalette()
  const { bottom } = useSafeAreaInsets()

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      style={[styles.bar, { backgroundColor: palette.surface, borderColor: palette.border, paddingBottom: bottom }]}
      testID="bottom-navigation"
    >
      {items.map((item) => {
        const active = item.key === activeKey
        const color = active ? palette.primary : palette.muted

        return (
          <Pressable
            key={item.key}
            accessibilityRole="tab"
            accessibilityLabel={item.label}
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(item.key)}
            testID={`tab-${item.key}`}
            style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
          >
            {item.emphasized ? (
              <View style={[styles.raised, { backgroundColor: palette.primary, borderColor: palette.surface }]}>
                <Icon name={item.icon} size={26} color={palette.onPrimary} />
              </View>
            ) : (
              <View style={styles.icon}>
                <Icon name={item.icon} size={22} color={color} strokeWidth={active ? 2.5 : 2} />
                {item.badge ? (
                  <View style={[styles.badge, { backgroundColor: palette.danger }]} testID={`tab-${item.key}-badge`}>
                    <Text style={[styles.badgeText, { color: palette.onDanger }]} maxFontSizeMultiplier={1.2}>{item.badge}</Text>
                  </View>
                ) : null}
              </View>
            )}
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              maxFontSizeMultiplier={1.4}
              style={[styles.label, { color: item.emphasized && active ? palette.primary : color, fontWeight: active || item.emphasized ? '700' : '500' }]}
            >
              {item.label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  bar: { ...shadow.bar, flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, minHeight: BAR, minWidth: touchTarget, alignItems: 'center', justifyContent: 'flex-end', gap: spacing.xxs, paddingHorizontal: spacing.xxs, paddingTop: spacing.xs, paddingBottom: spacing.xs },
  pressed: { opacity: 0.7 },
  icon: { height: 26, justifyContent: 'center' },
  raised: { ...shadow.raised, width: RAISED, height: RAISED, marginTop: -(RAISED / 2), borderWidth: 3, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: font.caption - 1 },
  badge: { position: 'absolute', top: -3, right: -10, minWidth: 16, paddingHorizontal: 3, borderRadius: radius.pill, alignItems: 'center' },
  badgeText: { fontSize: font.caption - 2, fontFamily: family.condensedSemibold },
})
