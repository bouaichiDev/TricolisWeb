import { HomeScreen } from '@/screens/HomeScreen'
import { ActivityCard } from '@/screens/driver/ActivityCard'
import { RestitutionSection } from '@/screens/driver/RestitutionSection'

export default function DriverHome() {
  return <HomeScreen space="driver"><ActivityCard /><RestitutionSection /></HomeScreen>
}
