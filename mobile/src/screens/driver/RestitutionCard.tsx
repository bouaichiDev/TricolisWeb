import { type Href, useRouter } from 'expo-router'

import { useRestitutions } from '@/driver/restitution/useRestitutions'
import { fr } from '@/i18n/fr'
import { Card, ListRow, StatusBadge } from '@/ui'

/** Une carte, qui ouvre le détail : les colis à restituer restent atteignables, sans repousser l'essentiel. Rien à rendre : rien à l'écran. */
export function RestitutionCard() {
  const router = useRouter()
  const { data: view } = useRestitutions()
  if (view === null || view.lines.length === 0) return null
  const waiting = view.lines.filter((line) => line.state?.kind === 'pending').length

  return (
    <Card flush tone="warning">
      <ListRow
        icon="undo"
        iconTone="warning"
        title={fr.restitution.title(view.lines.length)}
        subtitle={fr.driver.ui.restitution.summary}
        trailing={waiting > 0 ? <StatusBadge label={String(waiting)} tone="warning" icon="smartphone" /> : null}
        onPress={() => router.push('/driver/restitution' as Href)}
        testID="restitution-summary"
      />
    </Card>
  )
}
