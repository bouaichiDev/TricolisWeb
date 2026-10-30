import { ActivityIndicator, View } from 'react-native'

import { usePalette } from '@/ui'

/** Point d'entrée : la garde de session redirige dès que l'état est connu. */
export default function Index() {
  const palette = usePalette()

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.background }}>
      <ActivityIndicator color={palette.primary} />
    </View>
  )
}
