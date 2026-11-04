import { Image, StyleSheet, useColorScheme, View } from 'react-native'

import { fr } from '@/i18n/fr'

import { radius, spacing, usePalette } from './theme'

const FILES = {
  full: { light: require('../../assets/images/logo-on-light.png'), dark: require('../../assets/images/logo-on-dark.png'), ratio: 720 / 457 },
  symbol: { light: require('../../assets/images/symbol-on-light.png'), dark: require('../../assets/images/symbol-on-dark.png'), ratio: 512 / 401 },
} as const

interface BrandLogoProps {
  kind?: keyof typeof FILES
  width?: number
  /** Le fond sous le logo, si ce n'est pas celui de l'écran : `dark` donne la version blanche. */
  on?: 'light' | 'dark'
  testID?: string
}

/** Le logo fourni, jamais redessiné ni déformé : sa version suit le fond. */
export function BrandLogo({ kind = 'full', width = 120, on, testID }: BrandLogoProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light'
  const file = FILES[kind]

  return (
    <Image
      source={file[on ?? scheme]}
      style={{ width, height: width / file.ratio }}
      resizeMode="contain"
      accessibilityRole="image"
      accessibilityLabel={fr.common.appName}
      testID={testID}
    />
  )
}

/** Le bandeau d'identité (connexion, organisation) : logo blanc sur l'anthracite du logo, dans les deux thèmes. */
export function BrandHero({ width = 132 }: { width?: number }) {
  const palette = usePalette()

  return (
    <View style={[styles.hero, { backgroundColor: palette.anthracite }]}>
      <BrandLogo on="dark" width={width} />
    </View>
  )
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', paddingVertical: spacing.xl, borderRadius: radius.lg },
})
