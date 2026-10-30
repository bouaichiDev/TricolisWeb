import { useState } from 'react'

import { fr } from '@/i18n/fr'
import { useSession } from '@/runtime/AppProvider'
import { Button, Screen } from '@/ui'

/** Compte à plusieurs organisations : le choix est renvoyé avec la connexion. */
export function OrganizationScreen() {
  const { state, session } = useSession()
  const [chosen, setChosen] = useState<string | null>(null)

  if (state.status !== 'choosing') return null

  return (
    <Screen
      title={fr.organization.title}
      subtitle={fr.organization.subtitle}
      footer={<Button label={fr.common.logout} variant="secondary" onPress={() => { void session.logout() }} />}
    >
      {state.organizations.map((organization) => (
        <Button
          key={organization.id}
          label={organization.name}
          variant="secondary"
          busy={chosen === organization.id}
          disabled={chosen !== null}
          onPress={async () => {
            setChosen(organization.id)
            await session.chooseOrganization(organization.id)
            setChosen(null)
          }}
          testID={`organization-${organization.id}`}
        />
      ))}
    </Screen>
  )
}
