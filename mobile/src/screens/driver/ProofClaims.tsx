import { StyleSheet, View } from 'react-native'

import type { ServiceView } from '@/driver/delivery/types'
import { fr } from '@/i18n/fr'
import { Button, Card, Section, spacing, StageBadge, Text, type, usePalette } from '@/ui'

interface ProofClaimsProps {
  services: ServiceView[]
  reached: boolean
  locked: boolean
  onProof: (service: ServiceView) => void
  onClaim: (service: ServiceView) => void
}

/** Par service, la preuve et les réclamations : ce qui attend l'envoi, ce que le serveur a reçu, et les deux gestes, secondaires. */
export function ProofClaims({ services, reached, locked, onProof, onClaim }: ProofClaimsProps) {
  const palette = usePalette()

  return (
    <Section title={fr.driver.ui.stop.proofs}>
      {services.map((service) => (
        <Card key={service.id}>
          {services.length > 1 && service.name ? <Text style={[styles.name, { color: palette.text }]}>{service.name}</Text> : null}
          {service.proof === 'pending' ? <StageBadge stage="device" label={fr.delivery.proof.pending} /> : null}
          {service.proof === 'accepted' ? <StageBadge stage="server" label={fr.delivery.proof.done} /> : null}
          {service.pendingClaims > 0 ? <StageBadge stage="device" label={fr.service.claim.pending(service.pendingClaims)} /> : null}
          {service.claimRefused !== null ? <Text style={[styles.refused, { color: palette.danger }]}>{fr.service.claim.refused(service.claimRefused)}</Text> : null}
          <View style={styles.actions}>
            {reached && service.proof === null ? <Button label={fr.delivery.proof.open} icon="signature" size="sm" variant="secondary" inline onPress={() => onProof(service)} testID={`proof-${service.id}`} /> : null}
            {locked ? null : <Button label={fr.service.claim.open} icon="alert" size="sm" variant="tertiary" inline onPress={() => onClaim(service)} testID={`claim-${service.id}`} />}
          </View>
        </Card>
      ))}
    </Section>
  )
}

const styles = StyleSheet.create({
  name: { ...type.label },
  refused: { ...type.small },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
})
