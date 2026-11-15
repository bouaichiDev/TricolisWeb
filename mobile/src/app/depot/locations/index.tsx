import { router } from 'expo-router'

import { LocationListScreen } from '@/screens/depot/LocationListScreen'

export default function Locations() {
  return <LocationListScreen onBack={() => router.back()} />
}
