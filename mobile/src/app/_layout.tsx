import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaProvider } from 'react-native-safe-area-context'

import { AppProvider } from '@/runtime/AppProvider'
import { registerBackgroundSync } from '@/runtime/backgroundTask'
import { BootGate } from '@/runtime/BootGate'
import { SessionGate } from '@/runtime/SessionGate'
import { type AppServices, appServices } from '@/runtime/services'
import { usePalette } from '@/ui'

function ready(services: AppServices) {
  void services.session.restore()
  void registerBackgroundSync()
}

export default function RootLayout() {
  const palette = usePalette()

  return (
    <BootGate create={appServices} onReady={ready}>
      {(services) => (
        <SafeAreaProvider>
          <AppProvider services={services}>
            <SessionGate />
            <StatusBar style="light" />
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.background } }} />
          </AppProvider>
        </SafeAreaProvider>
      )}
    </BootGate>
  )
}
