import type { ReactNode } from 'react'
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { FacetEdge } from './FacetEdge'
import { spacing, type, usePalette } from './theme'
import { Text } from './Text'

/**
 * La plaque anthracite du haut d'un écran d'accueil : elle porte ce qui compte maintenant, et se
 * ferme sur la coupe en biais du logo. Défile avec le contenu.
 */
export function Plate({ children, testID }: { children: ReactNode; testID?: string }) {
  const palette = usePalette()

  return (
    <View testID={testID}>
      <SafeAreaView edges={['top', 'left', 'right']} style={[styles.plate, { backgroundColor: palette.anthracite }]}>
        {children}
      </SafeAreaView>
      <View style={{ backgroundColor: palette.anthracite }}>
        <FacetEdge color={palette.background} accent={palette.primary} span={0.22} />
      </View>
    </View>
  )
}

interface PlateStatProps {
  label: string
  value: number | string
  /** Le volume derrière le chiffre : « 4 colis restants ». */
  detail?: string | null
  /** Ce qui demande de l'attention : la couleur d'alerte, lisible sur la plaque. */
  alert?: boolean
  /** Mène à la liste que ce chiffre compte. */
  onPress?: () => void
  testID?: string
}

/** Un chiffre sur la plaque, sans cadre : le chiffre fait la hiérarchie, le libellé reste du texte. */
export function PlateStat({ label, value, detail, alert = false, onPress, testID }: PlateStatProps) {
  const palette = usePalette()
  const roomy = useWindowDimensions().height >= 700

  const body = (
    <>
      <Text style={[styles.value, { color: alert ? palette.plateWarning : palette.onAnthracite }]}>{value}</Text>
      <Text style={[styles.label, { color: palette.onAnthracite }]}>{label}</Text>
      {detail && roomy ? <Text style={[styles.label, { color: palette.plateMuted }]}>{detail}</Text> : null}
    </>
  )

  if (onPress) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={`${label} : ${value}`} onPress={onPress} testID={testID} style={({ pressed }) => [styles.stat, { opacity: pressed ? 0.7 : 1 }]}>
        {body}
      </Pressable>
    )
  }
  return <View accessible accessibilityLabel={`${label} : ${value}`} style={styles.stat} testID={testID}>{body}</View>
}

const styles = StyleSheet.create({
  plate: { paddingHorizontal: spacing.page, paddingTop: spacing.md, gap: spacing.md },
  stat: { flex: 1, minWidth: 64 },
  value: { ...type.title, fontVariant: ['tabular-nums'] },
  label: { ...type.caption },
})
