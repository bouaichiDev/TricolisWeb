import { router } from 'expo-router'

import { TransferListScreen } from '@/screens/depot/flows/TransferListScreen'

export default function TransferList() {
  return <TransferListScreen onBack={() => router.back()} />
}
