import { router } from 'expo-router'

import { ProvisionalPackageScreen } from '@/screens/depot/ProvisionalPackageScreen'

export default function Provisional() {
  return <ProvisionalPackageScreen onBack={() => router.back()} />
}
