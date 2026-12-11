import { useState } from 'react'

import { fr } from '@/i18n/fr'
import { useSession } from '@/runtime/AppProvider'
import { BrandHero, Button, Card, ListRow, Screen } from '@/ui'

/** Compte à plusieurs organisations : le choix est renvoyé avec la connexion. */
export function OrganizationScreen() {
  const { state, session } = useSession()
  const [chosen, setChosen] = useState<string | null>(null)

  if (state.status !== 'choosing') return null

  return (
    <Screen
      title={fr.organization.title}
      subtitle={fr.organization.subtitle}
      hero={<BrandHero width={96} />}
      footer={<Button label={fr.common.logout} icon="logout" variant="secondary" onPress={() => { void session.logout() }} />}
    >
      <Card flush>
        {state.organizations.map((organization) => (
          <ListRow
            key={organization.id}
            icon="building"
            title={organization.name}
            busy={chosen === organization.id}
            disabled={chosen !== null}
            accessibilityLabel={organization.name}
            onPress={async () => {
              setChosen(organization.id)
              await session.chooseOrganization(organization.id)
              setChosen(null)
            }}
            testID={`organization-${organization.id}`}
          />
        ))}
      </Card>
    </Screen>
  )
}
