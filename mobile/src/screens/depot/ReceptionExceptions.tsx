import type { ExceptionView } from '@/depot/receptions/exceptions'
import { fr } from '@/i18n/fr'
import { Card, ListRow, Section, StageBadge } from '@/ui'

const t = fr.depotReception.exceptions

/**
 * Les colis inconnus signalés dans cette réception et pas encore traités : reçus par le
 * serveur, ou en attente d'envoi. Jamais « traité » ici : c'est le responsable qui tranche.
 */
export function ReceptionExceptions({ exceptions }: { exceptions: ExceptionView[] }) {
  if (exceptions.length === 0) return null

  return (
    <Section title={t.title} count={exceptions.length} testID="reception-exceptions">
      <Card flush>
        {exceptions.map((exception) => (
          <ListRow
            key={exception.key}
            icon="packageX"
            iconTone="warning"
            title={exception.code}
            subtitle={exception.comment}
            trailing={exception.stage === 'device' ? <StageBadge stage="device" label={fr.receptions.pendingBadge} /> : <StageBadge stage="server" label={t.received} />}
            testID={`exception-${exception.code}`}
          />
        ))}
      </Card>
    </Section>
  )
}
