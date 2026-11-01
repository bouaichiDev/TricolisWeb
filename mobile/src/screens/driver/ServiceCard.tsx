import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import type { ServiceView } from '@/driver/delivery/types'
import { fr } from '@/i18n/fr'
import type { Referentials } from '@/offline/transport'
import { Banner, Button, radius, spacing, TextField, usePalette } from '@/ui'

interface ServiceCardProps {
  service: ServiceView
  reached: boolean
  /** La clôture de la tournée attend l'envoi : plus de fin de prestation ni de réclamation à saisir. */
  locked?: boolean
  referentials: Referentials | null
  outcomes: string[]
  label: (code: string) => string
  onStart: () => void
  onEnd: () => void
  onClose: (status: string, reason: string | null) => Promise<void>
  onProof: () => void
  onClaim: () => void
}

const minutes = (from: string, to: string) => Math.round((new Date(to).getTime() - new Date(from).getTime()) / 60_000)

/**
 * Un service de l'arrêt : chronométrage (début, fin, durée réelle) pour une
 * prestation, issue parmi celles que le référentiel permet depuis son état
 * (sans transition configurée, rien n'est proposé), preuve de livraison. Le
 * statut du service ne dépend pas de la livraison des colis.
 */
export function ServiceCard({ service, reached, locked = false, referentials, outcomes, label, onStart, onEnd, onClose, onProof, onClaim }: ServiceCardProps) {
  const palette = usePalette()
  const [choosing, setChoosing] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const codes = referentials?.settings.delivery as { serviceStarted?: string; serviceFinal?: string[] } | undefined
  const allowed = (from: string, to: string) => referentials?.transitions.some((edge) => edge.source === 'order_service' && edge.from === from && edge.to === to) ?? false
  // Démarrée hors ligne : le service est « en cours » dès que le référentiel le permet, sans attendre l'accusé.
  const status = service.pendingStart && codes?.serviceStarted && allowed(service.status ?? '', codes.serviceStarted) ? codes.serviceStarted : (service.status ?? '')
  const shown = service.pendingStatus ?? status
  const final = (codes?.serviceFinal ?? []).includes(shown)
  const offered = outcomes.filter((to) => referentials?.transitions.some((edge) => edge.source === 'order_service' && edge.from === shown && edge.to === to))
  const startedAt = service.execution?.startedAt ?? service.pendingStart
  const endedAt = service.execution?.endedAt ?? service.pendingEnd
  const duration = service.execution?.durationMinutes ?? (startedAt && endedAt ? minutes(startedAt, endedAt) : null)

  async function close(status: string) {
    const entry = referentials?.statuses.find((candidate) => candidate.source === 'order_service' && candidate.code === status)
    if (entry?.requiresReason && reason.trim() === '') {
      setChoosing(status)
      return setError(fr.delivery.reasonRequired(entry.label))
    }
    await onClose(status, reason)
    setChoosing(null)
    setReason('')
    setError(null)
  }

  return (
    <View style={[styles.card, { borderColor: palette.border, backgroundColor: palette.surface }]}>
      <Text style={{ color: palette.text, fontWeight: '700' }}>{`${service.name ?? ''} · ${label(shown)}`}</Text>
      {service.instructions ? <Text style={{ color: palette.muted }}>{service.instructions}</Text> : null}
      {service.timed && reached && !startedAt && !final ? <Button label={fr.delivery.start} variant="secondary" onPress={onStart} testID={`start-${service.id}`} /> : null}
      {startedAt ? <Text style={{ color: palette.text }}>{fr.delivery.started(startedAt)}</Text> : null}
      {service.timed && startedAt && !endedAt && !locked ? <Button label={fr.delivery.end} variant="secondary" onPress={onEnd} testID={`end-${service.id}`} /> : null}
      {duration !== null && endedAt ? <Text style={{ color: palette.text }}>{fr.delivery.duration(duration)}</Text> : null}
      {service.pendingStatus ? <Text style={{ color: palette.warning }}>{fr.delivery.outcomePending(label(service.pendingStatus))}</Text> : null}
      {reached && !service.pendingStatus && offered.length === 0 ? <Text style={{ color: palette.muted }}>{fr.delivery.noOutcome}</Text> : null}
      {reached && !service.pendingStatus && offered.length > 0 ? (
        <View style={styles.row}>
          {offered.map((status) => (
            <Button key={status} label={label(status)} variant={choosing === status ? 'primary' : 'secondary'} onPress={() => { void close(status) }} testID={`outcome-${service.id}-${status}`} />
          ))}
        </View>
      ) : null}
      {choosing ? <TextField label={fr.delivery.skipReason} value={reason} onChangeText={setReason} testID={`outcome-reason-${service.id}`} /> : null}
      {error ? <Banner tone="danger" message={error} /> : null}
      {service.proof === 'pending' ? <Text style={{ color: palette.warning }}>{fr.delivery.proof.pending}</Text> : null}
      {service.proof === 'accepted' ? <Text style={{ color: palette.text }}>{fr.delivery.proof.done}</Text> : null}
      {reached && service.proof === null ? <Button label={fr.delivery.proof.open} variant="secondary" onPress={onProof} testID={`proof-${service.id}`} /> : null}
      {service.refused !== null ? <Text style={{ color: palette.danger }}>{fr.delivery.refused(service.refused)}</Text> : null}
      {service.pendingClaims > 0 ? <Text style={{ color: palette.warning }}>{fr.service.claim.pending(service.pendingClaims)}</Text> : null}
      {service.claimRefused !== null ? <Text style={{ color: palette.danger }}>{fr.service.claim.refused(service.claimRefused)}</Text> : null}
      {locked ? null : <Button label={fr.service.claim.open} variant="secondary" onPress={onClaim} testID={`claim-${service.id}`} />}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  row: { gap: spacing.sm },
})
