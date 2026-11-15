import { router } from 'expo-router'

import { PalletListScreen } from '@/screens/depot/PalletListScreen'

export default function Pallets() {
  return <PalletListScreen onBack={() => router.back()} />
}
