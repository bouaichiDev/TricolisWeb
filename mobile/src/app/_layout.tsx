import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useState } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'

import { AppProvider } from '@/runtime/AppProvider'
import { SessionGate } from '@/runtime/SessionGate'
import { type AppServices, createServices } from '@/runtime/services'
import { usePalette } from '@/ui'

export default function RootLayout() {
  const [services, setServices] = useState<AppServices | null>(null)
  const palette = usePalette()

  useEffect(() => {
    let alive = true
    void createServices().then(async (created) => {
      if (!alive) return
      setServices(created)
      await created.session.restore()
    })
    return () => { alive = false }
  }, [])

  if (services === null) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.background }}>
        <ActivityIndicator color={palette.primary} />
      </View>
    )
  }

  return (
    <SafeAreaProvider>
      <AppProvider services={services}>
        <SessionGate />
        <StatusBar style="auto" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.background } }} />
      </AppProvider>
    </SafeAreaProvider>
  )
}
