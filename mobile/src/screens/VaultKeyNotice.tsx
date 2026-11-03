import { useCallback } from 'react'

import { fr } from '@/i18n/fr'
import { useServices } from '@/runtime/AppProvider'
import { useDeviceQuery } from '@/runtime/useDeviceQuery'
import { Banner, Button } from '@/ui'

/** La clé du coffre a disparu : on le dit, et l'agent seul décide de repartir d'une nouvelle. */
export function VaultKeyNotice() {
  const { mediaKeys } = useServices()
  const read = useCallback(() => mediaKeys.lost(), [mediaKeys])
  const { data: lost, reload } = useDeviceQuery(read, false)

  if (!lost) return null
  return (
    <>
      <Banner tone="danger" message={fr.issues.key.lost} testID="vault-key-lost" />
      <Button label={fr.issues.key.renew} variant="secondary" onPress={() => { void mediaKeys.renew().then(reload) }} testID="vault-key-renew" />
    </>
  )
}
