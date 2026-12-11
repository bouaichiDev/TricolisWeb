import { router } from 'expo-router'

import { PickupListScreen } from '@/screens/depot/flows/PickupListScreen'

export default function PickupList() {
  return <PickupListScreen onBack={() => router.back()} />
}
