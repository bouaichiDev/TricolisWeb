import { router, useLocalSearchParams } from 'expo-router'

import { PalletDetailScreen } from '@/screens/depot/PalletDetailScreen'

export default function Pallet() {
  const { id, depot } = useLocalSearchParams<{ id: string; depot: string }>()

  return <PalletDetailScreen id={id} depotId={depot} onBack={() => router.back()} />
}
