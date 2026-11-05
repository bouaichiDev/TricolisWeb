import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import type { Profile } from '@/auth/types'
import { depotAccess } from '@/depot/access'
import { useSession } from '@/runtime/AppProvider'
import { Chip, spacing } from '@/ui'

type Depot = Profile['depots'][number]

/** Les dépôts servis par le compte, et celui qu'on regarde (le premier par défaut). */
export function useDepotChoice() {
  const { state } = useSession()
  const depots = state.status === 'signedIn' ? state.profile.depots : []
  const [depotId, setDepotId] = useState<string | null>(depots[0]?.id ?? null)

  return { depots, depotId, setDepotId, depot: depots.find((depot) => depot.id === depotId) ?? null }
}

/** Ce que les permissions reçues du serveur ouvrent ici. */
export function useDepotAccess() {
  const { state } = useSession()
  return depotAccess(state.status === 'signedIn' ? state.profile.permissions : [])
}

/** Le choix du dépôt, quand le compte en sert plusieurs. */
export function DepotPicker({ depots, depotId, onChange }: { depots: Depot[]; depotId: string | null; onChange: (id: string) => void }) {
  if (depots.length < 2) return null

  return (
    <View style={styles.depots}>
      {depots.map((depot) => (
        <Chip key={depot.id} label={depot.code ?? depot.name} icon="warehouse" selected={depot.id === depotId} onPress={() => onChange(depot.id)} />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  depots: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
})
