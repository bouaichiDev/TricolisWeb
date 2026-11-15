import { router, useLocalSearchParams } from 'expo-router'

import { TransferScreen } from '@/screens/depot/flows/TransferScreen'

export default function TransferDetail() {
  const { id, depot } = useLocalSearchParams<{ id: string; depot: string }>()

  return <TransferScreen id={id} depotId={depot} onBack={() => router.back()} />
}
