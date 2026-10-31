import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import type { Profile } from '@/auth/types'
import { useSession } from '@/runtime/AppProvider'
import { Button, spacing } from '@/ui'

type Depot = Profile['depots'][number]

/** Les dépôts servis par le compte, et celui qu'on regarde (le premier par défaut). */
export function useDepotChoice() {
  const { state } = useSession()
  const depots = state.status === 'signedIn' ? state.profile.depots : []
  const [depotId, setDepotId] = useState<string | null>(depots[0]?.id ?? null)

  return { depots, depotId, setDepotId, depot: depots.find((depot) => depot.id === depotId) ?? null }
}

/** Le choix du dépôt, quand le compte en sert plusieurs. */
export function DepotPicker({ depots, depotId, onChange }: { depots: Depot[]; depotId: string | null; onChange: (id: string) => void }) {
  if (depots.length < 2) return null

  return (
    <View style={styles.depots}>
      {depots.map((depot) => (
        <Button key={depot.id} label={depot.code ?? depot.name} variant={depot.id === depotId ? 'primary' : 'secondary'} onPress={() => onChange(depot.id)} />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  depots: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
})
