import { ActivityIndicator, View } from 'react-native'

import { BrandLogo, spacing, usePalette } from '@/ui'

/** Point d'entrée : la garde de session redirige dès que l'état est connu. */
export default function Index() {
  const palette = usePalette()

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.lg, backgroundColor: palette.background }}>
      <BrandLogo kind="symbol" width={64} />
      <ActivityIndicator color={palette.primary} />
    </View>
  )
}
