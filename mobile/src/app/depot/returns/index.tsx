import { router } from 'expo-router'

import { ReturnListScreen } from '@/screens/depot/ReturnListScreen'

export default function ReturnList() {
  return <ReturnListScreen onBack={() => router.back()} />
}
