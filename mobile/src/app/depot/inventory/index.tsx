import { router } from 'expo-router'

import { InventoryListScreen } from '@/screens/depot/flows/InventoryListScreen'

export default function InventoryList() {
  return <InventoryListScreen onBack={() => router.back()} />
}
